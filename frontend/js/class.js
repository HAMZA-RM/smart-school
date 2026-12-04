const classId = new URLSearchParams(location.search).get('id');
const content = document.querySelector('#class-content');
const notice = document.querySelector('#class-message');
let me;
let classroom;
let activeTab = 'feed';
const weekdays = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

function setSidebarOpen(open) {
  document.body.classList.toggle('sidebar-open', open);
  document.querySelector('#sidebar-toggle').setAttribute('aria-expanded', String(open));
  document.querySelector('#sidebar-toggle').setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
}
document.querySelector('#sidebar-toggle').addEventListener('click', () => setSidebarOpen(!document.body.classList.contains('sidebar-open')));
document.querySelector('#sidebar-backdrop').addEventListener('click', () => setSidebarOpen(false));
document.querySelectorAll('.sidebar-nav a').forEach(link => link.addEventListener('click', () => setSidebarOpen(false)));
document.addEventListener('keydown', event => { if (event.key === 'Escape') setSidebarOpen(false); });

async function api(path, options = {}) {
  const response = await window.smartSchoolApiFetch(window.smartSchoolApiUrl(path), {credentials: window.smartSchoolApiCredentials, ...options, headers: options.body instanceof FormData ? (options.headers || {}) : {'Content-Type': 'application/json', ...(options.headers || {})}});
  if(!(response.headers.get('content-type')||'').includes('application/json'))throw new Error('Le serveur Flask ne répond pas à l’API. Lance « Démarrer Smart School.bat », puis recharge la classe.');
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok) throw new Error(data.error || 'Une erreur est survenue.');
  return data;
}
function safe(value = '') { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function teacher() { return me.role === 'teacher'; }
function setMessage(text, ok = false) { notice.textContent = text; notice.className = `message${ok ? ' ok' : ''}`; }
function empty(text) { return `<div class="panel empty-panel"><p>${safe(text)}</p></div>`; }
function formData(form) { return Object.fromEntries(new FormData(form).entries()); }
function formHtml(fields, submit, multipart = false) { return `<form class="feature-form" data-multipart="${multipart}">${fields}<button class="submit" type="submit">${submit}</button></form>`; }
function textField(label, name, placeholder = '', type = 'text', required = true, attrs = '') { return `<label>${label}<input name="${name}" type="${type}" ${required ? 'required' : ''} placeholder="${placeholder}" ${attrs}></label>`; }

async function showFeed() {
  const {announcements} = await api(`/api/classes/${classId}/announcements`);
  const create = teacher() ? formHtml(`<label>Partager une note<textarea name="content" rows="3" required maxlength="5000" placeholder="Écris une note pour la classe…"></textarea></label>`, 'Publier la note') : '';
  content.innerHTML = `<div class="feature-layout"><div>${create}<div id="feed-list" class="stack-list"></div></div><aside class="side-note"><b>${safe(classroom.name)}</b><p>${safe(classroom.subject)} · ${classroom.student_count} étudiant${classroom.student_count === 1 ? '' : 's'}</p></aside></div>`;
  const list = document.querySelector('#feed-list');
  list.innerHTML = announcements.length ? announcements.map(item => `<article class="panel announcement" data-announcement-card="${item.id}"><div class="panel-heading"><b>${safe(item.author)}</b><div class="announcement-tools"><span>${new Date(item.created_at).toLocaleString('fr-FR')}</span>${teacher() ? `<button type="button" class="quiet-button edit-announcement" data-announcement="${item.id}">Modifier</button><button type="button" class="quiet-button delete-announcement" data-announcement="${item.id}">Supprimer</button>` : ''}</div></div><p class="announcement-content">${safe(item.content)}</p><div class="comments">${item.comments.map(c => `<p><b>${safe(c.author)}</b> ${safe(c.content)}</p>`).join('')}</div><form class="comment-form" data-announcement="${item.id}"><input name="content" required maxlength="2000" placeholder="Ajouter un commentaire"><button>Envoyer</button></form></article>`).join('') : empty('Aucune note pour le moment.');
}

async function showCourses() {
  const {materials} = await api(`/api/classes/${classId}/materials`);
  const create = teacher() ? formHtml(`<input type="hidden" name="chapter" value="Ressources"><input type="hidden" name="title"><p class="course-publish-hint">Choisis un fichier ou ajoute un lien. Le titre sera rempli automatiquement.</p><label>Fichier du cours (PDF, PPT, vidéo…)<input name="file" type="file" accept=".pdf,.ppt,.pptx,.doc,.docx,.odt,.mp4,.mov,.webm,.png,.jpg,.jpeg,.txt"></label>${textField('Ou lien vers le cours','external_url','https://…','url',false)}`, 'Publier le support', true) : '';
  const groups = Object.groupBy ? Object.groupBy(materials, x => x.chapter) : materials.reduce((a,x) => ((a[x.chapter] ||= []).push(x),a),{});
  content.innerHTML = `${create}<div class="course-chapters">${Object.entries(groups).map(([chapter,items]) => `<section><h2>${safe(chapter)}</h2><div class="stack-list">${items.map(item => `<article class="panel material-card"><div class="material-icon">▤</div><div><h3>${safe(item.title)}</h3><p>${safe(item.description || '')}</p>${item.external_url ? `<a href="${safe(item.external_url)}" target="_blank" rel="noopener">Ouvrir le lien ↗</a>` : ''}${item.file_url ? `<a href="${safe(item.file_url)}">Télécharger le fichier ↓</a>` : ''}</div></article>`).join('')}</div></section>`).join('') || empty('Aucun support publié pour le moment.')}</div>`;
}

async function showAssignments() {
  const {assignments} = await api(`/api/classes/${classId}/assignments`);
  const visibleAssignments = assignments.filter(item => ['homework','exam'].includes(item.kind));
  const create = teacher() ? formHtml(`${textField('Titre','title','Ex. Examen du chapitre 2')}${textField('Description','description','Consignes','text',false)}<label>Type<select name="kind"><option value="homework">Devoir</option><option value="exam">Examen</option></select></label>${textField('Date limite','due_at','','datetime-local')}${textField('Note maximale','max_grade','20','number',true,'min="1" max="1000" step="0.5"')}`, 'Créer') : '';
  const studentFilter = teacher() ? '<label class="record-search">Nom de l’étudiant<input id="exam-student-filter" type="search" placeholder="Rechercher un étudiant"></label>' : '';
  content.innerHTML = `${create}${studentFilter}<div class="stack-list">${visibleAssignments.map(item => { const studentNames = teacher() ? item.submissions.map(sub => sub.student.name.toLocaleLowerCase()).join(' ') : ''; return `<article class="panel assignment-card" data-assignment="${item.id}" data-students="${safe(studentNames)}"><div class="panel-heading"><div><span class="kind-badge">${item.kind === 'exam' ? 'Examen' : 'Devoir'}</span><h2>${safe(item.title)}</h2></div><span>À rendre le ${new Date(item.due_at).toLocaleString('fr-FR')}</span></div><p>${safe(item.description || '')}</p><p class="muted">Note sur ${item.max_grade}</p>${teacher() ? `<div class="submissions-list">${item.submissions.map(sub => `<div class="submission-row"><div><b>${safe(sub.student.name)}</b><p>${safe(sub.text || '')} · ${new Date(sub.submitted_at).toLocaleString('fr-FR')}</p>${sub.file_url ? `<a href="${safe(sub.file_url)}">Télécharger le dépôt</a>` : ''}</div><form class="grade-form" data-submission="${sub.id}"><input name="grade" type="number" min="0" max="${item.max_grade}" step="0.5" value="${sub.grade ?? ''}" placeholder="Note" required><input name="feedback" value="${safe(sub.feedback || '')}" placeholder="Commentaire"><button class="quiet-button">Enregistrer</button></form></div>`).join('') || '<p class="muted">Aucun dépôt.</p>'}</div>` : `<div class="student-submission">${item.submission ? `<p>Déposé le ${new Date(item.submission.submitted_at).toLocaleString('fr-FR')} ${item.submission.grade === null ? '· En attente de note' : `· Note : ${item.submission.grade}/${item.max_grade}`}</p><p>${safe(item.submission.feedback || '')}</p>${item.submission.file_url ? `<a href="${safe(item.submission.file_url)}">Télécharger mon dépôt</a>` : ''}` : '<p class="muted">Pas encore de dépôt.</p>'}${formHtml(`<label>Mon travail<textarea name="text" rows="3" placeholder="Saisir une réponse"></textarea></label><label>Joindre un fichier<input type="file" name="file" accept=".pdf,.ppt,.pptx,.doc,.docx,.odt,.mp4,.mov,.webm,.png,.jpg,.jpeg,.txt"></label>`, item.submission ? 'Modifier mon dépôt' : 'Rendre le travail', true)}</div>`}</article>`; }).join('') || empty('Aucun devoir ou examen pour le moment.')}</div>`;
}

async function showClassSupports(kind) {
  const {materials} = await api(`/api/classes/${classId}/materials`);
  const prefix = kind.toUpperCase();
  const supports = materials.filter(item => item.chapter.toUpperCase() === prefix || item.chapter.toUpperCase().startsWith(`${prefix} ·`));
  const create = teacher() ? formHtml(`<input type="hidden" name="chapter" value="${prefix}">${textField('Nom du support','title',`Ex. ${prefix} — Chapitre 1`)}${textField('Lien (facultatif)','external_url','https://…','url',false)}<label>Description<textarea name="description" rows="2" placeholder="Informations sur le support"></textarea></label><label>Fichier du support (PDF, PPT, vidéo…)<input name="file" type="file" accept=".pdf,.ppt,.pptx,.doc,.docx,.odt,.mp4,.mov,.webm,.png,.jpg,.jpeg,.txt"></label>`, 'Ajouter le support', true) : '';
  content.innerHTML = `${create}<div class="stack-list">${supports.map(item => `<article class="panel material-card"><div class="material-icon">${prefix === 'TD' ? '▤' : '▣'}</div><div><span class="kind-badge">Support ${prefix}</span><h3>${safe(item.title)}</h3><p>${safe(item.description || '')}</p>${item.external_url ? `<a href="${safe(item.external_url)}" target="_blank" rel="noopener">Ouvrir le lien ↗</a>` : ''}${item.file_url ? `<a href="${safe(item.file_url)}">Télécharger le support ↓</a>` : ''}</div></article>`).join('') || empty(`Aucun support ${prefix} publié pour le moment.`)}</div>`;
}

async function showAttendance() {
  const {sessions} = await api(`/api/classes/${classId}/attendance`);
  const create = teacher() ? formHtml(`${textField('Jour','date','','date')}`, 'Créer la séance') : '';
  content.innerHTML = `${recordFilters()}${create}<div class="stack-list">${sessions.map(item => `<article class="panel" data-record-card data-record-day="${safe(item.date)}"><div class="panel-heading"><h2>${safe(item.label)}</h2><span>${new Date(item.date+'T00:00:00').toLocaleDateString('fr-FR')}</span></div>${teacher() ? `<form class="roll-call" data-session="${item.id}">${item.records.map(r => `<label class="roll-row" data-record-person="${safe(r.student_name.toLocaleLowerCase())}"><span>${safe(r.student_name)}</span><select name="student_${r.student_id}"><option value="present" ${r.status==='present'?'selected':''}>Présent</option><option value="absent" ${r.status==='absent'?'selected':''}>Absent</option><option value="late" ${r.status==='late'?'selected':''}>En retard</option></select></label>`).join('')}<button class="submit">Enregistrer l’appel</button></form>` : `<p data-record-person="${safe((item.records[0]?.student_name || '').toLocaleLowerCase())}">Statut : <span class="status-badge ${item.records[0]?.status || ''}">${({present:'Présent',absent:'Absent',late:'En retard'})[item.records[0]?.status] || 'Non renseigné'}</span></p>`}</article>`).join('') || empty('Aucune séance enregistrée.')}</div>`;
}

function recordFilters() {
  return '<div class="record-filters"><label>Nom de l’étudiant<input type="search" data-record-filter="name" placeholder="Rechercher par nom"></label><label>Jour<input type="date" data-record-filter="day"></label></div>';
}

function applyRecordFilters() {
  const name = (content.querySelector('[data-record-filter="name"]')?.value || '').trim().toLocaleLowerCase();
  const day = content.querySelector('[data-record-filter="day"]')?.value || '';
  content.querySelectorAll('[data-record-card]').forEach(card => {
    const dayMatches = !day || card.dataset.recordDay === day;
    const people = [...card.querySelectorAll('[data-record-person]')];
    const visiblePeople = people.filter(person => !name || person.dataset.recordPerson.includes(name));
    people.forEach(person => { person.hidden = !!name && !person.dataset.recordPerson.includes(name); });
    const nameMatches = !name || visiblePeople.length > 0;
    card.hidden = !(dayMatches && nameMatches);
  });
}

async function showJustifications() {
  const {justifications} = await api(`/api/classes/${classId}/justifications`);
  const create = !teacher() ? formHtml(`<label>Motif<textarea name="text" rows="3" placeholder="Explique ton absence"></textarea></label><label>Jour de l’absence (facultatif)<select name="session_id"><option value="">Choisir un jour…</option>${(await api(`/api/classes/${classId}/attendance`)).sessions.map(s => `<option value="${s.id}">${new Date(s.date+'T00:00:00').toLocaleDateString('fr-FR')}</option>`).join('')}</select></label><label>Justificatif PDF ou image<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg"></label>`, 'Envoyer le justificatif', true) : '';
  content.innerHTML = `${recordFilters()}${create}<div class="stack-list">${justifications.map(item => { const date = item.created_at.slice(0,10); return `<article class="panel" data-record-card data-record-day="${safe(date)}" data-record-person="${safe(item.student.name.toLocaleLowerCase())}"><div class="panel-heading"><div><h3>${teacher() ? safe(item.student.name) : 'Mon justificatif'}</h3><span class="muted">${new Date(item.created_at).toLocaleDateString('fr-FR')}</span></div><span class="status-badge ${item.status}">${({pending:'En attente',accepted:'Accepté',rejected:'Refusé'})[item.status]}</span></div><p>${safe(item.text || '')}</p>${item.file_url ? `<a href="${safe(item.file_url)}">Télécharger le justificatif</a>` : ''}${item.teacher_comment ? `<p class="muted">Réponse : ${safe(item.teacher_comment)}</p>` : ''}${teacher() && item.status === 'pending' ? `<form class="review-form" data-justification="${item.id}"><input name="teacher_comment" placeholder="Commentaire (facultatif)"><button name="status" value="accepted" class="quiet-button">Accepter</button><button name="status" value="rejected" class="quiet-button">Refuser</button></form>` : ''}</article>`; }).join('') || empty('Aucun justificatif pour le moment.')}</div>`;
}

async function showSchedule() {
  const {entries} = await api(`/api/classes/${classId}/schedule`);
  const create = teacher() ? formHtml(`<label>Jour<select name="weekday">${weekdays.map((day,i) => `<option value="${i}">${day}</option>`).join('')}</select></label>${textField('Matière / séance','title','Ex. Mathématiques')}${textField('Début','start_time','','time')}${textField('Fin','end_time','','time')}${textField('Salle (facultatif)','location','Salle 2','text',false)}`, 'Ajouter au planning') : '';
  content.innerHTML = `${create}<div class="week-grid">${weekdays.map((day,i) => `<section class="week-day"><h3>${day}</h3>${entries.filter(e=>e.weekday===i).map(e=>`<article class="schedule-entry"><b>${safe(e.start_time)}–${safe(e.end_time)}</b><span>${safe(e.title)}</span><small>${safe(e.location||'')}</small>${teacher()?`<button class="delete-entry" data-entry="${e.id}" aria-label="Supprimer">×</button>`:''}</article>`).join('')||'<p class="muted">Libre</p>'}</section>`).join('')}</div>`;
}

async function showPeople() {
  const people = await api(`/api/classes/${classId}/people`);
  content.innerHTML = `<section class="people-section"><h2>Enseignant</h2><article class="panel person-row"><div class="avatar">${safe(people.teacher.name[0].toUpperCase())}</div><div><b>${safe(people.teacher.name)}</b><p>${safe(people.teacher.email)} · Enseignant</p></div></article><h2>Étudiants (${people.students.length})</h2><div class="stack-list">${people.students.map(p=>`<article class="panel person-row"><div class="avatar student-avatar">${safe(p.name[0].toUpperCase())}</div><div><b>${safe(p.name)}</b><p>${safe(p.email)} · Étudiant</p></div></article>`).join('') || empty('Aucun étudiant inscrit pour le moment.')}</div></section>`;
}

function showVideo() {
  const action = teacher() ? '<button id="launch-video" class="submit">Lancer le cours en ligne</button>' : '<button id="join-video" class="submit">Rejoindre le cours en ligne</button>';
  content.innerHTML = `<section class="video-panel panel"><div><div class="video-icon">◉</div><h2>Classe en visioconférence</h2><p>La salle de cette classe est réservée à son groupe.</p>${action}</div></section><div id="video-frame"></div>`;
  document.querySelector(teacher() ? '#launch-video' : '#join-video').addEventListener('click', async () => {
    try {
      const room = await api(teacher() ? `/api/classes/${classId}/video/start` : `/api/classes/${classId}/video` , teacher() ? {method:'POST',body:'{}'} : {});
      document.querySelector('#video-frame').innerHTML = `<iframe class="jitsi-frame" src="${safe(room.room_url)}" allow="camera; microphone; fullscreen; display-capture; autoplay" allowfullscreen title="Visioconférence ${safe(classroom.name)}"></iframe>`;
    } catch (error) { setMessage(error.message); }
  });
}

async function renderTab(tab) {
  activeTab = tab; setMessage(''); content.innerHTML = '<p>Chargement…</p>';
  try {
    if (tab==='feed') await showFeed(); else if (tab==='courses') await showCourses(); else if (tab==='assignments') await showAssignments(); else if (tab==='tutorials') await showClassSupports('TD'); else if (tab==='practicals') await showClassSupports('TP'); else if (tab==='attendance') await showAttendance(); else if (tab==='justifications') await showJustifications(); else if (tab==='schedule') await showSchedule(); else if (tab==='people') await showPeople(); else showVideo();
  } catch (error) { content.innerHTML = empty(error.message); }
}

document.querySelector('#class-tabs').addEventListener('click', event => {
  const button = event.target.closest('[data-tab]'); if (!button) return;
  document.querySelectorAll('#class-tabs button').forEach(tab => tab.classList.toggle('active', tab === button));
  renderTab(button.dataset.tab);
});
content.addEventListener('submit', async event => {
  const form = event.target; if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  try {
    if (form.matches('.comment-form')) await api(`/api/classes/announcements/${form.dataset.announcement}/comments`, {method:'POST',body:JSON.stringify(formData(form))});
    else if (form.matches('.grade-form')) await api(`/api/classes/submissions/${form.dataset.submission}/grade`, {method:'PATCH',body:JSON.stringify(formData(form))});
    else if (form.matches('.roll-call')) {
      const records = Object.entries(formData(form)).map(([key,status])=>({student_id:key.slice(8),status}));
      await api(`/api/classes/attendance/${form.dataset.session}/records`, {method:'PUT',body:JSON.stringify({records})});
    } else if (form.matches('.review-form')) {
      const clicked = event.submitter;
      await api(`/api/classes/justifications/${form.dataset.justification}/review`, {method:'PATCH',body:JSON.stringify({...formData(form),status:clicked.value})});
    } else if (form.dataset.multipart === 'true') {
      const path = activeTab==='courses' || activeTab==='tutorials' || activeTab==='practicals' ? `/api/classes/${classId}/materials` : activeTab==='assignments' ? `/api/classes/assignments/${form.closest('.assignment-card').dataset.assignment}/submit` : activeTab==='justifications' ? `/api/classes/${classId}/justifications` : '';
      const uploadData = new FormData(form);
      if (activeTab === 'courses') {
        const file = uploadData.get('file');
        const link = String(uploadData.get('external_url') || '').trim();
        if ((!file || !file.name) && !link) throw new Error('Choisis un fichier ou ajoute un lien pour publier le cours.');
        let title = file && file.name ? file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() : '';
        if (!title && link) {
          try { const parsed = new URL(link); title = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || parsed.hostname).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '); }
          catch (_) { title = 'Lien de cours'; }
        }
        uploadData.set('title', (title || 'Support de cours').slice(0, 160));
      }
      const response = await window.smartSchoolApiFetch(window.smartSchoolApiUrl(path), {method:'POST',credentials:window.smartSchoolApiCredentials,body:uploadData});
      if(!(response.headers.get('content-type')||'').includes('application/json'))throw new Error('Le serveur Flask ne répond pas à l’API. Lance « Démarrer Smart School.bat ».');
      const data=await response.json(); if(!response.ok) throw new Error(data.error||'Erreur');
    } else if (activeTab==='feed') await api(`/api/classes/${classId}/announcements`, {method:'POST',body:JSON.stringify(formData(form))});
    else if (['assignments','tutorials','practicals'].includes(activeTab)) { const values=formData(form); if(activeTab==='tutorials')values.kind='td'; if(activeTab==='practicals')values.kind='tp'; await api(`/api/classes/${classId}/assignments`, {method:'POST',body:JSON.stringify(values)}); }
    else if (activeTab==='attendance') { const values=formData(form); values.label=`Présence du ${values.date}`; await api(`/api/classes/${classId}/attendance`, {method:'POST',body:JSON.stringify(values)}); }
    else if (activeTab==='schedule') await api(`/api/classes/${classId}/schedule`, {method:'POST',body:JSON.stringify(formData(form))});
    setMessage('Modifications enregistrées.', true); await renderTab(activeTab);
  } catch (error) { setMessage(error.message); }
});
content.addEventListener('input', event => {
  if (event.target.matches('[data-record-filter]')) applyRecordFilters();
  if (event.target.matches('#exam-student-filter')) {
    const name = event.target.value.trim().toLocaleLowerCase();
    content.querySelectorAll('.assignment-card').forEach(card => { card.hidden = !!name && !card.dataset.students.includes(name); });
  }
});
content.addEventListener('click', async event => {
  const edit = event.target.closest('.edit-announcement');
  if (edit) {
    const card=edit.closest('[data-announcement-card]'); const current=card.querySelector('.announcement-content').textContent;
    const replacement=prompt('Modifier cette note :',current);
    if(replacement===null)return;
    try { await api(`/api/classes/announcements/${edit.dataset.announcement}`,{method:'PATCH',body:JSON.stringify({content:replacement})}); await renderTab('feed'); setMessage('Note modifiée.',true); } catch(error){setMessage(error.message);}
    return;
  }
  const remove = event.target.closest('.delete-announcement');
  if (remove) {
    if(!confirm('Supprimer cette note et ses commentaires ?'))return;
    try { await api(`/api/classes/announcements/${remove.dataset.announcement}`,{method:'DELETE'}); await renderTab('feed'); setMessage('Note supprimée.',true); } catch(error){setMessage(error.message);}
    return;
  }
  const button=event.target.closest('.delete-entry'); if(!button) return;
  try { await api(`/api/classes/schedule/${button.dataset.entry}`,{method:'DELETE'}); await renderTab('schedule'); } catch(error){setMessage(error.message);}
});
document.querySelector('#logout-button').addEventListener('click',async()=>{await api('/api/auth/logout',{method:'POST'});location.href='/';});

(async()=>{
  if (!classId) { location.href='/pages/dashboard.html'; return; }
  try {
    me=(await api('/api/auth/me')).user;
    const result=await api(`/api/classes/${classId}`); classroom=result.classroom;
    document.querySelector('#sidebar-user-name').textContent=me.name;
    document.querySelector('#sidebar-role').textContent=me.role==='teacher'?'ESPACE ENSEIGNANT':'ESPACE ÉTUDIANT';
    document.querySelector('#sidebar-action-label').textContent=me.role==='teacher'?'Gérer mes classes':'Rejoindre une classe';
    document.title=`${classroom.name} — Smart School`;
    document.querySelector('#class-name').textContent=classroom.name;
    document.querySelector('#class-subject').textContent=`${classroom.filiere || 'Filière'} · ${classroom.module || classroom.subject}`;
    document.querySelector('#class-teacher').textContent=`${classroom.teacher} · ${classroom.student_count} étudiant${classroom.student_count===1?'':'s'}`;
    document.querySelector('#hero-code').textContent=teacher()?`Code : ${classroom.invite_code}`:'';
    document.querySelector('#user-label').textContent=me.name;
    await renderTab('feed');
  } catch(error) { if(error.message.includes('Authentification')) location.href='/'; else content.innerHTML=empty(error.message); }
})();
