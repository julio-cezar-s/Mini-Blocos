/* MiniBlocos · download manual e validação, sem restaurar o mundo.
   Só executa com ?snapshotDownload=1 e após clique explícito do participante. */
(function(){
 'use strict';
 if(new URLSearchParams(location.search).get('snapshotDownload')!=='1')return;
 const box=document.createElement('div');
 box.id='mbSnapshotDownload';
 box.style.cssText='position:fixed;z-index:10004;left:10px;right:10px;bottom:calc(12px + env(safe-area-inset-bottom));padding:11px;background:#101b2b;border:1px solid #4b91d1;border-radius:10px;color:#fff;font:13px system-ui;box-shadow:0 4px 18px #0009;display:none';
 const title=document.createElement('div');title.textContent='VALIDAÇÃO MANUAL — CÓPIA DO MUNDO';title.style.cssText='font-weight:700;margin-bottom:6px';
 const status=document.createElement('div');status.textContent='Entre em uma sala para consultar o snapshot…';status.style.cssText='font-size:12px;opacity:.9;margin-bottom:8px;overflow-wrap:anywhere';
 const button=document.createElement('button');button.type='button';button.textContent='BAIXAR E VALIDAR SNAPSHOT';button.style.cssText='width:100%;padding:12px;border:0;border-radius:7px;background:#286ba5;color:#fff;font-weight:700;font-size:13px';
 box.append(title,status,button);(document.body||document.documentElement).appendChild(box);
 let busy=false;
 const valid=()=>typeof netSessionId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(netSessionId)&&netOn===true&&netReady===true&&!!netCl;
 const refresh=()=>{if(valid()){box.style.display='block';if(!busy)status.textContent='Sala '+netCode+' conectada. A consulta só ocorre ao tocar no botão.';}else box.style.display='none';};
 button.addEventListener('click',async()=>{
  if(busy)return;
  if(!valid()){status.textContent='Bloqueado: entre em uma sala ativa primeiro.';return;}
  if(!confirm('Baixar a cópia mais recente desta sala e verificar sua integridade? O mundo atual NÃO será alterado.'))return;
  busy=true;button.disabled=true;button.style.opacity='.6';
  try{
   const expectedSession=netSessionId;
   const auth=await netCl.auth.getSession();
   const token=auth.data&&auth.data.session&&auth.data.session.access_token;
   if(auth.error||!token)throw new Error('sessão autenticada indisponível');
   status.textContent='Consultando o snapshot mais recente…';
   const result=await netCl.functions.invoke('download-world-snapshot',{body:{session_id:expectedSession},headers:{Authorization:'Bearer '+token}});
   if(result.error)throw result.error;
   const data=result.data;
   if(!data||data.ok!==true)throw new Error('resposta de consulta inválida');
   if(data.found!==true){status.textContent='Ainda não existe snapshot completo disponível para esta sala. Nenhum dado foi alterado.';return;}
   const m=data.snapshot;
   if(!m||m.session_id!==expectedSession||!Number.isSafeInteger(m.epoch)||!Number.isSafeInteger(m.revision)||!Number.isSafeInteger(m.size_bytes)||m.size_bytes<16||m.size_bytes>MBWorldSnapshot.maxBytes||typeof m.checksum!=='string'||!/^[0-9a-f]{64}$/.test(m.checksum)||typeof data.download_url!=='string'||data.expires_in!==60)throw new Error('manifesto do snapshot inválido');
   status.textContent='Baixando '+(m.size_bytes/1048576).toFixed(2)+' MiB…';
   const response=await fetch(data.download_url,{cache:'no-store'});
   if(!response.ok)throw new Error('download HTTP '+response.status);
   const buffer=await response.arrayBuffer(),bytes=new Uint8Array(buffer);
   if(bytes.length!==m.size_bytes)throw new Error('tamanho baixado diferente do manifesto');
   status.textContent='Conferindo SHA-256 e formato MBWS…';
   const digest=await crypto.subtle.digest('SHA-256',bytes);
   const checksum=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
   if(checksum!==m.checksum)throw new Error('SHA-256 não confere');
   const decoded=MBWorldSnapshot.decode(bytes),meta=decoded.metadata;
   if(meta.session_id!==expectedSession||meta.epoch!==m.epoch||meta.revision!==m.revision)throw new Error('identidade ou versão interna não confere com o manifesto');
   status.textContent='DOWNLOAD E VALIDAÇÃO APROVADOS · '+(bytes.length/1048576).toFixed(2)+' MiB · época '+m.epoch+' · revisão '+m.revision+' · '+decoded.blocks.length.toLocaleString('pt-BR')+' blocos. Mundo atual preservado; nenhuma restauração foi feita.';
  }catch(error){
   console.error('[MiniBlocos] validação de download:',error);
   status.textContent='VALIDAÇÃO NÃO CONCLUÍDA: '+String(error&&error.message||error)+'. O mundo atual não foi alterado.';
  }finally{busy=false;button.disabled=false;button.style.opacity='1';}
 });
 const timer=setInterval(refresh,500);addEventListener('pagehide',()=>clearInterval(timer),{once:true});
})();