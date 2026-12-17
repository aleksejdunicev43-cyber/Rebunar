import { navigate } from '../../app/router.js';

export function openCreatorChoice(container) {
  const overlay=document.createElement('div');
  overlay.className='profile-creator-overlay';
  overlay.innerHTML=[
    '<section class="profile-creator-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-creator-title">',
    '<div class="profile-creator-heading"><div><span class="profile-creator-kicker">REBUNAR / CREATOR</span><h2 id="profile-creator-title">Кем хочешь стать?</h2></div><button class="profile-creator-close" type="button" aria-label="Закрыть">×</button></div>',
    '<button class="profile-creator-option" type="button" data-creator-role="author"><span class="profile-creator-option-icon" aria-hidden="true">✍</span><span><strong>Автор</strong><small>Новеллы, вебтуны и другие истории</small></span><span class="profile-creator-arrow" aria-hidden="true">›</span></button>',
    '<div class="profile-creator-option is-coming"><span class="profile-creator-option-icon" aria-hidden="true">⌘</span><span><strong>Разработчик</strong><small>Игры, приложения и цифровые проекты</small></span><span class="profile-creator-soon">СКОРО</span></div>',
    '</section>'
  ].join('');
  container.appendChild(overlay);
  const close=()=>overlay.remove();
  overlay.querySelector('.profile-creator-close').addEventListener('click',close);
  overlay.addEventListener('click',event=>{if(event.target===overlay)close();});
  overlay.querySelector('[data-creator-role="author"]').addEventListener('click',()=>{close();navigate('reader',{mode:'studio'});});
}
