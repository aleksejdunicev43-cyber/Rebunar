import { navigate } from '../../app/router.js';
import { api } from '../../shared/api/client.js';

/**
 * REBUNAR — HOME WORKSPACE
 * Чистый домашний экран с пользовательскими обоями.
 */





async function fetchHomeSettings() {
  const response = await fetch('/api/home/settings', { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error('Не удалось получить настройки аккаунта.');
  return response.json();
}

async function syncAccountHomeLayout(workspace) {
  try {
    const settings = await fetchHomeSettings();
    if (!settings.logged_in || !workspace.isConnected) return;
    if (settings.layout && !homeLayoutTouched) {
      localStorage.setItem(HOME_LAYOUT_KEY, JSON.stringify(settings.layout));
      workspace.querySelector('.home-app-launcher')?.remove();
      renderHomeAppLauncher(workspace);
    } else if (!settings.layout && !homeLayoutTouched) {
      const localLayout = localStorage.getItem(HOME_LAYOUT_KEY);
      if (localLayout) {
        const response = await fetch('/api/home/layout', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ layout: JSON.parse(localLayout) })
        });
        if (!response.ok) console.warn('Rebunar: не удалось перенести раскладку в аккаунт.');
      }
    }
  } catch (error) {
    console.warn('Rebunar: не удалось синхронизировать рабочий стол.', error);
  }
}



const HOME_APPS = [];
const HOME_DOCK_DEFAULT = ['dock-home','dock-profile'];
const HOME_DOCK_APPS = [
  {id:'dock-home',name:'Главная',icon:'⌂',color:'#286b48',route:'home'},
  {id:'dock-messages',name:'Чаты',icon:'✉',color:'#315b72',route:'messages'},
  {id:'dock-search',name:'Поиск',icon:'⌕',color:'#426b5a',route:'search'},
  {id:'dock-favorites',name:'Избранное',icon:'♡',color:'#744b55',route:'favorites'},
  {id:'dock-profile',name:'Профиль',icon:'◉',color:'#624d70',route:'profile'}
];
const HOME_LAYOUT_KEY = 'rebunar-home-app-layout-v1';
let homeLayoutTouched = false;
const HOME_CUSTOM_APPS_KEY = 'rebunar-home-custom-apps-v1';
const HOME_REMOVED_APPS_KEY = 'rebunar-home-removed-apps-v1';
const HOME_FAVORITES_KEY = 'rebunar-home-favorites-v1';
const HOME_RECENTS_KEY = 'rebunar-home-recents-v1';

function readHomeIds(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}
function writeHomeIds(key, ids) {
  try { localStorage.setItem(key, JSON.stringify(ids)); } catch {}
}

