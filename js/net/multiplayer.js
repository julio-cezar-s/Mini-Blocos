/* MiniBlocos · Multijogador online por sala (Supabase Realtime, só "broadcast": sem tabelas e sem servidor próprio)
   Quem CRIA a sala é o anfitrião: o mundo dele é o mundo da sala (e o save dele continua sendo gravado no celular dele).
   Quem ENTRA gera o mesmo terreno pela seed (página recarrega com ?sala=CÓDIGO&seed=N), recebe do anfitrião o mundo atual
   (compactado em pedaços) e depois todos trocam: blocos colocados/quebrados, portas e posição. Cada um tem o próprio inventário.
   Não sincronizado nesta versão: animais, peixes, baús, fornos e água corrente (cada celular simula os seus). */
const netEl=id=>document.getElementById(id);
let netWelcomeChecking=false,netWelcomeGeneration=0,netOn=false,netHost=false,netCode='',netCl=null,netCh=null,netApply=false,netReady=false,netT=0,netPT=0,netTm=0,netPosKey='',netSnap=null,netHostId='',netWait=0,netHello=0,netAuto=NETQ.get('sala')||'',netRecoveryAuto=new URLSearchParams(location.search).get('recover')||'',netSessionId='',netEpoch=0,netRevision=0,netCurrentUserId='',netServerHostId='',netPeerKeyPair=null,netPeerPublicKey=null,netHeartbeatTimer=0,netHeartbeatGeneration=0,netHeartbeatBusyGeneration=0,netHeartbeatFailures=0,netLastHeartbeatAt=0,netResyncNeeded=false,netResyncAt=0,netLeaving=false;
function netSecureRandom(alphabet,length){
  if(!window.crypto||typeof window.crypto.getRandomValues!=='function')throw new Error('Este navegador não oferece geração criptográfica segura para conexões online.');
  const limit=256-(256%alphabet.length),out=[];
  while(out.length<length){
    const bytes=new Uint8Array(Math.max(16,length-out.length));
    window.crypto.getRandomValues(bytes);
    for(const value of bytes){if(value>=limit)continue;out.push(alphabet[value%alphabet.length]);if(out.length===length)break;}
  }
  return out.join('');
}
const netId=netSecureRandom('abcdefghijklmnopqrstuvwxyz0123456789',6);
window.__mbOnlineConnectPending=false;
window.__mbGetUpdateBlockReason=function(){
  if(netRecoveryAuto||window.__mbRecoveryInProgress||new URLSearchParams(location.search).has('recover'))return 'recovery';
  if(NETQ.get('sala')||netAuto||netOn||netReady||netCh||window.__mbOnlineConnectPending)return 'online';
  return '';
};
const NET_ID_RE=/^[a-z0-9]{6}$/;
const NET_MAX_PLAYERS=15,NET_MAX_PEERS=NET_MAX_PLAYERS-1;
const NET_MAX_PARTS=Math.ceil(B.length*2/36000)+1,NET_MAX_PART_CHARS=48000,NET_MAX_BUF=120;
// perfil do jogador (nome e cor da camisa): fica salvo neste celular e vai junto com a posição para os outros
const NETCOLS=['#d93636','#e8892b','#e6c619','#3aa655','#2fa3d6','#3b5bdb','#9c4bd6','#e86fb0','#f2f2f2','#444444'];
const netCleanName=s=>String(s==null?'':s).replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,14);
const netCleanCol=c=>(typeof c==='string'&&/^#[0-9a-fA-F]{6}$/.test(c))?c:'';
const netProf={n:'Jogador '+netId.slice(0,3).toUpperCase(),c:NETCOLS[parseInt(netId,36)%NETCOLS.length]};
try{const q=JSON.parse(localStorage.getItem('miniblocos_perfil')||'null');if(q){if(netCleanName(q.n))netProf.n=netCleanName(q.n);if(netCleanCol(q.c))netProf.c=netCleanCol(q.c);}}catch(e){}
function netSaveProf(){try{localStorage.setItem('miniblocos_perfil',JSON.stringify(netProf));}catch(e){}netPosKey='';}   // netPosKey='' força reenviar já
const netPeers={},netPending=new Set(),netTransfers=new Map(),netQ=new Set(),netDr=[],netBuf=[],netLast=new Uint8Array(B.length);
const netSleep=ms=>new Promise(r=>setTimeout(r,ms));
const netOkId=v=>Number.isInteger(v)&&(v===0||!!T[v]||(v>=26&&v<=33));
const netLink=()=>location.origin+location.pathname+'?sala='+netCode+'&seed='+SEED;
function netStatus(s){const e=netEl('nst');if(e)e.textContent=s;}
function netStopHeartbeat(){
  netHeartbeatGeneration++;
  if(netHeartbeatTimer)clearTimeout(netHeartbeatTimer);
  netHeartbeatTimer=0;netHeartbeatFailures=0;
}
function netScheduleHeartbeat(generation,delay){
  if(generation!==netHeartbeatGeneration||!netOn||!netSessionId)return;
  if(netHeartbeatTimer)clearTimeout(netHeartbeatTimer);
  netHeartbeatTimer=setTimeout(()=>netHeartbeatTick(generation),delay);
}
async function netHeartbeatTick(generation){
  if(generation!==netHeartbeatGeneration||!netOn||!netSessionId)return;
  if(netHeartbeatBusyGeneration===generation){netScheduleHeartbeat(generation,3000);return;}
  netHeartbeatBusyGeneration=generation;
  try{
    const auth=await netCl.auth.getSession();
    const token=auth&&auth.data&&auth.data.session&&auth.data.session.access_token;
    if(auth.error||!token)throw auth.error||new Error('Sessão de jogador indisponível.');
    const result=await netCl.functions.invoke('heartbeat-world-session',{
      body:Object.assign({session_id:netSessionId},netPeerPublicKey?{peer_id:netId,public_key:netPeerPublicKey}:{}),
      headers:{Authorization:'Bearer '+token}
    });
    if(result.error)throw result.error;
    if(generation!==netHeartbeatGeneration)return;
    const data=result.data;
    if(!data||data.ok!==true||!data.heartbeat||data.heartbeat.session_id!==netSessionId||typeof data.heartbeat.host_user_id!=='string'||!/^[0-9a-f-]{36}$/i.test(data.heartbeat.host_user_id))throw new Error('Resposta inválida do heartbeat.');
    const previousServerHost=netServerHostId,previousEpoch=netEpoch;
    const serverEpoch=data.heartbeat.epoch;
    if(!Number.isSafeInteger(serverEpoch)||serverEpoch<1||!Number.isSafeInteger(data.heartbeat.revision)||data.heartbeat.revision<0)throw new Error('Época ou revisão inválida no heartbeat.');
    netServerHostId=data.heartbeat.host_user_id;
    const hostChanged=!!previousServerHost&&previousServerHost!==netServerHostId;
    const epochChanged=previousEpoch>0&&previousEpoch!==serverEpoch;
    if(hostChanged||epochChanged){
      console.info('[MiniBlocos] época ou anfitrião oficial atualizado pelo servidor.');
      netReady=false;
      netResyncNeeded=netServerHostId!==netCurrentUserId;
      netResyncAt=0;
      clearTimeout(netWait);clearTimeout(netHello);netSnap=null;netWelcomeGeneration++;netWelcomeChecking=false;
      netBuf.length=0;
      netAuthGeneration++;netSendAuthQueue=Promise.resolve();
      netFlushGeneration++;netFlushBusy=false;
      netAuthBindings.clear();
      if(netResyncNeeded)netStatus('A sala mudou de época. Aguardando a sincronização do mundo atualizado…');
    }
    if(netHost&&netCurrentUserId&&netServerHostId!==netCurrentUserId){netHost=false;netRefresh();netStatus('A liderança foi alterada pelo servidor. A sincronização do novo anfitrião ainda está em andamento.');}
    netHeartbeatFailures=0;
    netLastHeartbeatAt=Date.now();
    netEpoch=serverEpoch;
    netRevision=data.heartbeat.revision;
    if(netResyncNeeded&&Date.now()-netResyncAt>=2500){netResyncAt=Date.now();netSend({t:'resync_hello',i:netId});}
  }catch(e){
    if(generation!==netHeartbeatGeneration)return;
    netHeartbeatFailures++;
    if(netHeartbeatFailures===1||netHeartbeatFailures%3===0)console.warn('[MiniBlocos] heartbeat falhou ('+netHeartbeatFailures+'): ',e);
  }finally{
    if(netHeartbeatBusyGeneration===generation)netHeartbeatBusyGeneration=0;
    netScheduleHeartbeat(generation,15000);
  }
}
function netStartHeartbeat(){
  netStopHeartbeat();
  if(!netOn||!netSessionId||!netCl)return;
  const generation=netHeartbeatGeneration;
  netScheduleHeartbeat(generation,0);
}
function netWelcomePayload(m){return{t:'welcome',f:m.f,to:m.to,seed:m.seed,n:m.n,pos:m.pos,dayT:m.dayT,resync:m.resync===true,host_user_id:m.host_user_id,session_id:m.session_id,epoch:m.epoch,revision:m.revision,transfer_id:m.transfer_id,manifest_hash:m.manifest_hash};}
function netSnapPartPayload(m,digest){return{session_id:m.session_id,epoch:m.epoch,transfer_id:m.transfer_id,k:m.k,digest};}
let netAuthSeq=0,netAuthGeneration=0,netSendAuthQueue=Promise.resolve(),netFlushBusy=false,netFlushGeneration=0;
const netAuthLastSeq=new Map(),netAuthBindings=new Map(),netRecvQueues=new Map();
const NET_AUTH_MESSAGE_TYPES=new Set(['blk','ps','tm','hello','ack','full','transfer_fail','snap_ready','bye','resync_hello','sync_complete']);
function netAuthPayload(message){
  const payload=Object.assign({},message);
  delete payload.auth;
  return payload;
}
function netSendAuthenticated(message){
  const generation=netAuthGeneration;
  const task=netSendAuthQueue.then(async()=>{
    if(generation!==netAuthGeneration)return false;
    if(!netPeerKeyPair||!netSessionId||!Number.isSafeInteger(netEpoch)||netEpoch<1||!Number.isSafeInteger(netAuthSeq+1))throw new Error('Identidade criptográfica do peer indisponível.');
    const payload=Object.assign({},message,{f:netId,session_id:netSessionId,epoch:netEpoch,seq:++netAuthSeq});
    const signature=await MBPeerCrypto.sign(netPeerKeyPair.privateKey,payload);
    if(generation!==netAuthGeneration)return false;
    payload.auth={session_id:netSessionId,epoch:netEpoch,seq:payload.seq,signature};
    if(!netOn||!netCh)return false;
    try{const status=await netCh.send({type:'broadcast',event:'m',payload});if(status!=='ok'){console.warn('[MiniBlocos] entrega autenticada não confirmada:',status);return false;}return true;}
    catch(e){console.warn('[MiniBlocos] envio autenticado:',e);return false;}
  });
  netSendAuthQueue=task.catch(()=>{});
  return task.then(ok=>ok===true,e=>{console.warn('[MiniBlocos] mensagem autenticada não enviada:',e);return false;});
}
function netSend(m){
  if(!netOn||!netCh||(netLeaving&&m.t!=='bye'))return false;
  const clean=Object.fromEntries(Object.entries(m).filter(([,value])=>value!==undefined));
  if(NET_AUTH_MESSAGE_TYPES.has(clean.t))return netSendAuthenticated(clean);
  const payload=Object.assign({},clean,{f:netId});
  try{return netCh.send({type:'broadcast',event:'m',payload}).then(status=>{if(status!=='ok'){console.warn('[MiniBlocos] entrega não confirmada:',status);return false;}return true;},e=>{console.warn('[MiniBlocos] envio:',e);return false;});}catch(e){console.warn('[MiniBlocos] envio:',e);return Promise.resolve(false);}
}
async function netAuthorizeMessagePeer(peerId,epoch,messageType){
  const cacheKey=peerId+':'+messageType;
  const cached=netAuthBindings.get(cacheKey);
  const cacheTtl=1000;
  if(cached&&cached.epoch===epoch&&Date.now()-cached.at<cacheTtl)return cached;
  const auth=await netCl.auth.getSession(),token=auth&&auth.data&&auth.data.session&&auth.data.session.access_token;
  if(auth.error||!token)throw auth.error||new Error('sessão autenticada indisponível');
  const result=await netCl.functions.invoke('authorize-world-message-peer',{
    body:{session_id:netSessionId,requester_peer_id:netId,peer_id:peerId,epoch,message_type:messageType},
    headers:{Authorization:'Bearer '+token}
  });
  if(result.error)throw result.error;
  const binding=result.data&&result.data.authorization;
  if(!result.data||result.data.ok!==true||!binding||binding.session_id!==netSessionId||binding.peer_id!==peerId||binding.epoch!==epoch||typeof binding.user_id!=='string'||!binding.public_key)throw new Error('peer não autorizado pelo servidor');
  const verified={user_id:binding.user_id,public_key:binding.public_key,epoch,at:Date.now()};
  netAuthBindings.set(cacheKey,verified);
  return verified;
}
async function netVerifyAuthenticatedMessage(message){
  const auth=message.auth;
  if(!auth||auth.session_id!==netSessionId||auth.epoch!==netEpoch||message.session_id!==netSessionId||message.epoch!==netEpoch||!Number.isSafeInteger(auth.seq)||auth.seq<1||message.seq!==auth.seq||typeof auth.signature!=='string')return false;
  const last=netAuthLastSeq.get(message.f)||0;
  if(auth.seq<=last)return false;
  const binding=await netAuthorizeMessagePeer(message.f,auth.epoch,message.t);
  if(!await MBPeerCrypto.verify(binding.public_key,netAuthPayload(message),auth.signature))return false;
  if((message.t==='tm'||message.t==='full'||message.t==='transfer_fail')&&binding.user_id!==netServerHostId)return false;
  if(auth.seq<= (netAuthLastSeq.get(message.f)||0))return false;
  netAuthLastSeq.set(message.f,auth.seq);
  return true;
}
function netQueueRecv(message){
  if(!message||typeof message!=='object'||!NET_AUTH_MESSAGE_TYPES.has(message.t)){netRecv(message).catch(e=>console.warn('[MiniBlocos] mensagem rejeitada:',e));return;}
  const peer=message.f;
  const previous=netRecvQueues.get(peer)||Promise.resolve();
  const next=previous.then(()=>netRecv(message)).catch(e=>console.warn('[MiniBlocos] mensagem autenticada rejeitada:',e));
  netRecvQueues.set(peer,next);
  next.finally(()=>{if(netRecvQueues.get(peer)===next)netRecvQueues.delete(peer);});
}
function netRefresh(){const inRoom=netOn&&netReady,n=Object.keys(netPeers).length;
  netEl('nbtns').style.display=netOn?'none':'flex';netEl('njoin').style.display=netOn?'none':'flex';
  netEl('nroom').style.display=(netOn&&netHost)?'block':'none';netEl('nleave').style.display=netOn||NETQ.get('sala')?'block':'none';
  netEl('ncode').textContent=netCode?('Sala '+netCode):'';netEl('nlink').textContent=(netOn&&netHost)?netLink():'';
  if(inRoom)netStatus((netHost?'Sala aberta. ':'Conectado. ')+(n?('Jogadores na sala: você + '+n+'.'):'Ninguém mais entrou ainda.')+(netHost?' Deixe este jogo aberto.':''));}
// ---------- conexão ----------
function netLoadLib(cb){if(window.supabase&&supabase.createClient)return cb();
  const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
  s.onload=cb;s.onerror=()=>{window.__mbOnlineConnectPending=false;netStatus('Sem internet (ou a biblioteca do Supabase foi bloqueada).');};document.head.appendChild(s);}
// confere o js/net/config.js e devolve {url,key} limpos ou {err: texto explicando o que está errado}
function netCfg(){
  if(typeof NETCFG==='undefined')return{err:'⚠️ O arquivo js/net/config.js não foi carregado.'};
  const clean=v=>String(v==null?'':v).trim().replace(/^['"`]+|['"`]+$/g,'').trim();
  let url=clean(NETCFG.url),key=clean(NETCFG.key);
  if(!url||!key||/COLE_AQUI/.test(url+key))return{err:'⚠️ Falta configurar o Supabase em js/net/config.js (veja PUBLICAR-E-JOGAR-ONLINE.md).'};
  url=url.replace(/\/+$/,'').replace(/\/(rest|realtime|auth|storage)\/v1.*$/i,'').replace(/\/+$/,'');   // aceita a URL copiada com barra ou /rest/v1 no fim
  if(!/^https:\/\/[^\/\s]+$/i.test(url))return{err:'⚠️ A URL do Supabase em config.js está errada. Use só o endereço do projeto, como https://abcdxyz.supabase.co (começa com https:// e não tem nada depois do .co).'};
  if(/\s/.test(key)||key.length<20)return{err:'⚠️ A chave do Supabase em config.js está errada (tem espaço, ficou cortada ou é curta demais). Copie de novo a chave "anon public".'};
  try{const pl=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(pl.role==='service_role')return{err:'⚠️ Essa é a chave service_role (secreta). Use a chave "anon public" em config.js.'};}catch(e){}
  return{url,key};}
function netFailConnection(message,ch){
  if(ch&&netCh!==ch)return;
  window.__mbOnlineConnectPending=false;
  netStopHeartbeat();
  if(ch&&netCl){try{netCl.removeChannel(ch);}catch(e){}}
  if(!ch||netCh===ch)netCh=null;
  clearTimeout(netWait);clearTimeout(netHello);
  for(const id in netPeers)netDropPeer(id,true);
  for(const tr of netTransfers.values())tr.cancelled=true;
  netTransfers.clear();netPending.clear();
  netWelcomeGeneration++;netWelcomeChecking=false;netOn=false;netReady=false;netHost=false;netLeaving=false;netSnap=null;netHostId='';netSessionId='';netEpoch=0;netRevision=0;netCurrentUserId='';netServerHostId='';netCurrentUserId='';netServerHostId='';netAuthGeneration++;netFlushGeneration++;netFlushBusy=false;netAuthSeq=0;netSendAuthQueue=Promise.resolve();netAuthLastSeq.clear();netAuthBindings.clear();netRecvQueues.clear();
  netBuf.length=0;netQ.clear();netDr.length=0;netResyncNeeded=false;netResyncAt=0;
  netRefresh();netStatus(message);
}
function netConnect(cb){
  const cf=netCfg();if(cf.err){netStatus(cf.err);return;}
  window.__mbOnlineConnectPending=true;
  netStatus('Autenticando e conectando…');
  netLoadLib(async()=>{try{
    netCl=supabase.createClient(cf.url,cf.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false},realtime:{params:{eventsPerSecond:30}}});
    const current=await netCl.auth.getSession();
    if(current.error)throw current.error;
    if(!current.data.session){
      const auth=await netCl.auth.signInAnonymously();
      if(auth.error)throw auth.error;
      if(!auth.data.user)throw new Error('O Supabase não retornou uma identidade para este jogador.');
    }
    const identity=await netCl.auth.getUser();
    if(identity.error||!identity.data.user)throw identity.error||new Error('Identidade autenticada indisponível.');
    netCurrentUserId=identity.data.user.id;
    netPeerKeyPair=null;netPeerPublicKey=null;
    if(globalThis.crypto&&crypto.subtle){
      try{
        netPeerKeyPair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
        netPeerPublicKey=await crypto.subtle.exportKey('jwk',netPeerKeyPair.publicKey);
      }catch(keyError){console.warn('[MiniBlocos] chave efêmera do peer indisponível:',keyError);netPeerKeyPair=null;netPeerPublicKey=null;}
    }
    const ch=netCl.channel('mb-'+netCode,{config:{private:true,broadcast:{self:false,ack:false}}});
    netCh=ch;
    ch.on('broadcast',{event:'m'},ev=>netQueueRecv(ev.payload));
    ch.subscribe(st=>{
      if(st==='SUBSCRIBED'){window.__mbOnlineConnectPending=false;if(netCh===ch&&!netOn){netOn=true;netLast.set(B);cb();}}
      else if(st==='CHANNEL_ERROR'||st==='TIMED_OUT')netFailConnection('Falha na conexão ('+st+'). Confira a URL, a chave e a internet. Tente novamente.',ch);
      else if(st==='CLOSED'&&netOn&&netCh===ch)netFailConnection('Conexão encerrada. Você pode tentar novamente.',ch);});
  }catch(e){console.error('[MiniBlocos] autenticação/conexão:',e);netFailConnection('Não foi possível autenticar ou conectar ao Supabase. Confira a internet e se o login anônimo está ativado.',netCh);}});
}
const netRand=()=>netSecureRandom('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',8);
function netCreate(){netHost=true;netCode=netRand();
  netConnect(async()=>{
    try{
      const auth=await netCl.auth.getSession();
      if(auth.error||!auth.data.session||!auth.data.session.access_token)throw auth.error||new Error('Sessão autenticada indisponível.');
      const result=await netCl.functions.invoke('create-world-session',{
        body:{room_code:netCode,seed:String(SEED),player_name:netProf.n},
        headers:{Authorization:'Bearer '+auth.data.session.access_token}
      });
      if(result.error)throw result.error;
      const registered=result.data;
      if(!registered||registered.ok!==true||!registered.session_id)throw new Error('Resposta inválida ao registrar a sala.');
      netSessionId=registered.session_id;
      netEpoch=Number(registered.epoch)||1;
      netRevision=Number(registered.revision)||0;
      netReady=true;netStartHeartbeat();netRefresh();toast('🌐 Sala '+netCode+' criada');
    }catch(e){
      console.error('[MiniBlocos] registro da sala:',e);
      netFailConnection('Não foi possível registrar a sala no servidor. A sala não foi criada; tente novamente.',netCh);
    }
  });}

// Retomada explícita: só o usuário já eleito pode reabrir uma sessão em recuperação.
async function netResumeRecoveryFlow(){
  if(typeof window!=='undefined')window.__mbRecoveryInProgress=true;
  try{
    netStatus('Verificando a recuperação da sala…');
    const auth=await netCl.auth.getSession();
    const token=auth&&auth.data&&auth.data.session&&auth.data.session.access_token;
    if(auth.error||!token)throw auth.error||new Error('Sessão autenticada indisponível.');
    const resumed=await netCl.functions.invoke('manage-world-host',{
      body:{action:'resume_by_room_code',room_code:netCode},
      headers:{Authorization:'Bearer '+token}
    });
    if(resumed.error)throw resumed.error;
    const state=resumed.data&&resumed.data.result;
    const recoverySeed=state&&typeof state.seed==='string'&&/^\d{1,7}$/.test(state.seed)?Number(state.seed):state&&state.seed;
    if(!resumed.data||resumed.data.ok!==true||!state||state.ok!==true||state.status!=='recovering'||state.room_code!==netCode||state.host_user_id!==netCurrentUserId||!state.session_id||!Number.isSafeInteger(state.epoch)||state.epoch<2||!Number.isSafeInteger(state.revision)||state.revision<0||!Number.isSafeInteger(recoverySeed)||recoverySeed<1||recoverySeed>900)throw new Error('Esta conta não é o anfitrião eleito ou a sala não está em recuperação.');
    if(recoverySeed!==SEED){location.replace(location.pathname+'?recover='+encodeURIComponent(netCode)+'&seed='+encodeURIComponent(recoverySeed));return;}
    netSessionId=state.session_id;netEpoch=state.epoch;netRevision=state.revision;
    const pulse=await netCl.functions.invoke('heartbeat-world-session',{
      body:Object.assign({session_id:netSessionId},netPeerPublicKey?{peer_id:netId,public_key:netPeerPublicKey}:{}),
      headers:{Authorization:'Bearer '+token}
    });
    if(pulse.error||!pulse.data||pulse.data.ok!==true||!pulse.data.heartbeat||pulse.data.heartbeat.session_id!==netSessionId||pulse.data.heartbeat.host_user_id!==netCurrentUserId||pulse.data.heartbeat.epoch!==netEpoch)throw pulse.error||new Error('O servidor não confirmou a liderança desta recuperação.');
    netServerHostId=netCurrentUserId;netRevision=Number.isSafeInteger(pulse.data.heartbeat.revision)?pulse.data.heartbeat.revision:netRevision;netLastHeartbeatAt=Date.now();netHost=true;netReady=true;netStartHeartbeat();netRefresh();
    netStatus('Buscando a última cópia válida do mundo…');
    const lookup=await netCl.functions.invoke('download-world-snapshot',{body:{session_id:netSessionId},headers:{Authorization:'Bearer '+token}});
    if(lookup.error)throw lookup.error;
    if(!lookup.data||lookup.data.ok!==true||lookup.data.found!==true||!lookup.data.snapshot)throw new Error('Não existe snapshot completo disponível para esta recuperação.');
    const recovered=await netDownloadRecoverySnapshot(lookup.data.snapshot,netEpoch);
    const restored=await netRestoreRecoverySnapshot(recovered.bytes,recovered.expected);
    if(!restored||restored.ok!==true)throw new Error('O mundo não confirmou a restauração.');
    netStatus('Mundo restaurado. Salvando uma cópia na nova época…');
    const saved=await netSaveWorldSnapshotNow();
    if(!saved||saved.ok!==true||saved.epoch!==netEpoch)throw new Error('A nova cópia não foi confirmada pelo servidor.');
    const stalePending=netQ.size+netDr.length;netQ.clear();netDr.length=0;
    netRefresh();
    const completed=await netCl.functions.invoke('manage-world-host',{
      body:{action:'complete_recovery',session_id:netSessionId,epoch:netEpoch,peer_id:netId},
      headers:{Authorization:'Bearer '+token}
    });
    if(completed.error||!completed.data||completed.data.ok!==true||!completed.data.result
       ||completed.data.result.ok!==true||completed.data.result.status!=='active'||completed.data.result.epoch!==netEpoch||completed.data.result.peer_id!==netId)
      throw completed.error||new Error('O servidor não confirmou a ativação segura da nova época.');
    netStatus('Mundo recuperado. O servidor confirmou a nova época; os outros jogadores serão sincronizados antes de voltar ao jogo.');
    toast(stalePending?'🌐 Mundo recuperado. Alterações locais ainda não enviadas foram descartadas para preservar a cópia compartilhada.':'🌐 Mundo recuperado e nova época confirmada.');
  }catch(error){
    console.error('[MiniBlocos] retomada de recuperação:',error);
    netFailConnection('Não foi possível retomar a recuperação: '+String(error&&error.message||error),netCh);
  }finally{
    if(typeof window!=='undefined')window.__mbRecoveryInProgress=false;
  }
}
function netResumeRecovery(code){
  netHost=false;netCode=String(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(netCode.length<4){netStatus('Digite o código da sala.');return;}
  netConnect(netResumeRecoveryFlow);
}

function netJoin(code){netHost=false;netCode=String(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(netCode.length<4){netStatus('Digite o código da sala.');return;}
  netConnect(async()=>{
    try{
      netStatus('Registrando sua entrada na sala…');
      const auth=await netCl.auth.getSession();
      if(auth.error||!auth.data.session||!auth.data.session.access_token)throw auth.error||new Error('Sessão autenticada indisponível.');
      const result=await netCl.functions.invoke('join-world-session',{
        body:{room_code:netCode,player_name:netProf.n},
        headers:{Authorization:'Bearer '+auth.data.session.access_token}
      });
      if(result.error)throw result.error;
      const registered=result.data;
      if(!registered||registered.ok!==true||!registered.session_id)throw new Error('Resposta inválida ao registrar a entrada.');
      netSessionId=registered.session_id;
      netEpoch=Number(registered.epoch)||1;
      netRevision=Number(registered.revision)||0;
      const pulse=await netCl.functions.invoke('heartbeat-world-session',{
        body:Object.assign({session_id:netSessionId},netPeerPublicKey?{peer_id:netId,public_key:netPeerPublicKey}:{}),
        headers:{Authorization:'Bearer '+auth.data.session.access_token}
      });
      if(pulse.error||!pulse.data||pulse.data.ok!==true||!pulse.data.heartbeat||pulse.data.heartbeat.session_id!==netSessionId||typeof pulse.data.heartbeat.host_user_id!=='string'||!/^[0-9a-f-]{36}$/i.test(pulse.data.heartbeat.host_user_id)||pulse.data.heartbeat.epoch!==netEpoch)throw pulse.error||new Error('Não foi possível confirmar a identidade do anfitrião no servidor.');
      netServerHostId=pulse.data.heartbeat.host_user_id;
      netRevision=Number.isSafeInteger(pulse.data.heartbeat.revision)?pulse.data.heartbeat.revision:netRevision;
      netLastHeartbeatAt=Date.now();
      netStartHeartbeat();
      netStatus('Procurando o anfitrião…');let tries=0;
      const hello=()=>{if(netReady||netSnap||tries>=3)return;tries++;netSend({t:'hello',i:netId});netHello=setTimeout(hello,2500);};hello();
      netWait=setTimeout(()=>{if(!netReady&&!netSnap)netFailConnection('Não achei o anfitrião. Sua entrada foi registrada, mas confira se o criador está com o jogo aberto e tente novamente.',netCh);},9000);
    }catch(e){
      console.error('[MiniBlocos] registro da entrada:',e);
      const message=String(e&&e.message||'');
      const full=/room_full|409/i.test(message);
      const missing=/room_not_available|404/i.test(message);
      netFailConnection(full?'Esta sala já atingiu o limite de 15 jogadores.':missing?'Sala não encontrada ou não está mais disponível.':'Não foi possível registrar sua entrada na sala. Confira o código e tente novamente.',netCh);
    }
  });}
async function netLeave(notify=true){
  if(netLeaving)return;
  netLeaving=true;const generation=netAuthGeneration;netStopHeartbeat();
  const leavingChannel=netCh;
  if(notify&&netOn&&leavingChannel){
    try{await Promise.race([netSend({t:'bye'}),netSleep(700)]);}catch(e){console.warn('[MiniBlocos] aviso de saída:',e);}
  }
  try{if(netCl&&leavingChannel)netCl.removeChannel(leavingChannel);}catch(e){}
  if(generation!==netAuthGeneration)return;
  clearTimeout(netWait);clearTimeout(netHello);for(const id in netPeers)netDropPeer(id,true);
  netPending.clear();for(const tr of netTransfers.values())tr.cancelled=true;netTransfers.clear();
  window.__mbOnlineConnectPending=false;netOn=false;netReady=false;netHost=false;netCh=null;netSnap=null;netHostId='';netSessionId='';netEpoch=0;netRevision=0;netAuthGeneration++;netFlushGeneration++;netFlushBusy=false;netAuthSeq=0;netSendAuthQueue=Promise.resolve();netAuthLastSeq.clear();netAuthBindings.clear();netRecvQueues.clear();netBuf.length=0;netQ.clear();netDr.length=0;netResyncNeeded=false;netResyncAt=0;netLeaving=false;
  if(NETQ.get('sala')){location.replace(location.pathname);return;}   // volta ao seu mundo salvo
  netStatus('Desconectado.');netRefresh();
}
// ---------- mensagens ----------
async function netRecv(m){if(!m||typeof m!=='object'||Array.isArray(m)||typeof m.f!=='string'||!NET_ID_RE.test(m.f)||m.f===netId)return;
  if(NET_AUTH_MESSAGE_TYPES.has(m.t)&&!await netVerifyAuthenticatedMessage(m))return;
  netDispatch(m);
}
function netDispatch(m){
  switch(m.t){
    case 'hello':if(netHost&&netReady&&m.i===m.f&&!netPeers[m.f]&&!netPending.has(m.f)){if(Object.keys(netPeers).length+netPending.size>=NET_MAX_PEERS)netSend({t:'full',to:m.f});else{netPending.add(m.f);setTimeout(()=>netPending.delete(m.f),30000);netServe(m.f,false);}}break;
    case 'resync_hello':if(netHost&&netReady&&m.i===m.f)netServe(m.f,true);break;
    case 'sync_complete':if(netHost){for(const key of netAuthBindings.keys())if(key.startsWith(m.f+':'))netAuthBindings.delete(key);netPending.delete(m.f);}break;
    case 'ack':if(m.to===netId){const tr=netTransfers.get(m.f);if(tr&&Number.isInteger(m.k)&&tr.waiting===m.k)tr.acked=true;}break;
    case 'snap_ready':if(netHost&&m.to===netId){const tr=netTransfers.get(m.f);if(tr&&!tr.cancelled)tr.ready=true;}break;
    case 'full':if(m.to===netId)netFailConnection('Esta sala já atingiu o limite de 15 jogadores.',netCh);break;
    case 'transfer_fail':if(m.to===netId&&!netReady){if(netResyncNeeded){netSnap=null;netBuf.length=0;netResyncAt=Date.now();netStatus('A transferência falhou. Tentando sincronizar novamente…');}else netFailConnection('A conexão não conseguiu receber todas as partes do mundo. Tente entrar novamente.',netCh);}break;
    case 'welcome':if(m.to===netId&&!netReady&&!netSnap)netOnWelcome(m).catch(e=>console.warn('[MiniBlocos] welcome rejeitado:',e));break;
    case 'snap':if(m.to===netId&&netSnap)netOnSnap(m);break;
    case 'blk':if(netSnap&&netSnap.resync){if(netBuf.length<NET_MAX_BUF)netBuf.push(m);else{netSnap=null;netBuf.length=0;netResyncNeeded=true;netResyncAt=Date.now();}}else if(netReady)netApplyBlocks(m);else if(netSnap&&netBuf.length<NET_MAX_BUF)netBuf.push(m);break;
    case 'ps':if(netReady)netPeer(m);break;
    case 'bye':if(!netHost&&m.f===netHostId){netLeave(false);netStatus('O anfitrião encerrou a sala. Você foi desconectado.');toast('🌐 O anfitrião encerrou a sala.');}else netDropPeer(m.f);break;
    case 'tm':if(netReady&&!netHost&&m.f===netHostId&&Number.isFinite(m.d)&&m.d>=0&&m.d<=1)dayT=m.d;break;}}
// anfitrião: envia o mundo atual para quem entrou
function netEncodeWorld(){const rle=[],n=B.length;let i=0;while(i<n){const v=B[i];let c=1;while(i+c<n&&B[i+c]===v&&c<255)c++;rle.push(v,c);i+=c;}
  const u=Uint8Array.from(rle),out=[],CH=36000;
  for(let k=0;k<u.length;k+=CH){const sub=u.subarray(k,Math.min(k+CH,u.length));let s='';for(let j=0;j<sub.length;j+=8192)s+=String.fromCharCode.apply(null,sub.subarray(j,j+8192));out.push(btoa(s));}
  return out;}
// Monta somente o estado compartilhado. Inventário, vida, fome, ferramentas e posição pessoal ficam fora.
function netBuildWorldSnapshot(){
  const metadata={
    format_version:1,session_id:netSessionId,epoch:netEpoch,revision:netRevision,seed:SEED,dayT,
    dimensions:{width:W,height:H,depth:D},
    doors:doors.map(d=>({cells:d.cells.map(c=>[c[0],c[1],c[2]]),s:d.s===-1?-1:1})),
    chests:JSON.parse(JSON.stringify(chests)),
    water:waterToSave()
  };
  return MBWorldSnapshot.encode({blocks:B,metadata});
}
async function netWaitSnapshotReady(tr){for(let wait=0;wait<200&&!tr.cancelled&&!tr.ready;wait++)await netSleep(100);return tr.ready===true&&!tr.cancelled;}
async function netSendSnapPart(to,k,payload,tr){
  const body=k===-1?{meta:payload.meta}:{d:payload.d};
  const digest=await MBPeerCrypto.digest(body);
  const signed=netSnapPartPayload({session_id:netSessionId,epoch:netEpoch,transfer_id:tr.transfer_id,k},digest);
  const signature=await MBPeerCrypto.sign(netPeerKeyPair.privateKey,signed);
  for(let attempt=0;attempt<4&&!tr.cancelled;attempt++){
    tr.waiting=k;tr.acked=false;netSend({t:'snap',to,k,...body,transfer_id:tr.transfer_id,session_id:netSessionId,epoch:netEpoch,signature});
    for(let wait=0;wait<20&&!tr.cancelled;wait++){await netSleep(100);if(tr.acked)return true;}
  }
  return false;
}
async function netServe(to,resync){if(!to||netTransfers.has(to)||!netHost||!netReady||!netPeerKeyPair||!netServerHostId||netServerHostId!==netCurrentUserId||!netLastHeartbeatAt||Date.now()-netLastHeartbeatAt>45000)return;
  const enc=netEncodeWorld(),wd=waterToSave(),meta={doors:doors.map(d=>({cells:d.cells,s:d.s===-1?-1:1})),chests:chests,wd:wd.length<=30000?wd:[]};
  const tr={waiting:null,acked:false,cancelled:false,ready:false,transfer_id:null};netTransfers.set(to,tr);
  try{
    const manifest_hash=await MBPeerCrypto.digest({meta,parts:enc});
    const auth=await netCl.auth.getSession(),token=auth&&auth.data&&auth.data.session&&auth.data.session.access_token;
    if(auth.error||!token)throw auth.error||new Error('Sessão autenticada indisponível para emitir o ticket.');
    const issued=await netCl.functions.invoke('authorize-world-resync-transfer',{
      body:{action:'issue',session_id:netSessionId,host_peer_id:netId,epoch:netEpoch,target_peer_id:to,manifest_hash},
      headers:{Authorization:'Bearer '+token}
    });
    if(issued.error)throw issued.error;
    const ticket=issued.data&&issued.data.ticket;
    if(!issued.data||issued.data.ok!==true||!ticket||ticket.session_id!==netSessionId||ticket.epoch!==netEpoch
       ||ticket.host_user_id!==netCurrentUserId||ticket.target_peer_id!==to||ticket.manifest_hash!==manifest_hash
       ||typeof ticket.transfer_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ticket.transfer_id))
      throw new Error('O servidor não autorizou o ticket de transferência.');
    tr.transfer_id=ticket.transfer_id;
    const welcome={t:'welcome',to,seed:SEED,n:enc.length,pos:[P.x,P.y,P.z],dayT,resync:resync===true,host_user_id:netCurrentUserId,session_id:netSessionId,epoch:netEpoch,revision:netRevision,transfer_id:tr.transfer_id,manifest_hash};
    welcome.signature=await MBPeerCrypto.sign(netPeerKeyPair.privateKey,netWelcomePayload(Object.assign({f:netId},welcome)));
    if(tr.cancelled)return;
    netSend(welcome);
    const ready=await netWaitSnapshotReady(tr);
    if(!ready){netTransfers.delete(to);netPending.delete(to);if(!tr.cancelled)netSend({t:'transfer_fail',to});return;}
    let ok=await netSendSnapPart(to,-1,{meta},tr);
    for(let k=0;ok&&k<enc.length;k++)ok=await netSendSnapPart(to,k,{d:enc[k]},tr);
    netTransfers.delete(to);
    if(!ok&&!tr.cancelled){netPending.delete(to);netSend({t:'transfer_fail',to});}
  }catch(error){netTransfers.delete(to);netPending.delete(to);console.error('[MiniBlocos] assinatura do snapshot:',error);netSend({t:'transfer_fail',to});}}
// quem entra
async function netOnWelcome(m){const isResync=m.resync===true;if(netReady||netSnap||netWelcomeChecking||(isResync&&!netResyncNeeded)||(!isResync&&netResyncNeeded))return;
  const welcomeGeneration=++netWelcomeGeneration;netWelcomeChecking=true;
  try{
    if(!netPeerKeyPair||!netCurrentUserId||!netSessionId||m.session_id!==netSessionId||m.epoch!==netEpoch||m.host_user_id!==netServerHostId||m.host_user_id===netCurrentUserId||!Number.isSafeInteger(m.revision)||m.revision<0||typeof m.transfer_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(m.transfer_id)||typeof m.manifest_hash!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(m.manifest_hash)||typeof m.signature!=='string')return;
    if(!Number.isInteger(m.seed)||m.seed<1||m.seed>900||!Number.isInteger(m.n)||m.n<1||m.n>NET_MAX_PARTS||!Array.isArray(m.pos)||m.pos.length!==3||!m.pos.every(Number.isFinite)||m.pos[0]<0||m.pos[0]>W||m.pos[1]<-10||m.pos[1]>H+20||m.pos[2]<0||m.pos[2]>D||!Number.isFinite(m.dayT)||m.dayT<0||m.dayT>1)return;
    const auth=await netCl.auth.getSession(),token=auth&&auth.data&&auth.data.session&&auth.data.session.access_token;
    if(welcomeGeneration!==netWelcomeGeneration)return;
    if(auth.error||!token)throw auth.error||new Error('sessão autenticada indisponível');
    const result=await netCl.functions.invoke('authorize-world-peer',{body:{session_id:netSessionId,peer_id:m.f,epoch:m.epoch},headers:{Authorization:'Bearer '+token}});
    if(welcomeGeneration!==netWelcomeGeneration)return;
    if(result.error)throw result.error;
    const binding=result.data&&result.data.authorization;
    if(!result.data||result.data.ok!==true||!binding||binding.session_id!==netSessionId||binding.peer_id!==m.f||binding.epoch!==m.epoch||binding.host_user_id!==netServerHostId||!await MBPeerCrypto.verify(binding.public_key,netWelcomePayload(m),m.signature))return;
    clearTimeout(netWait);clearTimeout(netHello);
    if(m.seed!==SEED){netStatus('Entrando na sala…');location.replace(location.pathname+'?sala='+netCode+'&seed='+m.seed);return;}
    const consumed=await netCl.functions.invoke('authorize-world-resync-transfer',{
      body:{action:'consume',transfer_id:m.transfer_id,session_id:netSessionId,epoch:m.epoch,peer_id:netId},
      headers:{Authorization:'Bearer '+token}
    });
    if(welcomeGeneration!==netWelcomeGeneration)return;
    if(consumed.error)throw consumed.error;
    const ticket=consumed.data&&consumed.data.authorization;
    if(!consumed.data||consumed.data.ok!==true||!ticket||ticket.transfer_id!==m.transfer_id||ticket.session_id!==netSessionId
       ||ticket.epoch!==m.epoch||ticket.target_peer_id!==netId||ticket.target_user_id!==netCurrentUserId
       ||ticket.host_user_id!==netServerHostId||ticket.manifest_hash!==m.manifest_hash
       ||!await MBPeerCrypto.verify(ticket.public_key,netWelcomePayload(m),m.signature))
      throw new Error('Ticket de transferência inválido ou expirado.');
    if(welcomeGeneration!==netWelcomeGeneration||m.epoch!==netEpoch||m.host_user_id!==netServerHostId)return;
    netHostId=m.f;
    netSnap={n:m.n,parts:[],got:0,meta:null,pos:m.pos,dayT:m.dayT,host:m.f,resync:isResync,session_id:m.session_id,epoch:m.epoch,revision:m.revision,transfer_id:m.transfer_id,manifest_hash:m.manifest_hash,public_key:ticket.public_key,pending:new Set(),verified:false};
    netStatus('Baixando o mundo… 0/'+m.n);
    netSend({t:'snap_ready',to:m.f});
    const transferId=m.transfer_id;
    setTimeout(()=>{if(netSnap&&netSnap.transfer_id===transferId&&!netReady){if(netResyncNeeded){netSnap=null;netBuf.length=0;netResyncAt=Date.now();netStatus('A transferência demorou. Tentando sincronizar novamente…');}else netFailConnection('A transferência do mundo demorou demais. A conexão foi encerrada; tente entrar novamente.',netCh);}},120000);
  }finally{if(welcomeGeneration===netWelcomeGeneration)netWelcomeChecking=false;}}
function netValidMeta(m){
  if(!m||typeof m!=='object'||Array.isArray(m))return false;
  if(m.doors!==undefined){
    if(!Array.isArray(m.doors)||m.doors.length>1000)return false;
    for(const d of m.doors)if(!d||typeof d!=='object'||Array.isArray(d)||!Array.isArray(d.cells)||d.cells.length!==6||(d.s!==1&&d.s!==-1)||!d.cells.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isInteger)&&p[0]>=0&&p[0]<W&&p[1]>=0&&p[1]<H&&p[2]>=0&&p[2]<D))return false;
  }
  if(m.wd!==undefined){
    if(!Array.isArray(m.wd)||m.wd.length>30000||m.wd.length%2!==0)return false;
    for(let i=0;i<m.wd.length;i+=2)if(!Number.isInteger(m.wd[i])||m.wd[i]<0||m.wd[i]>=B.length||!Number.isInteger(m.wd[i+1])||m.wd[i+1]<1||m.wd[i+1]>8)return false;
  }
  if(m.chests!==undefined){
    if(!m.chests||typeof m.chests!=='object'||Array.isArray(m.chests))return false;
    const keys=Object.keys(m.chests);if(keys.length>2000)return false;
    for(const k of keys){const c=m.chests[k];if(!/^\d+,\d+,\d+$/.test(k)||!c||typeof c!=='object'||Array.isArray(c))return false;
      const items=Object.keys(c);if(items.length>64)return false;
      for(const q of items)if(!Number.isFinite(+c[q])||+c[q]<0||+c[q]>99999)return false;}
  }
  return true;
}
async function netOnSnap(m){
  const sn=netSnap;
  if(!sn||m.f!==sn.host||m.to!==netId||m.transfer_id!==sn.transfer_id||m.session_id!==sn.session_id||m.epoch!==sn.epoch||!Number.isSafeInteger(m.k)||m.k< -1||m.k>=sn.n)return;
  if(sn.pending.has(m.k))return;
  if(m.k===-1){if(!netValidMeta(m.meta))return;}else if(typeof m.d!=='string'||m.d.length===0||m.d.length>NET_MAX_PART_CHARS)return;
  if(m.k===-1?sn.meta!==null:!!sn.parts[m.k]){netSend({t:'ack',to:sn.host,k:m.k});return;}
  sn.pending.add(m.k);
  try{
    const body=m.k===-1?{meta:m.meta}:{d:m.d};
    const digest=await MBPeerCrypto.digest(body);
    const signed=netSnapPartPayload({session_id:m.session_id,epoch:m.epoch,transfer_id:m.transfer_id,k:m.k},digest);
    if(!await MBPeerCrypto.verify(sn.public_key,signed,m.signature))return;
    if(netSnap!==sn)return;
    if(m.k===-1)sn.meta=m.meta;else{sn.parts[m.k]=m.d;sn.got++;}
    netSend({t:'ack',to:sn.host,k:m.k});
    netStatus('Baixando o mundo… '+sn.got+'/'+sn.n);
    if(sn.meta&&sn.got===sn.n&&!sn.verified){
      const manifest=await MBPeerCrypto.digest({meta:sn.meta,parts:sn.parts});
      if(manifest!==sn.manifest_hash){netFailConnection('A integridade do mundo recebido não pôde ser confirmada. Tente entrar novamente.',netCh);return;}
      sn.verified=true;netApplySnap();
    }
  }catch(error){console.warn('[MiniBlocos] parte do snapshot rejeitada:',error);}
  finally{sn.pending.delete(m.k);}
}
async function netApplySnap(){
  const sn=netSnap;if(!sn||sn.applying)return;
  sn.applying=true;let backup=null,changed=false;
  const rebuildWorld=()=>new Promise((resolve,reject)=>{try{build(null,resolve,reject);}catch(error){reject(error);}});
  const restoreFires=()=>{for(const f of fires.slice())removeFire(f.x,f.y,f.z);};
  try{
    let bin='';for(let k=0;k<sn.n;k++)bin+=atob(sn.parts[k]);
    const tmp=new Uint8Array(B.length);let pos=0;
    for(let k=0;k+1<bin.length;k+=2){const c=bin.charCodeAt(k+1);if(pos+c>tmp.length)throw new Error('mundo inválido');tmp.fill(bin.charCodeAt(k),pos,pos+c);pos+=c;}
    if(pos!==B.length)throw new Error('mundo incompleto');
    for(let i=0;i<tmp.length;i++)if(!netOkId(tmp[i]))throw new Error('bloco desconhecido');
    if(!netValidMeta(sn.meta))throw new Error('metadados do mundo inválidos');
    const md=sn.meta;
    const pendingBlocks=sn.resync?[]:[...netQ].filter(i=>Number.isInteger(i)&&i>=0&&i<B.length&&B[i]!==netLast[i]&&B[i]!==8).map(i=>[i,B[i]]);
    const pendingDoors=sn.resync?[]:netDr.map(d=>({cells:d.cells.map(c=>c.slice()),s:d.s}));
    const stalePending=sn.resync?netQ.size+netDr.length:0;
    backup={blocks:B.slice(),last:netLast.slice(),height:hm.slice(),doors:doors.map(d=>({cells:d.cells.map(c=>c.slice()),s:d.s})),chests:JSON.parse(JSON.stringify(chests)),water:waterToSave(),dayT,position:{x:P.x,y:P.y,z:P.z,vx:P.vx,vy:P.vy,vz:P.vz},fallMax,stepOff,queuedBlocks:[...netQ],queuedDoors:netDr.map(d=>({cells:d.cells.map(c=>c.slice()),s:d.s}))};
    netApply=true;changed=true;
    B.set(tmp);netLast.set(tmp);
    doors.length=0;if(Array.isArray(md.doors))md.doors.forEach(netDoorRec);
    for(const k of Object.keys(chests))delete chests[k];
    if(md.chests&&typeof md.chests==='object'&&!Array.isArray(md.chests))for(const k of Object.keys(md.chests)){
      const c=md.chests[k],o={};
      for(const q of Object.keys(c)){const v=Math.floor(+c[q]);if(v>0&&Object.prototype.hasOwnProperty.call(inv,q))o[q]=Math.min(v,99999);}
      chests[k]=o;
    }
    restoreFires();waterResetForRestore();
    if(Array.isArray(md.water))waterFromSave(md.water);else if(Array.isArray(md.wd))waterFromSave(md.wd);
    // Reaplica alterações locais ainda não enviadas, mantendo netLast como base remota.
    for(const [i,v] of pendingBlocks)B[i]=v;
    for(const d of pendingDoors)netDoorRec(d);
    for(let x=0;x<W;x++)for(let z=0;z<D;z++){let y=H-1;while(y>0&&!B[idx(x,y,z)])y--;hm[x*D+z]=y;}
    if(Number.isFinite(sn.dayT))dayT=((sn.dayT%1)+1)%1;
    await rebuildWorld();
    if(netSnap!==sn||!netOn)throw new Error('transferência interrompida durante a aplicação');
    if(!sn.resync){const ps=sn.pos||[SP0[0],0,SP0[1]],sp=safeSpawn(ps[0]+1.5,ps[2])||safeSpawn(SP0[0],SP0[1]);
      if(sp){P.x=sp.x;P.y=sp.y;P.z=sp.z;P.vx=P.vy=P.vz=0;fallMax=P.y;stepOff=0;}}
    const auth=await netCl.auth.getSession(),token=auth&&auth.data&&auth.data.session&&auth.data.session.access_token;
    if(auth.error||!token)throw auth.error||new Error('Sessão autenticada indisponível para confirmar a sincronização.');
    const completed=await netCl.functions.invoke('authorize-world-resync-transfer',{
      body:{action:'complete',transfer_id:sn.transfer_id,session_id:sn.session_id,epoch:sn.epoch,peer_id:netId},
      headers:{Authorization:'Bearer '+token}
    });
    if(completed.error)throw completed.error;
    if(!completed.data||completed.data.ok!==true||!completed.data.completion||completed.data.completion.epoch!==sn.epoch
       ||completed.data.completion.peer_id!==netId)throw new Error('O servidor não confirmou a aplicação do snapshot.');
    if(sn.resync){netQ.clear();netDr.length=0;}
    netSnap=null;netReady=true;
    if(sn.resync){netHostId=sn.host;netResyncNeeded=false;netResyncAt=0;netRevision=sn.revision;netSend({t:'sync_complete',transfer_id:sn.transfer_id});}
    netStartHeartbeat();netBuf.splice(0).forEach(netApplyBlocks);
    netRefresh();
    toast(sn.resync?(stalePending?'🌐 Mundo sincronizado. Alterações locais ainda não enviadas foram descartadas para preservar o mundo compartilhado.':'🌐 Mundo sincronizado com a sala.'):'🌐 Você entrou na sala '+netCode);
  }catch(e){
    if(backup&&changed){
      try{
        B.set(backup.blocks);netLast.set(backup.last);hm.set(backup.height);
        doors.length=0;backup.doors.forEach(netDoorRec);
        for(const k of Object.keys(chests))delete chests[k];
        for(const k of Object.keys(backup.chests))chests[k]=backup.chests[k];
        restoreFires();waterResetForRestore();waterFromSave(backup.water);dayT=backup.dayT;
        Object.assign(P,backup.position);fallMax=backup.fallMax;stepOff=backup.stepOff;
        netQ.clear();backup.queuedBlocks.forEach(i=>netQ.add(i));
        netDr.splice(0,netDr.length,...backup.queuedDoors);
        await rebuildWorld();
      }catch(rollbackError){console.error('[MiniBlocos] rollback do snapshot falhou:',rollbackError);}
    }
    console.error('[MiniBlocos] snapshot:',e);
    netFailConnection('Não consegui carregar o mundo da sala ('+e.message+'). A conexão foi encerrada; tente novamente.',netCh);
  }finally{netApply=false;}
}
// ---------- blocos e portas ----------
function netDoorRec(r){if(!r||!Array.isArray(r.cells)||r.cells.length!==6||(r.s!==1&&r.s!==-1)||doors.length>=1000)return;
  if(!r.cells.every(c=>Array.isArray(c)&&c.length===3&&c.every(Number.isInteger)&&c[0]>=0&&c[0]<W&&c[1]>=0&&c[1]<H&&c[2]>=0&&c[2]<D))return;
  const c0=r.cells[0],d=doors.find(q=>q.cells[0][0]===c0[0]&&q.cells[0][1]===c0[1]&&q.cells[0][2]===c0[2]);
  if(d)d.s=r.s;else doors.push({cells:r.cells.map(c=>[c[0],c[1],c[2]]),s:r.s});}
