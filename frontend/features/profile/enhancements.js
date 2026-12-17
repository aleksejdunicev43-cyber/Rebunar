import { openFounderAchievement } from './achievements.js';

/**
 * REBUNAR — PROFILE STATUS / XP / ACHIEVEMENTS / CUSTOMIZATION
 */
export function enhanceProfileScreen(container, user) {
  const details = container.querySelector('.profile-activity');
  const profileCard = container.querySelector('.profile-card');
  if (!details || !profileCard || details.querySelector('.profile-status-card')) return;

  const xp = document.createElement('section');
  xp.className = 'profile-xp-card';
  xp.innerHTML = '<div class="profile-feature-heading"><div><span class="profile-feature-kicker">Игровой профиль</span><strong>Уровень 1</strong></div><span class="profile-xp-value">0 / 100 XP</span></div><div class="profile-xp-track" role="progressbar" aria-label="Опыт до следующего уровня" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="profile-xp-fill"></span></div><p>Система опыта готовится. Начисление XP появится вместе с игровыми действиями.</p>';
  details.appendChild(xp);

  const isFounder = Number(user?.id) === 1;
  const achievements = document.createElement('section');
  achievements.className = 'profile-achievements-card';
  achievements.innerHTML = `
    <div class="profile-feature-heading"><div><span class="profile-feature-kicker">Достижения</span><strong>Твои знаки Rebunar</strong></div><span class="profile-achievements-count">${isFounder ? '1' : '0'}</span></div>
    <div class="profile-achievement-list">
      ${isFounder ? '<button class="profile-achievement is-unlocked profile-achievement-button" type="button" data-achievement="founder"><span class="profile-achievement-icon">★</span><span class="profile-achievement-copy"><strong>Первый пользователь</strong><small>ID #1 · историческое достижение</small></span><span class="profile-achievement-open" aria-hidden="true">›</span></button>' : '<div class="profile-achievement is-locked"><span class="profile-achievement-icon">◇</span><span><strong>Первый пользователь</strong><small>Историческое достижение · ID #1</small></span></div>'}
      <div class="profile-achievement is-locked"><span class="profile-achievement-icon">⬡</span><span><strong>Активный участник</strong><small>Будет открыто за активность</small></span></div>
      <div class="profile-achievement is-locked"><span class="profile-achievement-icon">◇</span><span><strong>Игровой профиль</strong><small>После запуска игровой системы</small></span></div>
    </div>`;
  details.appendChild(achievements);
  if (isFounder) achievements.querySelector('[data-achievement="founder"]')?.addEventListener('click', () => openFounderAchievement(container));
}
