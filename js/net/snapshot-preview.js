/* MiniBlocos · validação local do pacote compartilhado. Não faz upload e não grava dados. */
(function(){
 'use strict';
 if(new URLSearchParams(location.search).get('snapshotPreview')!=='1')return;
 const box=document.createElement('div');
 box.id='mbSnapshotPreview';
 box.style.cssText='position:fixed;z-index:10002;left:10px;right:10px;bottom:calc(12px + env(safe-area-inset-bottom));padding:10px;background:#101b2b;border:1px solid #56a7d8;border-radius:10px;color:#fff;font:13px system-ui;box-shadow:0 4px 18px #0009;display:none';
 const title=document.createElement('div');title.textContent='VALIDAÇÃO LOCAL — PACOTE DO MUNDO';title.style.cssText='font-weight:700;margin-bottom:6px';
 const status=document.createElement('div');status.textContent='Crie ou entre em uma sala como anfitrião…';status.style.cssText='font-size:12px;opacity:.9;margin-bottom:8px;overflow-wrap:anywhere';
 const button=document.createElement('button');button.type='button';button.textContent='VALIDAR PACOTE (SEM ENVIAR)';button.style.cssText='width:100%;padding:11px;border:0;border-radius:7px;background:#2476a5;color:#fff;font-weight:700;font-size:13px';
 box.append(title,status,button);(document.body||document.documentElement).appendChild(box);
 let busy=false,ran=false;
 const valid=()=>typeof netSessionId!=='undefined'&&/^[0-9a-f-]{36}$/i.test(netSessionId)&&typeof netCode!=='undefined'&&/^[A-Z0-9]{4,8}$/.test(netCode)&&typeof netCl!=='undefined'&&!!netCl&&netOn===true&&netReady===true&&netHost===true;
 const refresh=()=>{if(valid()){box.style.display='block';if(!busy&&!ran)status.textContent='Sala conectada. Nenhum dado será enviado.';}};
 button.addEventListener('click',async()=>{
  if(busy)return;
  if(!valid()){status.textContent='Bloqueado: somente o anfitrião conectado pode validar.';return;}
  if(typeof MBWorldSnapshot==='undefined'||typeof netBuildWorldSnapshot!=='function'){status.textContent='Erro: compactador do mundo indisponível.';return;}
  busy=true;ran=true;button.disabled=true;button.style.opacity='.6';
  try{
   status.textContent='Compactando e validando blocos, portas, baús e água localmente…';
   const started=performance.now(),bytes=netBuildWorldSnapshot();
   if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>MBWorldSnapshot.maxBytes)throw new Error('tamanho do pacote fora do limite');
   status.textContent='Calculando SHA-256 local…';
   const digest=await crypto.subtle.digest('SHA-256',bytes);
   const checksum=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
   const seconds=((performance.now()-started)/1000).toFixed(2);
   status.textContent='VALIDAÇÃO LOCAL APROVADA — '+(bytes.length/1048576).toFixed(2)+' MiB · SHA-256 '+checksum+' · '+seconds+' s. Nada foi enviado nem salvo.';
  }catch(error){status.textContent='VALIDAÇÃO FALHOU: '+String(error&&error.message||error);}
  finally{busy=false;button.disabled=false;button.style.opacity='1';button.textContent='VALIDAR NOVAMENTE (SEM ENVIAR)';}
 });
 const timer=setInterval(refresh,500);addEventListener('pagehide',()=>clearInterval(timer),{once:true});
})();
