import { avatarMarkup } from '../../shared/avatar.js?v=avatar-system-20261104-1';
/**
 * REBUNAR — COMMUNITIES & CREATOR FEED
 * Реальная лента использует существующие /api/communities и /api/posts.
 */

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

const postActionsMarkup = post => post.is_owner ? `
  <div class="creator-post-actions">
    <button type="button" data-edit-post="${Number(post.id)}">Редактировать</button>
    <button type="button" data-delete-post="${Number(post.id)}">Удалить</button>
  </div>
  <form class="creator-post-edit" data-edit-form="${Number(post.id)}" hidden>
    <label>Заголовок<input data-edit-title maxlength="200" value="${escapeHTML(post.title || '')}"></label>
    <label>Текст<textarea data-edit-text maxlength="10000" rows="5">${escapeHTML(post.body || '')}</textarea></label>
    <div><button type="button" data-save-post="${Number(post.id)}">Сохранить</button><button type="button" data-cancel-post="${Number(post.id)}">Отмена</button></div>
    <span data-edit-status role="status"></span>
  </form>
` : '';

const commentThreadMarkup = postId => `
  <section class="post-comments" data-comments-post="${Number(postId)}">
    <button type="button" class="post-comments-toggle" data-load-comments="${Number(postId)}" aria-expanded="false">Комментарии</button>
    <div class="post-comments-panel" data-comments-panel="${Number(postId)}" hidden>
      <div class="post-comments-list" data-comments-list="${Number(postId)}"><span class="post-comments-muted">Загружаем комментарии…</span></div>
      <button type="button" class="post-comments-more" data-comments-more="${Number(postId)}" hidden>Показать ещё</button>
      <form class="post-comment-form" data-comment-form="${Number(postId)}">
        <textarea name="text" maxlength="3000" rows="2" placeholder="Написать комментарий…" required></textarea>
        <div><span class="post-comment-status" data-comment-status="${Number(postId)}" role="status"></span><button type="submit">Отправить</button></div>
      </form>
    </div>
  </section>
`;

const commentMarkup = comment => `
  <article class="post-comment" data-comment-id="${Number(comment.id)}">
    <div class="post-comment-heading">
      <strong>${escapeHTML(comment.author || 'Участник')}</strong>
      <time>${escapeHTML(formatDate(comment.created_at))}</time>
      ${comment.updated_at ? '<span class="post-comment-edited">изменён</span>' : ''}
    </div>
    <p data-comment-body>${escapeHTML(comment.body || '')}</p>
    ${comment.is_owner ? `<div class="post-comment-actions">
      <button type="button" data-edit-comment="${Number(comment.id)}">Изменить</button>
      <button type="button" data-delete-comment="${Number(comment.id)}">Удалить</button>
    </div>
    <form class="post-comment-edit" data-comment-edit-form="${Number(comment.id)}" hidden>
      <textarea maxlength="3000" rows="2">${escapeHTML(comment.body || '')}</textarea>
      <button type="submit">Сохранить</button>
      <button type="button" data-cancel-comment="${Number(comment.id)}">Отмена</button>
      <span role="status"></span>
    </form>` : ''}
  </article>
`;

