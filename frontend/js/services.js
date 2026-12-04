const typeSelect = document.querySelector('#request-type');
const studentSection = document.querySelector('#student-service');
const teacherSection = document.querySelector('#teacher-service');
const studentForm = document.querySelector('#service-request-form');
const studentStart = document.querySelector('#service-start');
const pageError = document.querySelector('#service-error');
const labels = {
  reservation: 'Réservation',
  insurance: 'Assurance scolaire',
  document: 'Demande de document',
  message: 'Message à l’administration',
};
const statusLabels = {pending:'En attente', accepted:'Acceptée', rejected:'Refusée', completed:'Terminée'};
const documentLabels = {enrollment:'Attestation de scolarité', attendance:'Attestation de présence', grades:'Relevé de notes', other:'Autre document'};

function safeText(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}

async function api(path, options = {}) {
  const response = await window.smartSchoolApiFetch(window.smartSchoolApiUrl(path), {
    credentials: window.smartSchoolApiCredentials,
    ...options,
    headers: {'Content-Type':'application/json', ...(options.headers || {})},
  });
  if (!(response.headers.get('content-type') || '').includes('application/json')) {
    throw new Error('Le service des demandes n’est pas encore actif sur le serveur. La demande n’a pas été envoyée.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Une erreur est survenue.');
  return data;
}

function dateLabel(value) {
  if (!value) return '—';
  return new Date(`${value}T00:00:00`).toLocaleDateString('fr-FR');
}

function requestDetails(item) {
  const details = [];
  if (item.type === 'reservation') {
    details.push(item.resource === 'field' ? 'Terrain' : 'Salle', dateLabel(item.date), item.time);
  }
  if (item.type === 'document') details.push(documentLabels[item.document] || item.document);
  return details.filter(Boolean).join(' · ');
}

function requestCard(item, adminView = false) {
  const submitted = new Date(item.created_at).toLocaleString('fr-FR');
  return `<article class="service-request-card">
    <div class="service-request-meta"><b>${safeText(adminView ? item.student_name : labels[item.type])}</b><span>${safeText(submitted)}</span><span class="status-badge ${safeText(item.status)}">${safeText(statusLabels[item.status] || item.status)}</span></div>
    <h3>${safeText(labels[item.type])}${requestDetails(item) ? ` · ${safeText(requestDetails(item))}` : ''}</h3>
    ${item.message ? `<p>${safeText(item.message)}</p>` : ''}
    ${item.response ? `<p><b>Réponse de l’administration :</b> ${safeText(item.response)}</p>` : ''}
    ${adminView ? `<form class="service-review" data-service-review="${item.id}"><label>État<select name="status"><option value="pending" ${item.status==='pending'?'selected':''}>En attente</option><option value="accepted" ${item.status==='accepted'?'selected':''}>Acceptée</option><option value="rejected" ${item.status==='rejected'?'selected':''}>Refusée</option><option value="completed" ${item.status==='completed'?'selected':''}>Terminée</option></select></label><label>Réponse / consignes<textarea name="response" rows="2" maxlength="2000" placeholder="Pour l’assurance, indique ici les consignes de paiement hors ligne.">${safeText(item.response || '')}</textarea></label><button type="submit">Enregistrer</button></form>` : ''}
  </article>`;
}

async function loadRequests() {
  const {requests} = await api('/api/admin-requests');
  const target = me.role === 'teacher' ? document.querySelector('#admin-service-requests') : document.querySelector('#my-service-requests');
  target.innerHTML = requests.length ? requests.map(item => requestCard(item, me.role === 'teacher')).join('') : '<div class="service-empty">Aucune demande pour le moment.</div>';
}

async function loadPasswordResetRequests() {
  const target = document.querySelector('#password-reset-requests');
  const {requests} = await api('/api/auth/password-reset-requests');
  target.innerHTML = requests.length ? requests.map(item => `<article class="service-request-card reset-request-card"><div class="service-request-meta"><b>${safeText(item.email)}</b><span>${safeText(new Date(item.created_at).toLocaleString('fr-FR'))}</span></div><form class="password-reset-review" data-reset-request="${item.id}"><label><input type="checkbox" name="identity_verified" required> J’ai vérifié l’identité de cette personne.</label><button type="submit">Créer un mot de passe temporaire</button></form></article>`).join('') : '<div class="service-empty">Aucune demande de récupération en attente.</div>';
}

function setVisibleFields() {
  document.querySelectorAll('[data-fields]').forEach(section => {
    const visible = section.dataset.fields === typeSelect.value;
    section.hidden = !visible;
    section.querySelectorAll('input,select,textarea').forEach(field => {
      field.disabled = !visible;
      field.required = visible && (['date','time'].includes(field.name) || field.name === 'general_message');
    });
  });
}

let me;
typeSelect?.addEventListener('change', setVisibleFields);
document.querySelectorAll('[data-service-choice]').forEach(button => button.addEventListener('click', () => {
  const message = document.querySelector('#service-message');
  message.textContent = ''; message.className = 'message';
  typeSelect.value = button.dataset.serviceChoice;
  studentStart.hidden = true;
  studentForm.hidden = false;
  setVisibleFields();
  studentForm.querySelector('.service-fields:not([hidden]) input, .service-fields:not([hidden]) select, .service-fields:not([hidden]) textarea')?.focus();
}));
document.querySelector('#service-back')?.addEventListener('click', () => {
  studentForm.reset();
  const message = document.querySelector('#service-message');
  message.textContent = ''; message.className = 'message';
  studentForm.hidden = true;
  studentStart.hidden = false;
  setVisibleFields();
});
studentForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector('#service-message');
  const values = new FormData(form);
  const type = values.get('type');
  const payload = {type};
  if (type === 'reservation') Object.assign(payload, {resource:values.get('resource'), date:values.get('date'), time:values.get('time'), message:values.get('message')});
  if (type === 'insurance') payload.message = values.get('insurance_message') || 'Je souhaite régler l’assurance scolaire. Merci de m’indiquer les consignes de paiement hors ligne.';
  if (type === 'document') Object.assign(payload, {document:values.get('document'), message:values.get('document_message')});
  if (type === 'message') payload.message = values.get('general_message');
  message.textContent = '';
  try {
    await api('/api/admin-requests', {method:'POST', body:JSON.stringify(payload)});
    form.reset(); setVisibleFields();
    message.textContent = type === 'insurance' ? 'Demande enregistrée. Les consignes de paiement hors ligne apparaîtront dans le suivi.' : 'Demande enregistrée dans Smart School.';
    message.className = 'message ok';
    form.hidden = true;
    studentStart.hidden = false;
    await loadRequests();
  } catch (error) {
    message.textContent = error.message;
    message.className = 'message';
  }
});

