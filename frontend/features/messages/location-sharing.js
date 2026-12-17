export function createLocationSharingController({
  getOutlet,
  getActiveChat,
  showStatus,
  createSelfNote,
  getSelfNotes,
  sendMessage,
  fetchVisibleChatHistory,
  renderMessages,
  renderFavoriteNotes,
  renderChatList,
  loadChats,
  setNotes
}) {
  async function shareCurrentLocation(button) {
    const currentChat = getActiveChat();
    const target = currentChat ? { ...currentChat } : null;
    const list = getOutlet()?.querySelector('[data-message-list]');
    if (!target || (!target.user_id && target.kind !== 'favorite')) return;
    if (!navigator.geolocation?.getCurrentPosition) {
      showStatus(list, 'Геолокация недоступна. Проверь разрешения браузера или приложения.');
      return;
    }
    button.disabled = true;
    try {
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
      });
      const latitude = Number(position.coords.latitude.toFixed(6));
      const longitude = Number(position.coords.longitude.toFixed(6));
      const mapUrl = 'https://www.google.com/maps/search/?api=1&query=' + latitude + '%2C' + longitude;
      const accuracy = Math.max(1, Math.round(position.coords.accuracy || 0));
      const message = '📍 Моё местоположение\\n' + mapUrl + '\\nТочность: примерно ' + accuracy + ' м';
      if (target.kind === 'favorite') {
        await createSelfNote(message);
        setNotes(await getSelfNotes());
        if (getActiveChat()?.kind === 'favorite') renderFavoriteNotes();
        renderChatList(getOutlet()?.querySelector('[data-chat-search]')?.value || '');
      } else {
        await sendMessage(target.user_id, message);
        if (getActiveChat()?.user_id === target.user_id) renderMessages(await fetchVisibleChatHistory(target.user_id));
        await loadChats();
      }
    } catch (error) {
      const messages = {
        1: 'Доступ к местоположению запрещён. Разреши геолокацию в настройках браузера или приложения.',
        2: 'Не удалось определить местоположение. Проверь GPS и подключение к интернету.',
        3: 'Определение местоположения заняло слишком много времени. Попробуй ещё раз.'
      };
      showStatus(getOutlet()?.querySelector('[data-message-list]'), messages[error?.code] || 'Не удалось отправить местоположение.');
    } finally {
      button.disabled = false;
    }
  }

  return { shareCurrentLocation };
}
