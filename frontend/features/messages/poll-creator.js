export function closePollCreator(outlet) {
  outlet?.querySelector('[data-poll-creator]')?.remove();
}

export function openPollCreator(outlet, activeChat) {
  if (!activeChat?.user_id || activeChat.kind === 'favorite') return;
  closePollCreator(outlet);
  const overlay = document.createElement('div');
  overlay.className = 'messages-poll-creator';
  overlay.dataset.pollCreator = '1';
  overlay.innerHTML = `
    <form class="messages-poll-form" data-poll-form>
      <header class="messages-poll-header">
        <button type="button" data-poll-close aria-label="Закрыть">×</button>
        <span>Новый опрос</span>
      </header>
      <div class="messages-poll-editor-body">
        <label class="messages-poll-label" for="messages-poll-question">Вопрос</label>
        <textarea id="messages-poll-question" name="question" maxlength="300" placeholder="Задать вопрос" required></textarea>
        <label class="messages-poll-label messages-poll-options-label">Варианты</label>
        <div class="messages-poll-options" data-poll-options>
          <div class="messages-poll-option-row"><input name="option" maxlength="120" placeholder="Вариант 1"><button type="button" data-remove-poll-option aria-label="Удалить вариант">×</button></div>
          <div class="messages-poll-option-row"><input name="option" maxlength="120" placeholder="Вариант 2"><button type="button" data-remove-poll-option aria-label="Удалить вариант">×</button></div>
        </div>
      </div>
      <footer class="messages-poll-footer">
        <label class="messages-poll-multiple">
          <span>Разрешить несколько голосов</span>
          <input type="checkbox" name="multiple_answers" checked>
          <i aria-hidden="true"></i>
        </label>
        <button type="submit" class="messages-poll-submit">Отправить</button>
      </footer>
    </form>
  `;
  outlet?.querySelector('[data-conversation]')?.append(overlay);
  overlay.querySelector('[name="question"]')?.focus();
}
