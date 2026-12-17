export function createVoiceInputController({ getOutlet, showStatus }) {
  let recognition = null;

  function stop() {
    if (!recognition) return;
    const current = recognition;
    recognition = null;
    try { current.stop(); } catch {}
    getOutlet()?.querySelector('[data-note-form] [data-voice-input]')?.classList.remove('is-listening');
  }

  function toggle(button) {
    if (recognition) {
      stop();
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      showStatus(getOutlet()?.querySelector('[data-message-list]'), 'Голосовой ввод не поддерживается этим браузером.');
      return;
    }
    const form = button.closest('[data-note-form]');
    const input = form?.querySelector('textarea[name="text"]');
    if (!input) return;
    const current = new Recognition();
    current.lang = 'ru-RU';
    current.interimResults = false;
    current.continuous = false;
    recognition = current;
    button.classList.add('is-listening');
    current.onresult = event => {
      const transcript = Array.from(event.results || []).slice(event.resultIndex || 0)
        .map(result => result[0]?.transcript || '').join(' ').trim();
      if (transcript) {
        input.value = input.value.trim() ? input.value.trim() + ' ' + transcript : transcript;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
      }
    };
    current.onerror = () => showStatus(getOutlet()?.querySelector('[data-message-list]'), 'Не удалось распознать речь. Проверь разрешение на микрофон.');
    current.onend = () => {
      if (recognition === current) recognition = null;
      button.classList.remove('is-listening');
    };
    try { current.start(); }
    catch {
      recognition = null;
      button.classList.remove('is-listening');
      showStatus(getOutlet()?.querySelector('[data-message-list]'), 'Не удалось включить голосовой ввод.');
    }
  }

  return { stop, toggle };
}
