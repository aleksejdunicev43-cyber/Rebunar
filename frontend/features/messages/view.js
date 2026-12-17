
window.RebunarNativeGallery = {
  onPhotos(payload) {
    const strip = document.querySelector('[data-compose-gallery]');
    if (!strip) return;
    let photos = [];
    try { photos = JSON.parse(payload || '[]'); } catch {}
    strip.replaceChildren();
    if (!photos.length) {
      const empty = document.createElement('span');
      empty.className = 'messages-gallery-empty';
      empty.textContent = 'Фотографии не найдены';
      strip.append(empty);
      return;
    }
    photos.forEach(photo => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'messages-gallery-photo';
      button.dataset.nativePhoto = photo.uri;
      button.setAttribute('aria-label', 'Отправить фотографию');
      const image = document.createElement('img');
      image.src = photo.src;
      image.alt = 'Фотография из галереи';
      image.loading = 'lazy';
      button.append(image);
      strip.append(button);
    });
  }
};
import { getUser } from '../auth/session.js';
import { avatarMarkup } from '../../shared/avatar.js?v=avatar-system-20261104-1';
import {
  getChats,
  hideChat,
  searchUsers,
  getChatHistory,
  getChatPresence,
  sendMessage,
  getSelfNotes,
  createSelfNote,
  deleteSelectedMessages,
  deleteSelectedSelfNotes,
  uploadSelfImage,
  uploadMessageImage,
  uploadMessageAudio,
  uploadMessageVideo,
  toggleMessageReaction,
  createMessagePoll,
  voteMessagePoll
} from './api.js';

window.RebunarNativeContacts = {
  onContactSelected(payload) {
    let contact;
    try { contact = JSON.parse(payload || '{}'); } catch { return; }
    const form = outletRef?.querySelector('[data-send-form], [data-note-form]');
    const input = form?.querySelector('textarea[name="text"]');
    if (!input || !contact.name) return;
    const card = 'Контакт: ' + contact.name + (contact.phone ? '\nТелефон: ' + contact.phone : '');
    input.value = input.value.trim() ? input.value.trim() + '\n\n' + card : card;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  }
};

let outletRef = null;
let activeChat = null;
let chats = [];
let notes = [];
let currentMessagesById = new Map();
let replyTarget = null;
let searchTimer = null;
let refreshTimer = null;
let screenToken = 0;
let conversationToken = 0;
let screenController = null;
let voiceRecognition = null;
let mediaRecorder = null;
let voiceChunks = [];
let voiceStream = null;
let recordingTimer = null;
let recordingStartedAt = 0;
let recordingForm = null;
let voicePreviewBlob = null;
let voicePreviewUrl = null;
const MAX_VOICE_RECORDING_SECONDS = 10 * 60;


let activeImageViewer = null;
let activeReactionPicker = null;

function closeReactionPicker() {
  activeReactionPicker?.remove();
  activeReactionPicker = null;
}

function openReactionPicker(row) {
  if (!row || activeChat?.kind === 'favorite') return;
  closeReactionPicker();
  const messageId = Number(row.dataset.messageId);
  if (!messageId) return;
  const picker = document.createElement('div');
  picker.className = 'messages-reaction-picker';
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Реакция на сообщение');
  picker.innerHTML = ['👍','❤️','😂','😮','😢','🔥'].map(emoji => '<button type="button" data-reaction-select="' + emoji + '" data-message-id="' + messageId + '">' + emoji + '</button>').join('');
  outletRef?.append(picker);
  const rect = row.getBoundingClientRect();
  const width = Math.min(330, window.innerWidth - 20);
  picker.style.width = width + 'px';
  picker.style.left = Math.max(10, Math.min(window.innerWidth - width - 10, rect.left + rect.width / 2 - width / 2)) + 'px';
  picker.style.top = Math.max(10, Math.min(window.innerHeight - 64, rect.top - 58)) + 'px';
  activeReactionPicker = picker;
}

let activeCamera = null;

async function closeCameraScreen() {
  const camera = activeCamera;
  activeCamera = null;
  if (camera) camera.cancelled = true;
  if (camera?.recorder?.state === 'recording') {
    try { camera.recorder.stop(); } catch {}
  }
  camera?.stream?.getTracks().forEach(track => track.stop());
  camera?.audioStream?.getTracks().forEach(track => track.stop());
  camera?.overlay?.remove();
}

function cameraFileInput(mode) {
  if (activeChat?.kind === 'favorite') return outletRef?.querySelector('[data-camera-image]');
  return outletRef?.querySelector(mode === 'video' ? '[data-camera-video]' : '[data-camera-image]');
}

