/* MiniBlocos · obtenção e validação isolada do snapshot eleito para recuperação.
   Não reivindica liderança e não altera o mundo; exige autoridade confirmada pelo heartbeat. */
(function(g){
 'use strict';
 const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 const SHA256=/^[0-9a-f]{64}$/;
 function sameManifest(actual,expected){
  return actual&&actual.snapshot_id===expected.snapshot_id&&actual.session_id===expected.session_id&&
   actual.epoch===expected.epoch&&actual.revision===expected.revision&&
   actual.checksum===expected.checksum&&actual.size_bytes===expected.size_bytes;
 }
 async function netDownloadRecoverySnapshot(manifest,targetEpoch){
  if(!netOn||!netReady||!netHost||!netCurrentUserId||netServerHostId!==netCurrentUserId||
     !Number.isFinite(netLastHeartbeatAt)||Date.now()-netLastHeartbeatAt>45000)
   throw new Error('download bloqueado: liderança ainda não foi confirmada pelo heartbeat');
  if(!manifest||!UUID.test(manifest.session_id||'')||manifest.session_id!==netSessionId||
     !UUID.test(manifest.snapshot_id||'')||!Number.isSafeInteger(manifest.epoch)||manifest.epoch<1||
     !Number.isSafeInteger(manifest.revision)||manifest.revision<0||
     !Number.isSafeInteger(manifest.size_bytes)||manifest.size_bytes<16||manifest.size_bytes>MBWorldSnapshot.maxBytes||
     !SHA256.test(manifest.checksum||'')||!Number.isSafeInteger(targetEpoch)||targetEpoch!==netEpoch||targetEpoch<=manifest.epoch)
   throw new Error('manifesto ou época de recuperação inválidos');
  const auth=await netCl.auth.getSession();
  const token=auth&&auth.data&&auth.data.session&&auth.data.session.access_token;
  if(auth.error||!token)throw auth.error||new Error('sessão autenticada indisponível');
  const result=await netCl.functions.invoke('download-world-snapshot',{
   body:{session_id:manifest.session_id,expected_snapshot:{
    snapshot_id:manifest.snapshot_id,epoch:manifest.epoch,revision:manifest.revision,checksum:manifest.checksum
   }},
   headers:{Authorization:'Bearer '+token}
  });
  if(result.error)throw result.error;
  const data=result.data;
  if(!data||data.ok!==true||data.found!==true||!sameManifest(data.snapshot,manifest)||
     typeof data.download_url!=='string'||data.expires_in!==60)
   throw new Error('o servidor não confirmou exatamente o manifesto eleito');
  const cfg=typeof netCfg==='function'?netCfg():null;
  if(!cfg||cfg.err||!cfg.url)throw new Error('configuração Supabase indisponível');
  const base=new URL(cfg.url),signed=new URL(data.download_url);
  if(signed.protocol!=='https:'||signed.origin!==base.origin||
     !signed.pathname.startsWith('/storage/v1/object/sign/world-snapshots/'))
   throw new Error('URL de download não pertence ao armazenamento esperado');
  const response=await fetch(signed.href,{cache:'no-store'});
  if(!response.ok)throw new Error('download HTTP '+response.status);
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length!==manifest.size_bytes)throw new Error('tamanho baixado diferente do manifesto');
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const checksum=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  if(checksum!==manifest.checksum)throw new Error('SHA-256 do snapshot não confere');
  const expected={
   session_id:manifest.session_id,target_epoch:targetEpoch,seed:SEED,
   dimensions:{width:W,height:H,depth:D},snapshot_epoch:manifest.epoch,
   snapshot_revision:manifest.revision,size_bytes:manifest.size_bytes,checksum:manifest.checksum
  };
  const decoded=MBWorldSnapshot.decode(bytes);
  if(!MBWorldSnapshot.validateRecovery(decoded,expected))
   throw new Error('snapshot não aprovado para recuperação');
  return {bytes,manifest,expected};
 }
 g.netDownloadRecoverySnapshot=netDownloadRecoverySnapshot;
})(window);
