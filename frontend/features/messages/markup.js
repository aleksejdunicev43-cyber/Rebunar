export function renderReactionChips(message) {
  const groups = Array.isArray(message.reactions) ? message.reactions : [];
  if (!groups.length) return '';
  return '<div class="messages-reaction-list">' + groups.map(group => {
    const names = (group.users || []).join(', ');
    return '<button type="button" class="messages-reaction-chip' + (group.reacted_by_me ? ' is-mine' : '') + '" data-message-reaction="' + escapeHTML(group.emoji) + '" data-message-id="' + Number(message.id) + '" title="' + escapeHTML(names) + '">' + escapeHTML(group.emoji) + ' <small>' + Number(group.count) + '</small></button>';
  }).join('') + '</div>';
}

export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

export function renderTextWithLinks(value) {
  return escapeHTML(value).replace(/(https?:\/\/[^\s<]+)/g, url =>
    `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`
  );
}

export function pollMarkup(poll) {
  if (!poll) return '';
  const total = Number(poll.total_votes || 0);
  const multiple = Boolean(poll.multiple_answers);
  const options = (poll.options || []).map(option => {
    const count = Number(option.votes || 0);
    const percent = total ? Math.round(count * 100 / total) : 0;
    const selected = poll.my_votes?.includes(option.id);
    return `
      <label class="messages-poll-answer ${selected ? 'is-selected' : ''}">
        <input type="${multiple ? 'checkbox' : 'radio'}" name="poll-${Number(poll.id)}" value="${Number(option.id)}" data-poll-option ${selected ? 'checked' : ''}>
        <span class="messages-poll-check" aria-hidden="true"></span>
        <span class="messages-poll-answer-content">
          <span class="messages-poll-answer-text">${escapeHTML(option.text)}</span>
          <span class="messages-poll-result-bar"><i style="width:${percent}%"></i></span>
        </span>
        <span class="messages-poll-count">${count}</span>
      </label>
    `;
  }).join('');
  return `
    <section class="messages-poll-card" data-poll-card="${Number(poll.id)}">
      <div class="messages-poll-card-title"><strong>${escapeHTML(poll.question)}</strong></div>
      <div class="messages-poll-card-subtitle">Опрос • ${multiple ? 'Выберите один или несколько вариантов' : 'Выберите один вариант'}</div>
      <div class="messages-poll-card-options">${options}</div>
    </section>
  `;
}

export function renderReplyQuote(reply) {
  if (!reply?.id) return '';
  const preview = reply.image_url
    ? '<span class="message-reply-quote-media"><img src="' + escapeHTML(reply.image_url) + '" alt=""></span>'
    : '<span class="message-reply-quote-text">' + escapeHTML(reply.text || 'Сообщение') + '</span>';
  return '<button type="button" class="message-reply-quote" data-reply-jump="' + Number(reply.id) + '">' +
    '<span class="message-reply-quote-line"></span><span class="message-reply-quote-content">' +
    '<strong>' + escapeHTML(reply.display_name || 'Пользователь') + '</strong>' + preview +
    '</span></button>';
}


export function renderChatListMarkup({ chats, notes, activeChat, filter, getChatName, avatarMarkup }) {
  const query = filter.trim().toLowerCase();
  const filtered = chats.filter(chat =>
    `${chat.display_name || ''} ${chat.username || ''}`.toLowerCase().includes(query)
  );

  const favoritePreview = notes.length
    ? notes[0].text
    : 'Личные заметки и сохранённые записи';

  const favorite = `
    <button class="messages-room-item messages-favorite-item ${activeChat?.kind === 'favorite' ? 'is-active' : ''}"
      data-open-favorite>
      <span class="messages-favorite-avatar">
        <span class="messages-favorite-symbol">★</span>
      </span>
      <span class="chat-preview-block">
        <span class="chat-row-top">
          <span class="messages-room-name">Избранное</span>
          <time class="chat-time">Личное</time>
        </span>
        <span class="messages-room-preview">${escapeHTML(favoritePreview)}</span>
      </span>
    </button>
  `;

  const rows = filtered.map(chat => {
    const name = getChatName(chat);
    const avatar = avatarMarkup(chat, { size: 'chat' });

    return `
      <div class="messages-chat-row">
        <button type="button" class="messages-chat-delete" data-delete-chat="${Number(chat.user_id)}"
          aria-label="Удалить переписку" title="Удалить переписку">🗑</button>
        <button type="button" class="messages-room-item ${activeChat?.user_id === chat.user_id ? 'is-active' : ''}"
          data-open-chat="${Number(chat.user_id)}">
          ${avatar}
          <span class="chat-preview-block">
            <span class="chat-row-top">
              <span class="messages-room-name">${escapeHTML(name)}</span>
              <time class="chat-time">${escapeHTML(chat.created_at || '')}</time>
            </span>
            <span class="messages-room-preview">${escapeHTML(chat.last_message || 'Начните переписку')}</span>
          </span>
        </button>
      </div>
    `;
  }).join('');

  return favorite + (rows || (
    query ? '<div class="messages-status">Ничего не найдено</div>' :
    '<div class="messages-status">Пока нет переписок</div>'
  ));
}


export function renderMessageMarkup({ message, myId, getUser, avatarMarkup }) {
  const isOwn = Number(message.sender_id) === myId;
  // Для своих сообщений используем актуальную сессию: серверная история
  // может содержать старый снимок профиля, если аватар/рамка менялись позже.
  const profile = (isOwn ? getUser() : null) || message;
  const avatar = avatarMarkup(profile, { size: 'message' });

  return `
    <div class="message-row ${isOwn ? 'is-own' : 'is-incoming'}" data-message-pressable data-message-id="${Number(message.id)}">
      ${avatar}
      <div class="message-content">
        <div class="messages-bubble">
          ${renderReplyQuote(message.reply_to)}
          ${message.image_url ? `<a class="message-image-link" href="${escapeHTML(message.image_url)}" target="_blank" rel="noopener"><img class="message-image" src="${escapeHTML(message.image_url)}" alt="Фотография" loading="lazy"></a>` : ''}
          ${message.audio_url ? `<audio class="message-audio" controls preload="metadata" src="${escapeHTML(message.audio_url)}"></audio>` : ''}
          ${message.video_url ? `<video class="message-video" controls playsinline preload="metadata" src="${escapeHTML(message.video_url)}"></video>` : ''}
          ${message.poll ? pollMarkup(message.poll) : ''}
          ${message.text && message.text !== '[Фото]' && message.text !== '[Видео]' ? `<div class="message-text">${renderTextWithLinks(message.text)}</div>` : ''}
          ${renderReactionChips(message)}
        </div>
        <time class="message-time">${escapeHTML(message.created_at || '')}</time>
      </div>
    </div>
  `;
}

export function renderFavoriteNoteMarkup(note) {
  return `
    <div class="messages-favorite-row" data-note-pressable data-message-id="${Number(note.id)}">
      <article class="messages-favorite-note">
        ${note.image_url ? `<img class="messages-favorite-image" src="${escapeHTML(note.image_url)}" alt="Сохранённое фото" loading="lazy">` : ''}
        ${note.text && note.text !== '[Фото]' ? `<p>${renderTextWithLinks(note.text)}</p>` : ''}
        <div class="messages-favorite-note-footer">
          <time>${escapeHTML(note.created_at || '')}</time>
        </div>
      </article>
    </div>
  `;
}