function netApplyBlocks(m){if(!Array.isArray(m.d)||m.d.length>6000||m.d.length%2!==0||(m.dr!==undefined&&(!Array.isArray(m.dr)||m.dr.length>100)))return;
  const d=m.d,ch=new Set(),fireAt=[];netApply=true;
  try{if(Array.isArray(m.dr))m.dr.forEach(netDoorRec);
    for(let k=0;k+1<d.length;k+=2){const i=d[k],v=d[k+1];if(!Number.isInteger(i)||i<0||i>=B.length||!netOkId(v))continue;const o=B[i];if(o===v)continue;
      B[i]=v;netLast[i]=v;const x=i%W,z=Math.floor(i/W)%D,y=Math.floor(i/(W*D));
      if(o===14||o===15)removeFire(x,y,z);if(v===14)addFire(x,y,z);else if(v===15)addLamp(x,y,z);if(o===14||o===15||v===14||v===15)fireAt.push([x,z]);
      for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){const nx=x+dx,nz=z+dz;if(nx>=0&&nz>=0&&nx<W&&nz<D)ch.add((nx>>4)+','+(nz>>4));}
      waterTouch(x,y,z);}
    for(let j=doors.length-1;j>=0;j--){const c=doors[j].cells[0],b=B[idx(c[0],c[1],c[2])];if(b!==20&&b!==21)doors.splice(j,1);}   // porta quebrada por outro jogador
    ch.forEach(k=>{const[a,b]=k.split(',');buildChunk(+a,+b);});
    fireAt.slice(0,6).forEach(([x,z])=>buildNear(x,z));
  }finally{netApply=false;}}
