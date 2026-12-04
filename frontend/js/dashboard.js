const grid = document.querySelector('#class-grid');
const dialog = document.querySelector('#class-dialog');
const form = document.querySelector('#class-form');
const statusEl = document.querySelector('#dashboard-message');
let currentUser;
let classroomsCache = [];
let activeQrClassId = null;
let qrExpiresAt = 0;
let qrRefreshAt = 0;
let qrRefreshTimer = null;
let qrObjectUrl = null;
let qrLoading = false;
const inviteQrDialog = document.querySelector('#invite-qr-dialog');

function cardColor(id) { return ['#e7f0fc', '#fff0ef', '#edf4fc', '#fff4f2', '#eaf2fc'][id % 5]; }
function showError(error) { statusEl.textContent = error; }

async function api(path, options = {}) {
  const response = await window.smartSchoolApiFetch(window.smartSchoolApiUrl(path), {credentials: window.smartSchoolApiCredentials, ...options, headers: {'Content-Type': 'application/json', ...(options.headers || {})}});
  const contentType=response.headers.get('content-type')||'';
  if(!contentType.includes('application/json')){
    const body=(await response.text()).trimStart();
    if(body.startsWith('<'))throw new Error('Le serveur Flask ne répond pas à l’API. Lance « Démarrer Smart School.bat » dans le dossier du projet, puis recharge cette page.');
    throw new Error(`Réponse du serveur non JSON (${response.status}).`);
  }
  let data;
  try{data=await response.json();}catch(_){throw new Error('Réponse JSON invalide du serveur. Redémarre Flask puis recharge la page.');}
  if (!response.ok) throw new Error(data.error || 'Une erreur est survenue.');
  return data;
}

function renderClasses(classes) {
  grid.innerHTML = '';
  const filiereFilter=document.querySelector('#filter-filiere')?.value||'';
  const moduleFilter=document.querySelector('#filter-module')?.value||'';
  const visible=classes.filter(item=>(!filiereFilter||String(item.filiere_id)===filiereFilter)&&(!moduleFilter||String(item.module_id)===moduleFilter));
  const emptyState=document.querySelector('#empty-state');
  emptyState.classList.toggle('hidden',visible.length>0);
  if(classes.length>0&&visible.length===0){emptyState.querySelector('h2').textContent='Aucun résultat';emptyState.querySelector('#empty-copy').textContent='Aucune classe pour cette sélection.';}
  else if(classes.length===0){emptyState.querySelector('h2').textContent='Aucune classe pour l’instant';emptyState.querySelector('#empty-copy').textContent=currentUser.role==='teacher'?'Crée ta première classe pour commencer.':'Saisis un code d’invitation pour rejoindre une classe.';}
  document.querySelector('#class-grid').classList.toggle('hidden',visible.length===0);
  visible.forEach((item, index) => {
    const card = document.createElement('article');
    card.className = 'class-card';
    card.innerHTML = `<div class="class-cover" style="background:${cardColor(index)}"><span class="subject-chip"></span><div class="cover-shape"></div></div><div class="class-info"><p class="academic-path"></p><h2></h2><p class="teacher-name"></p><div class="class-meta"><span class="student-count"></span><span class="invite-code"></span></div></div>`;
    card.querySelector('.subject-chip').textContent = item.module || item.subject;
    card.querySelector('h2').textContent = item.name;
    card.querySelector('.teacher-name').textContent = currentUser.role === 'teacher' ? 'Ta classe' : `Enseignant : ${item.teacher}`;
    card.querySelector('.academic-path').textContent = `${item.filiere || 'À classer'}  ›  ${item.module || item.subject}`;
    card.querySelector('.student-count').textContent = `${item.student_count} étudiant${item.student_count === 1 ? '' : 's'}`;
    card.querySelector('.invite-code').textContent = currentUser.role === 'teacher' ? `Code : ${item.invite_code}` : '';
    if(currentUser.role==='teacher'){
      const edit=document.createElement('button');edit.type='button';edit.className='class-edit-button';edit.textContent='Modifier';edit.setAttribute('aria-label',`Modifier la classe ${item.name}`);
      card.querySelector('.class-meta').append(edit);
      edit.addEventListener('click',event=>{event.stopPropagation();openDialog('edit',item);});
      const qrButton=document.createElement('button');qrButton.type='button';qrButton.className='class-qr-button';qrButton.textContent='QR';qrButton.setAttribute('aria-label',`Afficher le QR d’invitation de ${item.name}`);
      card.querySelector('.class-meta').append(qrButton);
      qrButton.addEventListener('click',event=>{event.stopPropagation();openInviteQr(item);});
      const remove=document.createElement('button');remove.type='button';remove.className='class-delete-button';remove.textContent='Supprimer';remove.setAttribute('aria-label',`Supprimer la classe ${item.name}`);remove.dataset.deleteClass=item.id;
      card.querySelector('.class-meta').append(remove);
      remove.addEventListener('click',async event=>{
        event.stopPropagation();
        if(!window.confirm(`Supprimer « ${item.name} » et les données associées à cette classe ?`))return;
        remove.disabled=true;
        try{
          await api(`/api/classes/${item.id}`,{method:'DELETE'});
          classroomsCache=(await api('/api/classes')).classes;
          document.querySelector('#sidebar-class-count').textContent=classroomsCache.length;
          setupAcademicOptions();renderClasses(classroomsCache);await loadDashboardWidgets(classroomsCache);
          statusEl.className='message ok';statusEl.textContent=`Classe « ${item.name} » supprimée.`;
        }catch(error){remove.disabled=false;showError(error.message);}
      });
    }
    card.addEventListener('click', event => { if(event.target.closest('button'))return;window.location.href = `/pages/class.html?id=${item.id}`; });
    card.tabIndex = 0;
    card.setAttribute('role', 'link');
    card.addEventListener('keydown', event => { if (event.key === 'Enter'&&!event.target.closest('button')) card.click(); });
    grid.append(card);
  });
}

