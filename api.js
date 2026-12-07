import config from './config.js';

export class RequestError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function readDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new RequestError('imageError'));
    reader.readAsDataURL(blob);
  });
}

const maxImageBytes = 445_000;
const maxBodyBytes = 3_070_000;
const accessKey = 'sirius-lab:api-access';
let access;
function rememberAccess(value) {
  access = value;
  try { if (value) sessionStorage.setItem(accessKey, value); else sessionStorage.removeItem(accessKey); } catch {}
}
if (location.hash.startsWith('#access=')) {
  const value = new URLSearchParams(location.hash.slice(1)).get('access');
  history.replaceState(history.state, '', location.pathname + location.search);
  if (/^[a-f0-9]{48}$/.test(value ?? '')) rememberAccess(value);
}
function getAccess(language) {
  try { access ||= sessionStorage.getItem(accessKey); } catch {}
  if (!access) {
    const label = language === 'en' ? 'Enter your personal Sirius API access code:' : 'Введи личный код доступа к API Sirius:';
    const value = window.prompt(label)?.trim();
    if (!/^[a-f0-9]{48}$/.test(value ?? '')) throw new RequestError('authError');
    rememberAccess(value);
  }
  return access;
}
async function encodeImage(file) {
  const supported = /^image\/(png|jpeg)$/i.test(file.type);
  if (supported && file.size <= maxImageBytes) return readDataUrl(file);
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', {alpha:false});
    if (!ctx) throw new RequestError('imageError');
    let best;
    const initial = Math.min(1, 2600 / Math.max(bitmap.width, bitmap.height));
    for (const factor of [1, .84, .70, .58, .48]) {
      canvas.width = Math.max(1, Math.round(bitmap.width * initial * factor));
      canvas.height = Math.max(1, Math.round(bitmap.height * initial * factor));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      if (factor === 1) {
        const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (png && png.size <= maxImageBytes) return readDataUrl(png);
      }
      for (const quality of [.91, .84, .76]) {
        best = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (best && best.size <= maxImageBytes) return readDataUrl(best);
      }
    }
    throw new RequestError('sizeError');
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError('imageError');
  } finally { bitmap?.close(); }
}

function apiError(response, payload) {
  const { status } = response;
  const detail = payload?.error ?? payload;
  const hint = typeof detail === 'string'
    ? detail
    : `${detail?.code ?? ''} ${detail?.type ?? ''} ${detail?.message ?? ''}`;

  if (status === 402 || /billing|balance|insufficient[_ ]credits|payment required/i.test(hint)) return 'billingError';
  if (status === 503 && detail?.message === 'AI service is not configured') return 'functionConfigError';
  if (status === 408 || status === 504) return 'timeout';
  if (status === 401 || status === 403) return 'authError';
  if (status === 413 || /payload too large|request entity too large|body.{0,30}too large|request.{0,30}size.{0,20}limit/i.test(hint)) return 'sizeError';
  if (/context[_ ]length|context window|maximum context|too many (input )?tokens|token limit|prompt.{0,15}too long/i.test(hint)) return 'contextError';
  if (/too many (input )?images|max.{0,25}images|image.{0,18}limit/i.test(hint)) return 'imageLimitError';
  if (status === 429 || /rate[_ ]limit|resource.exhausted|quota/i.test(hint)) return 'quotaError';
  if (status === 404 || status >= 500 || /model.{0,35}(not found|not available|not supported|unavailable)/i.test(hint)) return 'modelError';
  if (status === 415 || /invalid.image|unsupported image/i.test(hint)) return 'imageError';
  if (status >= 400 && status < 500) return 'invalidRequest';
  return 'invalidResponse';
}

function outputText(payload) {
  if (typeof payload?.output_text === 'string' && payload.output_text.trim()) return payload.output_text;
  if (!Array.isArray(payload?.output)) return '';

  return payload.output
    .filter((item) => item?.type === 'message' && Array.isArray(item.content))
    .map((item) => item.content.map((part) => {
      if (part?.type === 'output_text' && typeof part.text === 'string') return part.text;
      if (part?.type === 'refusal' && typeof part.refusal === 'string') return part.refusal;
      return '';
    }).join(''))
    .filter((text) => text.trim())
    .join('\n\n');
}

async function createContent(text, images) {
  const content = [{ type: 'input_text', text: text || config.imagePrompt }];
  for (const file of images) {
    content.push({ type: 'input_image', image_url: await encodeImage(file), detail: 'auto' });
  }
  return content;
}

export async function solveRequest({ text, images }, language) {
  if (config.testMode) {
    await new Promise((resolve) => setTimeout(resolve, 750));
    return language === 'en'
      ? `**Test response**\n\nImages in the request: ${images.length}.\n\n1. Let $2x + 4 = 10$.\n2. Subtract 4 from both sides, then divide by 2.\n\n$$x = \\frac{10 - 4}{2} = 3$$\n\n**Answer:** $x = 3$.`
      : `**Демонстрационный ответ**\n\nИзображений в запросе: ${images.length}.\n\n1. Пусть $2x + 4 = 10$.\n2. Вычтем 4 из обеих частей, затем разделим на 2.\n\n$$x = \\frac{10 - 4}{2} = 3$$\n\n**Ответ:** $x = 3$.`;
  }

  if (!config.endpoint.trim()) throw new RequestError('missingConfig');
  if (images.length > 5) throw new RequestError('imageLimitError');
  const accessCode = getAccess(language);
  const content = await createContent(text, images);
  const body = JSON.stringify({ content });
  if (new TextEncoder().encode(body).length > maxBodyBytes) throw new RequestError('sizeError');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);

  let response;
  let payload;
  try {
    response = await fetch(config.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sirius-Access': accessCode },
      body,
      signal: controller.signal,
      redirect: 'error',
    });
    const raw = await response.text();
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = raw;
    }
  } catch {
    if (controller.signal.aborted) throw new RequestError('timeout');
    if (!navigator.onLine) throw new RequestError('offline');
    throw new RequestError('networkError');
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 401) rememberAccess(undefined);
  if (!response.ok || payload?.error || payload?.status === 'failed') {
    throw new RequestError(apiError(response, payload));
  }
  if (payload?.status === 'incomplete') {
    throw new RequestError(payload.incomplete_details?.reason === 'max_output_tokens' ? 'outputLimit' : 'incomplete');
  }
  if (payload?.status && payload.status !== 'completed') throw new RequestError('incomplete');
  const result = outputText(payload);
  if (!result.trim()) throw new RequestError('invalidResponse');
  return result;
}
