export function createReactionController({
  getOutlet,
  getActiveChat,
  toggleMessageReaction,
  closeMessageSelection,
  fetchVisibleChatHistory,
  renderMessages,
  showStatus
}) {
  let activePicker = null;

  function close() {
    activePicker?.remove();
    activePicker = null;
  }

  function open(row) {
    if (!row || getActiveChat()?.kind === 'favorite') return;
    close();
    const messageId = Number(row.dataset.messageId);
    if (!messageId) return;
    const picker = document.createElement('div');
    picker.className = 'messages-reaction-picker';
    picker.setAttribute('role', 'group');
    picker.setAttribute('aria-label', 'Реакция на сообщение');
    picker.innerHTML = ['👍','❤️','😂','😮','😢','🔥'].map(emoji => '<button type="button" data-reaction-select="' + emoji + '" data-message-id="' + messageId + '">' + emoji + '</button>').join('');
    getOutlet()?.append(picker);
    const rect = row.getBoundingClientRect();
    const width = Math.min(330, window.innerWidth - 20);
    picker.style.width = width + 'px';
    picker.style.left = Math.max(10, Math.min(window.innerWidth - width - 10, rect.left + rect.width / 2 - width / 2)) + 'px';
    picker.style.top = Math.max(10, Math.min(window.innerHeight - 64, rect.top - 58)) + 'px';
    activePicker = picker;
  }

  async function toggle(messageId, emoji, button) {
    const chat = getActiveChat();
    if (!chat?.user_id || chat.kind === 'favorite') return;
    if (button) button.disabled = true;
    try {
      await toggleMessageReaction(messageId, emoji);
      close();
      closeMessageSelection();
      renderMessages(await fetchVisibleChatHistory(chat.user_id), { preserveScroll: true });
    } catch (error) {
      showStatus(getOutlet()?.querySelector('[data-message-list]'), error.message || 'Не удалось поставить реакцию.');
      if (button) button.disabled = false;
    }
  }

  return { open, close, toggle, isOpen: () => Boolean(activePicker) };
}