function loadRemovedHomeApps() {
  try {
    const ids = JSON.parse(localStorage.getItem(HOME_REMOVED_APPS_KEY) || '[]');
    return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}
function saveRemovedHomeApps(ids) {
  try { localStorage.setItem(HOME_REMOVED_APPS_KEY, JSON.stringify([...ids])); } catch {}
}

function loadCustomHomeApps() {
  const allowedApps = new Set(['pinterest', 'chatgpt']);
  try {
    const stored = JSON.parse(localStorage.getItem(HOME_CUSTOM_APPS_KEY) || '[]');
    const apps = Array.isArray(stored)
      ? stored.filter(app => app && allowedApps.has(app.id) && typeof app.url === 'string')
      : [];
    // Remove legacy/demo shortcuts saved by older store versions.
    if (!Array.isArray(stored) || apps.length !== stored.length) {
      localStorage.setItem(HOME_CUSTOM_APPS_KEY, JSON.stringify(apps));
    }
    return apps;
  } catch {
    try { localStorage.setItem(HOME_CUSTOM_APPS_KEY, '[]'); } catch {}
    return [];
  }
}
const HOME_MAX_PAGES = 10;

function loadHomeAppLayout() {
  const removed = new Set(loadRemovedHomeApps());
  const gridDefault = HOME_APPS.map(app => app.id).filter(id => !removed.has(id));
  try {
    const saved = JSON.parse(localStorage.getItem(HOME_LAYOUT_KEY) || 'null');
    if (saved && Array.isArray(saved.dock)) {
      const pages = Array.isArray(saved.pages) ? saved.pages
        : Array.isArray(saved.grid) ? [saved.grid] : [gridDefault];
      const customIds = loadCustomHomeApps().map(app => app.id).filter(id => !removed.has(id));
      const dockDefaults = HOME_DOCK_DEFAULT.filter(id => !removed.has(id));
      const all = new Set([...gridDefault, ...dockDefaults, ...customIds]);
      const normalized = pages.slice(0, HOME_MAX_PAGES).map(page => Array.from({length:30}, (_, i) => all.has(page?.[i]) ? page[i] : null));
      if (!normalized.length) normalized.push(Array(30).fill(null));
      const dock = Array.from({length:5}, (_, i) => all.has(saved.dock[i]) ? saved.dock[i] : null);
      const seen = new Set();
      for (const page of normalized) {
        for (let i=0;i<page.length;i++) {
          const id=page[i];
          if (id && seen.has(id)) page[i]=null;
          else if (id) seen.add(id);
        }
      }
      for (let i=0;i<dock.length;i++) {
        if (dock[i] && seen.has(dock[i])) dock[i]=null;
        else if (dock[i]) seen.add(dock[i]);
      }
      const placed = new Set([...normalized.flat(), ...dock].filter(Boolean));
      const missing = [...gridDefault, ...dockDefaults, ...customIds].filter(id => !placed.has(id));
      for (const id of missing) {
        let pageIndex = normalized.findIndex(page => page.includes(null));
        if (pageIndex < 0) { normalized.push(Array(30).fill(null)); pageIndex=normalized.length-1; }
        normalized[pageIndex][normalized[pageIndex].indexOf(null)] = id;
      }
      while (normalized.length > 1 && !normalized[normalized.length - 1].some(Boolean)) normalized.pop();
      return {pages:normalized, dock};
    }
  } catch {}
  const pages = [gridDefault.concat(Array(30-gridDefault.length).fill(null))];
  for (const id of loadCustomHomeApps().map(app => app.id).filter(id => !removed.has(id))) {
    if (pages.some(page => page.includes(id))) continue;
    let pageIndex = pages.findIndex(page => page.includes(null));
    if (pageIndex < 0) {
      if (pages.length >= HOME_MAX_PAGES) break;
      pages.push(Array(30).fill(null));
      pageIndex = pages.length - 1;
    }
    const emptyIndex = pages[pageIndex].indexOf(null);
    if (emptyIndex >= 0) pages[pageIndex][emptyIndex] = id;
  }
  return {pages, dock:['dock-home',null,null,null,'dock-profile']};
}

function renderHomeAppLauncher(workspace) {
  const launcher = document.createElement('section');
  launcher.className = 'home-app-launcher';
  launcher.setAttribute('aria-label', 'Приложения');
  launcher.innerHTML = '<div class="home-app-pages"></div><div class="home-app-page-indicators" aria-label="Страницы"></div><div class="home-app-dock" aria-label="Нижняя панель приложений"></div>';
  workspace.appendChild(launcher);
  const pagesHost = launcher.querySelector('.home-app-pages');
  const indicators = launcher.querySelector('.home-app-page-indicators');
  const dock = launcher.querySelector('.home-app-dock');
  const layout = loadHomeAppLayout();
  const removedApps = new Set(loadRemovedHomeApps());
  const headerActions = workspace.closest('.app-shell')?.querySelector('.header-actions');
  let trashButton = headerActions?.querySelector('.home-app-trash');
  if (headerActions && !trashButton) {
    trashButton = document.createElement('button');
    trashButton.type = 'button';
    trashButton.className = 'home-app-trash';
    trashButton.setAttribute('aria-label', 'Удалить приложение');
    trashButton.title = 'Перетащите сюда, чтобы убрать с главного экрана';
    trashButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v5m4-5v5"/></svg>';
    headerActions.appendChild(trashButton);
  }
  const appById = new Map([...HOME_APPS, ...HOME_DOCK_APPS, ...loadCustomHomeApps()].map(app => [app.id, app]));
  const launchApp = app => {
    if (!app) return;
    writeHomeIds(HOME_RECENTS_KEY, [app.id, ...readHomeIds(HOME_RECENTS_KEY).filter(id => id !== app.id)].slice(0, 12));
    const target = app.url || (app.id === 'pinterest' ? 'https://www.pinterest.com/' : '');
    if (target) {
      let url;
      try { url = new URL(target, window.location.href); } catch { return; }
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
      if (window.AndroidBrowser && typeof window.AndroidBrowser.open === 'function') {
        window.AndroidBrowser.open(url.href, app.name || 'Приложение');
      } else {
        const opened = window.open(url.href, '_blank', 'noopener,noreferrer');
        if (!opened) window.location.assign(url.href);
      }
      return;
    }
    if (app.route) navigate(app.route);
  };
  let currentPage = 0;
  let holdTimer = null;
  let pendingStart = null;
  let activeDrag = null;
  let edgeTimer = null;
  let edgeDirection = 0;
  let suppressClick = false;
  let swipeStart = null;

  const pageHasApps = index => Boolean(layout.pages[index]?.some(Boolean));
  const compactEmptyPages = () => {
    for(let i=layout.pages.length-1;i>0;i--){
      if(!pageHasApps(i)){
        layout.pages.splice(i,1);
        if(currentPage>i) currentPage--;
      }
    }
    currentPage=Math.min(currentPage,layout.pages.length-1);
  };
  const save = () => {
    const encoded = JSON.stringify(layout);
    try { localStorage.setItem(HOME_LAYOUT_KEY, encoded); } catch {}
    homeLayoutTouched = true;
    fetch('/api/home/layout', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ layout })
    }).then(response => {
      if (!response.ok && response.status !== 401) {
        console.warn('Rebunar: не удалось синхронизировать расположение приложений.');
      }
    }).catch(error => console.warn('Rebunar: синхронизация рабочего стола недоступна.', error));
  };
  const createSlot = (zone, index, id, pageIndex=0) => {
    const slot = document.createElement('div');
    slot.className = 'home-app-slot' + (id ? '' : ' is-empty');
    slot.dataset.zone = zone;
    slot.dataset.index = String(index);
    if (zone === 'grid') slot.dataset.page = String(pageIndex);
    if (!id) { slot.setAttribute('aria-label', 'Свободное место'); return slot; }
    const app = appById.get(id);
    if (!app) return slot;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'home-app-button';
    button.dataset.appId = id;
    button.style.setProperty('--app-icon-color', app.color);
    button.setAttribute('aria-label', app.name);
    button.innerHTML = '<span class="home-app-icon" aria-hidden="true"></span><span class="home-app-name"></span>';
    if (app.id === 'pinterest') {
      button.querySelector('.home-app-icon').innerHTML = '<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true" style="display:block"><circle cx="32" cy="32" r="32" fill="#E60023"/><text x="32" y="47" text-anchor="middle" font-family="Georgia,serif" font-size="49" font-weight="bold" fill="#fff">P</text></svg>';
    } else {
      button.querySelector('.home-app-icon').textContent = app.icon;
    }
    button.querySelector('.home-app-name').textContent = app.name;
    slot.appendChild(button);
    return slot;
  };
  const renderIndicators = () => {
    indicators.replaceChildren(...layout.pages.map((_, index) => {
      const button=document.createElement('button');
      button.type='button';
      button.className='home-app-page-dot'+(index===currentPage?' is-active':'');
      button.setAttribute('aria-label','Страница '+(index+1));
      button.addEventListener('click',()=>showPage(index));
      return button;
    }));
  };
  const showPage = index => {
    currentPage=Math.max(0,Math.min(index,layout.pages.length-1));
    pagesHost.style.transform='translateX(-'+(currentPage*100)+'%)';
    renderIndicators();
  };
  const paint = () => {
    pagesHost.replaceChildren(...layout.pages.map((page,pageIndex)=>{
      const grid=document.createElement('div');
      grid.className='home-app-grid';
      grid.dataset.page=String(pageIndex);
      grid.setAttribute('aria-label','Страница приложений '+(pageIndex+1));
      grid.append(...page.map((id,index)=>createSlot('grid',index,id,pageIndex)));
      return grid;
    }));
    dock.replaceChildren(...layout.dock.map((id,index)=>createSlot('dock',index,id)));
    showPage(currentPage);
  };
  window.addEventListener('rebunar-home-app-added', event => {
    if (!launcher.isConnected) return;
    const app = event.detail;
    if (!app || typeof app.id !== 'string') return;
    removedApps.delete(app.id);
    saveRemovedHomeApps(removedApps);
    appById.set(app.id, app);
    if (![...layout.pages.flat(), ...layout.dock].includes(app.id)) {
      let pageIndex = layout.pages.findIndex(page => page.includes(null));
      if (pageIndex < 0 && layout.pages.length < HOME_MAX_PAGES) {
        layout.pages.push(Array(30).fill(null));
        pageIndex = layout.pages.length - 1;
      }
      if (pageIndex >= 0) {
        const emptyIndex = layout.pages[pageIndex].indexOf(null);
        if (emptyIndex >= 0) layout.pages[pageIndex][emptyIndex] = app.id;
      }
    }
    save();
    paint();
  });
  const ensurePage = index => {
    if(index < 0 || index >= HOME_MAX_PAGES) return false;
    while(layout.pages.length<=index) {
      const previous=layout.pages[layout.pages.length-1];
      if(!previous?.some(Boolean)) return false;
      layout.pages.push(Array(30).fill(null));
    }
    paint(); save();
    return true;
  };
  const clearEdgeTimer = () => {
    if(edgeTimer) clearTimeout(edgeTimer);
    edgeTimer=null; edgeDirection=0;
  };
  const clearDrag = () => {
    if(holdTimer) clearTimeout(holdTimer);
    holdTimer=null; pendingStart=null; clearEdgeTimer();
    if(activeDrag?.button) activeDrag.button.style.visibility='';
    activeDrag?.ghost?.remove();
    launcher.classList.remove('is-dragging');
    headerActions?.classList.remove('is-home-app-dragging');
    trashButton?.classList.remove('is-over');
    trashButton?.setAttribute('aria-hidden', 'true');
    activeDrag=null;
  };
  const movePageEdge = (x) => {
    const rect=launcher.getBoundingClientRect();
    const direction=x>rect.right-30?1:x<rect.left+30?-1:0;
    if(!direction || (direction<0 && currentPage===0)) { clearEdgeTimer(); return; }
    if(direction===edgeDirection && edgeTimer) return;
    clearEdgeTimer(); edgeDirection=direction;
    edgeTimer=window.setTimeout(()=>{
      edgeTimer=null;
      const next=currentPage+direction;
      if(direction>0 && next>=layout.pages.length) {
        const sourcePage=activeDrag?.zone==='grid'?layout.pages[activeDrag.page]:null;
        if(!pageHasApps(currentPage) || (sourcePage && sourcePage.filter(Boolean).length<=1) || !ensurePage(next)) return;
      }
      if(next>=0 && next<layout.pages.length) showPage(next);
    },420);
  };
  launcher.addEventListener('pointerdown', event => {
    if(event.pointerType==='touch') {
      swipeStart={x:event.clientX,y:event.clientY};
      try { launcher.setPointerCapture(event.pointerId); } catch {}
    }
    if (event.target.closest('.home-app-favorite')) return;
    const button=event.target.closest('.home-app-button');
    if(!button) return;
    if(event.button!==undefined && event.button!==0) return;
    const slot=button.closest('.home-app-slot');
    const rect=button.getBoundingClientRect();
    const startPoint={x:event.clientX,y:event.clientY};
    pendingStart=startPoint;
    holdTimer=window.setTimeout(()=>{
      pendingStart=null;
      const ghost=button.cloneNode(true);
      ghost.classList.add('is-dragging');
      ghost.style.position='fixed'; ghost.style.left=rect.left+'px'; ghost.style.top=rect.top+'px';
      ghost.style.width=rect.width+'px'; ghost.style.height=rect.height+'px'; ghost.style.zIndex='120';
      ghost.style.pointerEvents='none'; ghost.style.margin='0';
      document.body.appendChild(ghost);
      button.style.visibility='hidden';
      activeDrag={button,ghost,id:button.dataset.appId,zone:slot.dataset.zone,page:Number(slot.dataset.page||0),start:startPoint};
      launcher.classList.add('is-dragging');
      headerActions?.classList.add('is-home-app-dragging');
      trashButton?.setAttribute('aria-hidden', 'false');
    },320);
  });
  launcher.addEventListener('pointermove', event => {
    if(activeDrag) {
      activeDrag.ghost.style.transform='translate('+(event.clientX-activeDrag.start.x)+'px,'+(event.clientY-activeDrag.start.y)+'px) scale(1.08)';
      movePageEdge(event.clientX);
      if (trashButton) {
        const trashRect = trashButton.getBoundingClientRect();
        const overTrash = event.clientX >= trashRect.left - 10 && event.clientX <= trashRect.right + 10 && event.clientY >= trashRect.top - 10 && event.clientY <= trashRect.bottom + 10;
        trashButton.classList.toggle('is-over', overTrash);
        activeDrag.trashOver = overTrash;
      }
      event.preventDefault();
    } else if(holdTimer && pendingStart) {
      if(Math.hypot(event.clientX-pendingStart.x,event.clientY-pendingStart.y)>14) {
        clearTimeout(holdTimer); holdTimer=null; pendingStart=null;
      }
    } else if(swipeStart) {
      // Swipe is evaluated on pointer release.
    }
  },{passive:false});
  const finishDrag = event => {
    if(holdTimer){clearTimeout(holdTimer);holdTimer=null;}
    if(!activeDrag) {
      if(swipeStart) {
        const dx=event.clientX-swipeStart.x, dy=event.clientY-swipeStart.y;
        if(Math.abs(dx)>32 && Math.abs(dx)>Math.abs(dy)*1.15) {
          if(dx<0) {
            const next=currentPage+1;
            if(next<layout.pages.length) showPage(next);
          } else showPage(currentPage-1);
          suppressClick=true;
          window.setTimeout(()=>{suppressClick=false;},450);
        }
        swipeStart=null;
      }
      return;
    }
    clearEdgeTimer();
    const trashRect = trashButton?.getBoundingClientRect();
    const droppedOnTrash = event.type === 'pointerup' && trashRect && event.clientX >= trashRect.left - 10 && event.clientX <= trashRect.right + 10 && event.clientY >= trashRect.top - 10 && event.clientY <= trashRect.bottom + 10;
    if (droppedOnTrash) {
      const from = activeDrag.zone === 'dock' ? layout.dock : layout.pages[activeDrag.page];
      const index = from.indexOf(activeDrag.id);
      if (index >= 0) {
        from[index] = null;
        removedApps.add(activeDrag.id);
        saveRemovedHomeApps(removedApps);
        compactEmptyPages();
        save();
      }
    }
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('.home-app-slot');
    if(!droppedOnTrash && target) {
      const from=activeDrag.zone==='dock'?layout.dock:layout.pages[activeDrag.page];
      const targetZone=target.dataset.zone;
      const to=targetZone==='dock'?layout.dock:layout.pages[Number(target.dataset.page)];
      const fromIndex=from.indexOf(activeDrag.id), targetIndex=Number(target.dataset.index);
      if(fromIndex>=0 && targetIndex>=0 && targetIndex<to.length) {
        [from[fromIndex],to[targetIndex]]=[to[targetIndex],from[fromIndex]];
        compactEmptyPages();
        save();
      }
    } else if(!droppedOnTrash && event.clientX>launcher.getBoundingClientRect().right-34) {
      const next=currentPage+1;
      const from=activeDrag.zone==='dock'?layout.dock:layout.pages[activeDrag.page];
      const sourcePage=activeDrag.zone==='grid'?layout.pages[activeDrag.page]:null;
      const sourceCount=sourcePage?sourcePage.filter(Boolean).length:Infinity;
      if((next<layout.pages.length || (pageHasApps(currentPage) && ensurePage(next))) && sourceCount>1) {
        const targetPage=layout.pages[next];
        const empty=targetPage.indexOf(null);
        const index=from.indexOf(activeDrag.id);
        if(empty>=0 && index>=0){from[index]=null;targetPage[empty]=activeDrag.id;compactEmptyPages();save();currentPage=Math.min(next,layout.pages.length-1);}
      }
    }
    suppressClick=true;
    clearDrag();
    paint();
    window.setTimeout(()=>{suppressClick=false;},450);
  };
  launcher.addEventListener('pointerup',finishDrag);
  launcher.addEventListener('pointercancel',finishDrag);
  launcher.addEventListener('click',event=>{
    const button=event.target.closest('.home-app-button');
    if(!button) return;
    if(suppressClick){event.preventDefault();event.stopPropagation();return;}
    const app=appById.get(button.dataset.appId);
    launchApp(app);
  });
  paint();
}
function homeElement(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function renderHomeWorkCard(work, kind) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'home-discovery-card';
  card.addEventListener('click', () => navigate('reader', { category: work.category === 'webtoon' ? 'webtoons' : 'novels', workId: work.work_id || work.id, chapterId: kind === 'continue' ? work.chapter_id : undefined }));
  const title = work.work_title || work.title || 'Без названия';
  if (work.cover_url) {
    const cover = homeElement('img', 'home-discovery-cover');
    cover.src = work.cover_url; cover.alt = 'Обложка: ' + title; cover.loading = 'lazy'; cover.decoding = 'async'; card.append(cover);
  } else card.append(homeElement('div', 'home-discovery-cover home-discovery-cover-empty', 'REBUNAR'));
  const copy = homeElement('span', 'home-discovery-card-copy');
  copy.append(homeElement('strong', '', title));
  copy.append(homeElement('small', '', work.author_name || work.author || 'Автор Rebunar'));
  copy.append(homeElement('span', 'home-discovery-card-meta', kind === 'continue' ? 'Продолжить · ' + (work.chapter_title || ('Глава ' + work.chapter_number)) : (work.category === 'webtoon' ? 'Вебтун' : 'Новелла')));
  card.append(copy); return card;
}

