const token = new URLSearchParams(window.location.search).get('token');
const message = document.querySelector('#join-message');
const copy = document.querySelector('#join-copy');
const dashboardLink = document.querySelector('#dashboard-link');

async function joinFromQr() {
  if (!token) {
    copy.textContent = 'Le lien du QR est incomplet.';
    message.textContent = 'Scanne un nouveau QR affiché par ton enseignant.';
    return;
  }

  try {
    const response = await window.smartSchoolApiFetch(window.smartSchoolApiUrl('/api/classes/join-qr'), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      credentials: window.smartSchoolApiCredentials,
      body: JSON.stringify({token})
    });
    if (!(response.headers.get('content-type') || '').includes('application/json')) {
      throw new Error('Le serveur Smart School ne répond pas. Recharge la page ou demande à l’enseignant de vérifier le serveur.');
    }
    const data = await response.json();
    if (response.status === 401) {
      const next = `${window.location.pathname}${window.location.search}`;
      window.location.href = `/pages/auth.html?next=${encodeURIComponent(next)}`;
      return;
    }
    if (response.status === 409) {
      document.querySelector('#join-title').textContent = 'Tu es déjà dans cette classe';
      copy.textContent = data.error;
      message.className = 'message ok';
      dashboardLink.classList.remove('hidden');
      return;
    }
    if (!response.ok) throw new Error(data.error || 'Impossible de rejoindre cette classe.');
    document.querySelector('#join-title').textContent = 'Bienvenue dans la classe !';
    copy.textContent = `Tu as rejoint « ${data.classroom.name} » (${data.classroom.filiere} · ${data.classroom.module}).`;
    message.className = 'message ok';
    message.textContent = 'Tu peux maintenant ouvrir ton espace étudiant.';
    dashboardLink.classList.remove('hidden');
  } catch (error) {
    copy.textContent = 'Le QR ne peut pas être utilisé.';
    message.textContent = error.message;
  }
}

joinFromQr();
