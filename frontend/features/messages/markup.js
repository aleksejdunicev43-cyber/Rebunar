
function renderReactionChips(message) {
  const groups = Array.isArray(message.reactions) ? message.reactions : [];
  if (!groups.length) return '';
  return '<div class="messages-reaction-list">' + groups.map(group => {
    const names = (group.users || []).join(', ');
    return '<button type="button" class="messages-reaction-chip' + (group.reacted_by_me ? ' is-mine' : '') + '" data-message-reaction="' + escapeHTML(group.emoji) + '" data-message-id="' + Number(message.id) + '" title="' + escapeHTML(names) + '">' + escapeHTML(group.emoji) + ' <small>' + Number(group.count) + '</small></button>';
  }).join('') + '</div>';
}


const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);


function renderTextWithLinks(value) {
  return escapeHTML(value).replace(/(https?:\/\/[^\s<]+)/g, url =>
    `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`
  );
}


function pollMarkup(poll) {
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

let messageHoldTimer = null;
let messageHoldState = null;
let messageSelectionActive = false;
let suppressMessageClickFor = null;

}
function renderReplyQuote(reply) {
  if (!reply?.id) return '';
  const preview = reply.image_url
    ? '<span class="message-reply-quote-media"><img src="' + escapeHTML(reply.image_url) + '" alt=""></span>'
    : '<span class="message-reply-quote-text">' + escapeHTML(reply.text || 'Сообщение') + '</span>';
  return '<button type="button" class="message-reply-quote" data-reply-jump="' + Number(reply.id) + '">' +
    '<span class="message-reply-quote-line"></span><span class="message-reply-quote-content">' +
    '<strong>' + escapeHTML(reply.display_name || 'Пользователь') + '</strong>' + preview +
    '</span></button>';
}

