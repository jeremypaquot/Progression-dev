(() => {
  const panel=document.querySelector('#pwaInstall');
  const button=document.querySelector('#pwaInstallButton');
  const help=document.querySelector('#pwaHelp');
  const display=window.matchMedia('(display-mode: standalone)');
  const installed=()=>display.matches||navigator.standalone===true;
  let prompt=null;
  const hide=()=>{panel.hidden=true;button.hidden=true};
  panel.hidden=installed();
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();prompt=event;
    if(!installed()){panel.hidden=false;button.hidden=false}
  });
  button.addEventListener('click',async()=>{
    if(!prompt)return;
    const current=prompt;prompt=null;button.disabled=true;
    try{await current.prompt();const choice=await current.userChoice;if(choice.outcome==='accepted')hide()}
    catch{help.textContent='Ouvrez le menu de votre navigateur, puis choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».'}
    finally{button.disabled=false;button.hidden=true}
  });
  window.addEventListener('appinstalled',()=>{prompt=null;hide()});
  display.addEventListener?.('change',()=>{if(installed())hide()});
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(ios&&!installed()){
    panel.hidden=false;
    help.textContent='Sur iPhone ou iPad : ouvrez cette page dans Safari, touchez Partager, puis « Sur l’écran d’accueil » et « Ajouter ».';
  }else if(!installed()){
    help.textContent='Dans le menu de Chrome ou Edge, choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».';
  }
  if('serviceWorker' in navigator&&window.isSecureContext){
    window.addEventListener('load',()=>{
      navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
        .catch(error=>console.warn('Installation du mode application indisponible',error));
    });
  }
})();
