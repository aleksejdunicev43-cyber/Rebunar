import { updateProfile } from './api.js';
import { setUser } from '../auth/session.js';
import { openAvatarEditor } from './avatar-editor.js';
import { escapeHTML } from './dom.js';

export function openProfileEditorModule(container, user, onLogout, renderProfileScreen) {
  const overlay = document.createElement('div');
  overlay.className = 'profile-editor-overlay';

  const currentDisplayName = user.display_name || '';
  const currentUsername = user.username || '';
  const currentBio = user.bio || '';

  overlay.innerHTML = `
    <div class="profile-editor" role="dialog" aria-modal="true"
      aria-labelledby="profile-editor-title">

      <div class="profile-editor-heading">
        <h2 id="profile-editor-title">Редактирование профиля</h2>
        <button class="profile-editor-close" type="button"
          aria-label="Закрыть">×</button>
      </div>

      <div class="profile-editor-avatar-row">
        <div><strong>Аватар профиля</strong><small>Фотография, которая отображается рядом с твоим именем</small></div>
        <button class="profile-editor-avatar-change" type="button">Изменить аватар</button>
        <input class="profile-editor-avatar-input" type="file" accept="image/jpeg,image/png,image/webp" hidden>
      </div>

      <div class="profile-editor-fields">

        <label class="profile-editor-field">
          <span>Имя</span>
          <input
            class="profile-editor-display-name"
            type="text"
            maxlength="100"
            autocomplete="name"
            value="${escapeHTML(currentDisplayName)}"
            placeholder="Ваше имя">
        </label>

        <label class="profile-editor-field">
          <span>Имя пользователя</span>
          <div class="profile-editor-username-wrap">
            <span>@</span>
            <input
              class="profile-editor-username"
              type="text"
              maxlength="50"
              autocomplete="username"
              value="${escapeHTML(currentUsername)}"
              placeholder="username">
          </div>
          <small>Используется для входа в аккаунт.</small>
        </label>

        <label class="profile-editor-field">
          <span>О себе</span>
          <textarea
            class="profile-editor-bio"
            maxlength="500"
            rows="5"
            placeholder="Расскажите немного о себе">${escapeHTML(currentBio)}</textarea>
        </label>

      </div>

      <p class="profile-editor-error" aria-live="polite"></p>

      <div class="profile-editor-actions">
        <button class="profile-editor-cancel" type="button">
          Отмена
        </button>
        <button class="profile-editor-save" type="button">
          Сохранить
        </button>
      </div>
    </div>
  `;

  container.appendChild(overlay);

  const avatarInput = overlay.querySelector('.profile-editor-avatar-input');
  overlay.querySelector('.profile-editor-avatar-change').addEventListener('click', () => avatarInput.click());
  avatarInput.addEventListener('change', () => {
    const file = avatarInput.files?.[0];
    avatarInput.value = '';
    if (file) openAvatarEditor(container, file, user, onLogout, renderProfileScreen);
  });

  const displayNameInput =
    overlay.querySelector('.profile-editor-display-name');
  const usernameInput =
    overlay.querySelector('.profile-editor-username');
  const bioInput =
    overlay.querySelector('.profile-editor-bio');
  const errorText =
    overlay.querySelector('.profile-editor-error');
  const saveButton =
    overlay.querySelector('.profile-editor-save');

  let saving = false;

  function closeEditor() {
    if (saving) return;
    overlay.remove();
  }

  overlay.querySelector('.profile-editor-close')
    .addEventListener('click', closeEditor);

  overlay.querySelector('.profile-editor-cancel')
    .addEventListener('click', closeEditor);

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) closeEditor();
  });

  saveButton.addEventListener('click', async () => {
    if (saving) return;

    const displayName = displayNameInput.value.trim();
    const username = usernameInput.value.trim().replace(/^@+/, '');
    const bio = bioInput.value.trim();

    if (username.length < 3) {
      errorText.textContent =
        'Имя пользователя должно содержать минимум 3 символа.';
      usernameInput.focus();
      return;
    }

    saving = true;
    saveButton.disabled = true;
    saveButton.textContent = 'Сохраняем...';
    errorText.textContent = '';

    try {
      const result = await updateProfile(
        username,
        displayName,
        bio
      );

      const updatedUser = {
        ...user,
        username: result.username,
        display_name: result.display_name,
        bio: result.bio
      };

      setUser(updatedUser);
      overlay.remove();

      renderProfileScreen(
        container,
        updatedUser,
        onLogout
      );
    } catch (error) {
      console.error(
        'Rebunar: ошибка сохранения профиля:',
        error
      );

      errorText.textContent =
        error.message || 'Не удалось сохранить профиль';

      saving = false;
      saveButton.disabled = false;
      saveButton.textContent = 'Сохранить';
    }
  });

  displayNameInput.focus();
}
