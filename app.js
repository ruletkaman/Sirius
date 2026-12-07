import config from './config.js?v=pin2';
import { RequestError, solveRequest } from './api.js?v=pin2';
import { setupPin } from './auth.js?v=pin2';
import { renderAnswer } from './answer.js';

const english = {
  pinNetwork: 'Could not check the PIN. Please try again.',
  pinTooMany: 'Too many attempts. Try again in 15 minutes.',
  language: 'Interface language',
  brand: 'Kvass and Dumplings Educational Foundation',
  title: 'Olympiads and testing',
  promptLabel: 'Enter an AI request',
  placeholder: 'Enter a prompt',
  paste: 'Paste',
  solve: 'Solve',
  busy: 'Working…',
  testMode: 'Test mode',
  copy: 'Copy and show answer',
  showAnswer: 'Show answer',
  hideAnswer: 'Hide answer',
  answerLabel: 'AI answer',
  copied: 'Copied',
  copyError: 'Clipboard copying failed. Select the text in the answer panel and copy it manually.',
  removeImage: (index) => `Remove image ${index}`,
  pasteError: 'Clipboard access failed. Try pasting into the field with Ctrl+V or your browser menu.',
  clipboardEmpty: 'The clipboard contains no text or images.',
  notice: 'Educational prototype. Input is sent to AI. This prototype is unsuitable for use in exams and olympiads.',
  copyright: '© 2018–2026 Kvass and Dumplings Educational Foundation',
  pinTitle: 'Enter PIN',
  pinHint: 'Enter four digits to open the prototype',
  pinDigits: (count) => `${count} of 4 digits entered`,
  backspace: 'Delete digit',
  pinError: 'Incorrect PIN. Try again in a moment.',
  pinConfig: 'Set a four-digit PIN in config.js.',
  retry: 'Retry request',
  restore: 'Edit request',
  functionConfigError: 'The Yandex Cloud Function is not configured.',
  missingConfig: 'Set the Worker URL in endpoint in config.js or enable test mode.',
  billingError: 'Check the balance and status of your Yandex Cloud billing account.',
  authError: 'The session was not accepted. Enter your PIN and try again.',
  quotaError: 'The API quota was exceeded. Check cloud limits or retry later.',
  contextError: 'The request exceeds the context window. Shorten the prompt or remove some images.',
  imageLimitError: 'Attach up to five images.',
  sizeError: 'The request is too large. Resize the images or remove some attachments.',
  modelError: 'The model or API is unavailable. Check the endpoint, model ID and your access to it.',
  imageError: 'An image could not be read or sent. Paste it as PNG or JPEG.',
  timeout: 'The request timed out. Please try again.',
  offline: 'You are offline. Check your connection and try again.',
  networkError: 'The API could not be reached. Check the network, endpoint and CORS settings.',
  invalidRequest: 'The API rejected the request. Check the configuration and image formats.',
  invalidResponse: 'The API returned an empty or invalid response.',
  outputLimit: 'The model reached its output limit. Ask it to solve a smaller part of the task.',
  incomplete: 'The API did not finish generating an answer. Try again.',
};

const element = (id) => document.getElementById(id);
const backspace = document.querySelector('[data-backspace]');
const solveLabel = element('solve-label');
const toggleButton = element('toggle-answer');
const russian = Object.fromEntries([...element('russian-messages').content.querySelectorAll('[data-message]')]
  .map(node => [node.dataset.message, node.textContent]));
Object.assign(russian, {
  solve: solveLabel.textContent,
  showAnswer: toggleButton.textContent,
  language: element('language').getAttribute('aria-label'),
  paste: element('paste').getAttribute('aria-label'),
  answerLabel: element('answer').getAttribute('aria-label'),
  backspace: backspace.getAttribute('aria-label'),
});

const form = element('prompt-form');
const prompt = element('prompt');
const russianPlaceholder = prompt.placeholder;
const localizedContent = [...document.querySelectorAll('[data-i18n]')]
  .map(node => ({ node, russian: [...node.childNodes] }));
