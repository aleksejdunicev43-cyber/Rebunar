/**
 * REBUNAR — READER
 * Каталог новелл и вебтунов + открытая студия автора.
 */
import { node, button } from './dom.js';
import { categories, loadCatalog, loadLibrary } from './catalog.js';
import { showPublicWork, showChapter } from './reading.js';
import { renderStudio } from './studio.js';


export function renderReaderScreen(outlet, params = {}) {
  const initialCategory = params.category === 'library' ? 'library' : (Object.hasOwn(categories, params.category) ? params.category : 'novels');
  outlet.innerHTML = [
    '<section class="screen reader-screen">',
    '<header class="reader-hero reader-catalog-hero"><div class="reader-hero-copy"><span class="reader-eyebrow">REBUNAR / READER</span><h1>Читать</h1></div><button class="reader-library-link" type="button" data-reader-tab="library">♡ Моя библиотека</button></header>',
    '<div class="reader-tabs reader-tabs-compact" role="tablist" aria-label="Категории чтения">',
      '<button class="reader-tab" type="button" role="tab" data-reader-tab="novels" aria-selected="false">Новеллы</button>',
      '<button class="reader-tab" type="button" role="tab" data-reader-tab="webtoons" aria-selected="false">Вебтуны</button>',
    '</div>',
    '<section class="reader-category-panel" id="reader-category-panel" aria-live="polite"></section>',
    '</section>'
  ].join('');
  const panel=outlet.querySelector('#reader-category-panel');
  const tabs=[...outlet.querySelectorAll('.reader-tabs [data-reader-tab]')];
  const libraryLink=outlet.querySelector('.reader-library-link');
  libraryLink?.addEventListener('click',()=>activateCategory('library'));
  let active='novels';
  const activateCategory=key=>{
    if(!categories[key] && key!=='library')return;
    outlet.querySelector('.reader-screen')?.classList.remove('reader-detail-mode','reader-reading-mode');
    active=key;
    tabs.forEach(tab=>{const on=tab.dataset.readerTab===key;tab.classList.toggle('is-active',on);tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;});
    panel.replaceChildren();
    panel.classList.toggle('reader-library-panel',key==='library');
    libraryLink?.classList.toggle('is-active',key==='library');
    const catalog=node('div','reader-catalog-list');
    panel.append(catalog);
    if(key==='library'){
      loadLibrary(catalog,id=>showPublicWork(panel,id,()=>activateCategory(key)));
      return;
    }
    loadCatalog(catalog,key,id=>showPublicWork(panel,id,()=>activateCategory(key)));
  };
  tabs.forEach(tab=>tab.addEventListener('click',()=>activateCategory(tab.dataset.readerTab)));
  const refreshLanding=()=>{
    renderReaderScreen(outlet,{category:initialCategory});
  };
  if(params.mode==='studio'){
    const screen=outlet.querySelector('.reader-screen');
    screen?.classList.add('reader-studio-mode');
    outlet.querySelector('.reader-hero')?.remove();
    outlet.querySelector('.reader-tabs')?.remove();
    panel.remove();
    const studio=node('section','reader-studio-panel');
    screen.append(studio);
    renderStudio(studio,refreshLanding);
  }else{
    activateCategory(initialCategory);
    if (params.workId !== undefined && params.workId !== null) {
      showPublicWork(panel, params.workId, () => activateCategory(initialCategory)).then(() => {
        if (params.chapterId !== undefined && params.chapterId !== null) {
          showChapter(panel, params.chapterId, () => showPublicWork(panel, params.workId, () => activateCategory(initialCategory)));
        }
      });
    }
  }
}
