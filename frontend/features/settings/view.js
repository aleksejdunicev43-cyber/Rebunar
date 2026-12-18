/**
 * REBUNAR — SETTINGS
 * Центральный раздел настроек приложения.
 */

import { openCreatorChoice } from '../profile/view.js';
import { navigate } from '../../app/router.js';
import { openMatrixEditor, openSecurityEditor } from './dialogs.js';

export function renderSettingsScreen(outlet) {
  outlet.innerHTML = `
    <section class="screen settings-screen">
      <div class="settings-heading">
        <button class="settings-breadcrumb" type="button" data-route="profile"
          aria-label="Вернуться в профиль" title="Вернуться в профиль">
          <span class="settings-breadcrumb-arrow" aria-hidden="true">↩</span>
          <span class="settings-eyebrow">REBUNAR / CONTROL</span>
        </button>
        <h1>Настройки</h1>
        <p>Управление аккаунтом и приложением</p>
      </div>

      <div class="settings-section">
        <h2>Создание</h2>
        <p>Инструменты для авторов и разработчиков</p>
      </div>
      <div class="settings-list">
        <button class="settings-item" type="button" data-action="creator">
          <span class="settings-icon">✦</span>
          <span class="settings-item-content">
            <strong>Кабинет автора</strong>
            <small>Создание новелл, вебтунов и других историй</small>
          </span>
          <span class="settings-arrow">›</span>
        </button>
      </div>

      <div class="settings-section">
        <h2>Аккаунт</h2>
        <p>Личные данные и защита учётной записи</p>
      </div>
      <div class="settings-list">
        <button class="settings-item" type="button" data-action="edit-profile">
          <span class="settings-icon">✎</span>
          <span class="settings-item-content">
            <strong>Изменить профиль</strong>
            <small>Имя, аватар и описание «О себе»</small>
          </span>
          <span class="settings-arrow">›</span>
        </button>

        <button class="settings-item" type="button" data-action="security">
          <span class="settings-icon">◇</span>
          <span class="settings-item-content">
            <strong>Безопасность</strong>
            <small>Пароль и защита аккаунта</small>
          </span>
          <span class="settings-arrow">›</span>
        </button>

        <div class="settings-item settings-item-disabled" aria-disabled="true">
          <span class="settings-icon">◇</span>
          <span class="settings-item-content">
            <strong>Приватность</strong>
            <small>Управление видимостью профиля и данных · будет добавлено</small>
          </span>
          <span class="settings-status">СКОРО</span>
        </div>

        <div class="settings-item settings-item-disabled" aria-disabled="true">
          <span class="settings-icon">♢</span>
          <span class="settings-item-content">
            <strong>Уведомления</strong>
            <small>Настройки оповещений · будут добавлены</small>
          </span>
          <span class="settings-status">СКОРО</span>
        </div>

        <div class="settings-item settings-item-disabled" aria-disabled="true">
          <span class="settings-icon">?</span>
          <span class="settings-item-content">
            <strong>Помощь и поддержка</strong>
            <small>Справка и связь с командой Rebunar · будет добавлено</small>
          </span>
          <span class="settings-status">СКОРО</span>
        </div>

        <button class="settings-item" type="button" data-action="matrix">
          <span class="settings-icon settings-icon-matrix">
            <img src="https://upload.wikimedia.org/wikipedia/commons/7/7c/Matrix_icon.svg"
              alt="Официальный символ Matrix" width="26" height="30" loading="lazy">
          </span>
          <span class="settings-item-content">
            <strong>Matrix и E2EE</strong>
            <small>Защищённые сообщения и сквозное шифрование</small>
          </span>
          <span class="settings-arrow">›</span>
        </button>

        <button class="settings-item" type="button" data-route="statistics">
          <span class="settings-icon">▥</span>
          <span class="settings-item-content">
            <strong>Статистика Rebunar</strong>
            <small>Регистрации и активность платформы</small>
          </span>
          <span class="settings-arrow">›</span>
        </button>

      </div>
    </section>
  `;

  outlet.querySelector('[data-action="creator"]')
    .addEventListener('click', () => openCreatorChoice(outlet));

  outlet.querySelector('[data-action="edit-profile"]')
    .addEventListener('click', () => {
      navigate('profile', { editProfile: true });
    });

  outlet.querySelector('[data-action="security"]')
    .addEventListener('click', () => {
      openSecurityEditor(outlet);
    });

  outlet.querySelector('[data-action="matrix"]')
    .addEventListener('click', () => {
      openMatrixEditor(outlet);
    });
}