const attachments = element('attachments');
const selectLanguage = element('language');
const pasteButton = element('paste');
const solveButton = element('solve');
const retryButton = element('retry');
const restoreButton = element('restore');
const copyButton = element('copy');
const copyFeedback = element('copy-feedback');
const answerPanel = element('answer');
const spinner = form.querySelector('.spinner');

let language = 'ru';
try {
  if (localStorage.getItem('sirius-lab:language') === 'en') language = 'en';
} catch {
  // Переключение языка работает и без хранилища.
}

let images = [];
let busy = false;
let pasting = false;
let answer = '';
let failedRequest = null;
let requestMessage = '';
let copyMessage = '';
let copyTimer;

function t(key, value) {
  const translation = (language === 'ru' ? russian : english)[key];
  if (typeof translation === 'function') return translation(value);
  return value === undefined ? translation : translation.replaceAll('{number}', String(value));
}

const auth = setupPin(element('pin-dialog'), config, t);

function renderAttachments() {
  attachments.hidden = images.length === 0;
  const items = document.createDocumentFragment();
  for (const index of images.keys()) {
    const item = element('attachment-template').content.firstElementChild.cloneNode(true);
    const button = item.querySelector('button');
    button.title = t('removeImage', index + 1);
    button.setAttribute('aria-label', button.title);
    button.addEventListener('click', () => {
      images.splice(index, 1);
      renderAttachments();
      renderControls();
      const next = attachments.querySelectorAll('button')[Math.min(index, images.length - 1)];
      (next ?? prompt).focus();
    });
    items.append(item);
  }
  attachments.replaceChildren(items);
}

function renderControls() {
  solveButton.disabled = busy || pasting || (!prompt.value.trim() && !images.length);
  solveLabel.textContent = t(busy ? 'busy' : 'solve');
  spinner.hidden = !busy;
  pasteButton.disabled = pasting;
  retryButton.hidden = !failedRequest;
  restoreButton.hidden = !failedRequest;
  retryButton.disabled = busy || pasting;
  restoreButton.disabled = busy || pasting;
  element('status').textContent = requestMessage ? t(requestMessage) : '';
  element('request-message').hidden = !requestMessage && !failedRequest;
  copyButton.disabled = !answer;
  toggleButton.disabled = !answer;
  toggleButton.textContent = t(answerPanel.hidden ? 'showAnswer' : 'hideAnswer');
  toggleButton.setAttribute('aria-expanded', String(!answerPanel.hidden));
  copyFeedback.textContent = copyMessage ? t(copyMessage) : '';
  copyFeedback.hidden = !copyMessage;
  copyFeedback.dataset.error = String(copyMessage === 'copyError');
}

function renderLanguage() {
  document.documentElement.lang = language;
  selectLanguage.value = language;
  selectLanguage.parentElement.dataset.current = language;
  selectLanguage.setAttribute('aria-label', t('language'));
  answerPanel.setAttribute('aria-label', t('answerLabel'));
  pasteButton.setAttribute('aria-label', t('paste'));
  prompt.placeholder = language === 'ru' ? russianPlaceholder : t('placeholder');
  for (const { node, russian } of localizedContent) {
    if (language === 'ru') node.replaceChildren(...russian);
    else node.textContent = t(node.dataset.i18n);
  }
  auth.render();
  renderAttachments();
  renderControls();
}

function addClipboardContents(files, text) {
  for (const file of files) {
    if (file?.size && file.type.startsWith('image/')) images.push(file);
  }
  if (text) prompt.setRangeText(text, prompt.selectionStart, prompt.selectionEnd, 'end');
  if (!failedRequest) requestMessage = '';
  renderAttachments();
  renderControls();
}

