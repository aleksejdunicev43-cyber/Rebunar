function formatVoiceTime(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

export function createVoiceRecorderController({ getOutlet, getActiveChat, showStatus, updateComposerAction, uploadMessageAudio, fetchVisibleChatHistory, renderMessages, loadChats }) {
  let mediaRecorder = null;
  let voiceChunks = [];
  let voiceStream = null;
  let recordingTimer = null;
  let recordingStartedAt = 0;
  let recordingForm = null;
  let voicePreviewBlob = null;
  let voicePreviewUrl = null;
  const MAX_VOICE_RECORDING_SECONDS = 10 * 60;

  const hasPreview = () => Boolean(voicePreviewBlob);
  const isRecording = () => mediaRecorder?.state === 'recording';

  function clearPreview(form = recordingForm || getOutlet()?.querySelector('[data-send-form]')) {
    if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
    voicePreviewUrl = null;
    voicePreviewBlob = null;
    form?.querySelector('[data-voice-preview]')?.replaceChildren();
    const preview = form?.querySelector('[data-voice-preview]');
    if (preview) preview.hidden = true;
    form?.classList.remove('has-voice-preview');
    const mic = form?.querySelector('[data-voice-input]');
    if (mic) {
      mic.hidden = false;
      mic.textContent = '🎙';
      mic.classList.remove('is-listening');
      mic.setAttribute('aria-label', 'Записать голосовое сообщение');
    }
    updateComposerAction(form);
    recordingForm = null;
  }

  function stop() {
    const recorder = mediaRecorder;
    mediaRecorder = null;
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch {}
    }
    voiceStream?.getTracks().forEach(track => track.stop());
    voiceStream = null;
    voiceChunks = [];
    clearInterval(recordingTimer);
    recordingTimer = null;
    recordingStartedAt = 0;
    const form = recordingForm || getOutlet()?.querySelector('[data-send-form]');
    form?.classList.remove('is-recording', 'is-recording-cancel');
    const mic = form?.querySelector('[data-voice-input]');
    if (mic) {
      mic.textContent = '🎙';
      mic.classList.remove('is-listening', 'is-pressed');
      mic.setAttribute('aria-label', 'Записать голосовое сообщение');
    }
    const label = form?.querySelector('[data-recording-label]');
    if (label) label.hidden = true;
    const toggle = form?.querySelector('[data-compose-toggle]');
    if (toggle) {
      toggle.textContent = '＋';
      toggle.dataset.mode = 'attachments';
      toggle.setAttribute('aria-label', 'Вложения');
    }
    clearPreview(form);
  }

  async function start(form) {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      showStatus(getOutlet()?.querySelector('[data-message-list]'), 'Запись голоса не поддерживается браузером. Нужен HTTPS и разрешение на микрофон.');
      return false;
    }
    if (voicePreviewBlob || mediaRecorder) return false;
    try {
      // Capture only the microphone input. Echo cancellation helps reduce sound
      // coming from the phone speaker, but cannot guarantee music is removed.
      voiceStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      const choices = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'];
      const mime = choices.find(type => MediaRecorder.isTypeSupported?.(type));
      const options = { audioBitsPerSecond: 32000 };
      if (mime) options.mimeType = mime;
      mediaRecorder = new MediaRecorder(voiceStream, options);
      recordingForm = form;
      voiceChunks = [];
      mediaRecorder.ondataavailable = event => {
        if (event.data?.size) voiceChunks.push(event.data);
      };
      mediaRecorder.start(1000);
      form.classList.add('is-recording');
      form.classList.remove('is-recording-cancel');
      const mic = form.querySelector('[data-voice-input]');
      if (mic) {
        mic.classList.add('is-listening');
        mic.textContent = '■';
        mic.setAttribute('aria-label', 'Остановить запись');
      }
      const label = form.querySelector('[data-recording-label]');
      if (label) {
        label.hidden = false;
        label.textContent = '00:00 · Нажми, чтобы остановить';
      }
      const gallery = form.querySelector('[data-compose-gallery]');
      const actions = form.querySelector('[data-attachment-actions]');
      if (gallery) gallery.hidden = true;
      if (actions) actions.hidden = true;
      form.classList.remove('is-attachments-open');
      recordingStartedAt = Date.now();
      clearInterval(recordingTimer);
      recordingTimer = setInterval(() => {
        if (!mediaRecorder || mediaRecorder.state !== 'recording') return;
        const elapsed = Math.floor((Date.now() - recordingStartedAt) / 1000);
        if (label) label.textContent = formatVoiceTime(elapsed) + ' · Нажми, чтобы остановить';
        if (elapsed >= MAX_VOICE_RECORDING_SECONDS) finish();
      }, 250);
      return true;
    } catch (error) {
      stop();
      showStatus(getOutlet()?.querySelector('[data-message-list]'), error.name === 'NotAllowedError'
        ? 'Разреши доступ к микрофону в браузере или приложении.'
        : 'Не удалось включить микрофон.');
      return false;
    }
  }

  async function finish() {
    const recorder = mediaRecorder;
    if (!recorder || recorder.state !== 'recording') return;
    const form = recordingForm || getOutlet()?.querySelector('[data-send-form]');
    const mime = recorder.mimeType || 'audio/webm';
    const blobReady = new Promise(resolve => {
      recorder.addEventListener('stop', () => resolve(new Blob(voiceChunks, { type: mime })), { once: true });
    });
    clearInterval(recordingTimer);
    recordingTimer = null;
    try { recorder.stop(); } catch {}
    voiceStream?.getTracks().forEach(track => track.stop());
    voiceStream = null;
    mediaRecorder = null;
    recordingStartedAt = 0;
    const blob = await blobReady;
    voiceChunks = [];
    form?.classList.remove('is-recording', 'is-recording-cancel');
    const label = form?.querySelector('[data-recording-label]');
    if (label) label.hidden = true;
    const mic = form?.querySelector('[data-voice-input]');
    if (mic) {
      mic.classList.remove('is-listening', 'is-pressed');
      mic.hidden = true;
    }
    if (!blob.size || !form) {
      showStatus(getOutlet()?.querySelector('[data-message-list]'), 'Не удалось сохранить аудиозапись. Попробуй ещё раз.');
      clearPreview(form);
      return;
    }
    voicePreviewBlob = blob;
    voicePreviewUrl = URL.createObjectURL(blob);
    const preview = form.querySelector('[data-voice-preview]');
    if (preview) {
      preview.innerHTML = '<audio controls preload="metadata" aria-label="Прослушать голосовое сообщение"></audio>' +
        '<div class="messages-voice-preview-actions">' +
        '<button type="button" data-send-voice>Отправить</button>' +
        '<button type="button" data-cancel-voice aria-label="Отменить запись">Отмена</button>' +
        '</div>';
      preview.querySelector('audio').src = voicePreviewUrl;
      preview.hidden = false;
    }
    form.classList.add('has-voice-preview');
  }

  async function sendPreview(button) {
    const activeChat = getActiveChat();
    if (!voicePreviewBlob || !activeChat?.user_id || activeChat.kind === 'favorite') return;
    const receiverId = Number(activeChat.user_id);
    const blob = voicePreviewBlob;
    const mime = blob.type || 'audio/webm';
    const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';
    button.disabled = true;
    try {
      await uploadMessageAudio(receiverId, new File([blob], 'voice.' + ext, { type: mime }));
      clearPreview();
      renderMessages(await fetchVisibleChatHistory(receiverId));
      await loadChats();
    } catch (error) {
      showStatus(getOutlet()?.querySelector('[data-message-list]'), error.message);
      button.disabled = false;
    }
  }

  return { start, clearPreview, stop, finish, sendPreview, hasPreview, isRecording };
}
