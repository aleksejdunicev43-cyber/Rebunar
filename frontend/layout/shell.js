/**
 * REBUNAR — APPLICATION SHELL
 * Общая оболочка интерфейса.
 */

import {
  getUser,
  subscribeToAuth
} from '../features/auth/session.js';
import { avatarMarkup } from '../shared/avatar.js?v=avatar-system-20261104-1';

const navIcons = {
  home: '<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>',
  reader: '<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 5.5v16.5M8 7h8M8 11h8"/></svg>',
  communities: '<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  users: '<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5.5a3.5 3.5 0 0 1 0 7M17 15a5.5 5.5 0 0 1 4.5 5"/></svg>',
  more: '<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>'
};

function navButton(route, label) {
  return `
    <button type="button" class="nav-item" data-route="${route}">
      ${navIcons[route] || ''}
      <span>${label}</span>
    </button>
  `;
}


function updateHeaderProfile(root, user) {
  const button = root.querySelector('.header-profile-button');
  if (!button) return;

  button.innerHTML = avatarMarkup(user || {}, { size: 'header', label: 'Мой профиль' });
  const photo = button.querySelector('.rb-avatar__photo');
  if (photo) { photo.loading = 'eager'; photo.fetchPriority = 'high'; }
  button.title = user?.display_name || user?.username || 'Мой профиль';
}

export function createShell(root) {
  root.innerHTML = `
    <div class="app-shell">

      <header class="app-header">
        <div class="header-brand">
          <button
            type="button"
            class="header-profile-button"
            data-route="profile"
            aria-label="Мой профиль"
            title="Мой профиль">
            <span>R</span>
          </button>
        </div>

        <div class="app-wordmark" aria-label="REBUNAR">REBUNAR</div>

      </header>

      <div class="app-layout">

        <aside class="sidebar">
          <nav class="main-navigation" aria-label="Основная навигация">
            <div class="nav-group">
              <span class="nav-group-title">REBUNAR</span>
              ${navButton('home', 'Главная')}
              ${navButton('reader', 'Читалка')}
              ${navButton('communities', 'Сообщества')}
            </div>
            <div class="nav-group">
              <span class="nav-group-title">УЧАСТНИКИ</span>
              ${navButton('users', 'Пользователи')}
            </div>
          </nav>
        </aside>

        <main class="main-content">
          <div id="screen-outlet"></div>
        </main>

        <aside class="context-panel" id="context-panel"></aside>

      </div>

      <nav class="mobile-navigation" aria-label="Основная навигация">
        ${navButton('home', 'Главная')}
        ${navButton('reader', 'Читалка')}
        ${navButton('communities', 'Сообщества')}
        <button type="button" class="nav-item mobile-more-toggle" aria-expanded="false" aria-label="Дополнительные разделы" title="Дополнительно">
          ${navIcons.more}
          <span>Ещё</span>
        </button>
        <div class="mobile-more-menu" hidden>
          ${navButton('users', 'Пользователи')}
        </div>
      </nav>

    </div>
  `;

  updateHeaderProfile(root, getUser());

  root.__rebunarHeaderAuthUnsubscribe?.();
  root.__rebunarHeaderAuthUnsubscribe = subscribeToAuth(user => {
    updateHeaderProfile(root, user);
  });

  return {
    outlet: root.querySelector('#screen-outlet'),
    contextPanel: root.querySelector('#context-panel')
  };
}
