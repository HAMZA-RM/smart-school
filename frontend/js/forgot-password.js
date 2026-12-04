const recoveryForm = document.querySelector('#recovery-form');
const recoveryMessage = document.querySelector('#recovery-message');

recoveryForm.addEventListener('submit', async event => {
  event.preventDefault();
  recoveryMessage.className = 'message';
  recoveryMessage.textContent = 'Envoi de la demande…';
  const email = new FormData(recoveryForm).get('email');
  try {
    const response = await window.smartSchoolApiFetch(window.smartSchoolApiUrl('/api/auth/password-reset-requests'), {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      credentials:window.smartSchoolApiCredentials,
      body:JSON.stringify({email}),
    });
    if (!(response.headers.get('content-type') || '').includes('application/json')) {
      throw new Error('Le serveur Smart School ne répond pas à cette demande. Lance « Démarrer Smart School.bat », puis réessaie.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Une erreur est survenue.');
    recoveryMessage.className = 'message ok';
    recoveryMessage.textContent = data.message;
    recoveryForm.reset();
  } catch (error) {
    recoveryMessage.textContent = error.message;
  }
});
