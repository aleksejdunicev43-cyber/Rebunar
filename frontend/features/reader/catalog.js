import { api } from '../../shared/api/client.js';
import { node, button } from './dom.js';

export const categories = {
  novels: { title: 'Новеллы', description: 'Текстовые истории, которые читают глава за главой.', type: 'novel' },
  webtoons: { title: 'Вебтуны', description: 'Вертикальные истории в картинках — удобно читать с телефона.', type: 'webtoon' }
};

export async function loadCatalog(panel, key, openWork) {
  panel.replaceChildren(node('p', 'reader-loading', 'Загружаем каталог…'));
  try {
    const works = await api.get('/reader/works?category=' + categories[key].type);
    panel.replaceChildren();
    const toolbar = node('div', 'reader-catalog-toolbar');
    const search = node('input', 'reader-catalog-search');
    search.type = 'search';
    search.placeholder = 'Поиск по названию или автору';
    search.setAttribute('aria-label', 'Поиск по каталогу');
    toolbar.append(search);
    panel.append(toolbar);
    if (!works.length) {
      const empty = node('div', 'reader-empty-state');
      empty.append(node('span', 'reader-empty-kicker', 'REBUNAR'));
      empty.append(node('h3', '', 'Скоро здесь появятся истории'));
      empty.append(node('p', '', key === 'novels' ? 'Мы готовим первые новеллы. Совсем скоро здесь можно будет выбрать историю и продолжить чтение в любое время.' : 'Мы готовим первые вебтуны. Скоро здесь появятся вертикальные истории, созданные специально для чтения с телефона.'));
      panel.append(empty);
      return;
    }
    const grid = node('div', 'reader-work-grid');
    works.forEach(work => {
      const isNovel = key === 'novels';
      const card = button('', 'reader-work-card' + (isNovel ? ' reader-work-card-novel' : ''), () => openWork(work.id));
      card.setAttribute('aria-label', work.title);
      card.dataset.search = [work.title, work.author, work.description].filter(Boolean).join(' ').toLocaleLowerCase('ru');
      if (work.cover_url) {
        const cover = node('img', 'reader-work-cover' + (isNovel ? ' reader-work-cover-novel' : ''));
        cover.src = work.cover_url;
        cover.alt = 'Обложка: ' + work.title;
        cover.loading = 'lazy';
        card.append(cover);
      } else card.append(node('div', 'reader-work-cover reader-work-cover-empty', 'REBUNAR'));
      const info = node('span', 'reader-work-info');
      info.append(node('strong', '', work.title));
      info.append(node('small', '', 'Автор: ' + (work.author || 'Rebunar')));
      if (work.description) info.append(node('span', 'reader-work-description', work.description));
      info.append(node('span', 'reader-work-meta', isNovel ? 'НОВЕЛЛА' : 'ВЕБТУН'));
      card.append(info);
      grid.append(card);
    });
    panel.append(grid);
    search.addEventListener('input', () => {
      const query = search.value.trim().toLocaleLowerCase('ru');
      grid.querySelectorAll('.reader-work-card').forEach(card => {
        card.hidden = Boolean(query) && !card.dataset.search.includes(query);
      });
    });
  } catch (error) {
    panel.replaceChildren(node('p', 'reader-feedback is-error', error.message));
  }
}

export async function loadLibrary(panel, openWork) {
  panel.replaceChildren(node('p', 'reader-loading', 'Загружаем библиотеку…'));
  try {
    const works = await api.get('/reader/library');
    panel.replaceChildren();
    if (!works.length) {
      const empty = node('div', 'reader-empty-state');
      empty.append(node('span', 'reader-empty-kicker', 'REBUNAR / LIBRARY'));
      empty.append(node('h3', '', 'Библиотека пока пуста'));
      empty.append(node('p', '', 'Добавляй понравившиеся новеллы и вебтуны в библиотеку — они будут собраны здесь.'));
      panel.append(empty);
      return;
    }
    const toolbar = node('div', 'reader-catalog-toolbar');
    const search = node('input', 'reader-catalog-search');
    search.type = 'search';
    search.placeholder = 'Поиск в моей библиотеке';
    search.setAttribute('aria-label', 'Поиск в моей библиотеке');
    toolbar.append(search);
    panel.append(toolbar);
    const grid = node('div', 'reader-work-grid');
    works.forEach(work => {
      const isNovel = work.category === 'novel';
      const card = button('', 'reader-work-card' + (isNovel ? ' reader-work-card-novel' : ''), () => openWork(work.id));
      card.setAttribute('aria-label', work.title);
      card.dataset.search = [work.title, work.author, work.description].filter(Boolean).join(' ').toLocaleLowerCase('ru');
      if (work.cover_url) {
        const cover = node('img', 'reader-work-cover' + (isNovel ? ' reader-work-cover-novel' : ''));
        cover.src = work.cover_url;
        cover.alt = 'Обложка: ' + work.title;
        cover.loading = 'lazy';
        card.append(cover);
      } else card.append(node('div', 'reader-work-cover reader-work-cover-empty', 'REBUNAR'));
      const info = node('span', 'reader-work-info');
      info.append(node('strong', '', work.title));
      info.append(node('small', '', 'Автор: ' + (work.author || 'Rebunar')));
      if (work.description) info.append(node('span', 'reader-work-description', work.description));
      info.append(node('span', 'reader-work-meta', isNovel ? 'НОВЕЛЛА' : 'ВЕБТУН'));
      card.append(info);
      grid.append(card);
    });
    panel.append(grid);
    search.addEventListener('input', () => {
      const query = search.value.trim().toLocaleLowerCase('ru');
      grid.querySelectorAll('.reader-work-card').forEach(card => {
        card.hidden = Boolean(query) && !card.dataset.search.includes(query);
      });
    });
  } catch (error) {
    panel.replaceChildren(node('p', 'reader-feedback is-error', error.message));
  }
}