const formatDate = value => {
  if (!value) return '';
  const date = new Date(value.includes?.('Z') ? value : value.replace(' ', 'T') + 'Z');
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('ru-RU', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
};

async function requestJSON(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Не удалось выполнить запрос');
  return data;
}

export async function renderCommunitiesScreen(outlet) {
  outlet.innerHTML = `
    <section class="screen communities-screen">
      <header class="communities-hero">
        <span class="communities-eyebrow">REBUNAR / CREATORS</span>
        <h1>Сообщества</h1>
        <p>Работы авторов, идеи, новеллы и игровые проекты — в одном месте.</p>
      </header>
      <div class="communities-toolbar">
        <div class="communities-tabs" role="tablist" aria-label="Лента">
          <button class="community-tab is-active" data-feed="all">Все публикации</button>
          <button class="community-tab" data-feed="groups">Сообщества</button>
        </div>
        <button class="community-create-button" id="community-compose">＋ Опубликовать</button>
      </div>
      <div class="communities-compose" id="community-compose-panel" hidden>
        <label for="community-post-title">Заголовок</label>
        <input id="community-post-title" maxlength="200" placeholder="Название работы или публикации">
        <label for="community-post-text">Текст</label>
        <textarea id="community-post-text" maxlength="10000" rows="4" placeholder="Расскажи о своей работе, новелле или проекте..."></textarea>
        <label for="community-post-group">Опубликовать в</label>
        <select id="community-post-group"><option value="">Общая лента</option></select>
        <div class="community-compose-actions">
          <span id="community-post-status" role="status"></span>
          <button id="community-publish">Опубликовать</button>
        </div>
      </div>
      <div class="communities-content" id="communities-content">
        <div class="community-loading">Загружаем публикации Rebunar…</div>
      </div>
    </section>
  `;

  const content = outlet.querySelector('#communities-content');
  const compose = outlet.querySelector('#community-compose-panel');
  const groupSelect = outlet.querySelector('#community-post-group');
  let communities = [];
  let postsCache = [];
  let activeFeed = 'all';

  const load = async () => {
    content.innerHTML = '<div class="community-loading">Обновляем ленту…</div>';
    try {
      const [posts, groups] = await Promise.all([
        requestJSON('/api/posts'),
        requestJSON('/api/communities')
      ]);
      postsCache = posts;
      communities = groups;
      groupSelect.innerHTML = '<option value="">Общая лента</option>' +
        groups.map(group => `<option value="${Number(group.id)}">${escapeHTML(group.name)}</option>`).join('');
      renderFeed(posts);
    } catch (error) {
      content.innerHTML = `<div class="community-empty"><strong>Не удалось загрузить ленту</strong><p>${escapeHTML(error.message)}</p><button id="community-retry">Повторить</button></div>`;
      content.querySelector('#community-retry')?.addEventListener('click', load);
    }
  };

  function renderFeed(posts) {
    if (activeFeed === 'groups') {
      content.innerHTML = '<div class="community-group-grid">' + communities.map(group => `
        <article class="community-group-card">
          <span class="community-group-mark">◈</span>
          <h2>${escapeHTML(group.name)}</h2>
          <p>${escapeHTML(group.description || 'Сообщество Rebunar')}</p>
          <button data-open-group="${escapeHTML(group.slug)}">Открыть ленту</button>
        </article>
      `).join('') + '</div>';
      return;
    }

    if (!posts.length) {
      content.innerHTML = '<div class="community-empty"><span>✦</span><strong>Лента пока начинается с тебя</strong><p>Опубликуй первую работу, идею или новеллу — пусть её увидят другие участники.</p><button id="community-first-post">Создать публикацию</button></div>';
      content.querySelector('#community-first-post')?.addEventListener('click', () => {
        compose.hidden = false;
        outlet.querySelector('#community-post-title').focus();
      });
      return;
    }

    content.innerHTML = posts.map(post => `
      <article class="creator-post">
        <div class="creator-post-top">
          ${avatarMarkup(post, { size: 'community' })}
          <div class="creator-author"><strong>${escapeHTML(post.author || 'Автор Rebunar')}</strong><span>${escapeHTML(post.community_name || 'Общая лента')} · ${escapeHTML(formatDate(post.created_at))}</span></div>
          <span class="creator-post-type">ПУБЛИКАЦИЯ</span>
        </div>
        ${post.title ? `<h2>${escapeHTML(post.title)}</h2>` : ''}
        <p class="creator-post-body">${escapeHTML(post.body || '')}</p>
        <div class="creator-post-footer">
          <span>REBUNAR / CREATOR SPACE</span>
          <button class="creator-support-button" disabled title="Платежи подключим после юридической и технической подготовки">♡ Поддержать автора · скоро</button>
        </div>
        ${postActionsMarkup(post)}
        ${commentThreadMarkup(post.id)}
      </article>
    `).join('');
  }

  outlet.querySelectorAll('[data-feed]').forEach(button => {
    button.addEventListener('click', () => {
      activeFeed = button.dataset.feed;
      outlet.querySelectorAll('[data-feed]').forEach(tab => tab.classList.toggle('is-active', tab === button));
      load();
    });
  });

  outlet.querySelector('#community-compose').addEventListener('click', () => {
    compose.hidden = !compose.hidden;
    if (!compose.hidden) outlet.querySelector('#community-post-title').focus();
  });

  outlet.querySelector('#community-publish').addEventListener('click', async () => {
    const title = outlet.querySelector('#community-post-title').value.trim();
    const text = outlet.querySelector('#community-post-text').value.trim();
    const community_id = groupSelect.value ? Number(groupSelect.value) : null;
    const status = outlet.querySelector('#community-post-status');
    if (!title && !text) { status.textContent = 'Добавь заголовок или текст.'; return; }
    const button = outlet.querySelector('#community-publish');
    button.disabled = true;
    status.textContent = 'Публикуем…';
    try {
      await requestJSON('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, text, community_id })
      });
      outlet.querySelector('#community-post-title').value = '';
      outlet.querySelector('#community-post-text').value = '';
      status.textContent = 'Публикация добавлена.';
      compose.hidden = true;
      activeFeed = 'all';
      outlet.querySelectorAll('[data-feed]').forEach(tab => tab.classList.toggle('is-active', tab.dataset.feed === 'all'));
      await load();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  const commentState = new Map();

  async function loadComments(postId, beforeId = null, append = false) {
    const list = content.querySelector('[data-comments-list="' + postId + '"]');
    const more = content.querySelector('[data-comments-more="' + postId + '"]');
    if (!list) return;
    if (!append) list.innerHTML = '<span class="post-comments-muted">Загружаем комментарии…</span>';
    try {
      const params = new URLSearchParams({ limit: '30' });
      if (beforeId) params.set('before_id', String(beforeId));
      const data = await requestJSON('/api/posts/' + postId + '/comments?' + params.toString());
      const previous = append ? list.innerHTML : '';
      list.innerHTML = previous + (data.comments.length ? data.comments.map(commentMarkup).join('') : (append ? '' : '<span class="post-comments-muted">Пока нет комментариев. Начни обсуждение.</span>'));
      commentState.set(Number(postId), { beforeId: data.next_before_id, hasMore: data.has_more });
      if (more) more.hidden = !data.has_more;
    } catch (error) {
      list.innerHTML = '<span class="post-comments-error">' + escapeHTML(error.message) + '</span>';
    }
  }

  content.addEventListener('click', async event => {
    const loadButton = event.target.closest('[data-load-comments]');
    if (loadButton) {
      const postId = Number(loadButton.dataset.loadComments);
      const panel = content.querySelector('[data-comments-panel="' + postId + '"]');
      const opening = panel.hidden;
      panel.hidden = !opening;
      loadButton.setAttribute('aria-expanded', String(opening));
      if (opening && !commentState.has(postId)) await loadComments(postId);
      return;
    }

    const moreButton = event.target.closest('[data-comments-more]');
    if (moreButton) {
      const postId = Number(moreButton.dataset.commentsMore);
      const state = commentState.get(postId);
      if (state?.hasMore && state.beforeId) await loadComments(postId, state.beforeId, true);
      return;
    }

    const editCommentButton = event.target.closest('[data-edit-comment]');
    if (editCommentButton) {
      const form = content.querySelector('[data-comment-edit-form="' + editCommentButton.dataset.editComment + '"]');
      if (form) form.hidden = !form.hidden;
      return;
    }

    const cancelCommentButton = event.target.closest('[data-cancel-comment]');
    if (cancelCommentButton) {
      const form = content.querySelector('[data-comment-edit-form="' + cancelCommentButton.dataset.cancelComment + '"]');
      if (form) form.hidden = true;
      return;
    }

    const deleteCommentButton = event.target.closest('[data-delete-comment]');
    if (deleteCommentButton) {
      if (!window.confirm('Удалить комментарий?')) return;
      const commentId = Number(deleteCommentButton.dataset.deleteComment);
      const article = deleteCommentButton.closest('[data-comment-id]');
      deleteCommentButton.disabled = true;
      try {
        await requestJSON('/api/comments/' + commentId, { method: 'DELETE' });
        article?.remove();
      } catch (error) {
        window.alert(error.message);
        deleteCommentButton.disabled = false;
      }
      return;
    }

    const editButton = event.target.closest('[data-edit-post]');
    const saveButton = event.target.closest('[data-save-post]');
    const cancelButton = event.target.closest('[data-cancel-post]');
    const deleteButton = event.target.closest('[data-delete-post]');

    if (editButton) {
      const form = content.querySelector('[data-edit-form="' + editButton.dataset.editPost + '"]');
      if (form) form.hidden = !form.hidden;
      return;
    }

    if (cancelButton) {
      const form = content.querySelector('[data-edit-form="' + cancelButton.dataset.cancelPost + '"]');
      if (form) form.hidden = true;
      return;
    }

    if (saveButton) {
      const post = postsCache.find(item => Number(item.id) === Number(saveButton.dataset.savePost));
      const form = content.querySelector('[data-edit-form="' + saveButton.dataset.savePost + '"]');
      if (!post || !form) return;
      const title = form.querySelector('[data-edit-title]').value.trim();
      const text = form.querySelector('[data-edit-text]').value.trim();
      const status = form.querySelector('[data-edit-status]');
      if (!title && !text) { status.textContent = 'Публикация не может быть пустой.'; return; }
      saveButton.disabled = true;
      status.textContent = 'Сохраняем…';
      try {
        await requestJSON('/api/posts/' + post.id, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, text })
        });
        await load();
      } catch (error) {
        status.textContent = error.message;
        saveButton.disabled = false;
      }
      return;
    }

    if (deleteButton) {
      const postId = Number(deleteButton.dataset.deletePost);
      if (!window.confirm('Удалить эту публикацию? Это действие нельзя отменить.')) return;
      deleteButton.disabled = true;
      try {
        await requestJSON('/api/posts/' + postId, { method: 'DELETE' });
        await load();
      } catch (error) {
        window.alert(error.message);
        deleteButton.disabled = false;
      }
      return;
    }

    const button = event.target.closest('[data-open-group]');
    if (!button) return;
    const slug = button.dataset.openGroup;
    content.innerHTML = '<div class="community-loading">Открываем сообщество…</div>';
    try {
      const [posts, membership] = await Promise.all([
        requestJSON('/api/posts?community=' + encodeURIComponent(slug)),
        requestJSON('/api/membership/' + encodeURIComponent(slug))
      ]);
      const group = communities.find(item => item.slug === slug);
      content.innerHTML = `
        <div class="community-detail-head">
          <button id="community-back">← К сообществам</button>
          <h2>${escapeHTML(group?.name || 'Сообщество')}</h2>
          <p>${escapeHTML(group?.description || '')}</p>
          <span>Участников: ${Number(membership.count) || 0}</span>
          <button id="community-join">${membership.joined ? 'Покинуть сообщество' : 'Вступить'}</button>
        </div>
        ${posts.length ? posts.map(post => `<article class="creator-post"><div class="creator-post-top">${avatarMarkup(post, { size: 'community' })}<div class="creator-author"><strong>${escapeHTML(post.author || 'Автор')}</strong><span>${escapeHTML(formatDate(post.created_at))}</span></div></div><h2>${escapeHTML(post.title || 'Публикация')}</h2><p class="creator-post-body">${escapeHTML(post.body || '')}</p>${postActionsMarkup(post)}${commentThreadMarkup(post.id)}</article>`).join('') : '<div class="community-empty">Здесь пока нет публикаций.</div>'}
      `;
      content.querySelector('#community-back').addEventListener('click', () => renderFeed(postsCache));
      content.querySelector('#community-join').addEventListener('click', async event => {
        const joinButton = event.currentTarget;
        joinButton.disabled = true;
        try {
          const result = await requestJSON('/api/' + (membership.joined ? 'leave/' : 'join/') + encodeURIComponent(slug), { method: 'POST' });
          membership.joined = result.joined;
          membership.count = result.count;
          joinButton.textContent = result.joined ? 'Покинуть сообщество' : 'Вступить';
          content.querySelector('.community-detail-head span').textContent = 'Участников: ' + result.count;
        } catch (error) {
          joinButton.textContent = error.message;
        } finally { joinButton.disabled = false; }
      });
    } catch (error) {
      content.innerHTML = `<div class="community-empty">${escapeHTML(error.message)}</div>`;
    }
  });

  content.addEventListener('submit', async event => {
    const commentForm = event.target.closest('[data-comment-form]');
    const editForm = event.target.closest('[data-comment-edit-form]');
    if (commentForm) {
      event.preventDefault();
      const postId = Number(commentForm.dataset.commentForm);
      const field = commentForm.querySelector('textarea');
      const status = content.querySelector('[data-comment-status="' + postId + '"]');
      const submit = commentForm.querySelector('button[type="submit"]');
      const text = field.value.trim();
      if (!text) return;
      submit.disabled = true;
      status.textContent = 'Отправляем…';
      try {
        await requestJSON('/api/posts/' + postId + '/comments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text })
        });
        field.value = '';
        status.textContent = '';
        await loadComments(postId);
      } catch (error) {
        status.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
      return;
    }
    if (editForm) {
      event.preventDefault();
      const commentId = Number(editForm.dataset.commentEditForm);
      const field = editForm.querySelector('textarea');
      const status = editForm.querySelector('[role="status"]');
      const submit = editForm.querySelector('button[type="submit"]');
      const text = field.value.trim();
      if (!text) { status.textContent = 'Комментарий не может быть пустым.'; return; }
      submit.disabled = true;
      status.textContent = 'Сохраняем…';
      try {
        await requestJSON('/api/comments/' + commentId, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text })
        });
        const article = editForm.closest('[data-comment-id]');
        if (article) article.querySelector('[data-comment-body]').textContent = text;
        editForm.hidden = true;
      } catch (error) {
        status.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    }
  });

  await load();
}