function deliverCameraFile(file, mode) {
  if (!file) return;
  const input = cameraFileInput(mode);
  if (!input) return;
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

async function openCameraModePicker() {
  if (activeCamera) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    showStatus(outletRef?.querySelector('[data-message-list]'), 'Камера недоступна. Проверь HTTPS и разрешение на камеру.');
    return;
  }
  const overlay = document.createElement('section');
  overlay.className = 'messages-camera-screen';
  overlay.dataset.cameraScreen = '1';
  overlay.innerHTML = `
    <video class="messages-camera-preview" autoplay muted playsinline></video>
    <div class="messages-camera-top"><button type="button" data-camera-close aria-label="Закрыть">×</button><span data-camera-status>КАМЕРА</span><button type="button" data-camera-switch aria-label="Переключить камеру">↻</button></div>
    <div class="messages-camera-bottom">
      <button type="button" data-camera-mode-photo class="is-active">Фото</button>
      <button type="button" data-camera-mode-video>Видео</button>
      <button type="button" data-camera-shutter aria-label="Сделать фото"><span></span></button>
      <small data-camera-hint>Нажми, чтобы сделать фото</small>
    </div>`;
  outletRef?.append(overlay);
  const camera = { overlay, video: overlay.querySelector('video'), stream: null, audioStream: null, recorder: null, chunks: [], mode: 'photo', facing: 'environment', recording: false };
  activeCamera = camera;
  const start = async () => {
    camera.stream?.getTracks().forEach(track => track.stop());
    camera.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: camera.facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    camera.video.srcObject = camera.stream;
    await camera.video.play().catch(() => {});
  };
  try {
    await start();
  } catch (error) {
    await closeCameraScreen();
    const reason = error?.name === 'NotAllowedError' ? 'Разреши Rebunar доступ к камере в настройках браузера или приложения.' : 'Не удалось включить камеру. Проверь, не занята ли она другим приложением.';
    showStatus(outletRef?.querySelector('[data-message-list]'), reason);
    return;
  }
  const setMode = mode => {
    camera.mode = mode;
    overlay.querySelector('[data-camera-mode-photo]').classList.toggle('is-active', mode === 'photo');
    overlay.querySelector('[data-camera-mode-video]').classList.toggle('is-active', mode === 'video');
    overlay.querySelector('[data-camera-hint]').textContent = mode === 'photo' ? 'Нажми, чтобы сделать фото' : 'Нажми, чтобы начать запись';
    overlay.querySelector('[data-camera-shutter]').classList.toggle('is-recording', camera.recording);
  };
  overlay.querySelector('[data-camera-close]').addEventListener('click', closeCameraScreen);
  overlay.querySelector('[data-camera-mode-photo]').addEventListener('click', () => { if (!camera.recording) setMode('photo'); });
  overlay.querySelector('[data-camera-mode-video]').addEventListener('click', () => { if (!camera.recording) setMode('video'); });
  overlay.querySelector('[data-camera-switch]').addEventListener('click', async () => {
    if (camera.recording) return;
    camera.facing = camera.facing === 'environment' ? 'user' : 'environment';
    try { await start(); } catch { camera.facing = camera.facing === 'environment' ? 'user' : 'environment'; showStatus(outletRef?.querySelector('[data-message-list]'), 'Не удалось переключить камеру.'); }
  });
  overlay.querySelector('[data-camera-shutter]').addEventListener('click', async () => {
    const shutter = overlay.querySelector('[data-camera-shutter]');
    if (camera.mode === 'photo') {
      const canvas = document.createElement('canvas');
      canvas.width = camera.video.videoWidth || 1280;
      canvas.height = camera.video.videoHeight || 720;
      canvas.getContext('2d').drawImage(camera.video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(async blob => {
        if (!blob) { showStatus(outletRef?.querySelector('[data-message-list]'), 'Не удалось сделать снимок.'); return; }
        await closeCameraScreen();
        deliverCameraFile(new File([blob], 'rebunar-photo-' + Date.now() + '.jpg', { type: 'image/jpeg' }), 'photo');
      }, 'image/jpeg', 0.92);
      return;
    }
    if (camera.recording) {
      camera.recorder?.stop();
      return;
    }
    try {
      camera.audioStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const tracks = [...camera.stream.getVideoTracks(), ...camera.audioStream.getAudioTracks()];
      const recordingStream = new MediaStream(tracks);
      const mime = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(type => MediaRecorder.isTypeSupported?.(type));
      camera.recorder = new MediaRecorder(recordingStream, mime ? { mimeType: mime } : undefined);
      camera.chunks = [];
      camera.recorder.ondataavailable = event => { if (event.data?.size) camera.chunks.push(event.data); };
      camera.recorder.onstop = async () => {
        if (camera.cancelled) return;
        const type = camera.recorder?.mimeType || 'video/webm';
        const blob = new Blob(camera.chunks, { type });
        const extension = type.includes('mp4') ? 'mp4' : 'webm';
        await closeCameraScreen();
        deliverCameraFile(new File([blob], 'rebunar-video-' + Date.now() + '.' + extension, { type }), 'video');
      };
      camera.recorder.start(500);
      camera.recording = true;
      shutter.classList.add('is-recording');
      overlay.querySelector('[data-camera-hint]').textContent = 'Идёт запись · нажми, чтобы остановить';
      overlay.querySelector('[data-camera-status]').textContent = 'ЗАПИСЬ';
    } catch (error) {
      camera.audioStream?.getTracks().forEach(track => track.stop());
      showStatus(outletRef?.querySelector('[data-message-list]'), 'Не удалось начать запись видео. Проверь разрешение на микрофон.');
    }
  });
  setMode('photo');
}

function renderReactionChips(message) {
  const groups = Array.isArray(message.reactions) ? message.reactions : [];
  if (!groups.length) return '';
  return '<div class="messages-reaction-list">' + groups.map(group => {
    const names = (group.users || []).join(', ');
    return '<button type="button" class="messages-reaction-chip' + (group.reacted_by_me ? ' is-mine' : '') + '" data-message-reaction="' + escapeHTML(group.emoji) + '" data-message-id="' + Number(message.id) + '" title="' + escapeHTML(names) + '">' + escapeHTML(group.emoji) + ' <small>' + Number(group.count) + '</small></button>';
  }).join('') + '</div>';
}

async function toggleReaction(messageId, emoji, button) {
  if (!activeChat?.user_id || activeChat.kind === 'favorite') return;
  if (button) button.disabled = true;
  try {
    await toggleMessageReaction(messageId, emoji);
    closeReactionPicker();
    exitMessageSelection();
    renderMessages(await fetchVisibleChatHistory(activeChat.user_id), { preserveScroll: true });
  } catch (error) {
    showStatus(outletRef?.querySelector('[data-message-list]'), error.message || 'Не удалось поставить реакцию.');
    if (button) button.disabled = false;
  }
}

function closeImageViewer(fromHistory = false) {
  if (!activeImageViewer) return;
  const current = activeImageViewer;
  activeImageViewer = null;
  window.removeEventListener('keydown', current.onKeyDown);
  current.overlay.remove();

}

function openImageViewer(src, alt = 'Фотография') {
  if (!src) return;
  closeImageViewer();
  const overlay = document.createElement('div');
  overlay.className = 'messages-image-viewer';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Просмотр фотографии');
  overlay.innerHTML = `
    <button type="button" class="messages-image-viewer-close" aria-label="Закрыть просмотр">×</button>
    <div class="messages-image-viewer-stage">
      <img class="messages-image-viewer-image" alt="">
    </div>
    <div class="messages-image-viewer-controls">
      <button type="button" data-image-zoom-out aria-label="Уменьшить">−</button>
      <button type="button" data-image-zoom-reset>По размеру экрана</button>
      <button type="button" data-image-zoom-in aria-label="Увеличить">+</button>
    </div>
  `;
  const image = overlay.querySelector('img');
  image.src = src;
  image.alt = alt;
  document.body.append(overlay);

  const state = { scale: 1, x: 0, y: 0, pointers: new Map(), startDistance: 0, startScale: 1, startX: 0, startY: 0, historyPushed: false };
  const paint = () => { image.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.scale})`; };
  const clamp = value => Math.max(1, Math.min(5, value));
  const reset = () => { state.scale = 1; state.x = 0; state.y = 0; paint(); };
  const zoom = amount => { state.scale = clamp(state.scale * amount); if (state.scale === 1) { state.x = 0; state.y = 0; } paint(); };
  const distance = points => {
    const [a, b] = [...points.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const onPopState = () => closeImageViewer(true);
  const onKeyDown = event => { if (event.key === 'Escape') closeImageViewer(); };
  const current = { overlay, onPopState, onKeyDown, historyPushed: false };
  activeImageViewer = current;

  overlay.querySelector('.messages-image-viewer-close').addEventListener('click', () => closeImageViewer());
  overlay.querySelector('[data-image-zoom-in]').addEventListener('click', () => zoom(1.5));
  overlay.querySelector('[data-image-zoom-out]').addEventListener('click', () => zoom(1 / 1.5));
  overlay.querySelector('[data-image-zoom-reset]').addEventListener('click', reset);
  overlay.addEventListener('click', event => { if (event.target === overlay) closeImageViewer(); });
  const stage = overlay.querySelector('.messages-image-viewer-stage');
  stage.addEventListener('pointerdown', event => {
    event.preventDefault();
    stage.setPointerCapture?.(event.pointerId);
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (state.pointers.size === 2) {
      state.startDistance = distance(state.pointers);
      state.startScale = state.scale;
    } else {
      state.startX = event.clientX - state.x;
      state.startY = event.clientY - state.y;
    }
  });
  stage.addEventListener('pointermove', event => {
    if (!state.pointers.has(event.pointerId)) return;
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (state.pointers.size >= 2 && state.startDistance > 0) {
      state.scale = clamp(state.startScale * distance(state.pointers) / state.startDistance);
      if (state.scale === 1) { state.x = 0; state.y = 0; }
    } else if (state.scale > 1) {
      state.x = event.clientX - state.startX;
      state.y = event.clientY - state.startY;
    }
    paint();
  });
  const releasePointer = event => {
    state.pointers.delete(event.pointerId);
    if (state.pointers.size < 2) state.startDistance = 0;
    if (state.pointers.size === 1) {
      const point = [...state.pointers.values()][0];
      state.startX = point.x - state.x;
      state.startY = point.y - state.y;
    }
  };
  stage.addEventListener('pointerup', releasePointer);
  stage.addEventListener('pointercancel', releasePointer);
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1.12 : 1 / 1.12);
  }, { passive: false });

  window.addEventListener('keydown', onKeyDown);
}

window.RebunarImageViewer = {
  closeFromNativeBack() {
    if (!activeImageViewer) return false;
    closeImageViewer();
    return true;
  }
};

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

function updateComposerAction(form) {
  if (!form) return;
  const input = form.querySelector('textarea[name="text"]');
  const mic = form.querySelector('[data-voice-input]');
  const send = form.querySelector('button[type="submit"]');
  if (!input || !mic || !send) return;
  const hasText = Boolean(input.value.trim());
  mic.hidden = hasText || Boolean(voicePreviewBlob);
  send.hidden = !hasText;
}

function stopVoiceInput() {
  if (!voiceRecognition) return;
  const current = voiceRecognition;
  voiceRecognition = null;
  try { current.stop(); } catch {}
  outletRef?.querySelector('[data-note-form] [data-voice-input]')?.classList.remove('is-listening');
}
function toggleFavoriteVoiceInput(button) {
  if (voiceRecognition) {
    stopVoiceInput();
    return;
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    showStatus(outletRef?.querySelector('[data-message-list]'), 'Голосовой ввод не поддерживается этим браузером.');
    return;
  }
  const form = button.closest('[data-note-form]');
  const input = form?.querySelector('textarea[name="text"]');
  if (!input) return;
  const recognition = new Recognition();
  recognition.lang = 'ru-RU';
  recognition.interimResults = false;
  recognition.continuous = false;
  voiceRecognition = recognition;
  button.classList.add('is-listening');
  recognition.onresult = event => {
    const transcript = Array.from(event.results || []).slice(event.resultIndex || 0)
      .map(result => result[0]?.transcript || '').join(' ').trim();
    if (transcript) {
      input.value = input.value.trim() ? input.value.trim() + ' ' + transcript : transcript;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    }
  };
  recognition.onerror = () => showStatus(outletRef?.querySelector('[data-message-list]'), 'Не удалось распознать речь. Проверь разрешение на микрофон.');
  recognition.onend = () => {
    if (voiceRecognition === recognition) voiceRecognition = null;
    button.classList.remove('is-listening');
  };
  try { recognition.start(); }
  catch {
    voiceRecognition = null;
    button.classList.remove('is-listening');
    showStatus(outletRef?.querySelector('[data-message-list]'), 'Не удалось включить голосовой ввод.');
  }
}
function formatVoiceTime(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

async function startVoiceRecording(form) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    showStatus(outletRef?.querySelector('[data-message-list]'), 'Запись голоса не поддерживается браузером. Нужен HTTPS и разрешение на микрофон.');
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
      if (elapsed >= MAX_VOICE_RECORDING_SECONDS) finishVoiceRecording();
    }, 250);
    return true;
  } catch (error) {
    stopVoiceRecording();
    showStatus(
      outletRef?.querySelector('[data-message-list]'),
      error.name === 'NotAllowedError'
        ? 'Разреши доступ к микрофону в браузере или приложении.'
        : 'Не удалось включить микрофон.'
    );
    return false;
  }
}

function clearVoicePreview(form = recordingForm || outletRef?.querySelector('[data-send-form]')) {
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

function stopVoiceRecording() {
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
  const form = recordingForm || outletRef?.querySelector('[data-send-form]');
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
  clearVoicePreview(form);
}

async function finishVoiceRecording() {
  const recorder = mediaRecorder;
  if (!recorder || recorder.state !== 'recording') return;
  const form = recordingForm || outletRef?.querySelector('[data-send-form]');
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
    showStatus(outletRef?.querySelector('[data-message-list]'), 'Не удалось сохранить аудиозапись. Попробуй ещё раз.');
    clearVoicePreview(form);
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

async function sendVoicePreview(button) {
  if (!voicePreviewBlob || !activeChat?.user_id || activeChat.kind === 'favorite') return;
  const receiverId = Number(activeChat.user_id);
  const blob = voicePreviewBlob;
  const mime = blob.type || 'audio/webm';
  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';
  button.disabled = true;
  try {
    await uploadMessageAudio(receiverId, new File([blob], 'voice.' + ext, { type: mime }));
    clearVoicePreview();
    renderMessages(await fetchVisibleChatHistory(receiverId));
    await loadChats();
  } catch (error) {
    showStatus(outletRef?.querySelector('[data-message-list]'), error.message);
    button.disabled = false;
  }
}
function showStatus(container, message) {
  if (container) {
    container.innerHTML = `<div class="messages-status">${escapeHTML(message)}</div>`;
  }
}

function renderTextWithLinks(value) {
  return escapeHTML(value).replace(/(https?:\/\/[^\s<]+)/g, url =>
    `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`
  );
}

async function shareCurrentLocation(button) {
  const target = activeChat ? { ...activeChat } : null;
  const list = outletRef?.querySelector('[data-message-list]');
  if (!target || (!target.user_id && target.kind !== 'favorite')) return;
  if (!navigator.geolocation?.getCurrentPosition) {
    showStatus(list, 'Геолокация недоступна. Проверь разрешения браузера или приложения.');
    return;
  }
  button.disabled = true;
  try {
    const position = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
    });
    const latitude = Number(position.coords.latitude.toFixed(6));
    const longitude = Number(position.coords.longitude.toFixed(6));
    const mapUrl = 'https://www.google.com/maps/search/?api=1&query=' + latitude + '%2C' + longitude;
    const accuracy = Math.max(1, Math.round(position.coords.accuracy || 0));
    const message = '📍 Моё местоположение\n' + mapUrl + '\nТочность: примерно ' + accuracy + ' м';
    if (target.kind === 'favorite') {
      await createSelfNote(message);
      notes = await getSelfNotes();
      if (activeChat?.kind === 'favorite') renderFavoriteNotes();
      renderChatList(outletRef?.querySelector('[data-chat-search]')?.value || '');
    } else {
      await sendMessage(target.user_id, message);
      if (activeChat?.user_id === target.user_id) renderMessages(await fetchVisibleChatHistory(target.user_id));
      await loadChats();
    }
  } catch (error) {
    const messages = {
      1: 'Доступ к местоположению запрещён. Разреши геолокацию в настройках браузера или приложения.',
      2: 'Не удалось определить местоположение. Проверь GPS и подключение к интернету.',
      3: 'Определение местоположения заняло слишком много времени. Попробуй ещё раз.'
    };
    showStatus(outletRef?.querySelector('[data-message-list]'), messages[error?.code] || 'Не удалось отправить местоположение.');
  } finally {
    button.disabled = false;
  }
}

function getChatName(chat) {
  return chat.display_name || chat.username || 'Пользователь';
}

function renderChatList(filter = '') {
  const list = outletRef?.querySelector('[data-chat-list]');
  if (!list) return;

  const query = filter.trim().toLowerCase();
  const filtered = chats.filter(chat =>
    `${chat.display_name || ''} ${chat.username || ''}`.toLowerCase().includes(query)
  );

  const favoritePreview = notes.length
    ? notes[0].text
    : 'Личные заметки и сохранённые записи';

  const favorite = `
    <button class="messages-room-item messages-favorite-item ${activeChat?.kind === 'favorite' ? 'is-active' : ''}"
      data-open-favorite>
      <span class="messages-favorite-avatar">
        <span class="messages-favorite-symbol">★</span>
      </span>
      <span class="chat-preview-block">
        <span class="chat-row-top">
          <span class="messages-room-name">Избранное</span>
          <time class="chat-time">Личное</time>
        </span>
        <span class="messages-room-preview">${escapeHTML(favoritePreview)}</span>
      </span>
    </button>
  `;

  const rows = filtered.map(chat => {
    const name = getChatName(chat);
    const avatar = avatarMarkup(chat, { size: 'chat' });

    return `
      <div class="messages-chat-row">
        <button type="button" class="messages-chat-delete" data-delete-chat="${Number(chat.user_id)}"
          aria-label="Удалить переписку" title="Удалить переписку">🗑</button>
        <button type="button" class="messages-room-item ${activeChat?.user_id === chat.user_id ? 'is-active' : ''}"
          data-open-chat="${Number(chat.user_id)}">
          ${avatar}
          <span class="chat-preview-block">
            <span class="chat-row-top">
              <span class="messages-room-name">${escapeHTML(name)}</span>
              <time class="chat-time">${escapeHTML(chat.created_at || '')}</time>
            </span>
            <span class="messages-room-preview">${escapeHTML(chat.last_message || 'Начните переписку')}</span>
          </span>
        </button>
      </div>
    `;
  }).join('');

  list.innerHTML = favorite + (rows || (
    query ? '<div class="messages-status">Ничего не найдено</div>' :
    '<div class="messages-status">Пока нет переписок</div>'
  ));
}


function closePollCreator() {
  outletRef?.querySelector('[data-poll-creator]')?.remove();
}

function openPollCreator() {
  if (!activeChat?.user_id || activeChat.kind === 'favorite') return;
  closePollCreator();
  const overlay = document.createElement('div');
  overlay.className = 'messages-poll-creator';
  overlay.dataset.pollCreator = '1';
  overlay.innerHTML = `
    <form class="messages-poll-form" data-poll-form>
      <header class="messages-poll-header">
        <button type="button" data-poll-close aria-label="Закрыть">×</button>
        <span>Новый опрос</span>
      </header>
      <div class="messages-poll-editor-body">
        <label class="messages-poll-label" for="messages-poll-question">Вопрос</label>
        <textarea id="messages-poll-question" name="question" maxlength="300" placeholder="Задать вопрос" required></textarea>
        <label class="messages-poll-label messages-poll-options-label">Варианты</label>
        <div class="messages-poll-options" data-poll-options>
          <div class="messages-poll-option-row"><input name="option" maxlength="120" placeholder="Вариант 1"><button type="button" data-remove-poll-option aria-label="Удалить вариант">×</button></div>
          <div class="messages-poll-option-row"><input name="option" maxlength="120" placeholder="Вариант 2"><button type="button" data-remove-poll-option aria-label="Удалить вариант">×</button></div>
        </div>
      </div>
      <footer class="messages-poll-footer">
        <label class="messages-poll-multiple">
          <span>Разрешить несколько голосов</span>
          <input type="checkbox" name="multiple_answers" checked>
          <i aria-hidden="true"></i>
        </label>
        <button type="submit" class="messages-poll-submit">Отправить</button>
      </footer>
    </form>
  `;
  outletRef?.querySelector('[data-conversation]')?.append(overlay);
  overlay.querySelector('[name="question"]')?.focus();
}

function pollMarkup(poll) {
  if (!poll) return '';
  const total = Number(poll.total_votes || 0);
  const multiple = Boolean(poll.multiple_answers);
  const options = (poll.options || []).map(option => {
    const count = Number(option.votes || 0);
    const percent = total ? Math.round(count * 100 / total) : 0;
    const selected = poll.my_votes?.includes(option.id);
    return `
      <label class="messages-poll-answer ${selected ? 'is-selected' : ''}">
        <input type="${multiple ? 'checkbox' : 'radio'}" name="poll-${Number(poll.id)}" value="${Number(option.id)}" data-poll-option ${selected ? 'checked' : ''}>
        <span class="messages-poll-check" aria-hidden="true"></span>
        <span class="messages-poll-answer-content">
          <span class="messages-poll-answer-text">${escapeHTML(option.text)}</span>
          <span class="messages-poll-result-bar"><i style="width:${percent}%"></i></span>
        </span>
        <span class="messages-poll-count">${count}</span>
      </label>
    `;
  }).join('');
  return `
    <section class="messages-poll-card" data-poll-card="${Number(poll.id)}">
      <div class="messages-poll-card-title"><strong>${escapeHTML(poll.question)}</strong></div>
      <div class="messages-poll-card-subtitle">Опрос • ${multiple ? 'Выберите один или несколько вариантов' : 'Выберите один вариант'}</div>
      <div class="messages-poll-card-options">${options}</div>
    </section>
  `;
}

let messageHoldTimer = null;
let messageHoldState = null;
let messageSelectionActive = false;
let suppressMessageClickFor = null;
function selectedMessageRows() {
  return Array.from(outletRef?.querySelectorAll('.message-row.is-message-selected, .messages-favorite-row.is-message-selected') || []);
}
function renderSelectionBottomActions() {
  const bottom = outletRef?.querySelector('[data-message-selection-bottom]');
  if (!bottom) return;
  bottom.classList.remove('is-delete-confirmation');
  bottom.innerHTML = '<button type="button" class="messages-selection-action is-reply" data-selection-reply><span>Ответить</span></button><button type="button" class="messages-selection-action is-forward" data-selection-forward><span>Переслать</span></button>';
}
function showMessageDeleteConfirmation() {
  const bottom = outletRef?.querySelector('[data-message-selection-bottom]');
  if (!bottom || !selectedMessageRows().length) return;
  bottom.classList.add('is-delete-confirmation');
  if (activeChat?.kind === 'favorite') {
    bottom.innerHTML = '<button type="button" class="messages-selection-action is-danger" data-selection-confirm-delete><span>Подтвердить</span></button><button type="button" class="messages-selection-action is-secondary" data-selection-cancel-delete><span>Отмена</span></button>';
    return;
  }
  const onlyOwnMessages = selectedMessageRows().every(row => row.classList.contains('is-own'));
  bottom.innerHTML = '<button type="button" class="messages-selection-action is-danger" data-selection-delete-me><span>Удалить у меня</span></button><button type="button" class="messages-selection-action is-danger" data-selection-delete-everyone ' + (onlyOwnMessages ? '' : 'disabled') + '><span>Удалить у всех</span></button>';
}
function updateMessageSelectionToolbar() {
  const conversation = outletRef?.querySelector('[data-conversation]');
  const top = conversation?.querySelector('[data-message-selection-top]');
  const bottom = conversation?.querySelector('[data-message-selection-bottom]');
  const count = selectedMessageRows().length;
  if (!top || !bottom) return;
  top.querySelector('[data-selection-count]').textContent = String(count);
  top.querySelector('[data-selection-copy]').disabled = !count;
  top.querySelector('[data-selection-delete]').disabled = !count;
  const reply = bottom.querySelector('[data-selection-reply]');
  if (reply) reply.disabled = count !== 1 || activeChat?.kind === 'favorite';
}
function exitMessageSelection() {
  messageSelectionActive = false;
  const conversation = outletRef?.querySelector('[data-conversation]');
  conversation?.classList.remove('is-message-selection-mode');
  conversation?.querySelector('[data-message-selection-top]')?.remove();
  conversation?.querySelector('[data-message-selection-bottom]')?.remove();
  outletRef?.querySelectorAll('.message-row.is-message-selected, .messages-favorite-row.is-message-selected')?.forEach(row => row.classList.remove('is-message-selected'));
}
function enterMessageSelection(row) {
  if (!row || !outletRef) return;
  const conversation = outletRef.querySelector('[data-conversation]');
  if (!conversation) return;
  if (!messageSelectionActive) {
    messageSelectionActive = true;
    conversation.classList.add('is-message-selection-mode');
    const top = document.createElement('div');
    top.className = 'messages-selection-topbar';
    top.dataset.messageSelectionTop = '1';
    top.innerHTML = '<button type="button" class="messages-selection-close" data-selection-close aria-label="Закрыть выбор">×</button><strong data-selection-count>0</strong><span class="messages-selection-spacer"></span><button type="button" class="messages-selection-icon" data-selection-copy aria-label="Копировать выбранное" title="Копировать"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"></path></svg></button><button type="button" class="messages-selection-icon is-danger" data-selection-delete aria-label="Удалить выбранное" title="Удалить"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"></path></svg></button>';
    const bottom = document.createElement('div');
    bottom.className = 'messages-selection-bottombar';
    bottom.dataset.messageSelectionBottom = '1';
    conversation.append(top, bottom);
    renderSelectionBottomActions();
  }
  row.classList.add('is-message-selected');
  updateMessageSelectionToolbar();
}
function toggleMessageSelection(row) {
  if (!row || !messageSelectionActive) return;
  row.classList.toggle('is-message-selected');
  if (!selectedMessageRows().length) { exitMessageSelection(); return; }
  updateMessageSelectionToolbar();
}
function renderReplyQuote(reply) {
  if (!reply?.id) return '';
  const preview = reply.image_url
    ? '<span class="message-reply-quote-media"><img src="' + escapeHTML(reply.image_url) + '" alt=""></span>'
    : '<span class="message-reply-quote-text">' + escapeHTML(reply.text || 'Сообщение') + '</span>';
  return '<button type="button" class="message-reply-quote" data-reply-jump="' + Number(reply.id) + '">' +
    '<span class="message-reply-quote-line"></span><span class="message-reply-quote-content">' +
    '<strong>' + escapeHTML(reply.display_name || 'Пользователь') + '</strong>' + preview +
    '</span></button>';
}

function renderComposerReplyPreview() {
  const form = outletRef?.querySelector('[data-send-form]');
  if (!form) return;
  form.querySelector('[data-compose-reply]')?.remove();
  if (!replyTarget) return;
  const preview = document.createElement('div');
  preview.className = 'messages-compose-reply';
  preview.dataset.composeReply = '1';
  const content = replyTarget.image_url
    ? '<span class="messages-compose-reply-media"><img src="' + escapeHTML(replyTarget.image_url) + '" alt=""><span>Фотография</span></span>'
    : '<span class="messages-compose-reply-text">' + escapeHTML(replyTarget.text || 'Сообщение').slice(0, 180) + '</span>';
  preview.innerHTML = '<span class="messages-compose-reply-line"></span><span class="messages-compose-reply-content"><strong>' +
    escapeHTML(replyTarget.display_name || 'Пользователь') + '</strong>' + content +
    '</span><button type="button" data-cancel-reply aria-label="Отменить ответ">×</button>';
  form.insertBefore(preview, form.querySelector('.messages-compose-field'));
}

function setReplyTarget(message) {
  if (!message?.id) return;
  replyTarget = { id: Number(message.id), text: message.text || '', image_url: message.image_url || null, display_name: message.display_name || message.username || 'Пользователь' };
  renderComposerReplyPreview();
  outletRef?.querySelector('[data-send-form] textarea[name="text"]')?.focus();
}

function clearReplyTarget() {
  replyTarget = null;
  outletRef?.querySelector('[data-compose-reply]')?.remove();
}

function jumpToMessage(messageId) {
  const row = outletRef?.querySelector('.message-row[data-message-id="' + Number(messageId) + '"]');
  if (!row) { showStatus(outletRef?.querySelector('[data-message-list]'), 'Исходное сообщение больше не отображается.'); return; }
  row.scrollIntoView({ behavior: 'smooth', block: 'center' });
  row.classList.remove('is-reply-highlight');
  requestAnimationFrame(() => row.classList.add('is-reply-highlight'));
  setTimeout(() => row.classList.remove('is-reply-highlight'), 1800);
}

async function fetchVisibleChatHistory(userId) {
  const targetCount = Math.max(50, currentMessagesById.size);
  let page = await getChatHistory(userId, { limit: Math.min(100, targetCount) });
  let messages = [...page];

  while (page.hasMore && messages.length < targetCount && messages.length) {
    page = await getChatHistory(userId, {
      beforeId: messages[0].id,
      limit: Math.min(100, targetCount - messages.length)
    });
    if (!page.length) break;
    messages = [...page, ...messages];
  }

  messages.hasMore = Boolean(page.hasMore);
  return messages;
}

async function loadOlderMessages(button) {
  const chatId = Number(activeChat?.user_id);
  const viewToken = conversationToken;
  const list = outletRef?.querySelector('[data-message-list]');
  const current = Array.from(currentMessagesById.values());
  const beforeId = Number(current[0]?.id || 0);
  if (!chatId || !beforeId || !list || button.disabled) return;

  button.disabled = true;
  button.textContent = 'Загрузка…';
  try {
    const older = await getChatHistory(chatId, { beforeId, limit: 50 });
    if (viewToken !== conversationToken || Number(activeChat?.user_id) !== chatId) return;

    const combined = [...older, ...current];
    combined.hasMore = Boolean(older.hasMore);
    renderMessages(combined, { preserveHeight: true });
  } catch (error) {
    if (viewToken === conversationToken && Number(activeChat?.user_id) === chatId) {
      button.disabled = false;
      button.textContent = 'Повторить загрузку предыдущих сообщений';
      button.title = error.message || 'Не удалось загрузить предыдущие сообщения.';
    }
  }
}

function renderMessages(messages, { preserveScroll = false, preservePosition = false, preserveHeight = false } = {}) {
  closeReactionPicker();
  const list = outletRef?.querySelector('[data-message-list]');
  if (!list) return;

  currentMessagesById = new Map((messages || []).map(message => [Number(message.id), message]));
  const previousScrollTop = list.scrollTop;
  const previousScrollHeight = list.scrollHeight;
  const wasNearBottom = list.scrollHeight - list.clientHeight - list.scrollTop < 100;
  const myId = Number(getUser()?.id);

  const olderButton = messages.hasMore
    ? '<button type="button" class="messages-load-older" data-load-older>Загрузить предыдущие сообщения</button>'
    : '';
  list.innerHTML = messages.length ? olderButton + messages.map(message => {
    const isOwn = Number(message.sender_id) === myId;
    // Для своих сообщений используем актуальную сессию: серверная история
    // может содержать старый снимок профиля, если аватар/рамка менялись позже.
    const currentUser = isOwn ? getUser() : null;
    const profile = currentUser || message;
    const avatar = avatarMarkup(profile, { size: 'message' });

    return `
      <div class="message-row ${isOwn ? 'is-own' : 'is-incoming'}" data-message-pressable data-message-id="${Number(message.id)}">
        ${avatar}
        <div class="message-content">
          <div class="messages-bubble">
            ${renderReplyQuote(message.reply_to)}
            ${message.image_url ? `<a class="message-image-link" href="${escapeHTML(message.image_url)}" target="_blank" rel="noopener"><img class="message-image" src="${escapeHTML(message.image_url)}" alt="Фотография" loading="lazy"></a>` : ''}
            ${message.audio_url ? `<audio class="message-audio" controls preload="metadata" src="${escapeHTML(message.audio_url)}"></audio>` : ''}
            ${message.video_url ? `<video class="message-video" controls playsinline preload="metadata" src="${escapeHTML(message.video_url)}"></video>` : ''}
            ${message.poll ? pollMarkup(message.poll) : ''}
            ${message.text && message.text !== '[Фото]' && message.text !== '[Видео]' ? `<div class="message-text">${renderTextWithLinks(message.text)}</div>` : ''}
            ${renderReactionChips(message)}
          </div>
          <time class="message-time">${escapeHTML(message.created_at || '')}</time>
        </div>
      </div>
    `;
  }).join('') : '<div class="messages-status">Пока нет сообщений. Напиши первым!</div>';

  list.querySelector('[data-load-older]')?.addEventListener('click', event => {
    loadOlderMessages(event.currentTarget);
  });

  if (preserveHeight) {
    list.scrollTop = previousScrollTop + (list.scrollHeight - previousScrollHeight);
  } else if (preservePosition) {
    // Голосование обновляет карточку опроса, но не должно менять место чтения.
    list.scrollTop = previousScrollTop;
  } else if (preserveScroll && !wasNearBottom) {
    // Фоновое обновление истории не должно вырывать пользователя из ручной прокрутки.
    list.scrollTop = previousScrollTop;
  } else {
    list.scrollTop = list.scrollHeight;
  }
}

function renderFavoriteNotes({ preserveScroll = false } = {}) {
  const list = outletRef?.querySelector('[data-message-list]');
  if (!list) return;
  const previousScrollTop = list.scrollTop;
  const wasNearBottom = list.scrollHeight - list.clientHeight - list.scrollTop < 80;

  list.innerHTML = notes.length ? notes.map(note => `
    <div class="messages-favorite-row" data-note-pressable data-message-id="${Number(note.id)}">
      <article class="messages-favorite-note">
        ${note.image_url ? `<img class="messages-favorite-image" src="${escapeHTML(note.image_url)}" alt="Сохранённое фото" loading="lazy">` : ''}
        ${note.text && note.text !== '[Фото]' ? `<p>${renderTextWithLinks(note.text)}</p>` : ''}
        <div class="messages-favorite-note-footer">
          <time>${escapeHTML(note.created_at || '')}</time>
        </div>
      </article>
    </div>
  `).join('') : '<div class="messages-status">Здесь будут твои личные заметки и фото</div>';

  if (preserveScroll) {
    // При удалении или фоновом обновлении сохраняем позицию,
    // даже если пользователь находится рядом с концом списка.
    list.scrollTop = previousScrollTop;
  } else {
    list.scrollTop = list.scrollHeight;
  }
}

async function loadChats(expectedScreenToken = screenToken) {
  const nextChats = await getChats();
  if (expectedScreenToken !== screenToken) return;
  chats = nextChats;
  renderChatList(outletRef?.querySelector('[data-chat-search]')?.value || '');
}

async function refreshChatPresence(userId) {
  const status = outletRef?.querySelector('[data-chat-presence]');
  if (!status || !userId) return;

  try {
    const profile = await getChatPresence(userId);
    if (Number(activeChat?.user_id) !== Number(userId)) return;

    const currentStatus = outletRef?.querySelector('[data-chat-presence]');
    if (!currentStatus) return;

    const online = Boolean(profile.online);
    currentStatus.textContent = online ? 'В сети' : 'Не в сети';
    currentStatus.classList.toggle('is-online', online);
    currentStatus.classList.toggle('is-offline', !online);
  } catch {
    // Не подменяем неизвестный статус на «Не в сети» при временной ошибке сети.
  }
}

async function openChat(user) {
  const viewToken = ++conversationToken;
  const targetUserId = Number(user.user_id);
  clearReplyTarget();
  currentMessagesById = new Map();
  exitMessageSelection();
  stopVoiceInput();
  stopVoiceRecording(false);
  activeChat = user;
  renderChatList(outletRef?.querySelector('[data-chat-search]')?.value || '');

  const conversation = outletRef?.querySelector('[data-conversation]');
  if (!conversation) return;

  conversation.innerHTML = `
    <header class="messages-chat-header">
      <button type="button" class="screen-back messages-back" data-back aria-label="Назад" title="Назад"><span aria-hidden="true">⤺</span></button>
      ${avatarMarkup(user, { size: 'chat', className: 'messages-header-avatar' })}
      <div class="messages-chat-identity">
        <strong>${escapeHTML(getChatName(user))}</strong>
        <span class="messages-chat-presence" data-chat-presence>Проверяем статус…</span>
      </div>
    </header>
    <div class="messages-message-list" data-message-list></div>
    <form class="messages-compose messages-compose-signal" data-send-form>
      <input type="file" accept="image/jpeg,image/png,image/webp" data-message-image multiple hidden>
      <input type="file" accept="image/*" capture="environment" data-camera-image hidden>
      <input type="file" accept="video/*" capture="environment" data-camera-video hidden>
      <input type="file" data-message-file hidden>
      <div class="messages-compose-field">
        <span class="messages-recording-label" data-recording-label hidden>Идёт запись…</span>
        <button type="button" class="messages-compose-toggle" data-compose-toggle aria-label="Вложения" title="Вложения">＋</button>
        <textarea name="text" maxlength="5000" rows="1" placeholder="Сообщение..." autocomplete="off" enterkeyhint="enter" aria-label="Текст сообщения"></textarea>
        <button type="button" class="messages-mic-button" data-voice-input aria-label="Записать голосовое сообщение" title="Записать голосовое сообщение">🎙</button>
        <button type="submit" aria-label="Отправить сообщение" title="Отправить сообщение" hidden>➤</button>
      </div>
      <div class="messages-voice-preview" data-voice-preview hidden></div>
      <div class="messages-gallery-strip" data-compose-gallery aria-label="Последние фотографии"></div>
      <nav class="messages-attachment-actions" data-attachment-actions aria-label="Вложения">
        <button type="button" data-open-camera><span>▣</span><small>Камера</small></button>
        <button type="button" data-attach-message-image><span>▧</span><small>Галерея</small></button>
        <button type="button" data-open-file><span>▤</span><small>Файл</small></button>
        <button type="button" data-attachment-coming="Опрос"><span>☷</span><small>Опрос</small></button>
        <button type="button" data-attachment-coming="Контакт"><span>♙</span><small>Контакт</small></button>
        <button type="button" data-share-location><span>⌖</span><small>Место</small></button>
      </nav>
    </form>
  `;

  outletRef.querySelector('.messages-layout')?.classList.add('is-chat-open');
  refreshChatPresence(user.user_id);

  try {
    const history = await fetchVisibleChatHistory(targetUserId);
    if (viewToken !== conversationToken || Number(activeChat?.user_id) !== targetUserId) return;
    renderMessages(history);
  } catch (error) {
    if (viewToken === conversationToken && Number(activeChat?.user_id) === targetUserId) {
      showStatus(conversation.querySelector('[data-message-list]'), error.message);
    }
  }
}

async function openFavorite() {
  const viewToken = ++conversationToken;
  clearReplyTarget();
  currentMessagesById = new Map();
  exitMessageSelection();
  stopVoiceInput();
  stopVoiceRecording(false);
  activeChat = { kind: 'favorite' };
  renderChatList(outletRef?.querySelector('[data-chat-search]')?.value || '');

  const conversation = outletRef?.querySelector('[data-conversation]');
  if (!conversation) return;

  conversation.innerHTML = `
    <header class="messages-chat-header">
      <button type="button" class="screen-back messages-back" data-back aria-label="Назад" title="Назад"><span aria-hidden="true">⤺</span></button>
      <span class="messages-favorite-avatar messages-favorite-avatar-small">
        <span class="messages-favorite-symbol">★</span>
      </span>
      <div class="messages-chat-identity">
        <strong>Избранное</strong>
        <span>Личные заметки</span>
      </div>
    </header>
    <div class="messages-message-list messages-favorite-list" data-message-list></div>
    <form class="messages-compose messages-compose-signal messages-favorite-compose" data-note-form>
      <input type="file" accept="image/jpeg,image/png,image/webp" data-favorite-image multiple hidden>
      <input type="file" accept="image/*" capture="environment" data-camera-image hidden>
      <input type="file" data-favorite-file hidden>
      <div class="messages-compose-field">
        <span class="messages-recording-label" data-recording-label hidden>Идёт запись…</span>
        <button type="button" class="messages-compose-toggle" data-compose-toggle aria-label="Вложения" title="Вложения">＋</button>
        <textarea name="text" maxlength="5000" rows="1" placeholder="Записать заметку..." autocomplete="off" enterkeyhint="enter" aria-label="Текст заметки"></textarea>
        <button type="button" class="messages-mic-button" data-voice-input aria-label="Голосовой ввод" title="Голосовой ввод">🎙</button>
        <button type="submit" aria-label="Сохранить заметку" title="Сохранить заметку" hidden>➤</button>
      </div>
      <div class="messages-gallery-strip" data-compose-gallery aria-label="Последние фотографии"></div>
      <nav class="messages-attachment-actions" data-attachment-actions aria-label="Вложения">
        <button type="button" data-open-camera><span>▣</span><small>Камера</small></button>
        <button type="button" data-attach-message-image><span>▧</span><small>Галерея</small></button>
        <button type="button" data-open-file><span>▤</span><small>Файл</small></button>
        <button type="button" data-attachment-coming="Опрос"><span>☷</span><small>Опрос</small></button>
        <button type="button" data-attachment-coming="Контакт"><span>♙</span><small>Контакт</small></button>
        <button type="button" data-share-location><span>⌖</span><small>Место</small></button>
      </nav>
    </form>
  `;

  outletRef.querySelector('.messages-layout')?.classList.add('is-chat-open');

  // Не даём браузеру запускать pull-to-refresh при движении вниз
  // на верхней границе Избранного. Сам список продолжает прокручиваться вверх.
  const favoriteList = conversation.querySelector('.messages-favorite-list');
  let favoriteTouchY = 0;

  favoriteList?.addEventListener('touchstart', event => {
    favoriteTouchY = event.touches[0]?.clientY ?? 0;
  }, { passive: true, signal: screenController?.signal });

  favoriteList?.addEventListener('touchmove', event => {
    const currentY = event.touches[0]?.clientY ?? favoriteTouchY;
    const movingDown = currentY > favoriteTouchY;
    if (movingDown && favoriteList.scrollTop <= 1) {
      event.preventDefault();
    }
    favoriteTouchY = currentY;
  }, { passive: false, signal: screenController?.signal });

  try {
    const nextNotes = await getSelfNotes();
    if (viewToken !== conversationToken || activeChat?.kind !== 'favorite') return;
    notes = nextNotes;
    renderFavoriteNotes();
  } catch (error) {
    if (viewToken === conversationToken && activeChat?.kind === 'favorite') {
      showStatus(conversation.querySelector('[data-message-list]'), error.message);
    }
  }
}

function renderShell() {
  outletRef.innerHTML = `
    <section class="screen messages-screen">
      <div class="messages-layout">
        <aside class="messages-sidebar">
          <div class="messages-search">
            <span class="messages-search-icon">⌕</span>
            <input data-chat-search type="search" placeholder="Поиск чатов">
          </div>
          <div class="messages-search-results" data-search-results></div>
          <div class="messages-chat-list" data-chat-list></div>
        </aside>

        <section class="messages-conversation" data-conversation>
          <div class="messages-placeholder">
            <span class="messages-placeholder-icon">◉</span>
            <h2>Твои чаты</h2>
            <p>Выбери переписку, чтобы продолжить общение.</p>
          </div>
        </section>
      </div>
    </section>
  `;
}

export function renderMessagesScreen(outlet, params = {}) {
  stopVoiceInput();
  outletRef = outlet;
  messageSelectionActive = false;
  activeChat = null;
  chats = [];
  notes = [];
  const token = ++screenToken;

  clearInterval(refreshTimer);
  clearTimeout(searchTimer);
  screenController?.abort();
  screenController = new AbortController();
  screenController.signal.addEventListener('abort', () => closeImageViewer(), { once: true });
  const listenerOptions = { signal: screenController.signal };

  renderShell();

  const search = outlet.querySelector('[data-chat-search]');

  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    const query = search.value.trim();
    renderChatList(query);

    if (!query) {
      outlet.querySelector('[data-search-results]').innerHTML = '';
      return;
    }

    searchTimer = setTimeout(async () => {
      try {
        const users = await searchUsers(query);
        if (token !== screenToken) return;

        const results = outlet.querySelector('[data-search-results]');
        if (!results) return;

        results.innerHTML = users.map(user => `
          <button class="messages-search-result" data-search-user="${Number(user.id)}"
            data-search-name="${escapeHTML(user.display_name || user.username || 'Пользователь')}"
            data-search-username="${escapeHTML(user.username || '')}"
            data-search-avatar="${escapeHTML(user.avatar || '')}"
            data-search-frame="${escapeHTML(user.equipped_frame || 'none')}">
            ${avatarMarkup(user, { size: 'search' })}
            <span>
              <strong>${escapeHTML(user.display_name || user.username || 'Пользователь')}</strong>
              <small>@${escapeHTML(user.username || '')}</small>
            </span>
          </button>
        `).join('');
      } catch (error) {
        showStatus(outlet.querySelector('[data-search-results]'), error.message);
      }
    }, 300);
  }, listenerOptions);

  let swipeStart = null;
  const chatList = outlet.querySelector('[data-chat-list]');
  chatList.addEventListener('touchstart', event => {
    const row = event.target.closest('.messages-chat-row');
    if (!row || !event.touches.length) return;
    const touch = event.touches[0];
    swipeStart = { row, x: touch.clientX, y: touch.clientY };
  }, { passive: true, signal: screenController.signal });

  chatList.addEventListener('touchend', event => {
    if (!swipeStart || !event.changedTouches.length) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - swipeStart.x;
    const dy = touch.clientY - swipeStart.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) {
        chatList.querySelectorAll('.messages-chat-row.is-swiped').forEach(row => row.classList.remove('is-swiped'));
        swipeStart.row.classList.add('is-swiped');
      } else {
        swipeStart.row.classList.remove('is-swiped');
      }
    }
    swipeStart = null;
  }, { passive: true, signal: screenController.signal });

  const cancelMessageHold = () => {
    clearTimeout(messageHoldTimer);
    messageHoldTimer = null;
    messageHoldState = null;
  };
  outlet.addEventListener('pointerdown', event => {
    const row = event.target.closest('[data-message-pressable], [data-note-pressable]');
    if (!row || event.target.closest('button,audio,input') || !event.isPrimary || event.button !== 0) return;
    if (messageSelectionActive) return;
    cancelMessageHold();
    const state = { row, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, opened: false };
    messageHoldState = state;
    messageHoldTimer = setTimeout(() => {
      if (messageHoldState !== state || !row.isConnected) return;
      state.opened = true;
      suppressMessageClickFor = row;
      enterMessageSelection(row);
      if (activeChat?.kind !== 'favorite') openReactionPicker(row);
    }, 520);
  }, listenerOptions);
  outlet.addEventListener('pointermove', event => {
    const state = messageHoldState;
    if (!state || state.pointerId !== event.pointerId || state.opened) return;
    if (Math.hypot(event.clientX - state.startX, event.clientY - state.startY) > 10) cancelMessageHold();
  }, listenerOptions);
  outlet.addEventListener('pointerup', cancelMessageHold, listenerOptions);
  outlet.addEventListener('pointercancel', cancelMessageHold, listenerOptions);
  outlet.addEventListener('contextmenu', event => {
    if (!event.target.closest('[data-message-pressable], [data-note-pressable]')) return;
    event.preventDefault();
  }, listenerOptions);
  outlet.addEventListener('click', async event => {
    const reactionButton = event.target.closest('[data-reaction-select], [data-message-reaction]');
    if (reactionButton) {
      event.preventDefault();
      event.stopPropagation();
      await toggleReaction(Number(reactionButton.dataset.messageId), reactionButton.dataset.reactionSelect || reactionButton.dataset.messageReaction, reactionButton);
      return;
    }
    if (event.target.closest('[data-camera-screen]') && !event.target.closest('[data-camera-close], [data-camera-switch], [data-camera-shutter], [data-camera-mode-photo], [data-camera-mode-video]')) return;
    if (activeReactionPicker && !event.target.closest('.messages-reaction-picker') && !event.target.closest('[data-message-pressable]')) closeReactionPicker();
    const voiceMic = event.target.closest('[data-voice-input]');
    if (voiceMic && activeChat && activeChat.kind !== 'favorite') {
      if (mediaRecorder?.state === 'recording') await finishVoiceRecording();
      else if (!voicePreviewBlob) await startVoiceRecording(voiceMic.closest('[data-send-form]'));
      return;
    }
    const sendVoiceButton = event.target.closest('[data-send-voice]');
    if (sendVoiceButton) { await sendVoicePreview(sendVoiceButton); return; }
    const cancelVoiceButton = event.target.closest('[data-cancel-voice]');
    if (cancelVoiceButton) { clearVoicePreview(); return; }
    if (event.target.closest('[data-selection-close]')) { exitMessageSelection(); return; }
    if (event.target.closest('[data-cancel-reply]')) { clearReplyTarget(); return; }
    const replyJump = event.target.closest('[data-reply-jump]');
    if (replyJump) { event.preventDefault(); event.stopPropagation(); jumpToMessage(replyJump.dataset.replyJump); return; }
    const selectedRowTap = event.target.closest('.message-row, .messages-favorite-row');
    if (suppressMessageClickFor && selectedRowTap === suppressMessageClickFor) {
      suppressMessageClickFor = null;
      event.preventDefault();
      return;
    }
    if (messageSelectionActive && selectedRowTap && !event.target.closest('a,button,audio,input,textarea')) {
      // Reactions are only available while exactly one message is selected.
      closeReactionPicker();
      toggleMessageSelection(selectedRowTap);
      const selectedRows = selectedMessageRows();
      if (selectedRows.length === 1 && activeChat?.kind !== 'favorite') {
        openReactionPicker(selectedRows[0]);
      }
      return;
    }
    const selectionCopy = event.target.closest('[data-selection-copy]');
    if (selectionCopy) {
      const text = selectedMessageRows().map(row => row.querySelector('.messages-bubble, p')?.innerText?.trim() || '').filter(Boolean).join('\n\n');
      try { await navigator.clipboard.writeText(text); exitMessageSelection(); }
      catch { showStatus(outlet.querySelector('[data-message-list]'), 'Не удалось скопировать выбранные сообщения.'); }
      return;
    }
    if (event.target.closest('[data-selection-reply]')) {
      const selected = selectedMessageRows();
      if (activeChat?.kind === 'favorite') {
        showStatus(outlet.querySelector('[data-message-list]'), 'Ответы доступны в обычных переписках.');
      } else if (selected.length !== 1) {
        showStatus(outlet.querySelector('[data-message-list]'), 'Для ответа выбери только одно сообщение.');
      } else {
        const message = currentMessagesById.get(Number(selected[0].dataset.messageId));
        if (message) setReplyTarget(message);
      }
      exitMessageSelection();
      return;
    }
    if (event.target.closest('[data-selection-delete]')) {
      showMessageDeleteConfirmation();
      return;
    }
    if (event.target.closest('[data-selection-cancel-delete]')) {
      renderSelectionBottomActions();
      updateMessageSelectionToolbar();
      return;
    }
    const deleteScopeButton = event.target.closest('[data-selection-delete-me], [data-selection-delete-everyone], [data-selection-confirm-delete]');
    if (deleteScopeButton) {
      const selectedIds = selectedMessageRows().map(row => Number(row.dataset.messageId)).filter(id => Number.isInteger(id) && id > 0);
      if (!selectedIds.length) return;
      const isFavorite = activeChat?.kind === 'favorite';
      deleteScopeButton.disabled = true;
      try {
        if (isFavorite) {
          await deleteSelectedSelfNotes(selectedIds);
          notes = await getSelfNotes();
          exitMessageSelection();
          renderFavoriteNotes({ preserveScroll: true });
        } else {
          const scope = deleteScopeButton.hasAttribute('data-selection-delete-everyone') ? 'everyone' : 'me';
          await deleteSelectedMessages(activeChat.user_id, selectedIds, scope);
          exitMessageSelection();
          renderMessages(await fetchVisibleChatHistory(activeChat.user_id), { preserveScroll: true });
          await loadChats();
        }
      } catch (error) {
        deleteScopeButton.disabled = false;
        showStatus(outlet.querySelector('[data-message-list]'), error.message || 'Не удалось удалить выбранные сообщения.');
      }
      return;
    }
    if (event.target.closest('[data-selection-forward]')) {
      showStatus(outlet.querySelector('[data-message-list]'), 'Пересылка сообщений пока готовится.');
      return;
    }
    const imageLink = event.target.closest('a.message-image-link');
    if (imageLink) {
      event.preventDefault();
      openImageViewer(imageLink.href, imageLink.querySelector('img')?.alt || 'Фотография');
      return;
    }
    const favoriteMic = event.target.closest('[data-voice-input]');
    if (favoriteMic && activeChat?.kind === 'favorite') {
      toggleFavoriteVoiceInput(favoriteMic);
      return;
    }
    const deleteChatButton = event.target.closest('[data-delete-chat]');
    if (deleteChatButton) {
      const userId = Number(deleteChatButton.dataset.deleteChat);
      if (!userId || !window.confirm('Убрать переписку только из твоего списка чатов? У собеседника сообщения сохранятся.')) return;
      deleteChatButton.disabled = true;
      try {
        await hideChat(userId);
        chats = chats.filter(chat => Number(chat.user_id) !== userId);
        if (Number(activeChat?.user_id) === userId) {
          activeChat = null;
          const conversation = outlet.querySelector('[data-conversation]');
          if (conversation) conversation.innerHTML = `
            <div class="messages-placeholder">
              <span class="messages-placeholder-icon">◉</span>
              <h2>Твои чаты</h2>
              <p>Выбери переписку, чтобы продолжить общение.</p>
            </div>
          `;
          outlet.querySelector('.messages-layout')?.classList.remove('is-chat-open');
        }
        renderChatList(search.value);
      } catch (error) {
        deleteChatButton.disabled = false;
        showStatus(outlet.querySelector('[data-chat-list]'), error.message);
      }
      return;
    }

    const favoriteButton = event.target.closest('[data-open-favorite]');
    if (favoriteButton) {
      await openFavorite();
      return;
    }

    const chatButton = event.target.closest('[data-open-chat]');
    const userButton = event.target.closest('[data-search-user]');

    if (chatButton) {
      const id = Number(chatButton.dataset.openChat);
      const user = chats.find(item => Number(item.user_id) === id);
      if (user) await openChat(user);
      return;
    }

    if (userButton) {
      const id = Number(userButton.dataset.searchUser);
      const user = chats.find(item => Number(item.user_id) === id) || {
        user_id: id,
        display_name: userButton.dataset.searchName,
        username: userButton.dataset.searchUsername,
        avatar: userButton.dataset.searchAvatar,
        equipped_frame: userButton.dataset.searchFrame
      };
      await openChat(user);
      return;
    }

    if (event.target.closest('[data-back]')) {
      conversationToken += 1;
      clearReplyTarget();
      currentMessagesById = new Map();
      activeChat = null;
      outlet.querySelector('.messages-layout')?.classList.remove('is-chat-open');
      renderChatList(search.value);
      return;
    }

    const composeToggle = event.target.closest('[data-compose-toggle]');
    if (composeToggle) {
      const form = composeToggle.closest('[data-send-form], [data-note-form]');
      if (mediaRecorder?.state === 'recording') {
        await finishVoiceRecording();
        return;
      }
      if (voicePreviewBlob) {
        clearVoicePreview(form);
        return;
      }
      const opening = !form?.classList.contains('is-attachments-open');
      form?.classList.toggle('is-attachments-open', opening);
      form?.closest('.messages-layout')?.classList.toggle('is-attachments-open', opening);
      if (opening) {
        if (window.AndroidMediaGallery?.loadRecentPhotos) window.AndroidMediaGallery.loadRecentPhotos();
        else showStatus(outlet.querySelector('[data-message-list]'), 'Встроенная лента последних фотографий доступна в приложении Rebunar.');
      }
      return;
    }
    if (event.target.closest('[data-open-camera]')) {
      await openCameraModePicker();
      return;
    }
    if (event.target.closest('[data-open-file]')) {
      outlet.querySelector(activeChat?.kind === 'favorite' ? '[data-favorite-file]' : '[data-message-file]')?.click();
      return;
    }

    if (event.target.closest('[data-attachment-coming="Опрос"]')) {
      if (activeChat?.kind === 'favorite') showStatus(outlet.querySelector('[data-message-list]'), 'Опросы доступны в обычных чатах.');
      else openPollCreator();
      return;
    }
    if (event.target.closest('[data-poll-close]')) { closePollCreator(); return; }

    const removePollOption = event.target.closest('[data-remove-poll-option]');
    if (removePollOption) {
      const holder = removePollOption.closest('[data-poll-options]');
      if ((holder?.querySelectorAll('input[name="option"]').length || 0) > 2) removePollOption.closest('.messages-poll-option-row')?.remove();
      return;
    }
    const voteButton = event.target.closest('[data-poll-vote]');
    if (voteButton) {
      const card = voteButton.closest('[data-poll-card]');
      const optionIds = Array.from(card?.querySelectorAll('[data-poll-option]:checked') || []).map(input => Number(input.value));
      if (!optionIds.length) { showStatus(outlet.querySelector('[data-message-list]'), 'Сначала выбери вариант ответа.'); return; }
      voteButton.disabled = true;
      try {
        await voteMessagePoll(voteButton.dataset.pollVote, optionIds);
        renderMessages(await fetchVisibleChatHistory(activeChat.user_id));
      } catch (error) {
        showStatus(outlet.querySelector('[data-message-list]'), error.message);
        voteButton.disabled = false;
      }
      return;
    }
    const changePoll = event.target.closest('[data-poll-change]');
    if (changePoll) {
      const card = changePoll.closest('[data-poll-card]');
      const pollId = Number(card?.dataset.pollCard);
      try {
        const history = await fetchVisibleChatHistory(activeChat.user_id);
        const message = history.find(item => Number(item.poll?.id) === pollId);
        if (message?.poll) { message.poll.my_votes = []; card.outerHTML = pollMarkup(message.poll); }
      } catch (error) { showStatus(outlet.querySelector('[data-message-list]'), error.message); }
      return;
    }

    const locationButton = event.target.closest('[data-share-location]');
    if (locationButton) {
      await shareCurrentLocation(locationButton);
      return;
    }

    const coming = event.target.closest('[data-attachment-coming]');
    if (coming) {
      showStatus(outlet.querySelector('[data-message-list]'), coming.dataset.attachmentComing + ' — эта функция пока готовится.');
      return;
    }

    if (event.target.closest('[data-attach-message-image]')) {
      const picker = outlet.querySelector(activeChat?.kind === 'favorite' ? '[data-favorite-image]' : '[data-message-image]');
      if (picker) picker.click();
      else showStatus(outlet.querySelector('[data-message-list]'), 'Не удалось открыть галерею.');
      return;
    }

    if (event.target.closest('[data-attachment-coming="Контакт"]')) {
      if (window.AndroidContacts?.pickContact) window.AndroidContacts.pickContact();
      else showStatus(outlet.querySelector('[data-message-list]'), 'Выбор контакта доступен в приложении Rebunar.');
      return;
    }

    const nativePhoto = event.target.closest('[data-native-photo]');
    if (nativePhoto) {
      if (!activeChat || nativePhoto.dataset.busy === '1') return;
      nativePhoto.dataset.busy = '1';
      try {
        const dataUrl = window.AndroidMediaGallery?.readPhoto(nativePhoto.dataset.nativePhoto);
        if (!dataUrl) throw new Error('Не удалось прочитать фотографию.');
        const blob = await (await fetch(dataUrl)).blob();
        if (blob.size > 10 * 1024 * 1024) throw new Error('Фотография должна быть меньше 10 МБ.');
        const file = new File([blob], 'rebunar-photo-' + Date.now() + '.jpg', { type: blob.type || 'image/jpeg' });
        if (activeChat.kind === 'favorite') {
          await uploadSelfImage(file);
          notes = await getSelfNotes();
          renderFavoriteNotes();
          renderChatList(search.value);
        } else {
          await uploadMessageImage(activeChat.user_id, file, replyTarget?.id || null);
          clearReplyTarget();
          renderMessages(await fetchVisibleChatHistory(activeChat.user_id));
          await loadChats();
        }
      } catch (error) {
        showStatus(outlet.querySelector('[data-message-list]'), error.message);
      } finally {
        nativePhoto.dataset.busy = '0';
      }
      return;
    }

  }, listenerOptions);

  outlet.addEventListener('input', event => {
    if (event.target.matches('[data-poll-options] input[name="option"]')) {
      const holder = event.target.closest('[data-poll-options]');
      const rows = Array.from(holder?.querySelectorAll('input[name="option"]') || []);
      if (holder && event.target === rows[rows.length - 1] && event.target.value.trim() && rows.length < 10) {
        const row = document.createElement('div');
        row.className = 'messages-poll-option-row';
        row.innerHTML = '<input name="option" maxlength="120" placeholder="Вариант ' + (rows.length + 1) + '"><button type="button" data-remove-poll-option aria-label="Удалить вариант">×</button>';
        holder.append(row);
      }
      return;
    }
    if (!event.target.matches('[data-send-form] textarea[name="text"], [data-note-form] textarea[name="text"]')) return;
    event.target.style.height = 'auto';
    event.target.style.height = Math.min(event.target.scrollHeight, 120) + 'px';
    updateComposerAction(event.target.closest('[data-send-form], [data-note-form]'));
  }, listenerOptions);


  outlet.addEventListener('submit', async event => {
    if (event.target.matches('[data-send-form]')) {
      event.preventDefault();
      const input = event.target.elements.text;
      const text = input.value.trim();
      if (!activeChat || activeChat.kind === 'favorite') return;
      if (!text) return;

      const button = event.target.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        if (text) await sendMessage(activeChat.user_id, text, replyTarget?.id || null);
        input.value = '';
        clearReplyTarget();
        updateComposerAction(event.target);
        renderMessages(await fetchVisibleChatHistory(activeChat.user_id));
        await loadChats();
      } catch (error) {
        showStatus(outlet.querySelector('[data-message-list]'), error.message);
      } finally {
        button.disabled = false;
      }
    }

    if (event.target.matches('[data-poll-form]')) {
      event.preventDefault();
      if (!activeChat?.user_id || activeChat.kind === 'favorite') return;
      const form = event.target;
      const question = form.elements.question.value.trim();
      const options = Array.from(form.querySelectorAll('input[name="option"]')).map(input => input.value.trim()).filter(Boolean);
      const button = form.querySelector('button[type="submit"]');
      if (!question) {
        form.elements.question.focus();
        return;
      }
      if (options.length < 2) {
        showStatus(outlet.querySelector('[data-message-list]'), 'Заполни хотя бы два варианта ответа.');
        form.querySelectorAll('input[name="option"]').forEach(input => { if (!input.value.trim()) input.focus(); });
        return;
      }
      button.disabled = true;
      try {
        await createMessagePoll(activeChat.user_id, question, options, form.elements.multiple_answers.checked);
        closePollCreator();
        renderMessages(await fetchVisibleChatHistory(activeChat.user_id));
        await loadChats();
      } catch (error) {
        showStatus(outlet.querySelector('[data-message-list]'), error.message);
        button.disabled = false;
      }
      return;
    }

    if (event.target.matches('[data-note-form]')) {
      event.preventDefault();
      const input = event.target.elements.text;
      const text = input.value.trim();
      if (!text) return;

      const button = event.target.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        await createSelfNote(text);
        input.value = '';
        updateComposerAction(event.target);
        notes = await getSelfNotes();
        renderFavoriteNotes();
        renderChatList(search.value);
      } catch (error) {
        showStatus(outlet.querySelector('[data-message-list]'), error.message);
      } finally {
        button.disabled = false;
      }
    }
  }, listenerOptions);

  outlet.addEventListener('change', async event => {
    const pollInput = event.target.closest('[data-poll-option]');
    if (pollInput) {
      const card = pollInput.closest('[data-poll-card]');
      const pollId = Number(card?.dataset.pollCard);
      const inputs = Array.from(card?.querySelectorAll('[data-poll-option]') || []);
      const optionIds = inputs.filter(input => input.checked).map(input => Number(input.value));
      inputs.forEach(input => { input.disabled = true; });
      try {
        await voteMessagePoll(pollId, optionIds);
        renderMessages(await fetchVisibleChatHistory(activeChat.user_id), { preservePosition: true });
      } catch (error) {
        showStatus(outlet.querySelector('[data-message-list]'), error.message);
        renderMessages(await fetchVisibleChatHistory(activeChat.user_id), { preservePosition: true });
      }
      return;
    }
    if (event.target.matches('[data-camera-video]')) {
      const file = event.target.files?.[0];
      if (!file || !activeChat?.user_id || activeChat.kind === 'favorite') { event.target.value = ''; return; }
      if (!file.type.startsWith('video/') || file.size > 50 * 1024 * 1024) {
        showStatus(outlet.querySelector('[data-message-list]'), 'Выбери видео поддерживаемого формата размером до 50 МБ.');
        event.target.value = '';
        return;
      }
      const sendForm = outlet.querySelector('[data-send-form]');
      sendForm?.querySelectorAll('button').forEach(button => button.disabled = true);
      try {
        await uploadMessageVideo(activeChat.user_id, file, replyTarget?.id || null);
        clearReplyTarget();
        renderMessages(await fetchVisibleChatHistory(activeChat.user_id));
        await loadChats();
      } catch (error) {
        showStatus(outlet.querySelector('[data-message-list]'), error.message || 'Не удалось отправить видео.');
      } finally {
        sendForm?.querySelectorAll('button').forEach(button => button.disabled = false);
        event.target.value = '';
      }
      return;
    }
    if (event.target.matches('[data-message-image], [data-camera-image], [data-favorite-image]')) {
      const files = Array.from(event.target.files || []);
      if (!files.length || !activeChat) return;
      const isFavorite = activeChat.kind === 'favorite';
      const valid = files.filter(file => file.size <= 10 * 1024 * 1024 && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type));
      if (valid.length !== files.length) {
        showStatus(outlet.querySelector('[data-message-list]'), 'Поддерживаются JPG, PNG и WebP размером до 10 МБ каждое.');
      }
      const strip = outlet.querySelector('[data-compose-gallery]');
      if (strip && valid.length) {
        strip.innerHTML = valid.slice(0, 12).map(file => {
          const url = URL.createObjectURL(file);
          return '<img src="' + url + '" alt="Выбранная фотография" class="messages-gallery-thumb">';
        }).join('');
      }
      const form = outlet.querySelector(isFavorite ? '[data-note-form]' : '[data-send-form]');
      const buttons = form?.querySelectorAll('button');
      buttons?.forEach(button => button.disabled = true);
      try {
        for (const file of valid) {
          if (isFavorite) await uploadSelfImage(file);
          else await uploadMessageImage(activeChat.user_id, file, replyTarget?.id || null);
        }
        if (valid.length) {
          if (!isFavorite) clearReplyTarget();
          if (isFavorite) {
            notes = await getSelfNotes();
            renderFavoriteNotes();
            renderChatList(search.value);
          } else {
            renderMessages(await fetchVisibleChatHistory(activeChat.user_id));
            await loadChats();
          }
        }
      } catch (error) {
        showStatus(outlet.querySelector('[data-message-list]'), error.message);
      } finally {
        buttons?.forEach(button => button.disabled = false);
        event.target.value = '';
      }
      return;
    }
    if (event.target.matches('[data-message-file], [data-favorite-file]')) {
      if (event.target.files?.length) showStatus(outlet.querySelector('[data-message-list]'), 'Отправка документов появится в одном из следующих обновлений.');
      event.target.value = '';
      return;
    }
  }, listenerOptions);

  loadChats(token).then(async () => {
    if (token !== screenToken) return;
    const targetId = Number(params.userId || 0);
    if (targetId > 0 && targetId !== Number(getUser()?.id)) {
      const profile = params.user || {};
      const user = chats.find(item => Number(item.user_id) === targetId) || {
        user_id: targetId,
        display_name: profile.display_name || profile.username || 'Пользователь',
        username: profile.username || '',
        avatar: profile.avatar || '',
        equipped_frame: profile.equipped_frame || 'none'
      };
      await openChat(user);
    }
  }).catch(error =>
    showStatus(outlet.querySelector('[data-chat-list]'), error.message)
  );

  let refreshInProgress = false;
  refreshTimer = setInterval(async () => {
    if (token !== screenToken || refreshInProgress) return;
    refreshInProgress = true;
    const currentChat = activeChat ? { ...activeChat } : null;
    const viewToken = conversationToken;
    try {
      await loadChats(token);
      if (token !== screenToken || viewToken !== conversationToken) return;
      if (currentChat?.kind === 'favorite') {
        if (!messageSelectionActive && activeChat?.kind === 'favorite') {
          const nextNotes = await getSelfNotes();
          if (token === screenToken && viewToken === conversationToken && activeChat?.kind === 'favorite' && !messageSelectionActive) {
            notes = nextNotes;
            renderFavoriteNotes({ preserveScroll: true });
          }
        }
      } else if (currentChat?.user_id && Number(activeChat?.user_id) === Number(currentChat.user_id)) {
        refreshChatPresence(currentChat.user_id);
        if (!messageSelectionActive) {
          const history = await fetchVisibleChatHistory(currentChat.user_id);
          if (token === screenToken && viewToken === conversationToken && Number(activeChat?.user_id) === Number(currentChat.user_id) && !messageSelectionActive) {
            renderMessages(history, { preserveScroll: true });
          }
        }
      }
    } catch {
      // A temporary network error must not interrupt the next refresh cycle.
    } finally {
      refreshInProgress = false;
    }
  }, 5000);
}