document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-service-review]');
  if (!form) return;
  event.preventDefault();
  const values = new FormData(form);
  try {
    await api(`/api/admin-requests/${form.dataset.serviceReview}`, {method:'PATCH', body:JSON.stringify({status:values.get('status'), response:values.get('response')})});
    await loadRequests();
  } catch (error) {
    pageError.textContent = error.message;
  }
});

document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-reset-request]');
  if (!form) return;
  event.preventDefault();
  const verified = new FormData(form).get('identity_verified') === 'on';
  try {
    const result = await api(`/api/auth/password-reset-requests/${form.dataset.resetRequest}/issue`, {
      method:'POST', body:JSON.stringify({identity_verified:verified}),
    });
    const notice = document.createElement('p');
    notice.className = 'temporary-password-result';
    notice.textContent = `${result.message} Mot de passe temporaire : ${result.temporary_password}`;
    form.closest('.reset-request-card').replaceChildren(notice);
  } catch (error) {
    pageError.textContent = error.message;
  }
});

(async () => {
  try {
    me = (await api('/api/auth/me')).user;
    if (me.role === 'teacher') {
      document.querySelector('#teacher-service').hidden = false;
      document.querySelector('#service-title').textContent = 'Demandes des étudiants';
      document.querySelector('#service-intro').textContent = 'Consulte les demandes reçues et réponds dans Smart School.';
      const results = await Promise.allSettled([loadRequests(), loadPasswordResetRequests()]);
      const failed = results.find(result => result.status === 'rejected');
      if (failed) pageError.textContent = failed.reason.message;
      return;
    } else {
      document.querySelector('#student-service').hidden = false;
      setVisibleFields();
    }
    await loadRequests();
  } catch (error) {
    pageError.textContent = error.message.includes('Authentification') ? 'Connecte-toi pour accéder aux services de l’administration.' : error.message;
  }
})();