// ganchos: toda alteração local de bloco/porta entra numa fila e é enviada em lote (a cada ~0,12 s)
const _netBuildAt=buildAt;buildAt=function(x,y,z){_netBuildAt(x,y,z);if(netOn&&!netApply)netQ.add(idx(x,y,z));};
const _netRebuild=rebuildCells;rebuildCells=function(cells){_netRebuild(cells);
  if(netOn&&!netApply){cells.forEach(([x,y,z])=>netQ.add(idx(x,y,z)));const d=findDoor(cells[0][0],cells[0][1],cells[0][2]);if(d)netDr.push({cells:d.cells,s:d.s===-1?-1:1});}};
async function netFlush(){
  if(netFlushBusy||(!netQ.size&&!netDr.length))return;
  const generation=netFlushGeneration;
  netFlushBusy=true;
  try{
    const d=[],updates=[];
    for(const i of netQ){
      const v=B[i],o=netLast[i];
      if(v===o){netQ.delete(i);continue;}
      updates.push([i,v]);
      if(v===8||(o===8&&v===0))continue;
      d.push(i,v);
    }   // água não é enviada (cada celular simula a sua)
    const dr=netDr.slice();
    if(!d.length&&!dr.length){
      for(const[i,v]of updates){netLast[i]=v;if(B[i]===v)netQ.delete(i);}
      return;
    }
    const batches=Math.max(1,Math.ceil(d.length/3000),Math.ceil(dr.length/100));
    for(let batch=0;batch<batches;batch++){
      const doorPart=dr.slice(batch*100,(batch+1)*100);
      const ok=await netSend({t:'blk',d:d.slice(batch*3000,(batch+1)*3000),dr:doorPart.length?doorPart:undefined});
      if(generation!==netFlushGeneration||!ok)return;   // mantém blocos e portas na fila para tentar novamente
    }
    for(const[i,v]of updates){netLast[i]=v;if(B[i]===v)netQ.delete(i);}
    if(dr.length)netDr.splice(0,dr.length);
  }finally{if(generation===netFlushGeneration)netFlushBusy=false;}
}
// ---------- outros jogadores ----------
// ---- boneco estilo Minecraft (proporções do Steve: cabeça 8, tronco 12, pernas 12; pele 64x64 pintada por código) ----
const NETSKINS=[['#f0c8a0','#4a3020'],['#d9a67a','#2a1c12'],['#b98860','#1a1210'],['#f5d5b8','#c89a50'],['#8d5a3b','#120c08'],['#e8b890','#8a3a1c']];   // [pele, cabelo]
const NETSHADE={top:1,front:.94,back:.8,right:.86,left:.86,bottom:.55};   // sombreamento "assado" na pele (o boneco não recebe luz)
// retângulos da pele (layout do Minecraft) de uma caixa w x h x d com canto superior esquerdo em (x,y)
const netRects=(x,y,w,h,d)=>({right:[x,y+d,d,h],front:[x+d,y+d,w,h],left:[x+d+w,y+d,d,h],back:[x+2*d+w,y+d,w,h],top:[x+d,y,w,d],bottom:[x+d+w,y,w,d]});
function netPaintSkin(cv,id,shirtHex){
  const g=cv.getContext('2d'),h=[...id].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7),sk=NETSKINS[h%NETSKINS.length];
  const hex=c=>[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)];
  const SK=hex(sk[0]),HR=hex(sk[1]),SH=hex(shirtHex),PN=[58,63,122],SO=[92,92,98],WH=[255,255,255];
  let seed=h;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const put=(x,y,c,sh)=>{const j=1+(rnd()-.5)*.1;g.fillStyle='rgb('+[0,1,2].map(i=>Math.max(0,Math.min(255,Math.round(c[i]*sh*j)))).join(',')+')';g.fillRect(x,y,1,1);};
  const rect=(r,c,f)=>{const sh=NETSHADE[f];for(let j=0;j<r[3];j++)for(let i=0;i<r[2];i++)put(r[0]+i,r[1]+j,c,sh);};
  const sub=(r,dx,dy,w,h2,c,f)=>rect([r[0]+dx,r[1]+dy,w,h2],c,f);
  // cabeça
  const hd=netRects(0,0,8,8,8);rect(hd.top,HR,'top');rect(hd.bottom,SK,'bottom');rect(hd.back,HR,'back');
  rect(hd.front,SK,'front');sub(hd.front,0,0,8,2,HR,'front');sub(hd.front,0,2,1,2,HR,'front');sub(hd.front,7,2,1,2,HR,'front');   // cabelo e costeletas
  sub(hd.front,1,3,2,1,HR,'front');sub(hd.front,5,3,2,1,HR,'front');                                                              // sobrancelhas
  for(const[ex,ic]of[[1,2],[6,5]]){put(hd.front[0]+ex,hd.front[1]+4,WH,.94);put(hd.front[0]+ic,hd.front[1]+4,[60,70,150],.94);}      // olhos
  sub(hd.front,3,5,2,1,SK.map(v=>v*.86),'front');sub(hd.front,3,6,2,1,[158,92,76],'front');                                        // nariz e boca
  for(const f of['right','left']){rect(hd[f],SK,f);sub(hd[f],0,0,8,2,HR,f);const bx0=f==='right'?0:5;sub(hd[f],bx0,2,3,3,HR,f);put(hd[f][0]+4,hd[f][1]+4,SK.map(v=>v*.8),NETSHADE[f]);}   // cabelo atrás e orelha
  // tronco (camisa na cor escolhida) e pescoço
  const tr=netRects(16,16,8,12,4);for(const f in tr)rect(tr[f],SH,f);sub(tr.front,2,0,4,1,SK,'front');sub(tr.front,0,11,8,1,SH.map(v=>v*.82),'front');
  // braços: manga curta (4 linhas) + pele
  for(const b of[[40,16],[32,48]]){const ar=netRects(b[0],b[1],4,12,4);for(const f in ar){rect(ar[f],SK,f);if(f==='top')rect(ar[f],SH,f);else if(f!=='bottom')sub(ar[f],0,0,ar[f][2],4,SH,f);}}
  // pernas: calça + sapato
  for(const b of[[0,16],[16,48]]){const lg=netRects(b[0],b[1],4,12,4);for(const f in lg){rect(lg[f],PN,f);if(f!=='top'&&f!=='bottom')sub(lg[f],0,10,lg[f][2],2,SO,f);if(f==='bottom')rect(lg[f],SO,f);}
    sub(lg.front,b[0]===0?3:0,0,1,12,PN.map(v=>v*.7),'front');}   // linha escura entre as duas pernas (borda interna de cada uma)
}
// caixa com a pele mapeada (ordem das faces do BoxGeometry: +x, -x, +y, -y, +z, -z; o boneco olha para -z)
function netBoxGeo(w,h,d,rects){const geo=new THREE.BoxGeometry(w,h,d),uv=geo.attributes.uv;
  ['right','left','top','bottom','back','front'].forEach((f,i)=>{const[x,y,rw,rh]=rects[f],u0=x/64,u1=(x+rw)/64,vt=1-y/64,vb=1-(y+rh)/64;
    uv.array.set(f==='top'?[u1,vb,u0,vb,u1,vt,u0,vt]:[u0,vt,u1,vt,u0,vb,u1,vb],i*8);});
  uv.needsUpdate=true;return geo;}
