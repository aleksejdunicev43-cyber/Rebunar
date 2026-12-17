import { api } from '../../shared/api/client.js';

export function getChats() {
  return api.get('/messages/chats');
}

export function searchUsers(query) {
  return api.get(`/users/search?q=${encodeURIComponent(query)}`);
}

export async function getChatHistory(userId, { beforeId = null, limit = 50 } = {}) {
  const params = new URLSearchParams({
    chat_with_id: String(userId),
    limit: String(limit)
  });
  if (beforeId !== null && beforeId !== undefined) {
    params.set('before_id', String(beforeId));
  }

  const result = await api.get(`/messages/history?${params.toString()}`);
  // Accept the legacy array response during a rolling deployment.
  if (Array.isArray(result)) {
    result.hasMore = false;
    return result;
  }

  const messages = Array.isArray(result?.messages) ? result.messages : [];
  messages.hasMore = Boolean(result?.has_more);
  messages.nextBeforeId = result?.next_before_id ?? messages[0]?.id ?? null;
  return messages;
}

export function getChatPresence(userId) {
  return api.get(`/users/${encodeURIComponent(userId)}/profile`);
}

export function sendMessage(receiverId, message, replyToId = null) {
  return api.post('/messages/send', {
    receiver_id: Number(receiverId),
    text: message,
    reply_to_id: replyToId ? Number(replyToId) : null
  });
}

export function uploadMessageImage(receiverId, file, replyToId = null) {
  const form = new FormData();
  form.append('receiver_id', String(Number(receiverId)));
  if (replyToId) form.append('reply_to_id', String(Number(replyToId)));
  form.append('image', file);
  return api.upload('/messages/image', form);
}

export function getSelfNotes() {
  return api.get('/messages/self');
}

export function createSelfNote(message) {
  return api.post('/messages/self', { text: message });
}

export function deleteSelfNote(noteId) {
  return api.delete(`/messages/self/${Number(noteId)}`);
}

export function deleteSelectedMessages(chatWithId, messageIds, scope) {
  return api.post('/messages/delete', { chat_with_id: Number(chatWithId), message_ids: messageIds.map(Number), scope });
}

export function deleteSelectedSelfNotes(messageIds) {
  return api.post('/messages/self/delete', { message_ids: messageIds.map(Number) });
}


export function uploadSelfImage(file) {
  const form = new FormData();
  form.append('image', file);
  return api.upload('/messages/self/image', form);
}


export function hideChat(userId) {
  return api.delete(`/messages/chats/${Number(userId)}`);
}

export function uploadMessageAudio(receiverId, file) {
  const form = new FormData();
  form.append('receiver_id', String(Number(receiverId)));
  form.append('audio', file);
  return api.upload('/messages/audio', form);
}

export function createMessagePoll(receiverId, question, options, multipleAnswers) {
  return api.post('/messages/polls', {
    receiver_id: Number(receiverId), question, options,
    multiple_answers: Boolean(multipleAnswers)
  });
}

export function voteMessagePoll(pollId, optionIds) {
  return api.post(`/messages/polls/${Number(pollId)}/vote`, {
    option_ids: optionIds.map(Number)
  });
}


export function uploadMessageVideo(receiverId, file, replyToId = null) {
  const form = new FormData();
  form.append('receiver_id', String(Number(receiverId)));
  if (replyToId) form.append('reply_to_id', String(Number(replyToId)));
  form.append('video', file);
  return api.upload('/messages/video', form);
}

export function toggleMessageReaction(messageId, emoji) {
  return api.post('/messages/' + Number(messageId) + '/reactions', { emoji });
}
