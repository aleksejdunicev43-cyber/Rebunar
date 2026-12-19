import { api } from '../../shared/api/client.js';
import { node, chapterDisplayTitle, button } from './dom.js';

export async function showPublicWork(panel, workId, back) {
  const screen = panel.closest('.reader-screen');
  screen?.classList.remove('reader-reading-mode');
  screen?.classList.add('reader-detail-mode');
  panel.replaceChildren(node('p', 'reader-loading', 'Открываем произведение…'));
  try {
    const [work, chapters, catalog, library] = await Promise.all([
      api.get('/reader/works/' + workId),
      api.get('/reader/works/' + workId + '/chapters'),
      api.get('/reader/works?category=' + (panel.closest('.reader-screen')?.querySelector('[data-reader-tab="webtoons"].is-active') ? 'webtoon' : 'novel')).catch(() => []),
      api.get('/reader/library').catch(() => [])
    ]);
    panel.replaceChildren();
    const detail = node('section', 'reader-work-detail');
    const top = node('div', 'reader-detail-top');
    top.append(button('← К каталогу', 'reader-back-button', () => {
      screen?.classList.remove('reader-detail-mode');
      back();
    }));
    detail.append(top);
    const hero = node('div', 'reader-detail-hero');
    if (work.cover_url) {
      const art = node('div', 'reader-detail-art');
      const img = node('img', 'reader-detail-cover');
      img.src = work.cover_url; img.alt = 'Обложка: ' + work.title; img.loading = 'eager';
      art.append(img);
      hero.append(art);
    }
    const info = node('div', 'reader-detail-info');
    info.append(node('span', 'reader-eyebrow', work.category === 'novel' ? 'REBUNAR / НОВЕЛЛА' : 'REBUNAR / ВЕБТУН'));
    info.append(node('h2', '', work.title));
    info.append(node('small', '', 'Автор: ' + (work.author || 'Не указан')));
    let isSaved = library.some(item => String(item.id) === String(workId));
    const libraryButton = button(
      isSaved ? 'Убрать из библиотеки' : 'Добавить в библиотеку',
      'reader-secondary-button',
      async () => {
        libraryButton.disabled = true;
        try {
          if (isSaved) {
            await api.delete('/reader/works/' + workId + '/library');
          } else {
            await api.post('/reader/works/' + workId + '/library', {});
          }
          isSaved = !isSaved;
          libraryButton.textContent = isSaved ? 'Убрать из библиотеки' : 'Добавить в библиотеку';
          libraryButton.setAttribute('aria-pressed', String(isSaved));
        } catch (error) {
          window.alert(error.message);
        } finally {
          libraryButton.disabled = false;
        }
      }
    );
    libraryButton.setAttribute('aria-pressed', String(isSaved));
    info.append(libraryButton);
    hero.append(info);
    detail.append(hero);
    const tabBar = node('div', 'reader-work-tabs');
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', 'Разделы произведения');
    const content = node('div', 'reader-work-tab-content');
    const descriptionTab = button('Описание', 'reader-work-tab is-active', () => activateTab('description'));
    const chaptersTab = button('Главы', 'reader-work-tab', () => activateTab('chapters'));
    descriptionTab.setAttribute('role', 'tab');
    chaptersTab.setAttribute('role', 'tab');
    descriptionTab.setAttribute('aria-selected', 'true');
    chaptersTab.setAttribute('aria-selected', 'false');
    tabBar.append(descriptionTab, chaptersTab);
    detail.append(tabBar, content);
    function activateTab(name) {
      const isDescription = name === 'description';
      descriptionTab.classList.toggle('is-active', isDescription);
      chaptersTab.classList.toggle('is-active', !isDescription);
      descriptionTab.setAttribute('aria-selected', String(isDescription));
      chaptersTab.setAttribute('aria-selected', String(!isDescription));
      content.replaceChildren();
      if (isDescription) {
        content.append(node('p', 'reader-work-description', work.description || 'Описание пока не добавлено.'));
      } else if (!chapters.length) {
        content.append(node('p', 'reader-muted', 'Главы скоро появятся.'));
      } else {
        chapters.forEach(chapter => content.append(button(
          'Глава ' + chapter.chapter_number + ' · ' + chapterDisplayTitle(chapter),
          'reader-chapter-link',
          () => showChapter(panel, chapter.id, () => showPublicWork(panel, workId, back))
        )));
      }
    }
    activateTab('description');
    const similar = catalog.filter(item => String(item.id) !== String(workId)).slice(0, 4);
    if (similar.length) {
      const section = node('section', 'reader-similar-section');
      section.append(node('h3', '', 'Похожие произведения'));
      const grid = node('div', 'reader-similar-grid');
      similar.forEach(item => {
        const card = button('', 'reader-similar-card', () => showPublicWork(panel, item.id, back));
        if (item.cover_url) {
          const image = node('img', 'reader-similar-cover');
          image.src = item.cover_url; image.alt = 'Обложка: ' + item.title; image.loading = 'lazy';
          card.append(image);
        }
        const copy = node('span', 'reader-similar-copy');
        copy.append(node('strong', '', item.title || 'Без названия'));
        copy.append(node('small', '', item.author || 'Автор не указан'));
        card.append(copy);
        grid.append(card);
      });
      section.append(grid);
      detail.append(section);
    }
    panel.append(detail);
  } catch (error) {
    screen?.classList.remove('reader-detail-mode');
    panel.replaceChildren(node('p', 'reader-feedback is-error', error.message));
  }
}

