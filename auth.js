import {hasSession, loginPin} from './api.js?v=pin2';

export function setupPin(dialog, config, translate) {
  const dots = dialog.querySelector('.pin-dots');
  const keypad = dialog.querySelector('.keypad');
  const error = dialog.querySelector('.pin-error');
  const backspace = keypad.querySelector('[data-backspace]');
  const firstKey = keypad.querySelector('[data-digit]');
  const buttons = keypad.querySelectorAll('button');
  let digits = '', message = '', busy = false, cooldownUntil = 0;
  function render() {
    for (const [i,dot] of [...dots.children].entries()) dot.classList.toggle('filled', i < digits.length);
    dots.setAttribute('aria-label', translate('pinDigits',digits.length));
    backspace.setAttribute('aria-label', translate('backspace'));
    for (const b of buttons) b.disabled = busy || Date.now() < cooldownUntil;
    error.textContent = message ? translate(message) : '';
  }
  function ensure() {
    if (hasSession()) {
      if (dialog.open) dialog.close();
      digits = '';
      return true;
    }
    render();
    if (!dialog.open) dialog.showModal();
    return false;
  }
  async function enter(digit) {
    if (busy || Date.now() < cooldownUntil) return;
    message = '';
    digits = digit === undefined ? digits.slice(0,-1) : digits + digit;
    if (digits.length < 4) return render();
    busy = true;
    render();
    try {
      await loginPin(digits);
      ensure();
      document.querySelector('#prompt')?.focus();
    } catch (e) {
      message = ['pinError','pinNetwork','pinTooMany'].includes(e?.code) ? e.code : 'pinNetwork';
      digits = '';
      if (message === 'pinError') {
        cooldownUntil = Date.now() + config.pinCooldownMs;
        setTimeout(() => { render(); if(dialog.open) firstKey?.focus(); }, config.pinCooldownMs);
      }
    } finally { busy = false; render(); }
  }
  keypad.addEventListener('click', e => { const b=e.target.closest('button'); if(b) void enter(b.dataset.digit); });
  dialog.addEventListener('cancel',e=>e.preventDefault());
  window.addEventListener('keydown',e=>{
    if(!dialog.open||e.ctrlKey||e.altKey||e.metaKey) return;
    if(e.key==='Backspace'||/^\d$/.test(e.key)){
      e.preventDefault();
      if(!e.repeat) void enter(e.key==='Backspace'?undefined:e.key);
    }
  });
  window.addEventListener('storage',e=>{if(e.key==='sirius-lab:pin-session-v2'||e.key===null) ensure();});
  window.addEventListener('pageshow',()=>ensure());
  ensure();
  return {ensure, render};
}
