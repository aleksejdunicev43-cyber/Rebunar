import { uploadProfileCover } from './api.js';
import { getUser, setUser } from '../auth/session.js';
import { showProfileToast } from './dom.js';

export function openProfileCustomization(container, user, onLogout, renderProfileScreen) {
  if (container.querySelector('.profile-customize-overlay')) return;
  const profileCover = container.querySelector('.profile-cover');
  const originalCover = user.profile_cover || '';
  let selectedBackgroundFile = null;
  let selectedBackgroundUrl = '';
  let backgroundSaved = false;
  let onKeydown = null;

  const overlay = document.createElement('div');
  overlay.className = 'profile-customize-overlay';
  overlay.innerHTML = `
    <section class="profile-customize-sheet" role="dialog" aria-modal="true" aria-labelledby="profile-customize-title">
      <div class="profile-customize-heading">
        <div class="profile-customize-heading-copy">
          <span class="profile-customize-sparkle" aria-hidden="true">✧</span>
          <div><h2 id="profile-customize-title">Оформление профиля</h2></div>
        </div>
        <button class="profile-customize-close" type="button" aria-label="Закрыть">×</button>
      </div>
      <p class="profile-customize-description">Выбери предмет — профиль сверху сразу покажет, как это выглядит</p>
      <div class="profile-customize-tabs" role="tablist" aria-label="Категории оформления">
        <button class="profile-customize-tab is-active" type="button" role="tab" aria-selected="true" data-customize-tab="avatars">Аватарки</button>
        <button class="profile-customize-tab" type="button" role="tab" aria-selected="false" data-customize-tab="frames">Рамки</button>
        <button class="profile-customize-tab" type="button" role="tab" aria-selected="false" data-customize-tab="backgrounds">Фоны</button>
      </div>
      <div class="profile-customize-content" role="tabpanel" aria-live="polite">
        <div class="profile-customize-empty"><span aria-hidden="true">✧</span><strong>Каталог скоро появится</strong><small>Раздел «Аватарки» будет добавлен позже</small></div>
      </div>
      <div class="profile-customize-footer">
        <button class="profile-customize-dismiss" type="button">Закрыть</button>
      </div>
    </section>`;
  container.appendChild(overlay);

  const restoreOriginalCover = () => {
    if (!profileCover || backgroundSaved) return;
    if (originalCover) {
      profileCover.classList.add('has-custom-cover');
      profileCover.style.setProperty('--profile-cover-image', `url("${originalCover}")`);
    } else {
      profileCover.classList.remove('has-custom-cover');
      profileCover.style.removeProperty('--profile-cover-image');
    }
  };
  const close = () => {
    restoreOriginalCover();
    overlay.remove();
    if (selectedBackgroundUrl) URL.revokeObjectURL(selectedBackgroundUrl);
    if (onKeydown) document.removeEventListener('keydown', onKeydown);
  };
  overlay.querySelector('.profile-customize-close').addEventListener('click', close);
  overlay.querySelector('.profile-customize-dismiss').addEventListener('click', close);
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });

  const content = overlay.querySelector('.profile-customize-content');
  const labels = {
    avatars: ['Каталог скоро появится', 'Раздел «Аватарки» будет добавлен позже'],
    frames: ['Рамки скоро появятся', 'Раздел «Рамки» будет добавлен позже']
  };

  const showBackgroundPicker = () => {
    content.innerHTML = `
      <div class="profile-background-picker">
        <input class="profile-background-input" type="file" accept="image/jpeg,image/png,image/webp" hidden>
        <button class="profile-background-choose" type="button"><span aria-hidden="true">＋</span> Выбрать из галереи</button>
        <button class="profile-background-apply" type="button" disabled>Установить фон</button>
        <small class="profile-background-hint">JPG, PNG или WebP · до 5 МБ</small>
      </div>`;
    const input = content.querySelector('.profile-background-input');
    const chooseButton = content.querySelector('.profile-background-choose');
    const applyButton = content.querySelector('.profile-background-apply');
    const hint = content.querySelector('.profile-background-hint');

    if (selectedBackgroundFile) {
      applyButton.disabled = false;
      hint.textContent = 'Предпросмотр показан на профиле';
    }

    chooseButton.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        showProfileToast(container, 'Выбери изображение JPG, PNG или WebP');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showProfileToast(container, 'Размер фона не должен превышать 5 МБ');
        return;
      }

      if (selectedBackgroundUrl) URL.revokeObjectURL(selectedBackgroundUrl);
      selectedBackgroundFile = file;
      selectedBackgroundUrl = URL.createObjectURL(file);

      if (profileCover) {
        profileCover.classList.add('has-custom-cover');
        profileCover.style.setProperty('--profile-cover-image', `url("${selectedBackgroundUrl}")`);
      }
      applyButton.disabled = false;
      hint.textContent = 'Предпросмотр показан на профиле';
    });

    applyButton.addEventListener('click', async () => {
      if (!selectedBackgroundFile || applyButton.disabled) return;
      applyButton.disabled = true;
      chooseButton.disabled = true;
      applyButton.textContent = 'Устанавливаем…';
      try {
        const result = await uploadProfileCover(selectedBackgroundFile);
        const latestUser = getUser() || user;
        const updatedUser = { ...latestUser, profile_cover: result.profile_cover };
        setUser(updatedUser);
        backgroundSaved = true;
        close();
        renderProfileScreen(container, updatedUser, onLogout);
        showProfileToast(container, 'Фон профиля установлен');
      } catch (error) {
        console.error('Rebunar: ошибка установки фона профиля:', error);
        applyButton.disabled = false;
        chooseButton.disabled = false;
        applyButton.textContent = 'Повторить установку';
        showProfileToast(container, error.message || 'Не удалось установить фон');
      }
    });
  };

  overlay.querySelectorAll('[data-customize-tab]').forEach(tab => {
    tab.addEventListener('click', () => {
      overlay.querySelectorAll('[data-customize-tab]').forEach(item => {
        const active = item === tab;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-selected', String(active));
      });
      if (tab.dataset.customizeTab === 'backgrounds') {
        showBackgroundPicker();
        return;
      }
      const [title, description] = labels[tab.dataset.customizeTab];
      content.innerHTML = `<div class="profile-customize-empty"><span aria-hidden="true">✧</span><strong>${title}</strong><small>${description}</small></div>`;
    });
  });

  onKeydown = event => {
    if (event.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKeydown);
}

