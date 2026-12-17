function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  })[character]);
}

async function copyProfileText(value) {
  if(navigator.clipboard?.writeText&&window.isSecureContext) return navigator.clipboard.writeText(value);
  const field=document.createElement('textarea');field.value=value;field.setAttribute('readonly','');
  field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();
  const copied=document.execCommand('copy');field.remove();if(!copied)throw new Error('Clipboard copy failed');
}
function showProfileToast(container,message) {
  let toast=container.querySelector('.profile-toast');
  if(!toast){toast=document.createElement('div');toast.className='profile-toast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');container.appendChild(toast);}
  toast.textContent=message;toast.classList.add('is-visible');clearTimeout(toast._hideTimer);
  toast._hideTimer=setTimeout(()=>toast.classList.remove('is-visible'),2400);
}

export { escapeHTML, copyProfileText, showProfileToast };
