const form = document.querySelector('#auth-form');
const message = document.querySelector('#message');
let mode = 'login';
const nextPath = new URLSearchParams(window.location.search).get('next');
const safeNextPath = nextPath && nextPath.startsWith('/pages/join.html?token=') ? nextPath : '/pages/dashboard.html';

if (window.location.protocol === 'file:') {
  document.body.classList.add('file-preview');
  document.querySelector('#submit-button').disabled = true;
  message.textContent = 'Pour créer ton compte, ouvre « Démarrer Smart School.bat » dans le dossier du projet. Cette page HTML seule est un aperçu.';
}

function setMode(next) {
  mode = next;
  const registering = mode === 'register';
  document.querySelectorAll('.tab').forEach(button => button.classList.toggle('active', button.dataset.mode === mode));
  document.querySelector('#name-wrap').classList.toggle('hidden', !registering);
  document.querySelector('#role-wrap').classList.toggle('hidden', !registering);
  document.querySelector('#teacher-code-wrap').classList.toggle('hidden', !registering || form.elements.role.value !== 'teacher');
  document.querySelector('#forgot-password-link').classList.toggle('hidden', registering);
  document.querySelector('#form-title').textContent = registering ? 'Créer un compte' : 'Bon retour !';
  document.querySelector('#form-subtitle').textContent = registering ? 'Rejoins ton espace scolaire.' : 'Connecte-toi pour continuer.';
  document.querySelector('#submit-button').innerHTML = registering ? 'Créer mon compte <span>→</span>' : 'Se connecter <span>→</span>';
  form.elements.password.autocomplete = registering ? 'new-password' : 'current-password';
  message.textContent = '';
}

document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
form.elements.role.addEventListener('change', () => document.querySelector('#teacher-code-wrap').classList.toggle('hidden', mode !== 'register' || form.elements.role.value !== 'teacher'));
if (new URLSearchParams(window.location.search).get('mode') === 'register') setMode('register');
form.addEventListener('submit', async event => {
  event.preventDefault();
  message.className = 'message';
  message.textContent = 'Connexion en cours…';
  const body = Object.fromEntries(new FormData(form).entries());
  try {
    const response = await window.smartSchoolApiFetch(window.smartSchoolApiUrl(`/api/auth/${mode === 'register' ? 'register' : 'login'}`), {
      method: 'POST', headers: {'Content-Type': 'application/json'}, credentials: window.smartSchoolApiCredentials, body: JSON.stringify(body)
    });
    if(!(response.headers.get('content-type')||'').includes('application/json'))throw new Error('Le serveur Flask ne répond pas. Lance « Démarrer Smart School.bat », puis réessaie.');
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Une erreur est survenue.');
    message.className = 'message ok';
    message.textContent = `Bienvenue ${result.user.name} !`;
    sessionStorage.setItem('schoolUser', JSON.stringify(result.user));
    window.location.href = safeNextPath;
  } catch (error) {
    message.textContent = error.message;
  }
});
