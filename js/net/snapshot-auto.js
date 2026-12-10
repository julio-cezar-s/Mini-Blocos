/* MiniBlocos · snapshots periódicos automáticos do mundo compartilhado.
   Executa apenas para o anfitrião confirmado pelo heartbeat do servidor.
   Intervalo de 2 minutos; compara o conteúdo do mundo, não a revisão do snapshot. */
(function(){
 'use strict';
 const INTERVAL=120000,MAX_AGE=45000;
 let timer=0,busy=false,lastFingerprint='',stopped=false;
 const log=(message,data)=>console.info('[MiniBlocos] snapshot automático: '+message,data||'');
 function eligible(allowRecovery=false){
  return !stopped&&!(typeof window!=='undefined'&&window.__mbSnapshotRestoreBusy===true)&&!(typeof window!=='undefined'&&window.__mbRecoveryInProgress===true&&!allowRecovery)&&document.visibilityState!=='prerender'&&
   typeof netOn!=='undefined'&&netOn===true&&netReady===true&&netHost===true&&
   typeof netSessionId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(netSessionId)&&
   Number.isSafeInteger(netEpoch)&&netEpoch>0&&Number.isSafeInteger(netRevision)&&netRevision>=0&&
   typeof netCurrentUserId==='string'&&netCurrentUserId.length>0&&netServerHostId===netCurrentUserId&&
   Number.isFinite(netLastHeartbeatAt)&&Date.now()-netLastHeartbeatAt<=MAX_AGE&&
   !!netCl&&typeof netBuildWorldSnapshot==='function'&&typeof MBWorldSnapshot!=='undefined';
 }
 async function fingerprint(bytes){
  const decoded=MBWorldSnapshot.decode(bytes),m=decoded.metadata;
  const stable={
   format_version:m.format_version,session_id:m.session_id,epoch:m.epoch,seed:m.seed,dayT:m.dayT,
   dimensions:m.dimensions,doors:m.doors,chests:m.chests,water:m.water
  };
  const meta=new TextEncoder().encode(JSON.stringify(stable)),blocks=decoded.blocks;
  const combined=new Uint8Array(meta.length+blocks.length);
  combined.set(meta,0);combined.set(blocks,meta.length);
  const digest=await crypto.subtle.digest('SHA-256',combined);
  return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
 }
 async function release(token,id){
  try{await netCl.functions.invoke('release-world-snapshot',{body:{reservation_id:id},headers:{Authorization:'Bearer '+token}});}
  catch(error){console.warn('[MiniBlocos] não foi possível liberar reserva de snapshot:',error);}
 }
 async function save(allowRecovery=false){
  if(busy||!eligible(allowRecovery))return {ok:false,reason:'not_eligible'};
  busy=true;
  let reservationId=null,token=null,finalized=false;
  const expected={session:netSessionId,epoch:netEpoch,revision:netRevision};
  try{
   const bytes=netBuildWorldSnapshot();
   if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>MBWorldSnapshot.maxBytes)throw new Error('pacote do mundo fora do limite permitido');
   const decoded=MBWorldSnapshot.decode(bytes),m=decoded.metadata;
   if(m.session_id!==expected.session||m.epoch!==expected.epoch||m.revision!==expected.revision)throw new Error('a identidade ou revisão mudou durante a captura');
   const currentFingerprint=await fingerprint(bytes);
   if(currentFingerprint===lastFingerprint)return {ok:true,skipped:true,epoch:expected.epoch,revision:netRevision};
   if(!eligible(allowRecovery)||netSessionId!==expected.session||netEpoch!==expected.epoch||netRevision!==expected.revision)throw new Error('a liderança ou revisão mudou antes do envio');
   const auth=await netCl.auth.getSession();
   token=auth.data&&auth.data.session&&auth.data.session.access_token;
   if(auth.error||!token)throw auth.error||new Error('sessão autenticada indisponível');
   const reserve=await netCl.functions.invoke('reserve-world-snapshot',{
    body:{session_id:expected.session,epoch:expected.epoch,revision:expected.revision,size_bytes:bytes.length},
    headers:{Authorization:'Bearer '+token}
   });
   if(reserve.error)throw reserve.error;
   const r=reserve.data;
   if(!r||r.ok!==true||typeof r.reservation_id!=='string'||typeof r.storage_path!=='string'||typeof r.upload_token!=='string'||r.reserved_bytes!==bytes.length)throw new Error('resposta de reserva inválida');
   reservationId=r.reservation_id;
   if(!eligible(allowRecovery)||netSessionId!==expected.session||netEpoch!==expected.epoch)throw new Error('o anfitrião perdeu a liderança antes do upload');
   const put=await netCl.storage.from('world-snapshots').uploadToSignedUrl(r.storage_path,r.upload_token,bytes,{contentType:'application/octet-stream',upsert:false});
   if(put.error)throw put.error;
   const confirmed=await netCl.functions.invoke('confirm-world-snapshot',{body:{reservation_id:reservationId},headers:{Authorization:'Bearer '+token}});
   if(confirmed.error)throw confirmed.error;
   const done=confirmed.data;
   if(!done||done.ok!==true||done.epoch!==expected.epoch||done.revision!==expected.revision||done.next_revision!==expected.revision+1)throw new Error('confirmação retornou uma versão inesperada');
   finalized=true;
   if(netSessionId===expected.session&&netEpoch===expected.epoch){
    netRevision=done.next_revision;
    lastFingerprint=currentFingerprint;
    log('salvo · época '+done.epoch+' · revisão '+done.revision+' → '+done.next_revision+' · '+(bytes.length/1048576).toFixed(2)+' MiB'+(done.retention&&done.retention.ok===true?' · retenção concluída':' · retenção pendente'));
   }
   return {ok:true,skipped:false,epoch:done.epoch,revision:done.next_revision,snapshot_id:done.snapshot_id||null};
  }catch(error){
   if(reservationId&&token&&!finalized)await release(token,reservationId);
   console.warn('[MiniBlocos] snapshot automático não concluído; nova tentativa no próximo ciclo:',error);
   return {ok:false,error:String(error&&error.message||error)};
  }finally{busy=false;}
 }
 window.netSaveWorldSnapshotNow=async function(){
  const result=await save(true);
  if(!result||result.ok!==true)throw new Error(result&&result.error||'snapshot não salvo: anfitrião indisponível ou operação em andamento');
  return result;
 };
 function schedule(delay){
  if(stopped)return;
  timer=setTimeout(async()=>{
   const wasEligible=eligible();
   try{await save();}finally{schedule(wasEligible?INTERVAL:5000);}
  },delay);
 }
 schedule(5000);
 addEventListener('pagehide',()=>{stopped=true;if(timer)clearTimeout(timer);},{once:true});
})();