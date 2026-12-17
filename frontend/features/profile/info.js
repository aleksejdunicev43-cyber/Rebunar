import { escapeHTML, copyProfileText, showProfileToast } from './dom.js';

export function openProfileInfo(container, user) {
  if (container.querySelector('.profile-info-overlay')) return;
  const overlay = document.createElement('div');
  overlay.className = 'profile-info-overlay';
  const displayName = user.display_name || user.username || 'Пользователь';
  const username = user.username || '—';
  const userId = user.id !== undefined && user.id !== null ? String(user.id) : '—';
  overlay.innerHTML = `
    <section class="profile-info-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-info-title">
      <div class="profile-info-heading">
        <div><span class="profile-info-kicker">REBUNAR / PROFILE</span><h2 id="profile-info-title">Информация о профиле</h2></div>
        <button class="profile-info-close" type="button" aria-label="Закрыть">×</button>
      </div>
      <p class="profile-info-description">Твой профиль — это твоя личная страница в экосистеме Rebunar.</p>
      <div class="profile-info-row"><span>Имя</span><strong>${escapeHTML(displayName)}</strong><button class="profile-info-copy" type="button" data-copy-profile-value="${escapeHTML(displayName)}" aria-label="Скопировать имя" title="Скопировать имя"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"></path></svg></button></div>
      <div class="profile-info-row"><span>Логин</span><strong>@${escapeHTML(username)}</strong><button class="profile-info-copy" type="button" data-copy-profile-value="${escapeHTML("@" + username)}" aria-label="Скопировать логин" title="Скопировать логин"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"></path></svg></button></div>
      <div class="profile-info-row"><span>ID аккаунта</span><strong>${escapeHTML(userId)}</strong><button class="profile-info-copy" type="button" data-copy-profile-value="${escapeHTML(userId)}" aria-label="Скопировать ID" title="Скопировать ID" ${user.id === undefined || user.id === null ? "disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"></path></svg></button></div>
      <button class="profile-info-done" type="button">Понятно</button>
    </section>`;
  container.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('.profile-info-close').addEventListener('click', close);
  overlay.querySelector('.profile-info-done').addEventListener('click', close);
  overlay.querySelectorAll('[data-copy-profile-value]').forEach(button => {
    button.addEventListener('click', async () => {
      try {
        await copyProfileText(button.dataset.copyProfileValue || '');
        showProfileToast(container, 'Скопировано в буфер обмена');
      } catch (error) {
        console.warn('Rebunar: не удалось скопировать данные профиля:', error);
        showProfileToast(container, 'Не удалось скопировать');
      }
    });
  });
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  overlay.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
}