function netAvatar(id,name,col){const g=new THREE.Group(),U=3/32;
  const cv=document.createElement('canvas');cv.width=cv.height=64;netPaintSkin(cv,id,netCleanCol(col)||NETCOLS[parseInt(id,36)%NETCOLS.length]);
  const tex=new THREE.CanvasTexture(cv);tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.generateMipmaps=false;
  const mat=new THREE.MeshBasicMaterial({map:tex});
  const part=(w,h,d,r)=>new THREE.Mesh(netBoxGeo(w*U,h*U,d*U,r),mat);
  const limb=(x,y,r,dy)=>{const p=new THREE.Group();p.position.set(x*U,y*U,0);const m=part(4,12,4,r);m.position.y=dy*U;p.add(m);g.add(p);return p;};
  // x>0 = lado direito do boneco (ele olha para -z)
  const legR=limb(2,12,netRects(0,16,4,12,4),-6),legL=limb(-2,12,netRects(16,48,4,12,4),-6);
  const armR=limb(6,22,netRects(40,16,4,12,4),-4),armL=limb(-6,22,netRects(32,48,4,12,4),-4);
  const torso=part(8,12,4,netRects(16,16,8,12,4));torso.position.y=18*U;g.add(torso);
  const head=new THREE.Group();head.position.y=24*U;g.add(head);   // pivô no pescoço: gira para cima/baixo conforme o outro olha
  const hm2=part(8,8,8,netRects(0,0,8,8,8));hm2.position.y=4*U;head.add(hm2);
  const item=new THREE.Mesh(new THREE.BoxGeometry(.5,.5,.5),new THREE.MeshBasicMaterial({color:0xffffff}));item.position.set(0,-.95,-.3);item.visible=false;armR.add(item);   // bloco que o outro está segurando
  const nc=document.createElement('canvas');nc.width=256;nc.height=64;const c2=nc.getContext('2d');c2.font='bold 30px sans-serif';c2.textAlign='center';c2.fillStyle='#0008';c2.fillRect(8,8,240,48);c2.fillStyle='#fff';c2.fillText(String(name||'Jogador').slice(0,14),128,44);
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(nc),transparent:true,depthTest:false}));sp.scale.set(2.4,.6,1);sp.position.y=3.45;sp.renderOrder=10;g.add(sp);
  return{g,legL,legR,armL,armR,head,item,tools:{},mat};}
