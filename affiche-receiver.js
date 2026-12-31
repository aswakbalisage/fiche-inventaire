'use strict';
(() => {
  const host='inventaire-code-test.aswakbalisage.workers.dev';
  const $=id=>document.getElementById(id);
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const valid=codes=>Array.isArray(codes)&&codes.length>=1&&codes.length<=1000&&codes.every(c=>typeof c==='string'&&/^[0-9]{1,64}$/.test(c));
  const menu=document.querySelector('.workspace-menu');
  const status=(message,kind='')=>{$('status').textContent=message;$('status').className='status '+kind;};
  const connection=(message,state='idle')=>{$('connectionText').textContent=message;$('connection').dataset.state=state;};
  let ws=null,timer=null,interval=null,done=false,list=[];
  function syncEditor(){
    const value=$('codes').value;
    list=value?value.split('\n'):[];
    $('count').textContent=String(list.filter(line=>line.trim().length>0).length);
    $('gutter').textContent=Array.from({length:Math.max(1,list.length)},(_,i)=>i+1).join('\n');
    $('gutter').scrollTop=$('codes').scrollTop;
    $('copy').disabled=$('save').disabled=$('clear').disabled=!value.length;
    $('notice').textContent='';
  }
  function showList(next){
    $('codes').value=next.join('\n');
    $('codes').scrollTop=0;syncEditor();
  }
  $('codes').addEventListener('input',syncEditor);
  function hideQR(hint='Prêt à recevoir'){
    $('qr').hidden=true;$('qrEmpty').hidden=false;$('qrHint').textContent=hint;
    $('clock').hidden=true;$('linkPanel').hidden=true;$('pairLink').value='';
  }
  function stop(hint){
    clearTimeout(timer);clearInterval(interval);
    const old=ws;ws=null;if(old)try{old.close();}catch{}
    hideQR(hint);$('start').disabled=false;$('startLabel').textContent='Créer un QR';
  }
  function failed(message){stop('Session inactive');status(message,'err');connection('Indisponible','error');}
  function updateClock(expiry,socket){
    if(ws!==socket)return;
    const left=Math.max(0,Math.ceil((expiry-Date.now())/1000));
    $('clock').textContent='Expire dans '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
    if(!left&&!done){stop('QR expiré');status('Session expirée. Créez un nouveau QR.','err');connection('En attente');}
  }
  $('start').onclick=()=>{
    if(list.length&&!confirm('La prochaine réception remplacera la liste actuelle. Continuer ?'))return;
    stop();done=false;status('Connexion en cours…');connection('Connexion');$('start').disabled=true;
    let room,secret,socket;
    try{room=random();secret=random();socket=new WebSocket('wss://'+host+'/raw/ws/'+room);ws=socket;}
    catch{failed('Impossible de créer la session. Vérifiez la connexion.');return;}
    timer=setTimeout(()=>{if(ws===socket)failed('Délai de connexion dépassé. Réessayez.');},12000);
    socket.onopen=()=>{if(ws===socket)socket.send(JSON.stringify({type:'init',secret}));};
    socket.onmessage=e=>{
      if(ws!==socket)return;
      let m;try{m=JSON.parse(e.data);}catch{return;}
      if(m.type==='ready'&&!done){
        clearTimeout(timer);clearInterval(interval);
        const url='https://'+host+'/codes#'+room+'.'+secret;
        $('pairLink').value=url;$('linkPanel').hidden=false;
        try{drawQR($('qr'),url);$('qr').hidden=false;$('qrEmpty').hidden=true;}
        catch{$('qrEmpty').hidden=false;$('qrHint').textContent='Utilisez le lien du mobile.';}
        $('clock').hidden=false;
        const expiry=Date.now()+Math.max(0,Math.min(300000,Number(m.ttl)||300000));
        interval=setInterval(()=>updateClock(expiry,socket),1000);updateClock(expiry,socket);
        status('QR prêt. En attente du téléphone.','ok');connection('En ligne','online');
        $('start').disabled=false;$('startLabel').textContent='Renouveler le QR';
      } else if(m.type==='codes'&&!done&&valid(m.codes)&&typeof m.id==='string'){
        showList(m.codes.slice());document.dispatchEvent(new Event('affiche-received'));done=true;clearInterval(interval);hideQR('Réception terminée');
        status(list.length+' code(s) reçu(s).','ok');connection('Reçu','online');
        try{socket.send(JSON.stringify({type:'ack',id:m.id}));}
        catch{status('Codes affichés. Confirmation réseau impossible.','err');}
      }
    };
    socket.onerror=()=>{if(ws===socket&&!done)failed('Connexion Cloudflare indisponible. Vérifiez votre accès Internet.');};
    socket.onclose=()=>{if(ws!==socket)return;if(done){stop('Réception terminée');connection('Reçu','online');}else failed('Session fermée. Créez un nouveau QR.');};
  };
  async function copyField(field){
    try{await navigator.clipboard.writeText(field.value);return true;}
    catch{field.focus();field.select();return false;}
  }
  $('copy').onclick=async()=>{if(!list.length)return;$('notice').textContent=await copyField($('codes'))?'Codes copiés.':'Codes sélectionnés : Ctrl+C.';};
  $('copyLink').onclick=async()=>{if(!$('pairLink').value)return;status(await copyField($('pairLink'))?'Lien copié.':'Lien sélectionné : Ctrl+C.','ok');};
  $('save').onclick=async()=>{
    if(!list.length)return;
    const date=new Date(),pad=n=>String(n).padStart(2,'0');
    const name='codes-'+date.getFullYear()+pad(date.getMonth()+1)+pad(date.getDate())+'-'+pad(date.getHours())+pad(date.getMinutes())+'.txt';
    const blob=new Blob([$('codes').value],{type:'text/plain;charset=utf-8'});
    if(typeof window.showSaveFilePicker==='function'){
      try{
        const handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:'Fichier texte',accept:{'text/plain':['.txt']}}]});
        const writable=await handle.createWritable();await writable.write(blob);await writable.close();
        $('notice').textContent='Fichier enregistré.';return;
      }catch(error){if(error.name==='AbortError')return;$('notice').textContent='Enregistrement impossible : '+error.message;return;}
    }
    if(!confirm('Ce navigateur ne permet pas de choisir le dossier depuis le site. Activez « Demander où enregistrer chaque fichier » dans ses paramètres de téléchargement. Télécharger maintenant ?'))return;
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  $('clear').onclick=()=>{if(list.length&&confirm('Effacer la liste des codes ?')){showList([]);if(!ws||done){status('Liste effacée.');connection('En attente');hideQR();}}};
  $('codes').addEventListener('scroll',()=>{$('gutter').scrollTop=$('codes').scrollTop;});
  document.addEventListener('click',e=>{if(!menu.contains(e.target))menu.open=false;});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')menu.open=false;});
  for(const link of menu.querySelectorAll('a'))link.addEventListener('click',e=>{if(list.length&&link.getAttribute('aria-current')!=='page'&&!confirm('La liste est temporaire. Quitter cette page ?'))e.preventDefault();});
  window.addEventListener('pagehide',()=>{stop();showList([]);});
  // Restore the initial state if a browser restores this page from its back/forward cache.
  window.addEventListener('pageshow',e=>{if(e.persisted){done=false;status('Aucune session active.');connection('En attente');}});
})();
