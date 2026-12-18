import { api } from '../../shared/api/client.js';
import { node, button, message } from './dom.js';
import { renderWebtoonPagesEditor } from './webtoon-pages-editor.js';

export async function renderStudio(panel, refreshLanding) {
  panel.replaceChildren();
  const header = node('div', 'reader-studio-heading');
  header.append(node('div', '', ''));
  header.firstChild.append(node('span', 'reader-eyebrow', 'REBUNAR / CREATOR STUDIO'));
  header.firstChild.append(node('h2', '', 'Моя студия'));
  header.firstChild.append(node('p', '', 'Управляй произведениями и главами.'));
  header.append(button('← Назад в Reader', 'reader-back-button', refreshLanding));
  panel.append(header);

  const form = node('form', 'reader-create-form');
  form.append(node('h3', '', 'Новое произведение'));
  const type = node('select', 'reader-field');
  type.name = 'category';
  [['novel','Новелла'],['webtoon','Вебтун']].forEach(([value,label]) => {
    const option = node('option','',label); option.value = value; type.append(option);
  });
  const title = node('input', 'reader-field'); title.placeholder = 'Название произведения'; title.maxLength = 160; title.required = true;
  const description = node('textarea', 'reader-field'); description.placeholder = 'Краткое описание'; description.maxLength = 3000; description.rows = 3;
  const cover = node('input', 'reader-field'); cover.type = 'file'; cover.accept = 'image/jpeg,image/png,image/webp';
  const coverLabel = node('label','reader-upload-label','Обложка произведения (необязательно сейчас; JPG, PNG или WebP, до 8 МБ)');
  coverLabel.append(cover);
  const feedback = node('p','reader-feedback'); feedback.hidden = true;
  const submit = node('button','reader-primary-button','Создать черновик');
  submit.type = 'submit';
  form.append(type,title,description,coverLabel,feedback,submit);
  form.addEventListener('submit', async event => {
    event.preventDefault(); submit.disabled = true; message(feedback,'Создаём произведение…');
    try {
      const created = await api.post('/reader/works',{category:type.value,title:title.value,description:description.value});
      let coverError = null;
      if (cover.files[0]) {
        const data = new FormData(); data.append('image',cover.files[0]);
        try {
          await api.upload('/reader/works/' + created.id + '/cover',data);
        } catch (error) {
          coverError = error;
        }
      }
      message(feedback,coverError
        ? 'Черновик создан, но обложку загрузить не удалось: ' + coverError.message + ' Её можно добавить позже в списке произведений.'
        : cover.files[0]
          ? 'Черновик создан. Теперь добавь первую главу.'
          : 'Черновик создан. Обложку можно загрузить позже — сначала добавь первую главу.',
        Boolean(coverError));
      title.value=''; description.value=''; cover.value='';
      await loadStudioWorks(worksList, panel, refreshLanding);
    } catch(error) {
      message(feedback,error.message,true);
    }
    finally { submit.disabled=false; }
  });
  panel.append(form);
  const worksList = node('div','reader-studio-works');
  worksList.append(node('h3','','Мои произведения'));
  panel.append(worksList);
  await loadStudioWorks(worksList,panel,refreshLanding);
}

function renderWorkEditor(container,work,list,panel,refreshLanding) {
  container.querySelector('.reader-work-editor')?.remove();
  const form = node('form','reader-chapter-editor reader-work-editor');
  form.append(node('h4','','Редактировать произведение'));
  const title = node('input','reader-field');
  title.value = work.title || '';
  title.maxLength = 160;
  title.required = true;
  title.setAttribute('aria-label','Название произведения');
  const description = node('textarea','reader-field');
  description.value = work.description || '';
  description.maxLength = 3000;
  description.rows = 4;
  description.setAttribute('aria-label','Описание произведения');
  const feedback = node('p','reader-feedback');
  feedback.hidden = true;
  const save = node('button','reader-primary-button','Сохранить изменения');
  save.type = 'submit';
  form.append(title,description,feedback,save);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    save.disabled = true;
    message(feedback,'Сохраняем изменения…');
    try {
      await api.put('/reader/works/'+work.id,{title:title.value,description:description.value});
      message(feedback,'Изменения сохранены.');
      await loadStudioWorks(list,panel,refreshLanding);
    } catch(error) {
      message(feedback,error.message,true);
    } finally {
      save.disabled = false;
    }
  });
  container.append(form);
}

