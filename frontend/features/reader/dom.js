function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function chapterDisplayTitle(chapter) {
  return String(chapter?.title || '').replace(/^\s*Глава\s*\d+\s*[.·:—-]?\s*/i, '').trim();
}

function message(target, text, error = false) {
  target.textContent = text;
  target.classList.toggle('is-error', error);
  target.hidden = !text;
}

function button(text, className, action) {
  const el = node('button', className, text);
  el.type = 'button';
  el.addEventListener('click', action);
  return el;
}

export { node, chapterDisplayTitle, message, button };
