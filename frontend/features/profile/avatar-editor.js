import { uploadAvatar } from './api.js';
import { getUser, setUser } from '../auth/session.js';

export function openAvatarEditor(container, file, user, onLogout, renderProfileScreen) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    alert('Выберите фотографию в формате JPG, PNG или WebP.');
    return;
  }

  if (file.size > 15 * 1024 * 1024) {
    alert('Размер исходной фотографии не должен превышать 15 МБ.');
    return;
  }

  const imageUrl = URL.createObjectURL(file);
  const image = new Image();

  image.onload = () => {
    createCropEditor(container, image, imageUrl, user, onLogout, renderProfileScreen);
  };

  image.onerror = () => {
    URL.revokeObjectURL(imageUrl);
    alert('Не удалось открыть эту фотографию.');
  };

  image.src = imageUrl;
}

function createCropEditor(container, image, imageUrl, user, onLogout, renderProfileScreen) {
  const stageSize = 260;
  const baseScale = Math.max(
    stageSize / image.naturalWidth,
    stageSize / image.naturalHeight
  );

  let zoom = 1;
  let offsetX = 0;
  let offsetY = 0;
  let pointerX = 0;
  let pointerY = 0;
  let dragging = false;
  let saving = false;

  const overlay = document.createElement('div');
  overlay.className = 'avatar-editor-overlay';

  overlay.innerHTML = `
    <div class="avatar-editor" role="dialog" aria-modal="true"
      aria-labelledby="avatar-editor-title">
      <div class="avatar-editor-heading">
        <h2 id="avatar-editor-title">Настройка аватара</h2>
        <button class="avatar-editor-close" type="button"
          aria-label="Закрыть">×</button>
      </div>

      <div class="avatar-editor-stage">
        <img class="avatar-editor-image" alt="Предпросмотр аватара">
      </div>

      <p class="avatar-editor-hint">
        Перемещайте фото пальцем, чтобы выбрать нужную область
      </p>

      <label class="avatar-editor-zoom">
        <span>Масштаб</span>
        <input class="avatar-editor-range" type="range"
          min="1" max="3" step="0.01" value="1">
      </label>

      <p class="avatar-editor-error" aria-live="polite"></p>

      <div class="avatar-editor-actions">
        <button class="avatar-editor-cancel" type="button">Отмена</button>
        <button class="avatar-editor-save" type="button">Сохранить</button>
      </div>
    </div>
  `;

  container.appendChild(overlay);

  const stage = overlay.querySelector('.avatar-editor-stage');
  const preview = overlay.querySelector('.avatar-editor-image');
  const range = overlay.querySelector('.avatar-editor-range');
  const saveButton = overlay.querySelector('.avatar-editor-save');
  const errorText = overlay.querySelector('.avatar-editor-error');

  preview.src = image.src;

  function clampPosition() {
    const width = image.naturalWidth * baseScale * zoom;
    const height = image.naturalHeight * baseScale * zoom;

    const maxX = Math.max(0, (width - stageSize) / 2);
    const maxY = Math.max(0, (height - stageSize) / 2);

    offsetX = Math.max(-maxX, Math.min(maxX, offsetX));
    offsetY = Math.max(-maxY, Math.min(maxY, offsetY));
  }

  function updatePreview() {
    clampPosition();

    const width = image.naturalWidth * baseScale * zoom;
    const height = image.naturalHeight * baseScale * zoom;

    preview.style.width = `${width}px`;
    preview.style.height = `${height}px`;
    preview.style.transform =
      `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px))`;
  }

  function closeEditor() {
    if (saving) return;
    overlay.remove();
    URL.revokeObjectURL(imageUrl);
  }

  overlay.querySelector('.avatar-editor-close')
    .addEventListener('click', closeEditor);

  overlay.querySelector('.avatar-editor-cancel')
    .addEventListener('click', closeEditor);

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) closeEditor();
  });

  range.addEventListener('input', () => {
    zoom = Number(range.value);
    updatePreview();
  });

  stage.addEventListener('pointerdown', (event) => {
    dragging = true;
    pointerX = event.clientX;
    pointerY = event.clientY;
    stage.setPointerCapture(event.pointerId);
  });

  stage.addEventListener('pointermove', (event) => {
    if (!dragging) return;

    offsetX += event.clientX - pointerX;
    offsetY += event.clientY - pointerY;

    pointerX = event.clientX;
    pointerY = event.clientY;

    updatePreview();
  });

  stage.addEventListener('pointerup', () => {
    dragging = false;
  });

  stage.addEventListener('pointercancel', () => {
    dragging = false;
  });

  saveButton.addEventListener('click', async () => {
    if (saving) return;

    saving = true;
    saveButton.disabled = true;
    saveButton.textContent = 'Сохраняем...';
    errorText.textContent = '';

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;

      const context = canvas.getContext('2d');
      if (!context) throw new Error('Не удалось подготовить изображение');

      const factor = 512 / stageSize;
      const width = image.naturalWidth * baseScale * zoom * factor;
      const height = image.naturalHeight * baseScale * zoom * factor;
      const x = (stageSize / 2 + offsetX) * factor - width / 2;
      const y = (stageSize / 2 + offsetY) * factor - height / 2;

      context.drawImage(image, x, y, width, height);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          result => result
            ? resolve(result)
            : reject(new Error('Не удалось обработать фотографию')),
          'image/jpeg',
          0.9
        );
      });

      const result = await uploadAvatar(blob);

      if (!result.avatar) {
        throw new Error('Сервер не вернул адрес аватара');
      }

      // Merge with the latest session state: frame selection can update it
      // while the avatar editor is open, so the older profile snapshot must
      // not overwrite equipped_frame or other newer account fields.
      const latestUser = getUser() || user;
      const updatedUser = { ...latestUser, avatar: result.avatar };
      setUser(updatedUser);
      overlay.remove();
      URL.revokeObjectURL(imageUrl);

      renderProfileScreen(container, updatedUser, onLogout);
    } catch (error) {
      console.error('Rebunar: ошибка сохранения аватара:', error);
      errorText.textContent = error.message || 'Не удалось сохранить аватар';
      saving = false;
      saveButton.disabled = false;
      saveButton.textContent = 'Сохранить';
    }
  });

  updatePreview();
}