export async function showChapter(panel, chapterId, back) {
  chapterId = Number(chapterId);
  if (!Number.isSafeInteger(chapterId) || chapterId <= 0) {
    panel.replaceChildren(node('p', 'reader-feedback is-error', 'Некорректный номер главы.'));
    return;
  }
  const scrollArea = panel.closest('#screen-outlet');
  const previousPositionHandler = scrollArea?.__rebunarReaderPositionHandler;
  if (previousPositionHandler) {
    await previousPositionHandler.save();
    previousPositionHandler.dispose();
  }
  panel.replaceChildren(node('p', 'reader-loading', 'Загружаем главу…'));
  try {
    const chapter = await api.get('/reader/chapters/' + chapterId);
    const [chapters, progress] = await Promise.all([
      api.get('/reader/works/' + chapter.work_id + '/chapters'),
      api.get('/reader/works/' + chapter.work_id + '/progress').catch(() => [])
    ]);
    const index = chapters.findIndex(item => item.id === chapterId);
    const state = progress.find(item => item.chapter_id === chapterId) || { is_read: false, is_favorite: false, position: 0 };
    const screen = panel.closest('.reader-screen');
    screen?.classList.remove('reader-detail-mode');
    screen?.classList.add('reader-reading-mode');
    panel.replaceChildren();

    const top = node('div', 'reader-detail-top reader-reading-top');
    top.append(node('span', 'reader-eyebrow', chapter.work_title));
    panel.append(top);
    panel.append(node('h2', 'reader-reading-title', chapterDisplayTitle(chapter)));

    const toolbar = node('div', 'reader-reading-toolbar');
    const listButton = button('☷', 'reader-toolbar-button reader-toolbar-icon', () => {
      const existing = panel.querySelector('.reader-chapter-drawer');
      if (existing) {
        existing.remove();
        listButton.setAttribute('aria-expanded', 'false');
        return;
      }
      const drawer = node('div', 'reader-chapter-drawer');
      drawer.setAttribute('role', 'dialog');
      drawer.setAttribute('aria-label', 'Список глав');
      chapters.forEach(item => {
        const itemProgress = progress.find(p => p.chapter_id === item.id);
        const readMark = itemProgress?.is_read ? '✓ Прочитана' : '○ Не прочитана';
        const favoriteMark = itemProgress?.is_favorite ? '♥ В избранном' : '♡ Не в избранном';
        const label = 'Глава ' + item.chapter_number + ' · ' + chapterDisplayTitle(item) + '   ' + readMark + '   ' + favoriteMark;
        drawer.append(button(label, 'reader-drawer-chapter' + (item.id === chapterId ? ' is-current' : ''), () => showChapter(panel, item.id, back)));
      });
      panel.append(drawer);
      listButton.setAttribute('aria-expanded', 'true');
    });
    listButton.setAttribute('aria-label', 'Открыть список глав');
    listButton.title = 'Главы';
    listButton.setAttribute('aria-expanded', 'false');
    toolbar.append(listButton);

    const returnButton = button('↩', 'reader-toolbar-button reader-toolbar-icon', async () => {
      const handler = scrollArea?.__rebunarReaderPositionHandler;
      if (handler) { await handler.save(); handler.dispose(); }
      back();
    });
    returnButton.setAttribute('aria-label', 'Вернуться к произведению');
    returnButton.title = 'К произведению';
    toolbar.append(returnButton);

    const previousButton = button('‹', 'reader-toolbar-button reader-toolbar-icon reader-toolbar-arrow', () => {
      if (index > 0) showChapter(panel, chapters[index - 1].id, back);
    });
    previousButton.disabled = index <= 0;
    previousButton.setAttribute('aria-label', 'Предыдущая глава');
    previousButton.title = 'Предыдущая глава';
    toolbar.append(previousButton);

    const nextButton = button('›', 'reader-toolbar-button reader-toolbar-icon reader-toolbar-arrow', () => {
      if (index >= 0 && index < chapters.length - 1) showChapter(panel, chapters[index + 1].id, back);
    });
    nextButton.disabled = index < 0 || index >= chapters.length - 1;
    nextButton.setAttribute('aria-label', 'Следующая глава');
    nextButton.title = 'Следующая глава';
    toolbar.append(nextButton);

    const favoriteButton = button(state.is_favorite ? '♥' : '♡', 'reader-toolbar-button reader-toolbar-icon reader-favorite-button' + (state.is_favorite ? ' is-active' : ''), async () => {
      try {
        const updated = await api.post('/reader/chapters/' + chapterId + '/progress', { is_favorite: !state.is_favorite });
        state.is_favorite = updated.is_favorite;
        favoriteButton.textContent = state.is_favorite ? '♥' : '♡';
        favoriteButton.setAttribute('aria-label', state.is_favorite ? 'Убрать из избранного' : 'Добавить в избранное');
        favoriteButton.title = state.is_favorite ? 'Убрать из избранного' : 'В избранное';
        favoriteButton.classList.toggle('is-active', state.is_favorite);
      } catch (error) { window.alert(error.message); }
    });
    favoriteButton.setAttribute('aria-label', state.is_favorite ? 'Убрать из избранного' : 'Добавить в избранное');
    favoriteButton.title = state.is_favorite ? 'Убрать из избранного' : 'В избранное';
    toolbar.append(favoriteButton);

    const readButton = button(state.is_read ? '✓' : '○', 'reader-toolbar-button reader-toolbar-icon reader-read-button' + (state.is_read ? ' is-active' : ''), async () => {
      try {
        const updated = await api.post('/reader/chapters/' + chapterId + '/progress', { is_read: !state.is_read });
        state.is_read = updated.is_read;
        readButton.textContent = state.is_read ? '✓' : '○';
        readButton.setAttribute('aria-label', state.is_read ? 'Отметить непрочитанной' : 'Отметить прочитанной');
        readButton.title = state.is_read ? 'Отметить непрочитанной' : 'Отметить прочитанной';
        readButton.classList.toggle('is-active', state.is_read);
      } catch (error) { window.alert(error.message); }
    });
    readButton.setAttribute('aria-label', state.is_read ? 'Отметить непрочитанной' : 'Отметить прочитанной');
    readButton.title = state.is_read ? 'Отметить непрочитанной' : 'Отметить прочитанной';
    toolbar.append(readButton);
    if (chapter.category === 'novel') {
      const text = node('article', 'reader-prose');
      text.textContent = chapter.content;
      panel.append(text);
    } else {
      const pages = node('div', 'reader-webtoon-pages');
      chapter.pages.forEach(url => {
        const img = node('img', '');
        img.src = url; img.alt = 'Страница вебтуна'; img.loading = 'lazy';
        pages.append(img);
      });
      panel.append(pages);
    }
    panel.append(toolbar);
    if (scrollArea) {
      const restorePosition = () => {
        scrollArea.scrollTop = Math.max(0, Number(state.position) || 0);
      };
      requestAnimationFrame(restorePosition);
      // Webtoon images may expand the scroll area after their first layout.
      window.setTimeout(restorePosition, 250);

      let saveTimer = null;
      const save = () => api.post('/reader/chapters/' + chapterId + '/progress', {
        position: Math.max(0, Math.round(scrollArea.scrollTop))
      }).catch(() => null);
      const onScroll = () => {
        if (saveTimer !== null) window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          saveTimer = null;
          save();
        }, 700);
      };
      const dispose = () => {
        if (saveTimer !== null) {
          window.clearTimeout(saveTimer);
          saveTimer = null;
        }
        scrollArea.removeEventListener('scroll', onScroll);
        if (scrollArea.__rebunarReaderPositionHandler?.chapterId === chapterId) {
          delete scrollArea.__rebunarReaderPositionHandler;
        }
      };
      scrollArea.__rebunarReaderPositionHandler = { chapterId, save, dispose };
      scrollArea.addEventListener('scroll', onScroll, { passive: true });
    }
  } catch (error) {
    panel.replaceChildren(node('p', 'reader-feedback is-error', error.message));
  }
}