// ferramenta na mão: o ícone em pixel art (js/ui/pixel-icons.js) extrudado em 3D, como no Minecraft; criado só quando o outro jogador usa a ferramenta
function netToolModel(id){const holder=new THREE.Group(),grid=pixToolGridById(id);
  if(grid){const s=({4:.07,6:.085,8:.065,13:.06})[id]||.1,pv=pixPivotById(id),m=pixExtrude(grid,s,s*2);m.position.set(-(pv[0]-8)*s,(pv[1]-8)*s,0);   // a mão segura o ponto do cabo
    holder.add(m);holder.rotation.y=Math.PI/2;holder.rotation.z=-.35;}   // o ícone fica de lado, com a ponta para cima e para a frente
  holder.visible=false;return holder;}
function netSetItem(p){const a=p.av;a.item.visible=false;for(const k in a.tools)a.tools[k].visible=false;
  if(p.k){let m=a.tools[p.k];if(!m){m=netToolModel(p.k);m.position.set(0,-.9,-.12);a.armR.add(m);a.tools[p.k]=m;}m.visible=true;}   // ferramenta tem prioridade
  else if(p.h){a.item.visible=true;a.item.material.color.set(T[p.h][1]);}}
function netFreeAv(a){scene.remove(a.g);a.g.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(o.material.map)o.material.map.dispose();o.material.dispose();}});}
function netPeer(m){if(!netPeers[m.f]&&Object.keys(netPeers).length>=NET_MAX_PEERS)return;netPending.delete(m.f);if(!Number.isFinite(m.x)||!Number.isFinite(m.y)||!Number.isFinite(m.z)||m.x<0||m.x>W||m.y<-10||m.y>H+20||m.z<0||m.z>D||!Number.isFinite(m.r)||Math.abs(m.r)>1e6||!Number.isFinite(m.p)||typeof m.n!=='string'||m.n.length>64||(m.rd!==0&&m.rd!==1)||(m.rd===1&&(!Number.isFinite(m.hr)||Math.abs(m.hr)>1e6)))return;let p=netPeers[m.f];
  const nm=netCleanName(m.n)||'Jogador',cl=netCleanCol(m.c);
  if(!p){p={av:netAvatar(m.f,nm,cl),nm,cl,x:m.x,y:m.y,z:m.z,r:m.r||0,sp:0,ph:0,pi:0,tp:0,h:0,k:0,hb:0};scene.add(p.av.g);netPeers[m.f]=p;toast('👤 '+nm+' entrou na sala');netRefresh();}
  else if(p.nm!==nm||p.cl!==cl){netFreeAv(p.av);p.av=netAvatar(m.f,nm,cl);p.nm=nm;p.cl=cl;scene.add(p.av.g);netSetItem(p);}   // o outro mudou de nome ou de cor
  p.tp=Math.max(-1.3,Math.min(1.3,m.p));p.rd=m.rd;if(m.rd===1)p.hr=Math.atan2(Math.sin(m.hr),Math.cos(m.hr));
  const h=(Number.isInteger(m.h)&&T[m.h])?m.h:0,k=(Number.isInteger(m.k)&&m.k>0&&m.k<TOOLS.length)?m.k:0;if(p.h!==h||p.k!==k||!p.hs){p.h=h;p.k=k;p.hs=1;netSetItem(p);}
  p.tx=m.x;p.ty=m.y;p.tz=m.z;p.tr=Math.atan2(Math.sin(m.r),Math.cos(m.r));p.seen=performance.now();}
