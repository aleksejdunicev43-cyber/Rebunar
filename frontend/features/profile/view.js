/**
 * REBUNAR — PROFILE VIEW
 */

import { uploadProfileCover } from './api.js';
import { navigate } from '../../app/router.js';
import { getUser, setUser } from '../auth/session.js';
import { avatarMarkup } from '../../shared/avatar.js?v=avatar-outline-20261105-1';
import { enhanceProfileScreen } from './enhancements.js';
import { escapeHTML, showProfileToast } from './dom.js';
import { openProfileInfo } from './info.js';
import { openAvatarEditor } from './avatar-editor.js';
import { openProfileCustomization } from './customization.js';
import { openProfileEditorModule } from './editor.js';
export { openCreatorChoice } from './creator-choice.js';


export function renderProfileScreen(container, user, onLogout) {
  const avatar = avatarMarkup(user, { size: 'profile', label: 'Аватар профиля' });

  const displayName = user.display_name || user.username || 'Пользователь';
  const username = user.username || '—';
  const hasUserId = user.id !== undefined && user.id !== null;
  const userId = hasUserId ? String(user.id) : '—';
  const bio = user.bio || 'Пока нет описания профиля.';
  const profileCover = user.profile_cover || '';

  container.innerHTML = `
    <section class="screen profile-screen">
      <div class="profile-card">
        <div class="profile-cover${profileCover ? ' has-custom-cover' : ''}" ${profileCover ? `style="--profile-cover-image: url('${escapeHTML(profileCover)}')"` : ''}>
        </div>
        <input class="profile-cover-input" type="file" accept="image/jpeg,image/png,image/webp" hidden>
        <div class="profile-hero">
          <button class="profile-avatar profile-avatar-button" type="button" aria-label="Аватар профиля">${avatar}</button>
          <input class="profile-avatar-input" type="file" accept="image/jpeg,image/png,image/webp" hidden>
          <div class="profile-identity"><h2>${escapeHTML(displayName)}</h2></div>
          <div class="profile-hero-controls" aria-label="Управление профилем">
            <button class="profile-customize-button" type="button" aria-label="Оформление профиля">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.2 6.2 3.6 3.6M4 20l4.2-1 10.9-10.9a2.55 2.55 0 0 0-3.6-3.6L4.6 15.4 4 20Z"/><path d="M3 21h7"/></svg><span>Оформление</span>
            </button>
            <button class="profile-hero-icon-button" type="button" data-profile-control="settings" aria-label="Настройки"><span aria-hidden="true">⚙</span></button>
            <button class="profile-hero-icon-button" type="button" data-profile-control="info" aria-label="Информация"><span aria-hidden="true">i</span></button>
          </div>
        </div>
        <div class="profile-details">
          <div class="profile-bio">
            <span>О себе</span>
            <p>${escapeHTML(bio)}</p>
          </div>
        </div>
        <button class="profile-users-button" type="button" data-profile-users>
          <span aria-hidden="true">♙</span>
          <span>Все пользователи Rebunar</span>
          <span class="profile-users-button-arrow" aria-hidden="true">›</span>
        </button>
        <div class="profile-activity" aria-label="Статус и достижения"></div>


        <button class="profile-logout" type="button">
          Выйти из аккаунта
        </button>
      </div>
    </section>
  `;

  container.querySelector('[data-profile-users]')
    .addEventListener('click', () => navigate('users'));

  container.querySelector('.profile-logout')
    .addEventListener('click', onLogout);

  const avatarButton = container.querySelector('.profile-avatar-button');
  const fileInput = container.querySelector('.profile-avatar-input');

  avatarButton.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) openAvatarEditor(container, file, user, onLogout, renderProfileScreen);
    fileInput.value = '';
  });

  const coverInput = container.querySelector('.profile-cover-input');
  container.querySelector('.profile-customize-button').addEventListener('click', () => openProfileCustomization(container, user, onLogout, renderProfileScreen));
  container.querySelector('[data-profile-control="settings"]').addEventListener('click', () => navigate('settings'));
  container.querySelector('[data-profile-control="info"]').addEventListener('click', () => openProfileInfo(container, user));
  coverInput.addEventListener('change', async () => {
    const file = coverInput.files?.[0];
    coverInput.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showProfileToast(container, 'Выбери изображение JPG, PNG или WebP');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showProfileToast(container, 'Размер обложки не должен превышать 5 МБ');
      return;
    }
    const coverButton = container.querySelector('.profile-customize-button');
    coverButton.disabled = true;
    coverButton.textContent = 'Загрузка…';
    try {
      const result = await uploadProfileCover(file);
      const latestUser = getUser() || user;
      const updatedUser = { ...latestUser, profile_cover: result.profile_cover };
      setUser(updatedUser);
      renderProfileScreen(container, updatedUser, onLogout);
      showProfileToast(container, 'Обложка профиля обновлена');
    } catch (error) {
      console.error('Rebunar: ошибка загрузки обложки:', error);
      coverButton.disabled = false;
      coverButton.textContent = 'Оформление';
      showProfileToast(container, error.message || 'Не удалось загрузить обложку');
    }
  });

  enhanceProfileScreen(container, user);
}




export function openProfileEditor(container, user, onLogout) {
  return openProfileEditorModule(container, user, onLogout, renderProfileScreen);
}
