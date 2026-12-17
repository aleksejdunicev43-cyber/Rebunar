let activeImageViewer = null;

function closeImageViewer(fromHistory = false) {
  if (!activeImageViewer) return;
  const current = activeImageViewer;
  activeImageViewer = null;
  window.removeEventListener('keydown', current.onKeyDown);
  current.overlay.remove();

}

export function openImageViewer(src, alt = 'Фотография') {
  if (!src) return;
  closeImageViewer();
  const overlay = document.createElement('div');
  overlay.className = 'messages-image-viewer';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Просмотр фотографии');
  overlay.innerHTML = `
    <button type="button" class="messages-image-viewer-close" aria-label="Закрыть просмотр">×</button>
    <div class="messages-image-viewer-stage">
      <img class="messages-image-viewer-image" alt="">
    </div>
    <div class="messages-image-viewer-controls">
      <button type="button" data-image-zoom-out aria-label="Уменьшить">−</button>
      <button type="button" data-image-zoom-reset>По размеру экрана</button>
      <button type="button" data-image-zoom-in aria-label="Увеличить">+</button>
    </div>
  `;
  const image = overlay.querySelector('img');
  image.src = src;
  image.alt = alt;
  document.body.append(overlay);

  const state = { scale: 1, x: 0, y: 0, pointers: new Map(), startDistance: 0, startScale: 1, startX: 0, startY: 0, historyPushed: false };
  const paint = () => { image.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.scale})`; };
  const clamp = value => Math.max(1, Math.min(5, value));
  const reset = () => { state.scale = 1; state.x = 0; state.y = 0; paint(); };
  const zoom = amount => { state.scale = clamp(state.scale * amount); if (state.scale === 1) { state.x = 0; state.y = 0; } paint(); };
  const distance = points => {
    const [a, b] = [...points.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const onPopState = () => closeImageViewer(true);
  const onKeyDown = event => { if (event.key === 'Escape') closeImageViewer(); };
  const current = { overlay, onPopState, onKeyDown, historyPushed: false };
  activeImageViewer = current;

  overlay.querySelector('.messages-image-viewer-close').addEventListener('click', () => closeImageViewer());
  overlay.querySelector('[data-image-zoom-in]').addEventListener('click', () => zoom(1.5));
  overlay.querySelector('[data-image-zoom-out]').addEventListener('click', () => zoom(1 / 1.5));
  overlay.querySelector('[data-image-zoom-reset]').addEventListener('click', reset);
  overlay.addEventListener('click', event => { if (event.target === overlay) closeImageViewer(); });
  const stage = overlay.querySelector('.messages-image-viewer-stage');
  stage.addEventListener('pointerdown', event => {
    event.preventDefault();
    stage.setPointerCapture?.(event.pointerId);
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (state.pointers.size === 2) {
      state.startDistance = distance(state.pointers);
      state.startScale = state.scale;
    } else {
      state.startX = event.clientX - state.x;
      state.startY = event.clientY - state.y;
    }
  });
  stage.addEventListener('pointermove', event => {
    if (!state.pointers.has(event.pointerId)) return;
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (state.pointers.size >= 2 && state.startDistance > 0) {
      state.scale = clamp(state.startScale * distance(state.pointers) / state.startDistance);
      if (state.scale === 1) { state.x = 0; state.y = 0; }
    } else if (state.scale > 1) {
      state.x = event.clientX - state.startX;
      state.y = event.clientY - state.startY;
    }
    paint();
  });
  const releasePointer = event => {
    state.pointers.delete(event.pointerId);
    if (state.pointers.size < 2) state.startDistance = 0;
    if (state.pointers.size === 1) {
      const point = [...state.pointers.values()][0];
      state.startX = point.x - state.x;
      state.startY = point.y - state.y;
    }
  };
  stage.addEventListener('pointerup', releasePointer);
  stage.addEventListener('pointercancel', releasePointer);
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1.12 : 1 / 1.12);
  }, { passive: false });

  window.addEventListener('keydown', onKeyDown);
}

window.RebunarImageViewer = {
  closeFromNativeBack() {
    if (!activeImageViewer) return false;
    closeImageViewer();
    return true;
  }
};