function netFreeGhost(p){if(!p.gh)return;scene.remove(p.gh);p.gh.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(o.material.map)o.material.map.dispose();o.material.dispose();}});p.gh=null;}
function netDropPeer(id,quiet){netPending.delete(id);const tr=netTransfers.get(id);if(tr)tr.cancelled=true;netTransfers.delete(id);const p=netPeers[id];if(!p)return;netFreeAv(p.av);netFreeGhost(p);
  delete netPeers[id];if(!quiet){toast('👤 Um jogador saiu da sala');netRefresh();}}
function netUpdPeers(dt,now){const k=1-Math.exp(-dt*12);
  for(const id in netPeers){const p=netPeers[id];if(now-p.seen>6000){netDropPeer(id);continue;}
    const ox=p.x,oz=p.z;p.x+=(p.tx-p.x)*k;p.y+=(p.ty-p.y)*k;p.z+=(p.tz-p.z)*k;
    let dr=p.tr-p.r;dr=Math.atan2(Math.sin(dr),Math.cos(dr));p.r+=dr*k;
    const v=Math.hypot(p.x-ox,p.z-oz)/Math.max(dt,.001);p.sp+=(Math.min(v/(4.5/S),1)-p.sp)*Math.min(1,dt*8);p.ph+=dt*9*p.sp;
    const a=p.av,sw=Math.sin(p.ph)*.9*p.sp;a.g.position.set(p.x,p.y,p.z);a.g.rotation.y=p.r;
    if(typeof uDark!=='undefined'){const kb=Math.max(.35,uDark.value);a.mat.color.setRGB(kb,kb,kb);}   // escurece à noite como o resto do mundo
    p.pi+=(p.tp-p.pi)*k;p.hb+=(((p.h||p.k)?.8:0)-p.hb)*Math.min(1,dt*10);   // cabeça acompanha o olhar; braço direito levanta quando segura algo
    a.head.rotation.x=p.pi;a.legL.rotation.x=sw;a.legR.rotation.x=-sw;a.armL.rotation.x=-sw;a.armR.rotation.x=sw*(1-p.hb)+p.hb;
    if(p.rd){   // o outro está montado: aparece sentado num cavalo selado (só visual; os animais não são sincronizados)
      if(!p.gh){p.gh=mk('horse');horsePose(p.gh);addSaddle({g:p.gh});scene.add(p.gh);p.ghr=p.hr||0;}
      let dh=(p.hr||0)-p.ghr;dh=Math.atan2(Math.sin(dh),Math.cos(dh));p.ghr+=dh*k;
      p.gh.position.set(p.x,p.y-.88,p.z);p.gh.rotation.y=p.ghr;
      const gs=Math.sin(p.ph*1.3)*.8*Math.min(1,p.sp*1.5);p.gh.userData.legs.forEach((l,i)=>{l.rotation.x=i%2?gs:-gs;});
      a.g.position.y=p.y-.2;a.legL.rotation.x=a.legR.rotation.x=.45;a.armL.rotation.x=a.armR.rotation.x=.35;}
    else if(p.gh)netFreeGhost(p);}}
