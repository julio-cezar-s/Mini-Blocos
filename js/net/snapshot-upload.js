/* MiniBlocos · salvamento manual do mundo compartilhado.
   Só executa com ?snapshotUpload=1 e após clique explícito do anfitrião. */
(function(){
 'use strict';
 if(new URLSearchParams(location.search).get('snapshotUpload')!=='1')return;
 const box=document.createElement('div');
 box.id='mbSnapshotUpload';
 box.style.cssText='position:fixed;z-index:10003;left:10px;right:10px;bottom:calc(12px + env(safe-area-inset-bottom));padding:11px;background:#101b2b;border:1px solid #3ca66b;border-radius:10px;color:#fff;font:13px system-ui;box-shadow:0 4px 18px #0009;display:none';
 const title=document.createElement('div');title.textContent='SALVAMENTO MANUAL — MUNDO COMPARTILHADO';title.style.cssText='font-weight:700;margin-bottom:6px';
 const status=document.createElement('div');status.textContent='Crie uma sala como anfitrião…';status.style.cssText='font-size:12px;opacity:.9;margin-bottom:8px;overflow-wrap:anywhere';
 const button=document.createElement('button');button.type='button';button.textContent='SALVAR CÓPIA DO MUNDO NO SUPABASE';button.style.cssText='width:100%;padding:12px;border:0;border-radius:7px;background:#23864b;color:#fff;font-weight:700;font-size:13px';
 box.append(title,status,button);(document.body||document.documentElement).appendChild(box);
 let busy=false;
 const valid=()=>typeof netSessionId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(netSessionId)&&Number.isSafeInteger(netEpoch)&&netEpoch>0&&Number.isSafeInteger(netRevision)&&netRevision>=0&&netOn===true&&netReady===true&&netHost===true&&!!netCl;
 const refresh=()=>{if(valid()){box.style.display='block';if(!busy)status.textContent='Sala '+netCode+' conectada · época '+netEpoch+' · revisão '+netRevision+'. O envio só ocorre ao tocar no botão.';}else box.style.display='none';};
 async function release(token,reservationId){
  try{await netCl.functions.invoke('release-world-snapshot',{body:{reservation_id:reservationId},headers:{Authorization:'Bearer '+token}});}catch(e){console.warn('[MiniBlocos] liberação de reserva:',e);}
 }
 button.addEventListener('click',async()=>{
  if(busy)return;
  if(!valid()){status.textContent='Bloqueado: somente o anfitrião conectado pode salvar.';return;}
  if(!confirm('Enviar uma cópia do mundo compartilhado para o armazenamento privado do Mini-Blocos? O envio não inclui inventário, vida, fome, ferramentas nem posição pessoal.'))return;
  busy=true;button.disabled=true;button.style.opacity='.6';
  let reservationId=null,token=null,finalized=false;
  try{
   if(typeof MBWorldSnapshot==='undefined'||typeof netBuildWorldSnapshot!=='function')throw new Error('compactador do mundo indisponível');
   status.textContent='Preparando pacote binário do mundo…';
   const expected={session:netSessionId,epoch:netEpoch,revision:netRevision};
   const bytes=netBuildWorldSnapshot();
   if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>MBWorldSnapshot.maxBytes)throw new Error('pacote fora do limite de 20 MiB');
   const decoded=MBWorldSnapshot.decode(bytes),meta=decoded.metadata;
   if(meta.session_id!==expected.session||meta.epoch!==expected.epoch||meta.revision!==expected.revision)throw new Error('a versão do pacote mudou durante a preparação');
   const auth=await netCl.auth.getSession();
   token=auth.data&&auth.data.session&&auth.data.session.access_token;
   if(auth.error||!token)throw new Error('sessão autenticada indisponível');
   status.textContent='Reservando espaço no Supabase…';
   const reserve=await netCl.functions.invoke('reserve-world-snapshot',{body:{session_id:expected.session,epoch:expected.epoch,revision:expected.revision,size_bytes:bytes.length},headers:{Authorization:'Bearer '+token}});
   if(reserve.error)throw reserve.error;
   const r=reserve.data;
   if(!r||r.ok!==true||typeof r.reservation_id!=='string'||typeof r.storage_path!=='string'||typeof r.upload_token!=='string'||r.reserved_bytes!==bytes.length)throw new Error('resposta de reserva inválida');
   reservationId=r.reservation_id;
   status.textContent='Enviando '+(bytes.length/1048576).toFixed(2)+' MiB para o armazenamento privado…';
   const put=await netCl.storage.from('world-snapshots').uploadToSignedUrl(r.storage_path,r.upload_token,bytes,{contentType:'application/octet-stream',upsert:false});
   if(put.error)throw put.error;
   status.textContent='Verificando tamanho e SHA-256 no servidor…';
   const confirmed=await netCl.functions.invoke('confirm-world-snapshot',{body:{reservation_id:reservationId},headers:{Authorization:'Bearer '+token}});
   if(confirmed.error)throw confirmed.error;
   const done=confirmed.data;
   if(!done||done.ok!==true||done.epoch!==expected.epoch||done.revision!==expected.revision||done.next_revision!==expected.revision+1)throw new Error('confirmação retornou versão inesperada');
   finalized=true;
   netRevision=done.next_revision;
   const digest=await crypto.subtle.digest('SHA-256',bytes);
   const checksum=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
   const retention=done.retention&&done.retention.ok===true
    ?' · LIMPEZA AUTOMÁTICA: '+(Number(done.retention.removed)||0)+' cópia(s) antiga(s) removida(s)'
    :' · LIMPEZA PENDENTE: o salvamento foi preservado; a limpeza será tentada novamente no próximo salvamento';
   status.textContent='SALVAMENTO CONCLUÍDO · '+(bytes.length/1048576).toFixed(2)+' MiB · revisão '+done.revision+' → '+netRevision+' · SHA-256 '+checksum+retention+'.';
  }catch(error){
   if(reservationId&&token&&!finalized)await release(token,reservationId);
   console.error('[MiniBlocos] salvamento manual:',error);
   status.textContent='SALVAMENTO NÃO CONCLUÍDO: '+String(error&&error.message||error)+'. A revisão local não foi avançada.';
  }finally{busy=false;button.disabled=false;button.style.opacity='1';}
 });
 const timer=setInterval(refresh,500);addEventListener('pagehide',()=>clearInterval(timer),{once:true});
})();