async function loadHomeDiscovery(workspace) {
  const feed = workspace.querySelector('.home-discovery'); if (!feed) return;
  const sections = [{key:'continue',path:'/reader/continue',kind:'continue'},{key:'novels',path:'/reader/works?category=novel',kind:'catalog'},{key:'webtoons',path:'/reader/works?category=webtoon',kind:'catalog'}];
  sections.forEach(item => {
    const section = feed.querySelector('[data-home-section="' + item.key + '"]');
    section.hidden = false;
    section.querySelector('.home-discovery-items').replaceChildren(homeElement('p','home-discovery-loading','Загружаем…'));
  });
  await Promise.all(sections.map(async item => {
    const section = feed.querySelector('[data-home-section="' + item.key + '"]');
    const content = section.querySelector('.home-discovery-items');
    try {
      const works = await api.get(item.path); content.replaceChildren();
      if (!Array.isArray(works) || !works.length) { section.hidden = true; return; }
      section.hidden = false;
      if (item.kind === 'continue') {
        // The API may return one progress row per chapter. Keep only the newest
        // progress entry for each title so a novel appears once in Continue Reading.
        const seenWorks = new Set();
        works.forEach(work => {
          const workId = String(work.work_id || work.id);
          if (seenWorks.has(workId)) return;
          seenWorks.add(workId);
          if (seenWorks.size <= 6) content.append(renderHomeWorkCard(work, item.kind));
        });
      } else {
        works.slice(0,6).forEach(work => content.append(renderHomeWorkCard(work,item.kind)));
      }
    } catch (error) {
      section.hidden = item.key === 'continue' && /401|войти|аккаунт/i.test(error.message);
      if (!section.hidden) {
        const feedback = homeElement('div','home-discovery-feedback');
        feedback.append(homeElement('p','','Не удалось загрузить раздел. Проверь соединение и попробуй ещё раз.'));
        const retry = homeElement('button','home-discovery-retry','Повторить');
        retry.type = 'button';
        retry.addEventListener('click', () => loadHomeDiscovery(workspace));
        feedback.append(retry);
        content.replaceChildren(feedback);
      }
    }
  }));
  feed.querySelector('.home-discovery-empty').hidden = [...feed.querySelectorAll('.home-discovery-section')].some(section => !section.hidden);
}
export function renderHomeScreen(outlet) {
  homeLayoutTouched = false;
  const shell = outlet.closest('.app-shell');
  shell?.classList.add('home-workspace-active');

  outlet.innerHTML = '';
  const host = shell || outlet;
  host.querySelector(':scope > .home-workspace')?.remove();
  host.insertAdjacentHTML('beforeend', `
    <section class="home-workspace" aria-label="Главный экран Rebunar">
      <main class="home-discovery" aria-label="Открытия Rebunar">
        <header class="home-discovery-heading"><span class="home-discovery-eyebrow">REBUNAR / DISCOVER</span><h1>Найди свою историю</h1><p>Новеллы и вебтуны, к которым хочется возвращаться.</p></header>
        <section class="home-discovery-section" data-home-section="continue" hidden><div class="home-discovery-section-heading"><h2>Продолжить чтение</h2></div><div class="home-discovery-items"></div></section>
        <section class="home-discovery-section" data-home-section="novels" hidden><div class="home-discovery-section-heading"><h2>Новеллы</h2><button type="button" data-home-open-reader="novels">Все →</button></div><div class="home-discovery-items"></div></section>
        <section class="home-discovery-section" data-home-section="webtoons" hidden><div class="home-discovery-section-heading"><h2>Вебтуны</h2><button type="button" data-home-open-reader="webtoons">Все →</button></div><div class="home-discovery-items"></div></section>
        <p class="home-discovery-empty" hidden>Первые истории скоро появятся. Rebunar начинается с авторов и их произведений.</p>
      </main>
    </section>
  `);

  const workspace = host.querySelector(':scope > .home-workspace');
  workspace.querySelectorAll('[data-home-open-reader]').forEach(control => control.addEventListener('click', () => navigate('reader', { category: control.dataset.homeOpenReader })));
  loadHomeDiscovery(workspace);
}
