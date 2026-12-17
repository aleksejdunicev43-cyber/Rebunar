export function createCameraController({ getOutlet, getChatKind, showStatus }) {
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
    if (getChatKind() === 'favorite') return getOutlet()?.querySelector('[data-camera-image]');
    return getOutlet()?.querySelector(mode === 'video' ? '[data-camera-video]' : '[data-camera-image]');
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
      showStatus(getOutlet()?.querySelector('[data-message-list]'), 'Камера недоступна. Проверь HTTPS и разрешение на камеру.');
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
    getOutlet()?.append(overlay);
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
      showStatus(getOutlet()?.querySelector('[data-message-list]'), reason);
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
      try { await start(); } catch { camera.facing = camera.facing === 'environment' ? 'user' : 'environment'; showStatus(getOutlet()?.querySelector('[data-message-list]'), 'Не удалось переключить камеру.'); }
    });
    overlay.querySelector('[data-camera-shutter]').addEventListener('click', async () => {
      const shutter = overlay.querySelector('[data-camera-shutter]');
      if (camera.mode === 'photo') {
        const canvas = document.createElement('canvas');
        canvas.width = camera.video.videoWidth || 1280;
        canvas.height = camera.video.videoHeight || 720;
        canvas.getContext('2d').drawImage(camera.video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(async blob => {
          if (!blob) { showStatus(getOutlet()?.querySelector('[data-message-list]'), 'Не удалось сделать снимок.'); return; }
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
        showStatus(getOutlet()?.querySelector('[data-message-list]'), 'Не удалось начать запись видео. Проверь разрешение на микрофон.');
      }
    });
    setMode('photo');
  }

  return { openCameraModePicker };
}