async function renderChapterEditForm(container,work,chapter,list,panel,refreshLanding) {
  container.querySelector('.reader-chapter-editor')?.remove();
  const form = node('form','reader-chapter-editor');
  form.append(node('h4','','Редактировать главу '+chapter.chapter_number));
  const feedback = node('p','reader-feedback');
  feedback.hidden = true;
  const title = node('input','reader-field');
  title.placeholder = 'Название главы';
  title.maxLength = 160;
  title.required = true;
  const content = work.category === 'novel' ? node('textarea','reader-field') : null;
  if (content) {
    content.placeholder = 'Текст главы…';
    content.rows = 14;
    content.maxLength = 200000;
  } else {
    form.append(node('p','reader-muted','Страницы вебтуна останутся без изменений. Здесь можно изменить только название главы.'));
  }
  const save = node('button','reader-primary-button','Сохранить изменения');
  save.type = 'submit';
  form.append(title);
  if (content) form.append(content);
  form.append(feedback,save);
  container.append(form);
  message(feedback,'Загружаем главу…');
  save.disabled = true;
  try {
    const details = await api.get('/reader/studio/chapters/'+chapter.id);
    title.value = details.title || '';
    if (content) content.value = details.content || '';
    message(feedback,'');
  } catch(error) {
    message(feedback,error.message,true);
    return;
  } finally {
    save.disabled = false;
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    save.disabled = true;
    message(feedback,'Сохраняем изменения…');
    try {
      await api.put('/reader/chapters/'+chapter.id,{title:title.value,content:content?.value||''});
      message(feedback,'Изменения сохранены. Статус публикации не изменён.');
      await loadStudioWorks(list,panel,refreshLanding);
    } catch(error) {
      message(feedback,error.message,true);
    } finally {
      save.disabled = false;
    }
  });
}