// chamado todo quadro por core/loop.js
function netTick(dt,now){
  if(netRecoveryAuto){const c=netRecoveryAuto;netRecoveryAuto='';netOpen();netStatus('Retomando a recuperação da sala '+c+'…');netResumeRecovery(c);}
  else if(netAuto){const c=netAuto;netAuto='';netOpen();netStatus('Entrando na sala '+c+'…');netJoin(c);}
  if(!netOn)return;
  if(netReady){netT+=dt;if(netT>=.12){netT=0;netFlush();}
    netPT+=dt;if(netPT>=.125){const tl=(typeof tool==='number'&&tool>0&&tool<TOOLS.length)?tool:0,hd=(typeof names!=='undefined'&&Number.isInteger(names[cur])&&T[names[cur]])?names[cur]:0,key=[P.x.toFixed(2),P.y.toFixed(2),P.z.toFixed(2),P.yaw.toFixed(2),P.pitch.toFixed(1),hd,tl,mounted?1:0].join();
      if(key!==netPosKey||netPT>=1){netPosKey=key;netPT=0;netSend({t:'ps',n:netProf.n,c:netProf.c,x:+P.x.toFixed(2),y:+P.y.toFixed(2),z:+P.z.toFixed(2),r:+P.yaw.toFixed(2),p:+P.pitch.toFixed(2),h:hd,k:tl,rd:mounted?1:0,hr:mounted?+mounted.rot.toFixed(2):0});}}
    if(netHost){netTm+=dt;if(netTm>15){netTm=0;netSend({t:'tm',d:dayT});}}}
  netUpdPeers(dt,now);}