function addSelectOption(select,value,label){const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option);}
function knownFilieres(){return [...new Map(classroomsCache.filter(item=>item.filiere_id).map(item=>[String(item.filiere_id),item.filiere])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));}
function updateAcademicModuleFilter(){
  const filterFiliere=document.querySelector('#filter-filiere');const filterModule=document.querySelector('#filter-module');
  const previous=filterModule.value;const selectedFiliere=filterFiliere.value;
  const modules=[...new Map(classroomsCache.filter(item=>item.module_id&&(!selectedFiliere||String(item.filiere_id)===selectedFiliere)).map(item=>[String(item.module_id),item.module])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
  filterModule.replaceChildren();addSelectOption(filterModule,'','Tous les modules');modules.forEach(([id,name])=>addSelectOption(filterModule,id,name));
  if(modules.some(([id])=>id===previous))filterModule.value=previous;
}
function setupAcademicOptions(){
  const options=knownFilieres();
  const filterFiliere=document.querySelector('#filter-filiere');
  const filterModule=document.querySelector('#filter-module');
  if(currentUser.role==='teacher'){
    filterFiliere.replaceChildren();addSelectOption(filterFiliere,'','Toutes les filières');options.forEach(([id,name])=>addSelectOption(filterFiliere,id,name));
    updateAcademicModuleFilter();
  } else document.querySelector('#academic-filters').classList.add('hidden');
  const filiereSelect=document.querySelector('#class-filiere-select');
  filiereSelect.replaceChildren();addSelectOption(filiereSelect,'GRS','GRS');addSelectOption(filiereSelect,'GE','GE');
  updateCreateModuleOptions();
}
function updateCreateModuleOptions(){
  const filiereSelect=document.querySelector('#class-filiere-select');const moduleSelect=document.querySelector('#class-module-select');
  if(!filiereSelect||!moduleSelect)return;
  const modules=[...new Set(classroomsCache.filter(item=>item.filiere===filiereSelect.value&&item.module).map(item=>item.module))].sort((a,b)=>a.localeCompare(b));
  moduleSelect.replaceChildren();modules.forEach(name=>addSelectOption(moduleSelect,name,name));addSelectOption(moduleSelect,'__new__','＋ Nouveau module…');
  moduleSelect.value='__new__';document.querySelector('#new-module-field').classList.remove('hidden');form.querySelector('[name="module_new"]').required=true;
}

function safeText(value) { const node=document.createElement('span'); node.textContent=value; return node.innerHTML; }
function qrLanguage(){return document.documentElement.lang==='ar'?'ar':document.documentElement.lang==='en'?'en':'fr';}
function qrDialogTitle(className){const lang=qrLanguage();return lang==='en'?`${className} · Class invitation QR`:lang==='ar'?`${className} · رمز QR للدعوة`:`${className} · QR d’invitation`;}
function qrCountdownText(seconds){const lang=qrLanguage();return lang==='en'?`New QR in ${seconds} second${seconds===1?'':'s'}.`:lang==='ar'?`سيتغير رمز QR خلال ${seconds} ثانية.`:`Le QR change dans ${seconds} seconde${seconds===1?'':'s'}.`;}
async function refreshInviteQr(){
  const classId=activeQrClassId;
  if(!classId||!inviteQrDialog.open||qrLoading)return;
  qrLoading=true;
  if(qrExpiresAt&&Date.now()>=qrExpiresAt)document.querySelector('#invite-qr-image').classList.add('hidden');
  try{
    const data=await api(`/api/classes/${classId}/invite-qr`);
    if(!inviteQrDialog.open||activeQrClassId!==classId)return;
    if(qrObjectUrl)URL.revokeObjectURL(qrObjectUrl);
    qrObjectUrl=URL.createObjectURL(new Blob([data.svg],{type:'image/svg+xml'}));
    const image=document.querySelector('#invite-qr-image');image.src=qrObjectUrl;image.classList.remove('hidden');
    document.querySelector('#invite-qr-title').textContent=qrDialogTitle(data.classroom);
    document.querySelector('#invite-qr-url').value=data.join_url;
    document.querySelector('#invite-qr-message').textContent='';
    qrExpiresAt=data.expires_at*1000;
    qrRefreshAt=data.refresh_at*1000;
  }catch(error){document.querySelector('#invite-qr-message').textContent=error.message;}
  finally{qrLoading=false;}
}
function updateInviteQrCountdown(){
  if(!inviteQrDialog.open||!activeQrClassId)return;
  if(!qrRefreshAt){document.querySelector('#invite-qr-countdown').textContent=qrLanguage()==='en'?'Preparing QR…':qrLanguage()==='ar'?'جارٍ إعداد رمز QR…':'Préparation du QR…';return;}
  const seconds=Math.ceil((qrRefreshAt-Date.now())/1000);
  if(seconds<=0){
    document.querySelector('#invite-qr-countdown').textContent=qrLanguage()==='en'?'Refreshing QR…':qrLanguage()==='ar'?'جارٍ تحديث رمز QR…':'Renouvellement du QR…';
    refreshInviteQr();
    return;
  }
  document.querySelector('#invite-qr-countdown').textContent=qrCountdownText(seconds);
}
function openInviteQr(classroom){
  activeQrClassId=classroom.id;qrExpiresAt=0;qrRefreshAt=0;
  document.querySelector('#invite-qr-title').textContent=qrDialogTitle(classroom.name);
  document.querySelector('#invite-qr-message').textContent='';
  document.querySelector('#invite-qr-image').classList.add('hidden');
  document.querySelector('#invite-qr-url').value='';
  inviteQrDialog.showModal();
  refreshInviteQr();
  clearInterval(qrRefreshTimer);qrRefreshTimer=setInterval(updateInviteQrCountdown,500);
}
inviteQrDialog.addEventListener('close',()=>{
  clearInterval(qrRefreshTimer);qrRefreshTimer=null;activeQrClassId=null;qrExpiresAt=0;qrRefreshAt=0;
  if(qrObjectUrl){URL.revokeObjectURL(qrObjectUrl);qrObjectUrl=null;}
  document.querySelector('#invite-qr-image').removeAttribute('src');
});
async function loadDashboardWidgets(classrooms) {
  const notifications=document.querySelector('#notification-content');
  const upcoming=[];
  await Promise.all(classrooms.map(async item=>{
    try {
      const assignmentData=await api(`/api/classes/${item.id}/assignments`);
      assignmentData.assignments.forEach(task=>{
        if(new Date(task.due_at)>=new Date())upcoming.push({...task,classroom:item.name,class_id:item.id});
      });
    } catch (_) {}
  }));
  upcoming.sort((a,b)=>new Date(a.due_at)-new Date(b.due_at));
  const pending=currentUser?.role==='student'?upcoming.filter(task=>!task.submission):upcoming;
  notifications.innerHTML=pending.length?pending.slice(0,8).map(task=>`<a class="agenda-item notification-item" href="/pages/class.html?id=${task.class_id}"><b>${task.kind==='exam'?'Examen':task.kind==='td'?'TD':task.kind==='tp'?'TP':'Devoir'} · ${safeText(task.title)}</b><span>${safeText(task.classroom)}</span><small>À rendre le ${new Date(task.due_at).toLocaleString(document.documentElement.lang||'fr-FR')}</small></a>`).join(''):'<p class="muted">Aucune échéance à venir.</p>';
  document.querySelector('#notification-count').textContent=pending.length;
}

function openDialog(mode, classroom = null) {
  const joining = mode === 'join';
  const editing = mode === 'edit';
  form.reset();
  document.querySelector('#teacher-fields').classList.toggle('hidden', joining);
  document.querySelector('#student-fields').classList.toggle('hidden', !joining);
  form.querySelector('[name="name"]').required = !joining;
  form.querySelector('[name="invite_code"]').required = joining;
  form.querySelector('[name="module_new"]').required = false;
  document.querySelector('#class-filiere-select').required = !joining;
  document.querySelector('#class-module-select').required = !joining;
  if(!joining){
    const filiereSelect=document.querySelector('#class-filiere-select');
    filiereSelect.value=editing&&['GRS','GE'].includes(classroom.filiere)?classroom.filiere:'GRS';
    updateCreateModuleOptions();
    form.querySelector('[name="name"]').value=editing?classroom.name:'';
    if(editing){
      const moduleSelect=document.querySelector('#class-module-select');
      if([...moduleSelect.options].some(option=>option.value===classroom.module)){
        moduleSelect.value=classroom.module;
        document.querySelector('#new-module-field').classList.add('hidden');
        form.querySelector('[name="module_new"]').required=false;
      }else{
        moduleSelect.value='__new__';
        form.querySelector('[name="module_new"]').value=classroom.module||'';
        document.querySelector('#new-module-field').classList.remove('hidden');
        form.querySelector('[name="module_new"]').required=true;
      }
    }
  }
  document.querySelector('#dialog-title').textContent = joining ? 'Rejoindre une classe' : editing ? 'Modifier la classe' : 'Créer une classe';
  document.querySelector('#dialog-submit').textContent = joining ? 'Rejoindre la classe' : editing ? 'Enregistrer les modifications' : 'Créer la classe';
  document.querySelector('#dialog-message').textContent='';
  form.dataset.mode = mode;
  form.dataset.classId = editing ? classroom.id : '';
  dialog.showModal();
}

function setSidebarOpen(open) {
  document.body.classList.toggle('sidebar-open', open);
  document.querySelector('#sidebar-toggle').setAttribute('aria-expanded', String(open));
  document.querySelector('#sidebar-toggle').setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
}

document.querySelector('#sidebar-toggle').addEventListener('click', () => {
  setSidebarOpen(!document.body.classList.contains('sidebar-open'));
});
document.querySelector('#sidebar-backdrop').addEventListener('click', () => setSidebarOpen(false));
document.querySelectorAll('.sidebar-nav a').forEach(link => link.addEventListener('click', () => setSidebarOpen(false)));
document.addEventListener('keydown', event => { if (event.key === 'Escape') setSidebarOpen(false); });
document.querySelector('#sidebar-class-action').addEventListener('click', () => {
  if (currentUser) openDialog(currentUser.role === 'teacher' ? 'create' : 'join');
  setSidebarOpen(false);
});
document.querySelector('#class-filiere-select').addEventListener('change', updateCreateModuleOptions);
document.querySelector('#class-module-select').addEventListener('change',()=>{
  const isNew=document.querySelector('#class-module-select').value==='__new__';
  document.querySelector('#new-module-field').classList.toggle('hidden',!isNew);
  form.querySelector('[name="module_new"]').required=isNew;
});
document.querySelector('#filter-filiere').addEventListener('change',()=>{updateAcademicModuleFilter();renderClasses(classroomsCache);});
document.querySelector('#filter-module').addEventListener('change',()=>renderClasses(classroomsCache));
async function load() {
  try {
    const me = await api('/api/auth/me');
    currentUser = me.user;
    document.querySelector('#user-label').textContent = currentUser.name;
    document.querySelector('#sidebar-user-name').textContent = currentUser.name;
    document.querySelector('#sidebar-role').textContent = currentUser.role === 'teacher' ? 'ESPACE ENSEIGNANT' : 'ESPACE ÉTUDIANT';
    document.querySelector('#sidebar-action-label').textContent = currentUser.role === 'teacher' ? 'Créer une classe' : 'Rejoindre une classe';
    document.querySelector('#welcome-copy').textContent = currentUser.role === 'teacher' ? 'Crée tes classes et partage les codes avec tes étudiants.' : 'Rejoins tes classes avec le code donné par ton enseignant.';
    document.querySelector('#empty-copy').textContent = currentUser.role === 'teacher' ? 'Crée ta première classe pour commencer.' : 'Saisis un code d’invitation pour rejoindre une classe.';
    const actions = document.querySelector('#class-actions');
    const button = document.createElement('button');
    button.className = 'submit action-button';
    button.textContent = currentUser.role === 'teacher' ? '+ Créer une classe' : '+ Rejoindre une classe';
    button.addEventListener('click', () => openDialog(currentUser.role === 'teacher' ? 'create' : 'join'));
    actions.append(button);
    classroomsCache = (await api('/api/classes')).classes;
    document.querySelector('#sidebar-class-count').textContent = classroomsCache.length;
    setupAcademicOptions();
    renderClasses(classroomsCache);
    await loadDashboardWidgets(classroomsCache);
  } catch (error) {
    if (error.message.includes('Authentification')) window.location.href = '/';
    else showError(error.message);
  }
}

form.addEventListener('click', event => { if (event.target.closest('.dialog-close')) dialog.close(); });
form.addEventListener('submit', async event => {
  if (event.submitter?.classList.contains('dialog-close')) return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  const mode=form.dataset.mode;
  const joining = mode === 'join';
  const editing = mode === 'edit';
  if(!joining){
    data.filiere=data.filiere_select;
    data.module=data.module_select==='__new__'?data.module_new:data.module_select;
    delete data.filiere_select;delete data.module_select;delete data.module_new;
  }
  try {
    const endpoint=joining?'/api/classes/join':editing?`/api/classes/${form.dataset.classId}`:'/api/classes';
    const method=editing?'PUT':'POST';
    const result = await api(endpoint, {method, body: JSON.stringify(data)});
    dialog.close();
    statusEl.className = 'message ok';
    statusEl.textContent = joining ? `Classe « ${result.classroom.name} » rejointe.` : editing ? `Classe « ${result.classroom.name} » modifiée.` : `Classe créée. Code à partager : ${result.classroom.invite_code}`;
    classroomsCache = (await api('/api/classes')).classes;
    document.querySelector('#sidebar-class-count').textContent = classroomsCache.length;
    setupAcademicOptions();renderClasses(classroomsCache);await loadDashboardWidgets(classroomsCache);
  } catch (error) { document.querySelector('#dialog-message').textContent = error.message; }
});

document.querySelector('#logout-button').addEventListener('click', async () => {
  await api('/api/auth/logout', {method: 'POST'});
  sessionStorage.removeItem('schoolUser');
  window.location.href = '/';
});
load();
