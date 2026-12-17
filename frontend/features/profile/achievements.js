import { copyProfileText, showProfileToast } from './dom.js';

export function openFounderAchievement(container) {
  if (container.querySelector('.profile-achievement-overlay')) return;
  const overlay = document.createElement('div');
  overlay.className = 'profile-achievement-overlay';
  overlay.innerHTML = '<section class="profile-achievement-modal" role="dialog" aria-modal="true" aria-labelledby="founder-achievement-title"><button class="profile-achievement-close" type="button" aria-label="Закрыть">×</button><div class="profile-achievement-emblem" aria-hidden="true">★</div><span class="profile-feature-kicker">ИСТОРИЧЕСКОЕ ДОСТИЖЕНИЕ · ID #1</span><h2 id="founder-achievement-title">Первый пользователь</h2><p>Вы стояли у истоков экосистемы Rebunar. Ваш аккаунт стал первым шагом к созданию пространства для игроков, авторов и поклонников историй.</p><div class="profile-achievement-rarity">ОСНОВАТЕЛЬ СООБЩЕСТВА</div><button class="profile-achievement-share" type="button">Поделиться достижением</button></section>';
  container.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('.profile-achievement-close').addEventListener('click', close);
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  overlay.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
  overlay.querySelector('.profile-achievement-share').addEventListener('click', async event => {
    const textToShare = 'Я получил достижение «Первый пользователь» в Rebunar — я стоял у истоков экосистемы!';
    try {
      if (navigator.share) await navigator.share({ title: 'Моё достижение Rebunar', text: textToShare, url: location.origin });
      else { await copyProfileText(textToShare); showProfileToast(container, 'Текст достижения скопирован'); }
    } catch (error) {
      if (error?.name !== 'AbortError') {
        try { await copyProfileText(textToShare); showProfileToast(container, 'Текст достижения скопирован'); }
        catch { showProfileToast(container, 'Не удалось поделиться достижением'); }
      }
    }
    event.currentTarget.blur();
  });
}
