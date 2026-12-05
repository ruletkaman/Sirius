function mathRule(state, silent) {
  const start = state.pos;
  const rest = state.src.slice(start, state.posMax);
  const delimiters = /^(\$\$|\$|\\\(|\\\[)/.exec(rest);
  if (!delimiters) return false;

  const open = delimiters[0];
  const close = open === '\\(' ? '\\)' : open === '\\[' ? '\\]' : open;
  const display = open === '$$' || open === '\\[';
  if (open === '$' && /^\s/.test(rest[1] ?? '')) return false;

  let end = rest.indexOf(close, open.length);
  while (end > 0) {
    let slashes = 0;
    while (rest[end - slashes - 1] === '\\') slashes += 1;
    if (slashes % 2 === 0) break;
    end = rest.indexOf(close, end + close.length);
  }
  if (end <= open.length) return false;
  if (open === '$' && (/\s/.test(rest[end - 1]) || /\d/.test(rest[end + 1] ?? ''))) return false;

  if (!silent) {
    const token = state.push('answer_math', '', 0);
    token.content = rest.slice(open.length, end);
    token.meta = { display, original: rest.slice(0, end + close.length) };
  }
  state.pos = start + end + close.length;
  return true;
}

function createMarkdown() {
  const markdown = window.markdownit({ html: false, breaks: true });
  const escape = markdown.utils.escapeHtml;

  markdown.inline.ruler.before('escape', 'answer_math', mathRule);
  markdown.renderer.rules.answer_math = (tokens, index) => {
    const token = tokens[index];
    if (!window.katex) return escape(token.meta.original);

    try {
      const math = window.katex.renderToString(token.content, {
        displayMode: token.meta.display,
        output: 'mathml',
        strict: 'ignore',
        trust: false,
      });
      return token.meta.display ? `<span class="math-display">${math}</span>` : math;
    } catch {
      return escape(token.meta.original);
    }
  };

  // Сохраняем исходные номера даже у списков с пропусками.
  markdown.renderer.rules.list_item_open = (tokens, index, options, env, renderer) => {
    if (/^\d+$/.test(tokens[index].info)) tokens[index].attrSet('value', tokens[index].info);
    return renderer.renderToken(tokens, index, options);
  };
  // Изображения из ответа показываем как подписи, без сторонних сетевых запросов.
  markdown.renderer.rules.image = (tokens, index) => escape(tokens[index].content);
  return markdown;
}

let markdown;

export function renderAnswer(target, text) {
  if (window.markdownit) {
    try {
      markdown ??= createMarkdown();
      target.innerHTML = markdown.render(text);
      target.classList.remove('plain-answer');
      return;
    } catch {
      // Исходный текст остаётся доступен, если его не удалось отформатировать.
    }
  }
  target.textContent = text;
  target.classList.add('plain-answer');
}