async function loadStudioWorks(list,panel,refreshLanding) {
  try {
    const works = await api.get('/reader/studio/works');
    list.replaceChildren(node('h3','','Мои произведения'));
    if (!works.length) list.append(node('p','reader-muted','Пока нет произведений. Создай первое выше.'));
    for (const work of works) {
      const item = node('section','reader-studio-work');
      const title = node('div','reader-studio-work-title');
      title.append(node('strong','',work.title));
      title.append(node('span','reader-status-tag',work.status === 'published' ? 'Опубликовано' : 'Черновик'));
      item.append(title);
      item.append(node('p','reader-muted',work.category === 'novel' ? 'Новелла' : 'Вебтун'));
      const workActions = node('div','reader-studio-actions');
      workActions.append(button('Редактировать произведение','reader-secondary-button',() => renderWorkEditor(item,work,list,panel,refreshLanding)));
      workActions.append(button(
        work.cover_url ? 'Заменить обложку' : 'Загрузить обложку',
        'reader-secondary-button',
        () => {
          const input=node('input','reader-field');
          input.type='file';
          input.accept='image/jpeg,image/png,image/webp';
          input.addEventListener('change',async()=>{
            if(!input.files[0])return;
            const data=new FormData();
            data.append('image',input.files[0]);
            try {
              await api.upload('/reader/works/'+work.id+'/cover',data);
              await loadStudioWorks(list,panel,refreshLanding);
            } catch(error) {
              window.alert(error.message);
            }
          });
          input.click();
        }
      ));
      item.append(workActions);
      let studioChapters = [];
      let studioChaptersError = null;
      try {
        studioChapters = await api.get('/reader/studio/works/'+work.id+'/chapters');
      } catch (error) {
        studioChaptersError = error;
      }

      const publishedChapterCount = studioChapters.filter(chapter => chapter.status === 'published').length;
      const draftChapterCount = studioChapters.filter(chapter => chapter.status !== 'published').length;
      const hasCover = Boolean(work.cover_url);
      const hasPublishedChapter = publishedChapterCount > 0;
      const canPublishWork = hasCover && hasPublishedChapter && !studioChaptersError;

      const summary = node(
        'p',
        'reader-studio-summary',
        'Главы: ' + publishedChapterCount + ' опубликовано · ' + draftChapterCount + ' черновик' +
          (draftChapterCount === 1 ? '' : draftChapterCount > 1 && draftChapterCount < 5 ? 'а' : 'ов')
      );
      item.append(summary);

      if (work.status === 'draft') {
        const readiness = node('section', 'reader-publish-readiness');
        readiness.append(node('strong', '', 'Готовность к публикации'));
        const checklist = node('div', 'reader-publish-checklist');
        [
          [hasCover, 'Обложка произведения загружена'],
          [hasPublishedChapter, 'Есть хотя бы одна опубликованная глава']
        ].forEach(([complete, label]) => {
          const line = node('span', complete ? 'reader-publish-check reader-publish-check-done' : 'reader-publish-check', (complete ? '✓ ' : '○ ') + label);
          checklist.append(line);
        });
        if (studioChaptersError) {
          checklist.append(node('span', 'reader-publish-check reader-publish-check-warning', 'Не удалось проверить главы. Обнови студию.'));
        }
        readiness.append(checklist);
        item.append(readiness);
      }

      const actions = node('div','reader-studio-actions');
      actions.append(button('Добавить главу','reader-secondary-button',() => renderChapterEditor(item,work,refreshLanding,list,panel)));
      if (
        work.category === 'novel' &&
        work.title.trim().toLocaleLowerCase() === 'когда тьма пробуждается' &&
        studioChapters.some(chapter => chapter.chapter_number === 2)
      ) {
        actions.append(button('Обновить текст главы 2','reader-secondary-button',async event => {
          const confirmed = window.confirm('Заменить текст главы 2 расширенной версией из проекта? Текущее содержимое главы будет перезаписано. Статус публикации и прогресс чтения сохранятся.');
          if (!confirmed) return;
          const syncButton = event?.currentTarget;
          if (syncButton) syncButton.disabled = true;
          try {
            const updated = await api.post('/reader/works/'+work.id+'/sync-project-chapter',{});
            window.alert('Текст главы 2 обновлён. Статус публикации сохранён.');
            await loadStudioWorks(list,panel,refreshLanding);
          } catch(error) {
            window.alert(error.message);
            if (syncButton) syncButton.disabled = false;
          }
        }));
      }
      if (
        work.category === 'novel' &&
        work.title.trim().toLocaleLowerCase() === 'когда тьма пробуждается'
      ) {
        [2,3,4]
          .filter(chapterNumber => !studioChapters.some(chapter => chapter.chapter_number === chapterNumber))
          .forEach(chapterNumber => {
            actions.append(button('Импортировать главу '+chapterNumber+' из проекта','reader-secondary-button',async event => {
              const importButton = event?.currentTarget;
              if (importButton) importButton.disabled = true;
              try {
                const imported = await api.post('/reader/works/'+work.id+'/import-project-chapter',{chapter_number:chapterNumber});
                window.alert('Глава '+imported.chapter_number+' «'+imported.title+'» импортирована как черновик. Проверь текст перед публикацией.');
                await loadStudioWorks(list,panel,refreshLanding);
              } catch(error) {
                window.alert(error.message);
                if (importButton) importButton.disabled = false;
              }
            }));
          });
      }
      if (work.status === 'draft') {
        const publishWork = button('Опубликовать произведение','reader-primary-button',async () => {
          publishWork.disabled = true;
          try {
            await api.post('/reader/works/'+work.id+'/publish',{});
            await loadStudioWorks(list,panel,refreshLanding);
          } catch(error) {
            window.alert(error.message);
            publishWork.disabled = false;
          }
        });
        publishWork.disabled = !canPublishWork;
        publishWork.title = canPublishWork
          ? 'Опубликовать произведение'
          : 'Сначала загрузи обложку и опубликуй хотя бы одну главу';
        actions.append(publishWork);
      }
      actions.append(button('Удалить произведение','reader-danger-button',async () => {
        const confirmed = window.confirm('Удалить произведение «'+work.title+'» вместе со всеми главами и изображениями? Это действие нельзя отменить.');
        if (!confirmed) return;
        try {
          await api.delete('/reader/works/'+work.id);
          await loadStudioWorks(list,panel,refreshLanding);
        } catch(error) { window.alert(error.message); }
      }));
      item.append(actions);

      const chaptersBox = node('div','reader-studio-chapters');
      chaptersBox.append(node('h4','','Главы'));
      try {
        if (studioChaptersError) throw studioChaptersError;
        const chapters = studioChapters;
        if (!chapters.length) chaptersBox.append(node('p','reader-muted','Глав пока нет.'));
        chapters.forEach(chapter => {
          const row = node('div','reader-studio-chapter');
          const chapterInfo = node('div','reader-studio-chapter-info');
          chapterInfo.append(node('strong','', 'Глава '+chapter.chapter_number+' · '+chapterDisplayTitle(chapter)));
          chapterInfo.append(node('small','',chapter.status === 'published' ? 'Опубликована' : 'Черновик'));
          row.append(chapterInfo);
          const chapterActions = node('div','reader-studio-chapter-actions');
          chapterActions.append(button('Изменить','reader-secondary-button reader-danger-button-small',() => renderChapterEditForm(item,work,chapter,list,panel,refreshLanding)));
          if (work.category === 'webtoon') {
            chapterActions.append(button('Страницы','reader-secondary-button',() => renderWebtoonPagesEditor(item,chapter)));
          }
          if (chapter.status !== 'published') {
            chapterActions.append(button('Опубликовать','reader-primary-button reader-publish-chapter-button',async publishEvent => {
              const publishButton = publishEvent?.currentTarget;
              if (publishButton) publishButton.disabled = true;
              try {
                await api.post('/reader/chapters/'+chapter.id+'/publish',{});
                await loadStudioWorks(list,panel,refreshLanding);
              } catch(error) {
                window.alert(error.message);
                if (publishButton) publishButton.disabled = false;
              }
            }));
          }
          chapterActions.append(button('Удалить','reader-danger-button reader-danger-button-small',async () => {
            const confirmed = window.confirm('Удалить главу «'+chapter.title+'»? Это действие нельзя отменить.');
            if (!confirmed) return;
            try { await api.delete('/reader/chapters/'+chapter.id); await loadStudioWorks(list,panel,refreshLanding); }
            catch(error) { window.alert(error.message); }
          }));
          row.append(chapterActions);
          chaptersBox.append(row);
        });
      } catch(error) {
        chaptersBox.append(node('p','reader-feedback is-error',error.message));
      }
      item.append(chaptersBox);
      list.append(item);
    }
  } catch(error) { list.append(node('p','reader-feedback is-error',error.message)); }
}