prompt.addEventListener('paste', (event) => {
  const data = event.clipboardData;
  if (!data) return;
  const imageItems = [...data.items].filter((item) => item.kind === 'file' && item.type.startsWith('image/'));
  const files = (imageItems.length ? imageItems.map((item) => item.getAsFile()) : [...data.files])
    .filter((file) => file?.size && file.type.startsWith('image/'));
  if (!files.length) return;
  event.preventDefault();
  if (auth.ensure()) addClipboardContents(files, data.getData('text/plain'));
});

pasteButton.addEventListener('click', async () => {
  if (!auth.ensure() || pasting) return;
  pasting = true;
  renderControls();
  try {
    const files = [];
    const text = [];
    if (navigator.clipboard?.read) {
      for (const item of await navigator.clipboard.read()) {
        const format = item.types.find((type) => type.startsWith('image/'));
        if (format) files.push(await item.getType(format));
        if (item.types.includes('text/plain')) text.push(await (await item.getType('text/plain')).text());
      }
    } else {
      text.push(await navigator.clipboard.readText());
    }
    if (auth.ensure()) {
      addClipboardContents(files, text.join('\n'));
      if (!files.length && !text.some(Boolean)) requestMessage = 'clipboardEmpty';
    }
  } catch {
    requestMessage = 'pasteError';
  } finally {
    pasting = false;
    renderControls();
    if (!element('pin-dialog').open) prompt.focus();
  }
});

async function submit(request, clearDraft) {
  if (busy || pasting || (!request.text && !request.images.length) || !auth.ensure()) return;

  busy = true;
  failedRequest = null;
  requestMessage = '';
  if (clearDraft) {
    prompt.value = '';
    images = [];
    renderAttachments();
  }
  renderControls();

  try {
    answer = await solveRequest(request, language);
    answerPanel.hidden = true;
    clearTimeout(copyTimer);
    copyMessage = '';
    renderAnswer(answerPanel, answer);
  } catch (error) {
    failedRequest = request;
    requestMessage = error instanceof RequestError ? error.code : 'invalidResponse';
    if (requestMessage === 'authError') auth.ensure();
  } finally {
    busy = false;
    renderControls();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void submit({ text: prompt.value.trim(), images: [...images] }, true);
});
prompt.addEventListener('input', renderControls);
retryButton.addEventListener('click', () => {
  if (failedRequest) void submit(failedRequest, false);
});
restoreButton.addEventListener('click', () => {
  if (!failedRequest || !auth.ensure()) return;
  prompt.value = [failedRequest.text, prompt.value].filter(Boolean).join('\n');
  images = [...failedRequest.images, ...images];
  failedRequest = null;
  requestMessage = '';
  renderAttachments();
  renderControls();
  prompt.focus();
});

function showAnswer(show) {
  answerPanel.hidden = !show;
  renderControls();
  if (show) answerPanel.scrollIntoView({ block: 'nearest' });
}

toggleButton.addEventListener('click', () => {
  if (answer && auth.ensure()) showAnswer(answerPanel.hidden);
});
copyButton.addEventListener('click', async () => {
  if (!answer || !auth.ensure()) return;
  const copiedAnswer = answer;
  if (language === 'en') showAnswer(true);
  clearTimeout(copyTimer);
  try {
    await navigator.clipboard.writeText(copiedAnswer);
    if (answer !== copiedAnswer) return;
    copyMessage = 'copied';
    copyTimer = setTimeout(() => {
      copyMessage = '';
      renderControls();
    }, 1900);
  } catch {
    if (answer !== copiedAnswer) return;
    copyMessage = 'copyError';
    showAnswer(true);
  }
  renderControls();
});

selectLanguage.addEventListener('change', () => {
  language = selectLanguage.value === 'en' ? 'en' : 'ru';
  try {
    localStorage.setItem('sirius-lab:language', language);
  } catch {
    // Язык применится в текущей вкладке.
  }
  renderLanguage();
});

element('test-mode').hidden = !config.testMode;
renderLanguage();
