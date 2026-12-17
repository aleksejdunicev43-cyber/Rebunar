window.RebunarNativeGallery = {
  onPhotos(payload) {
    const strip = document.querySelector('[data-compose-gallery]');
    if (!strip) return;
    let photos = [];
    try { photos = JSON.parse(payload || '[]'); } catch {}
    strip.replaceChildren();
    if (!photos.length) {
      const empty = document.createElement('span');
      empty.className = 'messages-gallery-empty';
      empty.textContent = 'Фотографии не найдены';
      strip.append(empty);
      return;
    }
    photos.forEach(photo => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'messages-gallery-photo';
      button.dataset.nativePhoto = photo.uri;
      button.setAttribute('aria-label', 'Отправить фотографию');
      const image = document.createElement('img');
      image.src = photo.src;
      image.alt = 'Фотография из галереи';
      image.loading = 'lazy';
      button.append(image);
      strip.append(button);
    });
  }
};