function renderChapterEditor(container,work,refreshLanding,list,panel) {
  container.querySelector('.reader-chapter-editor')?.remove();
  const form = node('form','reader-chapter-editor');
  const heading = node('h4','','Новая глава');
  const fields = node('div','reader-chapter-editor-fields');
  const title = node('input','reader-field');
  title.placeholder='Название главы'; title.required=true; title.maxLength=160;
  fields.append(title);
  let content=null, pages=null;
  if (work.category === 'novel') {
    content=node('textarea','reader-field');
    content.placeholder='Текст главы…'; content.rows=12; content.maxLength=200000; content.required=true;
    fields.append(content);
  } else {
    const label=node('label','reader-upload-label','Страницы вебтуна (можно выбрать несколько; порядок — по именам файлов)');
    pages=node('input','reader-field');
    pages.type='file'; pages.accept='image/jpeg,image/png,image/webp'; pages.multiple=true;
    label.append(pages); fields.append(label);
  }

  const feedback=node('p','reader-feedback'); feedback.hidden=true;
  const save=node('button','reader-primary-button','Сохранить черновик и открыть предпросмотр');
  save.type='submit';
  const preview=node('section','reader-chapter-preview'); preview.hidden=true;
  form.append(heading,fields,feedback,save,preview);
  container.append(form);

  let chapterId=null;
  const uploadedFiles=new Set();
  let pageManagerOpen=false;

  const renderPreview=async()=>{
    message(feedback,'Загружаем сохранённую главу для предпросмотра…');
    try {
      const chapter=await api.get('/reader/studio/chapters/'+chapterId);
      let pageItems=[];
      if(work.category==='webtoon') {
        pageItems=await api.get('/reader/studio/chapters/'+chapterId+'/pages');
      }
      preview.replaceChildren();
      const previewHead=node('div','reader-chapter-preview-heading');
      previewHead.append(
        node('span','reader-status-tag','ЧЕРНОВИК'),
        node('h4','',chapter.title)
      );
      preview.append(previewHead);
      if(work.category==='novel') {
        const text=node('div','reader-chapter-preview-text',chapter.content||'');
        preview.append(text);
      } else {
        const pageSummary=node('p','reader-muted','Страниц: '+pageItems.length+' · порядок проверен');
        preview.append(pageSummary);
        const pageGrid=node('div','reader-chapter-preview-pages');
        pageItems.forEach(page=>{
          const figure=node('figure','reader-chapter-preview-page');
          const image=node('img');
          image.src=page.image_url;
          image.alt='Предпросмотр страницы '+page.page_number;
          image.loading='lazy';
          figure.append(image,node('figcaption','','Страница '+page.page_number));
          pageGrid.append(figure);
        });
        if(!pageItems.length) pageGrid.append(node('p','reader-feedback is-error','Пока нет загруженных страниц. Добавь хотя бы одну перед публикацией.'));
        preview.append(pageGrid);
      }
      const actions=node('div','reader-chapter-preview-actions');
      actions.append(button('Вернуться к редактированию','reader-secondary-button',()=>{
        preview.hidden=true;
        fields.hidden=false;
        save.hidden=false;
        save.textContent='Сохранить изменения и обновить предпросмотр';
        if(work.category==='webtoon'&&!pageManagerOpen) {
          pageManagerOpen=true;
          renderWebtoonPagesEditor(form,{id:chapterId});
        }
      }));
      const publish=button('Опубликовать главу','reader-primary-button',async()=>{
        publish.disabled=true;
        message(feedback,'Публикуем главу…');
        try {
          await api.post('/reader/chapters/'+chapterId+'/publish',{});
          message(feedback,'Глава опубликована.');
          await loadStudioWorks(list,panel,refreshLanding);
        } catch(error) {
          message(feedback,error.message,true);
          publish.disabled=false;
        }
      });
      publish.disabled=work.category==='webtoon'&&pageItems.length===0;
      actions.append(publish);
      preview.append(actions);
      form.querySelector('.reader-webtoon-pages-editor')?.remove();
      pageManagerOpen=false;
      fields.hidden=true;
      save.hidden=true;
      preview.hidden=false;
      message(feedback,'Черновик сохранён. Проверь содержимое перед публикацией.');
    } catch(error) {
      message(feedback,error.message,true);
    }
  };

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!title.value.trim()) {
      message(feedback,'Укажи название главы.',true);
      return;
    }
    if(work.category==='novel'&&!content.value.trim()) {
      message(feedback,'Добавь текст главы перед сохранением.',true);
      return;
    }
    const selected=pages?[...pages.files].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})): [];
    if(work.category==='webtoon'&&!chapterId&&!selected.length) {
      message(feedback,'Выбери хотя бы одну страницу вебтуна.',true);
      return;
    }
    save.disabled=true;
    try {
      if(!chapterId) {
        message(feedback,'Создаём черновик…');
        const created=await api.post('/reader/works/'+work.id+'/chapters',{
          title:title.value,
          content:content?.value||''
        });
        chapterId=created.id;
      } else {
        message(feedback,'Сохраняем изменения…');
        await api.put('/reader/chapters/'+chapterId,{
          title:title.value,
          content:content?.value||''
        });
      }
      for(let i=0;i<selected.length;i++) {
        const file=selected[i];
        const key=[file.name,file.size,file.lastModified].join(':');
        if(uploadedFiles.has(key)) continue;
        message(feedback,'Загружаем страницу '+(i+1)+' из '+selected.length+'…');
        const data=new FormData(); data.append('image',file);
        await api.upload('/reader/chapters/'+chapterId+'/pages',data);
        uploadedFiles.add(key);
      }
      if(pages) pages.value='';
      await renderPreview();
    } catch(error) {
      message(feedback,error.message,true);
    } finally {
      save.disabled=false;
    }
  });
}