// ---------- painel ----------
function netOpen(){netEl('net').style.display='flex';netRefresh();}
netEl('nx').onclick=()=>{netEl('net').style.display='none';};
netEl('ncreate').onclick=()=>{if(!netOn)netCreate();};
netEl('njoinb').onclick=()=>{if(!netOn)netJoin(netEl('nin').value);};
netEl('nresume').onclick=()=>{if(!netOn)netResumeRecovery(netEl('nin').value);};
netEl('ncopy').onclick=()=>{const l=netLink();if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(l).then(()=>toast('🔗 Link copiado'),()=>prompt('Copie o link:',l));else prompt('Copie o link:',l);};
netEl('nleave').onclick=netLeave;
['nin','nname'].forEach(id=>['keydown','keyup','keypress'].forEach(ev=>netEl(id).addEventListener(ev,e=>e.stopPropagation())));
netEl('nname').value=netProf.n;
netEl('nname').oninput=()=>{const v=netCleanName(netEl('nname').value);if(v){netProf.n=v;netSaveProf();}};
netEl('nname').onchange=()=>{netEl('nname').value=netProf.n;};
function netDrawCols(){netEl('ncols').innerHTML=NETCOLS.map(c=>'<span class="ncol'+(c===netProf.c?' on':'')+'" data-c="'+c+'" style="background:'+c+'"></span>').join('');}
netDrawCols();
netEl('ncols').onclick=e=>{const c=e.target&&e.target.dataset&&e.target.dataset.c;if(c&&netCleanCol(c)){netProf.c=c;netSaveProf();netDrawCols();}};   // digitar o código não pode mexer o jogador
['netopen','netopen2'].forEach(id=>{const e=netEl(id);if(e)e.onclick=ev=>{ev.stopPropagation();netOpen();};});
addEventListener('pagehide',()=>{if(netOn)netSend({t:'bye'});});
