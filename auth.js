const sessionKey = 'sirius-lab:session-until';
const cooldownKey = 'sirius-lab:pin-cooldown-until';

export function setupPin(dialog, config, translate) {
  const dots = dialog.querySelector('.pin-dots');
  const keypad = dialog.querySelector('.keypad');
  const error = dialog.querySelector('.pin-error');
  const backspace = keypad.querySelector('[data-backspace]');
  const firstKey = keypad.querySelector('[data-digit]');
  const buttons = keypad.querySelectorAll('button');
  const validPin = typeof config.pin === 'string' && /^\d{4}$/.test(config.pin);
  const localFallback = new Map();
  let digits = '';
  let timer;

  function readTime(key) {
    try {
      return Number(localStorage.getItem(key)) || 0;
    } catch {
      return localFallback.get(key) ?? 0;
    }
  }

  function writeTime(key, time) {
    try {
      localStorage.setItem(key, String(time));
    } catch {
      localFallback.set(key, time);
    }
  }

  function render() {
    const remaining = Math.max(0, readTime(cooldownKey) - Date.now());
    for (const [index, dot] of [...dots.children].entries()) {
      dot.classList.toggle('filled', index < digits.length);
    }
    dots.setAttribute('aria-label', translate('pinDigits', digits.length));
    backspace.setAttribute('aria-label', translate('backspace'));
    for (const button of buttons) {
      button.disabled = !validPin || remaining > 0;
    }
    error.textContent = !validPin ? translate('pinConfig') : remaining > 0 ? translate('pinError') : '';
  }

  function ensure() {
    clearTimeout(timer);
    const now = Date.now();
    const expires = readTime(sessionKey);
    if (validPin && expires > now) {
      if (dialog.open) dialog.close();
      digits = '';
      timer = setTimeout(ensure, expires - now);
      return true;
    }

    const cooldown = readTime(cooldownKey) - now;
    if (cooldown <= 0) digits = '';
    render();
    if (!dialog.open) dialog.showModal();
    if (cooldown > 0) {
      timer = setTimeout(() => {
        ensure();
        if (dialog.open && !firstKey.disabled) firstKey.focus();
      }, cooldown);
    }
    return false;
  }

  function enter(digit) {
    if (!validPin || readTime(cooldownKey) > Date.now()) return;
    digits = digit === undefined ? digits.slice(0, -1) : digits + digit;
    if (digits.length < 4) {
      render();
      return;
    }
    if (digits === config.pin) {
      writeTime(sessionKey, Date.now() + config.sessionMs);
      ensure();
      document.querySelector('#prompt').focus();
      return;
    }
    writeTime(cooldownKey, Date.now() + config.pinCooldownMs);
    ensure();
  }

  keypad.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button) enter(button.dataset.digit);
  });
  dialog.addEventListener('cancel', (event) => event.preventDefault());
  window.addEventListener('keydown', (event) => {
    if (!dialog.open || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'Backspace' || /^\d$/.test(event.key)) {
      event.preventDefault();
      if (!event.repeat) enter(event.key === 'Backspace' ? undefined : event.key);
    }
  });
  window.addEventListener('storage', (event) => {
    if (event.key === sessionKey || event.key === cooldownKey || event.key === null) ensure();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) ensure();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && readTime(sessionKey) <= Date.now() && !dialog.open) ensure();
  });

  ensure();
  return { ensure, render };
}
