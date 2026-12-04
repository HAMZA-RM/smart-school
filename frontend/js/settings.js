(() => {
  const dialog=document.querySelector('#settings-dialog');
  const form=document.querySelector('#settings-form');
  if(!dialog||!form)return;
  async function api(path,options={}){const response=await window.smartSchoolApiFetch(window.smartSchoolApiUrl(path),{credentials:window.smartSchoolApiCredentials,...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});if(!(response.headers.get('content-type')||'').includes('application/json'))throw new Error('Le serveur Flask ne répond pas en JSON. Lance « Démarrer Smart School.bat ».');const data=await response.json();if(!response.ok)throw new Error(data.error||'Une erreur est survenue.');return data;}
  document.querySelectorAll('[data-open-settings]').forEach(button=>button.addEventListener('click',async()=>{
    const message=document.querySelector('#settings-message');
    form.elements.namedItem('name').value=document.querySelector('#sidebar-user-name')?.textContent||'';
    form.elements.namedItem('password').value='';
    form.elements.namedItem('theme').value=document.documentElement.dataset.theme||'light';
    message.textContent='';dialog.showModal();
    try{const result=await api('/api/auth/me');form.elements.namedItem('name').value=result.user.name;}
    catch(error){message.className='message';message.textContent=error.message;}
  }));
  form.addEventListener('click',event=>{if(event.target.closest('.dialog-close'))dialog.close();});
  form.addEventListener('submit',async event=>{
    event.preventDefault();const message=document.querySelector('#settings-message');
    const values=Object.fromEntries(new FormData(form).entries());
    const theme=values.theme;delete values.theme;
    try{
      const result=await api('/api/auth/profile',{method:'PATCH',body:JSON.stringify(values)});
      document.querySelectorAll('#user-label,#sidebar-user-name').forEach(element=>element.textContent=result.user.name);
      document.dispatchEvent(new CustomEvent('smart-school-set-theme',{detail:theme}));
      message.className='message ok';message.textContent='Paramètres enregistrés.';
      form.elements.namedItem('password').value='';setTimeout(()=>dialog.close(),700);
    }catch(error){message.className='message';message.textContent=error.message;}
  });
})();
