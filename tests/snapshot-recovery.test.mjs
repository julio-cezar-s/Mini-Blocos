import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const multiplayer=fs.readFileSync('js/net/multiplayer.js','utf8');
const codec=fs.readFileSync('js/net/world-snapshot.js','utf8');
const recoverySource=fs.readFileSync('js/net/snapshot-recovery.js','utf8');
const upload=fs.readFileSync('js/net/snapshot-upload.js','utf8');

test('restauração do multiplayer reconhece o campo water do formato persistente MBWS',()=>{
  assert.match(codec,/\['format_version'.*'water'\]/);
  assert.match(multiplayer,/water:waterToSave\(\)/);
  assert.match(multiplayer,/if\(Array\.isArray\(md\.water\)\)waterFromSave\(md\.water\);else if\(Array\.isArray\(md\.wd\)\)waterFromSave\(md\.wd\);/);
});

test('restauração mantém compatibilidade com transferências antigas que usam wd',()=>{
  assert.match(multiplayer,/else if\(Array\.isArray\(md\.wd\)\)waterFromSave\(md\.wd\)/);
});

test('snapshot persistente continua excluindo dados individuais do jogador',()=>{
  assert.match(multiplayer,/Inventário, vida, fome, ferramentas e posição pessoal ficam fora/);
  assert.match(upload,/netBuildWorldSnapshot\(\)/);
  assert.match(codec,/campo individual ou desconhecido/);
});


test('valida recuperação somente de snapshot anterior da mesma sessão, seed e dimensões',()=>{
  const context={TextEncoder,TextDecoder,Uint8Array,DataView,JSON,Object,Number,Array,RegExp,Error};
  vm.runInNewContext(codec+';globalThis.__codec=MBWorldSnapshot;',context);
  const c=context.__codec;
  const session='123e4567-e89b-42d3-a456-426614174000';
  const snapshot=c.decode(c.encode({blocks:new Uint8Array([1,2,3,4]),metadata:{
    format_version:1,session_id:session,epoch:3,revision:8,seed:42,dayT:.25,
    dimensions:{width:2,height:1,depth:2},doors:[],chests:{},water:[]
  }}));
  assert.equal(c.validateRecovery(snapshot,{session_id:session,target_epoch:4,seed:42,
    dimensions:{width:2,height:1,depth:2},snapshot_epoch:3,snapshot_revision:8}),true);
  assert.throws(()=>c.validateRecovery(snapshot,{session_id:session,target_epoch:3,seed:42,dimensions:{width:2,height:1,depth:2}}),/época de origem/);
  assert.throws(()=>c.validateRecovery(snapshot,{session_id:session,target_epoch:4,seed:43,dimensions:{width:2,height:1,depth:2}}),/seed incompatível/);
  assert.throws(()=>c.validateRecovery(snapshot,{session_id:session,target_epoch:4,seed:42,dimensions:{width:4,height:1,depth:1}}),/dimensões incompatíveis/);
  assert.throws(()=>c.validateRecovery(snapshot,{session_id:'123e4567-e89b-42d3-a456-426614174001',target_epoch:4,seed:42,dimensions:{width:2,height:1,depth:2}}),/sessão de recuperação/);
  assert.throws(()=>c.validateRecovery(snapshot,{session_id:session,target_epoch:4,seed:42,dimensions:{width:2,height:1,depth:2},snapshot_epoch:2}),/época divergente/);
});


test('módulo de recuperação só aceita aplicação pelo anfitrião confirmado e mantém dados pessoais',()=>{
  const recovery=fs.readFileSync('js/net/snapshot-recovery.js','utf8');
  assert.match(recovery,/netServerHostId!==netCurrentUserId/);
  assert.match(recovery,/crypto\.subtle\.digest\('SHA-256',bytes\)/);
  assert.match(recovery,/checksum!==expected\.checksum/);
  assert.match(recovery,/MBWorldSnapshot\.decode\(bytes\)/);
  assert.match(recovery,/const player=\{position:clone\(P\),inventory:clone\(inv\),hp,food,air,fallMax,meat,apples,cooked,cur\}/);
  assert.match(recovery,/Object\.assign\(P,player\.position\)/);
  assert.match(recovery,/Object\.assign\(inv,player\.inventory\)/);
  assert.match(recovery,/waterResetForRestore\(\)/);
  assert.match(recovery,/rollback/);
  assert.match(recovery,/não inicia eleição|Não inicia eleição/);
});


test('download de recuperação exige autoridade recente, manifesto exato, origem segura e SHA-256',()=>{
  const download=fs.readFileSync('js/net/snapshot-recovery-download.js','utf8');
  assert.match(download,/netServerHostId!==netCurrentUserId/);
  assert.match(download,/Date\.now\(\)-netLastHeartbeatAt>45000/);
  assert.match(download,/expected_snapshot/);
  assert.match(download,/sameManifest\(data\.snapshot,manifest\)/);
  assert.match(download,/signed\.origin!==base\.origin/);
  assert.match(download,/storage\/v1\/object\/sign\/world-snapshots/);
  assert.match(download,/crypto\.subtle\.digest\('SHA-256',bytes\)/);
  assert.match(download,/MBWorldSnapshot\.validateRecovery\(decoded,expected\)/);
  assert.match(download,/return \{bytes,manifest,expected\}/);
});


test('ressincronização P2P exige epoch atual, ticket consumido e confirmação após aplicação',()=>{
  assert.match(multiplayer,/case 'resync_hello':if\(netHost&&netReady&&m\.i===m\.f\)netServe\(m\.f,true\)/);
  assert.match(multiplayer,/netSend\(\{t:'resync_hello',i:netId\}\)/);
  assert.match(multiplayer,/body:\{action:'issue',session_id:netSessionId,host_peer_id:netId/);
  assert.match(multiplayer,/body:\{action:'consume',transfer_id:m\.transfer_id/);
  assert.match(multiplayer,/body:\{action:'complete',transfer_id:sn\.transfer_id/);
  assert.match(multiplayer,/\(isResync&&!netResyncNeeded\)/);
  assert.match(multiplayer,/netResyncNeeded=false/);
});


test('entrada inicial define explicitamente snapshot sem ressincronização',()=>{
  assert.match(multiplayer,/async function netOnWelcome/);
  assert.ok(multiplayer.includes('host:m.f,resync:isResync,session_id:m.session_id'));
  assert.doesNotMatch(multiplayer,/host:m\.f,resync:false,session_id:m\.session_id/);
});


test('join-world-session reconhece corretamente o prefixo Bearer do JWT',()=>{
  const join=fs.readFileSync('supabase/functions/join-world-session/index.ts','utf8');
  assert.match(join,/authorization\.match\(\/\^Bearer\\s\+\(\.\+\)\$\/i\)/);
  assert.doesNotMatch(join,/authorization\.match\(\/\^Bearer\\\\s\+/);
});


test('registro server-side vincula peer Realtime à identidade autenticada e à epoch',()=>{
  const migration=fs.readFileSync('supabase/migrations/20261209210000_add_authenticated_world_peer_registry.sql','utf8');
  assert.match(migration,/create table if not exists private\.world_peer_bindings/);
  assert.match(migration,/primary key \(session_id, peer_id\)/);
  assert.match(migration,/public\.register_world_peer/);
  assert.match(migration,/public\.authorize_world_peer/);
  assert.match(migration,/user_id=v_session\.host_user_id/);
  assert.ok(migration.includes(String.raw`last_seen_at >= pg_catalog.clock_timestamp() - interval '45 seconds'`));
  assert.match(migration,/revoke all on function public\.register_world_peer/);
  assert.match(migration,/revoke all on function public\.authorize_world_peer/);
});

test('heartbeat registra chave pública apenas quando o cliente envia o vínculo',()=>{
  const heartbeat=fs.readFileSync('supabase/functions/heartbeat-world-session/index.ts','utf8');
  assert.match(heartbeat,/body\.peer_id/);
  assert.match(heartbeat,/body\.public_key/);
  assert.match(heartbeat,/admin\.rpc\("register_world_peer"/);
  assert.match(heartbeat,/peer_registered: peerRegistered/);
});

test('endpoint de autorização valida JWT e consulta o host oficial no servidor',()=>{
  const endpoint=fs.readFileSync('supabase/functions/authorize-world-peer/index.ts','utf8');
  assert.match(endpoint,/authClient\.auth\.getUser\(match\[1\]\)/);
  assert.match(endpoint,/admin\.rpc\("authorize_world_peer"/);
  assert.match(endpoint,/data\.peer_id !== peerId/);
  assert.match(endpoint,/data\.epoch !== epoch/);
  assert.match(endpoint,/authorization\.match\(\/\^Bearer\\s\+/);
  assert.doesNotMatch(endpoint,/Bearer\\\\s/);
  assert.match(endpoint,/authClient\.auth\.getUser/);
});


test('cliente gera chave ECDSA P-256 e envia a chave pública no heartbeat autenticado',()=>{
  assert.match(multiplayer,/generateKey\(\{name:'ECDSA',namedCurve:'P-256'\},true,\['sign','verify'\]\)/);
  assert.match(multiplayer,/exportKey\('jwk',netPeerKeyPair\.publicKey\)/);
  assert.match(multiplayer,/peer_id:netId,public_key:netPeerPublicKey/);
  assert.match(multiplayer,/heartbeat-world-session/);
});


test('utilitário criptográfico P-256 canonicaliza, assina, verifica e rejeita adulteração',async()=>{
  const {webcrypto}=await import('node:crypto');
  const context={TextEncoder,Uint8Array,JSON,Object,Array,Number,String,TypeError,RangeError,Error,btoa,atob,crypto:webcrypto};
  vm.runInNewContext(fs.readFileSync('js/net/peer-crypto.js','utf8'),context);
  const api=context.MBPeerCrypto;
  assert.equal(api.canonicalize({z:1,a:{y:true,x:'ok'}}),'{"a":{"x":"ok","y":true},"z":1}');
  const pair=await api.createKeyPair();
  const payload={t:'welcome',session_id:'123e4567-e89b-42d3-a456-426614174000',epoch:4,transfer_id:'transfer-01'};
  const signature=await api.sign(pair.privateKey,payload);
  assert.equal(await api.verify(pair.publicKey,payload,signature),true);
  assert.equal(await api.verify(pair.publicKey,{...payload,epoch:5},signature),false);
  assert.equal(await api.verify(pair.publicKey,payload,(signature[0]==='A'?'B':'A')+signature.slice(1)),false);
  assert.equal(await api.digest({b:2,a:1}),await api.digest({a:1,b:2}));
  assert.match(api.randomId(),/^[A-Za-z0-9_-]{22}$/);
  assert.throws(()=>api.canonicalize({bad:Infinity}),/não finito/);
});


test('welcome inicial exige autorização do servidor e assinatura ECDSA do anfitrião',()=>{
  assert.match(multiplayer,/authorize-world-peer/);
  assert.match(multiplayer,/binding\.host_user_id!==netServerHostId/);
  assert.match(multiplayer,/MBPeerCrypto\.verify\(binding\.public_key,netWelcomePayload\(m\),m\.signature\)/);
  assert.match(multiplayer,/netWelcomePayload\(Object\.assign\(\{f:netId\},welcome\)\)/);
  assert.match(multiplayer,/manifest_hash=await MBPeerCrypto\.digest\(\{meta,parts:enc\}\)/);
  assert.match(multiplayer,/netWelcomeChecking/);
});

test('cada parte do snapshot é assinada e validada antes do ACK ou da aplicação',()=>{
  assert.match(multiplayer,/netSnapPartPayload/);
  assert.match(multiplayer,/MBPeerCrypto\.sign\(netPeerKeyPair\.privateKey,signed\)/);
  assert.match(multiplayer,/MBPeerCrypto\.verify\(sn\.public_key,signed,m\.signature\)/);
  assert.match(multiplayer,/m\.transfer_id!==sn\.transfer_id/);
  assert.match(multiplayer,/manifest!==sn\.manifest_hash/);
  assert.match(multiplayer,/A integridade do mundo recebido não pôde ser confirmada/);
  assert.match(multiplayer,/sn\.verified=true;netApplySnap\(\)/);
});

test('entrada consulta heartbeat antes do primeiro welcome para obter host_user_id oficial',()=>{
  const join=multiplayer.indexOf("netStatus('Procurando o anfitrião…')");
  const pulse=multiplayer.indexOf("functions.invoke('heartbeat-world-session'",multiplayer.indexOf('function netJoin'));
  assert.ok(pulse>=0&&join>pulse);
  assert.match(multiplayer,/netServerHostId=pulse\.data\.heartbeat\.host_user_id/);
  assert.match(multiplayer,/netLastHeartbeatAt=Date\.now\(\)/);
});


test('autorização de broadcasts retorna a chave do peer ativo e limita requester/sender à sessão e epoch',()=>{
  const migration=fs.readFileSync('supabase/migrations/20261224015005_add_peer_level_sync_state.sql','utf8');
  for(const part of [
    'public.authorize_world_message_peer','p_requester_user_id','p_requester_peer_id','p_peer_id','p_message_type','synced_epoch',
    "status in ('active','recovering') and epoch=p_epoch",
    'epoch=v_session.epoch',"last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds'",
    "member_status='online'",'public_key',
    'revoke all on function public.authorize_world_message_peer',
    'grant execute on function public.authorize_world_message_peer'
  ]) assert.ok(migration.includes(part),part);
});

test('endpoint de autorização de broadcasts autentica JWT e não aceita identidade fornecida pelo cliente',()=>{
  const endpoint=fs.readFileSync('supabase/functions/authorize-world-message-peer/index.ts','utf8');
  for(const part of [
    'authClient.auth.getUser(match[1])',
    'p_requester_user_id: authData.user.id',
    'admin.rpc("authorize_world_message_peer"',
    'p_message_type: messageType',
    'p_requester_peer_id: requesterPeerId',
    'data.public_key'
  ]) assert.ok(endpoint.includes(part),part);
  assert.ok(!endpoint.includes('body.user_id'));
});


test('broadcasts blk, ps e tm são assinados com sequência monotônica antes do envio',()=>{
  for(const part of [
    "new Set(['blk','ps','tm','hello','ack','full','transfer_fail','snap_ready','bye','resync_hello','sync_complete'])",
    'netSendAuthQueue.then(async()=>',
    'seq:++netAuthSeq',
    'MBPeerCrypto.sign(netPeerKeyPair.privateKey,payload)',
    'payload.auth={session_id:netSessionId,epoch:netEpoch,seq:payload.seq,signature}',
    'NET_AUTH_MESSAGE_TYPES.has(clean.t)'
  ]) assert.ok(multiplayer.includes(part),part);
  assert.ok(multiplayer.indexOf('netSendAuthQueue.then(async()=>')<multiplayer.indexOf('function netSend(m)'));
});

test('receptor autentica remetente no servidor, valida assinatura, sessão, epoch e replay antes de despachar',()=>{
  for(const part of [
    "functions.invoke('authorize-world-message-peer'",
    'binding.session_id!==netSessionId',
    'binding.peer_id!==peerId',
    'binding.epoch!==epoch',
    'message_type:messageType',
    'MBPeerCrypto.verify(binding.public_key,netAuthPayload(message),auth.signature)',
    'auth.seq<=last',
    'netAuthLastSeq.set(message.f,auth.seq)',
    "(message.t==='tm'||message.t==='full'||message.t==='transfer_fail')&&binding.user_id!==netServerHostId",
    'if(NET_AUTH_MESSAGE_TYPES.has(m.t)&&!await netVerifyAuthenticatedMessage(m))return;',
    'netDispatch(m);'
  ]) assert.ok(multiplayer.includes(part),part);
  assert.match(multiplayer,/netRecvQueues\.get\(peer\)\|\|Promise\.resolve\(\)/);
});

test('tipos de broadcast mutáveis não são aplicados por caminho alternativo sem autenticação',()=>{
  assert.match(multiplayer,/ch\.on\('broadcast',\{event:'m'\},ev=>netQueueRecv\(ev\.payload\)\)/);
  assert.match(multiplayer,/case 'blk':.*netApplyBlocks\(m\)/);
  assert.match(multiplayer,/case 'ps':if\(netReady\)netPeer\(m\)/);
  assert.match(multiplayer,/case 'tm':if\(netReady&&!netHost/);
});


test('fila de assinaturas invalida operações pendentes ao sair ou perder a conexão',()=>{
  assert.ok(multiplayer.includes('netAuthGeneration++;netFlushGeneration++;netFlushBusy=false;netAuthSeq=0;netSendAuthQueue=Promise.resolve();'));
  assert.ok(multiplayer.includes('const generation=netAuthGeneration;'));
  assert.ok(multiplayer.includes('if(generation!==netAuthGeneration)return false;'));
  assert.match(multiplayer,/async function netLeave\(notify=true\)[\s\S]*?netAuthGeneration\+\+/);
  assert.match(multiplayer,/function netFailConnection\([\s\S]*?netAuthGeneration\+\+/);
  assert.match(multiplayer,/async function netLeave\(notify=true\)[\s\S]*?netFlushGeneration\+\+;netFlushBusy=false/);
  assert.match(multiplayer,/function netFailConnection\([\s\S]*?netFlushGeneration\+\+;netFlushBusy=false/);
});


test('netFlush preserva blocos e portas quando a entrega autenticada falha',async()=>{
  const start=multiplayer.indexOf('async function netFlush(){');
  const end=multiplayer.indexOf('\n// ---------- outros jogadores ----------',start);
  assert.ok(start>=0&&end>start);
  const source=multiplayer.slice(start,end);
  const netQ=new Set([0]),netDr=[{cells:[],s:1}],B=new Uint8Array([2]),netLast=new Uint8Array([1]);
  const context={netFlushBusy:false,netFlushGeneration:0,netQ,netDr,B,netLast,netSend:async()=>false};
  vm.runInNewContext(source+';globalThis.__flush=netFlush;',context);
  await context.__flush();
  assert.equal(netQ.has(0),true);
  assert.equal(netLast[0],1);
  assert.equal(netDr.length,1);
});

test('netFlush confirma alterações somente após todos os lotes serem enviados',async()=>{
  const start=multiplayer.indexOf('async function netFlush(){');
  const end=multiplayer.indexOf('\n// ---------- outros jogadores ----------',start);
  assert.ok(start>=0&&end>start);
  const source=multiplayer.slice(start,end);
  const netQ=new Set([0]),netDr=[{cells:[],s:1}],B=new Uint8Array([2]),netLast=new Uint8Array([1]);
  const sent=[];
  const context={netFlushBusy:false,netFlushGeneration:0,netQ,netDr,B,netLast,netSend:async m=>{sent.push(m);return true;}};
  vm.runInNewContext(source+';globalThis.__flush=netFlush;',context);
  await context.__flush();
  assert.equal(sent.length,1);
  assert.equal(netQ.has(0),false);
  assert.equal(netLast[0],2);
  assert.equal(netDr.length,0);
});

test('netFlush não apaga uma alteração mais recente feita durante o envio',async()=>{
  const start=multiplayer.indexOf('async function netFlush(){');
  const end=multiplayer.indexOf('\n// ---------- outros jogadores ----------',start);
  assert.ok(start>=0&&end>start);
  const source=multiplayer.slice(start,end);
  const netQ=new Set([0]),netDr=[],B=new Uint8Array([2]),netLast=new Uint8Array([1]);
  let resolveSend;
  const context={netFlushBusy:false,netFlushGeneration:0,netQ,netDr,B,netLast,netSend:()=>new Promise(resolve=>{resolveSend=resolve;})};
  vm.runInNewContext(source+';globalThis.__flush=netFlush;',context);
  const pending=context.__flush();
  B[0]=3;netQ.add(0);
  resolveSend(true);
  await pending;
  assert.equal(netLast[0],2);
  assert.equal(netQ.has(0),true);
});


test('netFlush ignora uma entrega concluída depois que a sala foi invalidada',async()=>{
  const start=multiplayer.indexOf('async function netFlush(){');
  const end=multiplayer.indexOf('\n// ---------- outros jogadores ----------',start);
  assert.ok(start>=0&&end>start);
  const source=multiplayer.slice(start,end);
  const netQ=new Set([0]),netDr=[],B=new Uint8Array([2]),netLast=new Uint8Array([1]);
  let resolveSend;
  const context={netFlushBusy:false,netFlushGeneration:0,netQ,netDr,B,netLast,netSend:()=>new Promise(resolve=>{resolveSend=resolve;})};
  vm.runInNewContext(source+';globalThis.__flush=netFlush;',context);
  const pending=context.__flush();
  context.netFlushGeneration++;context.netFlushBusy=false;
  netQ.clear();netDr.length=0;B[0]=3;netLast[0]=3;netQ.add(0);
  resolveSend(true);
  await pending;
  assert.equal(netLast[0],3);
  assert.equal(netQ.has(0),true);
});


test('netFlush divide portas em lotes de no máximo 100 registros',async()=>{
  const start=multiplayer.indexOf('async function netFlush(){');
  const end=multiplayer.indexOf('// ---------- outros jogadores ----------',start);
  assert.ok(start>=0&&end>start);
  const source=multiplayer.slice(start,end);
  const netQ=new Set(),netDr=Array.from({length:205},()=>({cells:[],s:1}));
  const B=new Uint8Array([0]),netLast=new Uint8Array([0]),sent=[];
  const context={netFlushBusy:false,netFlushGeneration:0,netQ,netDr,B,netLast,netSend:async m=>{sent.push(m);return true;}};
  vm.runInNewContext(source+';globalThis.__flush=netFlush;',context);
  await context.__flush();
  assert.deepEqual(sent.map(m=>m.dr.length),[100,100,5]);
  assert.equal(netDr.length,0);
});


test('mensagens de controle sensíveis exigem assinatura e autorização antes do despacho',()=>{
  assert.match(multiplayer,/new Set\(\['blk','ps','tm','hello','ack','full','transfer_fail','snap_ready','bye','resync_hello','sync_complete'\]\)/);
  assert.match(multiplayer,/if\(NET_AUTH_MESSAGE_TYPES\.has\(m\.t\)&&!await netVerifyAuthenticatedMessage\(m\)\)return/);
  assert.match(multiplayer,/binding\.user_id!==netServerHostId/);
  assert.match(multiplayer,/netLeaving&&m\.t!=='bye'/);
  assert.match(multiplayer,/async function netLeave\(notify=true\)[\s\S]*?await Promise\.race\(\[netSend\(\{t:'bye'\}\),netSleep\(700\)\]\)/);
  assert.match(multiplayer,/async function netLeave\(notify=true\)\{[\s\S]*?const generation=netAuthGeneration;[\s\S]*?if\(generation!==netAuthGeneration\)return/);
  assert.match(multiplayer,/case 'bye':if\(!netHost&&m\.f===netHostId\)\{netLeave\(false\)/);
});


test('assinaturas reais protegem controles, bloqueiam replay e restringem mensagens de host',async()=>{
  const {webcrypto}=await import('node:crypto');
  const context=vm.createContext({TextEncoder,Uint8Array,btoa,atob,crypto:webcrypto});
  vm.runInContext(fs.readFileSync('js/net/peer-crypto.js','utf8'),context);
  const api=context.MBPeerCrypto,pair=await api.createKeyPair();
  const session='123e4567-e89b-42d3-a456-426614174000';
  let binding={user_id:'member-user',public_key:pair.publicKey};
  Object.assign(context,{netSessionId:session,netEpoch:4,netServerHostId:'host-user',netAuthLastSeq:new Map(),MBPeerCrypto:api,netAuthorizeMessagePeer:async()=>binding,testPrivateKey:pair.privateKey});
  const payloadSource=multiplayer.match(/function netAuthPayload\(message\)\{[\s\S]*?\n\}/)?.[0];
  const verifySource=multiplayer.match(/async function netVerifyAuthenticatedMessage\(message\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(payloadSource&&verifySource);
  vm.runInContext(payloadSource+'\n'+verifySource+`;globalThis.__verify=netVerifyAuthenticatedMessage;globalThis.__signed=async(t,seq)=>{const message={t,f:'peer01',to:'local01',session_id:netSessionId,epoch:4,seq};const signature=await MBPeerCrypto.sign(testPrivateKey,message);return {...message,auth:{session_id:netSessionId,epoch:4,seq,signature}};};`,context);
  const hello=await context.__signed('hello',1);
  assert.equal(await context.__verify(hello),true);
  assert.equal(await context.__verify(hello),false);
  const bye=await context.__signed('bye',2);
  assert.equal(await context.__verify(bye),true);
  const full=await context.__signed('full',3);
  assert.equal(await context.__verify(full),false);
  binding={user_id:'host-user',public_key:pair.publicKey};
  assert.equal(await context.__verify(full),true);
  const tampered=await context.__signed('bye',4);
  tampered.to='attacker';
  assert.equal(await context.__verify(tampered),false);
  const wrongSession=await context.__signed('bye',4);
  wrongSession.session_id='123e4567-e89b-42d3-a456-426614174001';
  assert.equal(await context.__verify(wrongSession),false);
  const time=await context.__signed('tm',4);
  assert.equal(await context.__verify(time),true);
});


test('rollback de snapshot preserva filas locais quando a construção do mundo falha',async()=>{
  const {webcrypto}=await import('node:crypto');
  const bytes=new Uint8Array(16).fill(7),decodedBlocks=new Uint8Array([1,2,3,4]);
  const digest=await webcrypto.subtle.digest('SHA-256',bytes);
  const checksum=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  const originalBlocks=new Uint8Array([14,15,1,2]);
  const originalDoors=[{cells:[[0,0,0],[0,1,0],[0,0,1],[0,1,1],[0,0,2],[0,1,2]],s:1}];
  const originalChests={'0,0,0':{wood:3}};
  const originalWater=[{x:0,y:1,z:0,v:2}];
  const originalFire=[{x:0,y:0,z:0}],originalLamps=[{x:1,y:0,z:0}];
  const netQ=new Set([2]),netDr=[{cells:[[0,0,0]],s:-1}];
  const W=1,D=2;let water=originalWater.slice(),buildCalls=0;
  const context={
    Uint8Array,crypto:webcrypto,console,JSON,Math,Number,Array,Object,Error,queueMicrotask,
    B:originalBlocks.slice(),W:1,H:2,D:2,SEED:7,hm:[0,0],
    doors:originalDoors.map(x=>JSON.parse(JSON.stringify(x))),chests:JSON.parse(JSON.stringify(originalChests)),
    fires:originalFire.slice(),lamps:originalLamps.slice(),water,dayT:.25,
    P:{x:4,y:5,z:6,yaw:1},inv:{wood:8},hp:7,food:6,air:5,fallMax:4,meat:3,apples:2,cooked:1,cur:0,
    netOn:true,netReady:true,netHost:true,netCurrentUserId:'user-1',netServerHostId:'user-1',
    netEpoch:2,netSessionId:'123e4567-e89b-42d3-a456-426614174000',netApply:false,
    netLast:originalBlocks.slice(),netQ,netDr,netOkId:()=>true,idx:(x,y,z)=>x+W*(z+D*y),
    MBWorldSnapshot:{maxBytes:1024,decode:()=>({blocks:decodedBlocks,metadata:{
      seed:7,dimensions:{width:1,height:2,depth:2},session_id:'123e4567-e89b-42d3-a456-426614174000',
      epoch:1,revision:1,doors:[],chests:{},water:[{x:9}],dayT:.8
    }}),validateRecovery:()=>true},
    waterToSave:()=>water.slice(),waterResetForRestore:()=>{water=[];context.water=water;},
    waterFromSave:value=>{water=value.slice();context.water=water;},
    netDoorRec:value=>context.doors.push(value),
    removeFire:(x,y,z)=>{context.fires=context.fires.filter(f=>f.x!==x||f.y!==y||f.z!==z);},
    addFire:(x,y,z)=>context.fires.push({x,y,z}),
    addLamp:(x,y,z)=>context.lamps.push({x,y,z}),
    build:(onProgress,onDone,onError)=>{buildCalls++;if(buildCalls===1){queueMicrotask(()=>onError(new Error('forced async build failure')));return;}if(onDone)Promise.resolve().then(()=>{assert.equal(context.__mbSnapshotRestoreBusy,true);onDone();});}
  };
  context.window=context;
  vm.createContext(context);
  vm.runInContext(recoverySource,context);
  const expected={session_id:context.netSessionId,target_epoch:2,size_bytes:bytes.length,checksum};
  await assert.rejects(context.netRestoreRecoverySnapshot(bytes,expected),/forced async build failure/);
  assert.equal(context.__mbSnapshotRestoreBusy,false);
  assert.deepEqual(Array.from(context.B),Array.from(originalBlocks));
  assert.deepEqual(JSON.parse(JSON.stringify(context.doors)),originalDoors);
  assert.deepEqual(JSON.parse(JSON.stringify(context.chests)),originalChests);
  assert.deepEqual(context.water,originalWater);
  assert.equal(context.dayT,.25);
  assert.deepEqual(JSON.parse(JSON.stringify(context.P)),{x:4,y:5,z:6,yaw:1});
  assert.deepEqual(JSON.parse(JSON.stringify(context.inv)),{wood:8});
  assert.deepEqual([...context.netQ],[2]);
  assert.deepEqual(context.netDr,netDr);
  assert.equal(context.netApply,false);

  const restored=await context.netRestoreRecoverySnapshot(bytes,expected);
  assert.equal(context.__mbSnapshotRestoreBusy,false);
  assert.deepEqual(Array.from(context.B),[1,2,3,4]);
  assert.deepEqual(context.doors,[]);
  assert.deepEqual(context.chests,{});
  assert.deepEqual(context.water,[{x:9}]);
  assert.equal(context.dayT,.8);
  assert.deepEqual(JSON.parse(JSON.stringify(context.P)),{x:4,y:5,z:6,yaw:1});
  assert.deepEqual(JSON.parse(JSON.stringify(context.inv)),{wood:8});
  assert.equal(context.netQ.size,0);
  assert.equal(context.netDr.length,0);
  assert.equal(restored.ok,true);
  assert.equal(restored.snapshot_epoch,1);
  assert.equal(restored.snapshot_revision,1);
  assert.equal(restored.target_epoch,2);
});


test('retomada de recuperação só reativa a presença do host já eleito, sem nova eleição ou ativação',()=>{
  const migration=fs.readFileSync('supabase/migrations/20261210120000_add_resumable_world_host_recovery.sql','utf8');
  const endpoint=fs.readFileSync('supabase/functions/manage-world-host/index.ts','utf8');
  for(const part of [
    'public.resume_world_host_recovery',
    "v_session.status <> 'recovering'",
    'v_session.host_user_id <> p_user_id',
    'v_session.epoch <> p_expected_epoch',
    'left_at is null',
    "set member_status = 'online'",
    'last_seen_at = pg_catalog.clock_timestamp()',
    'revoke all on function public.resume_world_host_recovery',
    'grant execute on function public.resume_world_host_recovery'
  ]) assert.ok(migration.includes(part),part);
  assert.match(endpoint,/action === "resume"/);
  assert.match(endpoint,/admin\.rpc\("resume_world_host_recovery"/);
  assert.match(endpoint,/p_user_id: authData\.user\.id/);
  assert.match(endpoint,/p_expected_epoch: expectedEpoch/);
  assert.match(endpoint,/data\.ok !== true/);
  assert.match(endpoint,/authClient\.auth\.getUser\(match\[1\]\)/);
});


test('retomada por código de sala revela a sessão somente ao host eleito e exige estado recovering',()=>{
  const migration=fs.readFileSync('supabase/migrations/20261210130000_add_recovery_resume_by_room_code.sql','utf8');
  const endpoint=fs.readFileSync('supabase/functions/manage-world-host/index.ts','utf8');
  for(const part of [
    'public.resume_world_host_recovery_by_code',
    "v_session.status <> 'recovering'",
    'v_session.host_user_id <> p_user_id',
    'v_session.session_id',
    'v_session.seed',
    'v_session.epoch',
    'left_at is null',
    "set member_status = 'online'",
    'revoke all on function public.resume_world_host_recovery_by_code',
    'grant execute on function public.resume_world_host_recovery_by_code'
  ]) assert.ok(migration.includes(part),part);
  assert.match(endpoint,/action === "resume_by_room_code"/);
  assert.match(endpoint,/admin\.rpc\("resume_world_host_recovery_by_code"/);
  assert.match(endpoint,/p_user_id: authData\.user\.id/);
  assert.match(endpoint,/p_room_code: roomCode/);
  assert.match(endpoint,/!\/\^\[A-Z0-9\]\{4,8\}\$\//);
});


test('retomada pelo código da sala exige o anfitrião eleito e mantém sessão na época recovering',()=>{
  const migration=fs.readFileSync('supabase/migrations/20261210130000_add_recovery_resume_by_room_code.sql','utf8');
  const endpoint=fs.readFileSync('supabase/functions/manage-world-host/index.ts','utf8');
  for(const part of [
    'public.resume_world_host_recovery_by_code',
    "v_session.status <> 'recovering'",
    'v_session.host_user_id <> p_user_id',
    'where room_code = p_room_code',
    'and user_id = p_user_id',
    'and left_at is null',
    "set member_status = 'online'",
    'epoch', 'revision', "'recovering'",
    'revoke all on function public.resume_world_host_recovery_by_code',
    'grant execute on function public.resume_world_host_recovery_by_code'
  ]) assert.ok(migration.includes(part),part);
  assert.match(endpoint,/action === "resume_by_room_code"/);
  assert.match(endpoint,/admin\.rpc\("resume_world_host_recovery_by_code"/);
  assert.match(endpoint,/p_user_id: authData\.user\.id/);
  assert.match(endpoint,/p_room_code: roomCode/);
  assert.match(endpoint,/roomCode = typeof body\.room_code === "string" \? body\.room_code\.trim\(\)\.toUpperCase\(\) : "";/);
});


test('snapshot automático expõe salvamento imediato verificável para a etapa de recuperação',()=>{
  const source=fs.readFileSync('js/net/snapshot-auto.js','utf8');
  assert.match(source,/window\.netSaveWorldSnapshotNow=async function\(\)/);
  assert.ok(source.includes('const result=await save(true)'));
  assert.match(source,/if\(!result\|\|result\.ok!==true\)throw new Error/);
  assert.match(source,/return \{ok:true,skipped:false,epoch:done\.epoch,revision:done\.next_revision/);
  assert.match(source,/return \{ok:false,error:String\(error&&error\.message\|\|error\)\}/);
  assert.match(source,/currentFingerprint===lastFingerprint\)return \{ok:true,skipped:true/);
});


test('cliente retoma recuperação somente como host eleito e confirma a nova época após salvar snapshot',()=>{
 const source=fs.readFileSync('js/net/multiplayer.js','utf8');
 const html=fs.readFileSync('index.html','utf8');
 assert.match(source,/action:'resume_by_room_code',room_code:netCode/);
 assert.match(source,/state\.host_user_id!==netCurrentUserId/);
 assert.match(source,/state\.status!=='recovering'/);
 assert.match(source,/heartbeat\.host_user_id!==netCurrentUserId/);
 assert.match(source,/netDownloadRecoverySnapshot\(lookup\.data\.snapshot,netEpoch\)/);
 assert.match(source,/netRestoreRecoverySnapshot\(recovered\.bytes,recovered\.expected\)/);
 assert.match(source,/netSaveWorldSnapshotNow\(\)/);
 const save=source.indexOf('netSaveWorldSnapshotNow()',source.indexOf('async function netResumeRecoveryFlow'));
 const complete=source.indexOf("action:'complete_recovery'",save);
 assert.ok(save>=0&&complete>save,'só confirma a nova época depois de salvar o snapshot');
 assert.match(source,/netRecoveryAuto/);
 assert.match(html,/id="nresume"/);
});


test('retomada por código não exige session_id do cliente e mantém UUID obrigatório nas demais ações',()=>{
  const endpoint=fs.readFileSync('supabase/functions/manage-world-host/index.ts','utf8');
  assert.match(endpoint,/const action = body\.action;/);
  assert.match(endpoint,/action !== "resume_by_room_code" && !uuidPattern\.test\(sessionId\)/);
  assert.match(endpoint,/if \(action === "resume_by_room_code"\)/);
  assert.match(endpoint,/admin\.rpc\("resume_world_host_recovery_by_code"/);
});


test('retomada converte seed textual do banco em inteiro validado antes de comparar o mundo',()=>{
  const source=fs.readFileSync('js/net/multiplayer.js','utf8');
  const schema=fs.readFileSync('supabase/migrations/20261208185543_create_private_world_storage.sql','utf8');
  assert.match(schema,/seed text not null/);
  assert.ok(source.includes(String.raw`&&/^\d{1,7}$/.test(state.seed)?`));
  assert.match(source,/Number\.isSafeInteger\(recoverySeed\)/);
  assert.match(source,/recoverySeed<1\|\|recoverySeed>900/);
  assert.match(source,/if\(recoverySeed!==SEED\)/);
});


test('URL de retomada carrega a seed do servidor sem confundir recuperação com entrada normal',()=>{
  const terrain=fs.readFileSync('js/world/terrain.js','utf8');
  const multiplayer=fs.readFileSync('js/net/multiplayer.js','utf8');
  assert.match(terrain,/NETSEEDROOM=NETQ\.get\('sala'\)\|\|NETQ\.get\('recover'\)/);
  assert.match(terrain,/NETSEEDROOM&&Number\.isInteger\(\+NETQ\.get\('seed'\)\)/);
  assert.match(multiplayer,/location\.replace\(location\.pathname\+'\?recover='/);
  assert.match(multiplayer,/netRecoveryAuto=new URLSearchParams\(location\.search\)\.get\('recover'\)/);
});


test('restauração aguarda a reconstrução assíncrona e não duplica fogo ou lâmpadas',()=>{
  const recovery=fs.readFileSync('js/net/snapshot-recovery.js','utf8');
  assert.match(recovery,/async function restoreShared\(decoded,meta\)/);
  assert.match(recovery,/await new Promise\(\(resolve,reject\)=>\{try\{build\(null,resolve,reject\);\}/);
  assert.match(recovery,/await restoreShared\(decoded,meta\)/);
  assert.match(recovery,/await restoreShared\(\{blocks:backup\.blocks\}/);
  assert.doesNotMatch(recovery,/for\(let i=0;i<B\.length;i\+\+\).*addFire/);
});


test('fluxo de retomada aceita seed textual válida e executa heartbeat, download, restore e novo snapshot',async()=>{
  const source=fs.readFileSync('js/net/multiplayer.js','utf8');
  const match=source.match(/async function netResumeRecoveryFlow\(\)\{[\s\S]*?\n\}/);
  assert.ok(match,'função de retomada encontrada');
  const calls=[];
  const context={
    netStatus:()=>{},netCode:'ABCDE',netCurrentUserId:'user-host',SEED:42,
    netPeerPublicKey:null,netId:'abc123',netCh:{},netQ:new Set(),netDr:[],netSessionId:'',netEpoch:0,netRevision:0,
    netServerHostId:'',netLastHeartbeatAt:0,netHost:false,netReady:false,
    netCl:{
      auth:{getSession:async()=>({data:{session:{access_token:'jwt'}}})},
      functions:{invoke:async(name,args)=>{
        calls.push({name,args});
        if(name==='manage-world-host'&&args.body.action==='complete_recovery')return{data:{ok:true,result:{ok:true,status:'active',epoch:2,peer_id:'abc123'}}};
        if(name==='manage-world-host')return{data:{ok:true,result:{ok:true,status:'recovering',room_code:'ABCDE',
          host_user_id:'user-host',session_id:'123e4567-e89b-42d3-a456-426614174000',epoch:2,revision:4,seed:'42'}}};
        if(name==='heartbeat-world-session')return{data:{ok:true,heartbeat:{session_id:'123e4567-e89b-42d3-a456-426614174000',
          host_user_id:'user-host',epoch:2,revision:4}}};
        if(name==='download-world-snapshot')return{data:{ok:true,found:true,snapshot:{snapshot_id:'snapshot-1'}}};
        throw new Error('chamada inesperada: '+name);
      }}
    },
    netStartHeartbeat:()=>calls.push({name:'start-heartbeat'}),
    netRefresh:()=>{},netDownloadRecoverySnapshot:async()=>({bytes:new Uint8Array([1]),expected:{target_epoch:2}}),
    netRestoreRecoverySnapshot:async()=>({ok:true}),
    netSaveWorldSnapshotNow:async()=>{assert.equal(context.window.__mbRecoveryInProgress,true);return{ok:true,epoch:2,snapshot_id:'snapshot-2'};},
    toast:()=>{},netFailConnection:message=>{throw new Error('falha inesperada: '+message);},
    location:{pathname:'/Mini-Blocos/'},window:{},console,Date,Number,String,Object,Error,encodeURIComponent
  };
  vm.createContext(context);
  vm.runInContext(match[0],context);
  await context.netResumeRecoveryFlow();
  assert.equal(context.netHost,true);
  assert.equal(context.netReady,true);
  assert.equal(context.netEpoch,2);
  assert.equal(context.netSessionId,'123e4567-e89b-42d3-a456-426614174000');
  assert.equal(context.window.__mbRecoveryInProgress,false);
  assert.ok(calls.some(x=>x.name==='heartbeat-world-session'));
  assert.ok(calls.some(x=>x.name==='download-world-snapshot'));
  assert.ok(calls.some(x=>x.name==='start-heartbeat'));
  assert.ok(!calls.some(x=>x.name==='complete-world-host-recovery'));
});

test('retomada redireciona para o terreno da seed oficial antes de iniciar heartbeat',async()=>{
  const source=fs.readFileSync('js/net/multiplayer.js','utf8');
  const match=source.match(/async function netResumeRecoveryFlow\(\)\{[\s\S]*?\n\}/);
  assert.ok(match);
  const calls=[];
  const context={
    netStatus:()=>{},netCode:'ABCDE',netCurrentUserId:'user-host',SEED:7,netPeerPublicKey:null,netId:'abc123',
    netSessionId:'',netEpoch:0,netRevision:0,netServerHostId:'',netLastHeartbeatAt:0,netHost:false,netReady:false,
    netCl:{auth:{getSession:async()=>({data:{session:{access_token:'jwt'}}})},
      functions:{invoke:async()=>({data:{ok:true,result:{ok:true,status:'recovering',room_code:'ABCDE',
        host_user_id:'user-host',session_id:'123e4567-e89b-42d3-a456-426614174000',epoch:2,revision:4,seed:'42'}}})}},
    netStartHeartbeat:()=>calls.push('heartbeat-started'),netRefresh:()=>{},netDownloadRecoverySnapshot:async()=>{throw Error('não deveria baixar');},
    netRestoreRecoverySnapshot:async()=>({ok:true}),netSaveWorldSnapshotNow:async()=>({ok:true,epoch:2}),
    toast:()=>{},netFailConnection:message=>{throw new Error('falha inesperada: '+message);},
    location:{pathname:'/Mini-Blocos/',replace:url=>calls.push(url)},window:{},console,Date,Number,String,Object,Error,encodeURIComponent
  };
  vm.createContext(context);
  vm.runInContext(match[0],context);
  await context.netResumeRecoveryFlow();
  assert.equal(calls[0],'/Mini-Blocos/?recover=ABCDE&seed=42');
  assert.ok(!calls.includes('heartbeat-started'));
  assert.equal(context.window.__mbRecoveryInProgress,false);
});


test('snapshot automático não captura um mundo enquanto a restauração ainda está reconstruindo chunks',()=>{
  const recovery=fs.readFileSync('js/net/snapshot-recovery.js','utf8');
  const automatic=fs.readFileSync('js/net/snapshot-auto.js','utf8');
  assert.match(recovery,/g\.__mbSnapshotRestoreBusy=true/);
  assert.match(recovery,/g\.__mbSnapshotRestoreBusy=false/);
  assert.match(automatic,/window\.__mbSnapshotRestoreBusy===true/);
  assert.ok(automatic.includes('function eligible(allowRecovery=false)'));
  assert.ok(automatic.includes('window.__mbRecoveryInProgress===true&&!allowRecovery'));
  assert.ok(automatic.includes('const result=await save(true)'));
});


test('build encaminha erros que acontecem dentro do requestAnimationFrame ao callback de erro',async()=>{
  const chunks=fs.readFileSync('js/render/chunks.js','utf8');
  const match=chunks.match(/function build\(onProgress,onDone,onError\)\{[\s\S]*?\n\}/);
  assert.ok(match,'build com callback de erro encontrado');
  let chunkCalls=0,completed=false;
  const context={
    W:32,D:16,H:1,CS:16,WD:512,B:new Uint8Array(512),Math,
    idx:(x,y,z)=>x+32*(z+16*y),spawnSpot:()=>[8,8],
    performance:{now:()=>0},queueMicrotask,requestAnimationFrame:fn=>queueMicrotask(fn),
    window:{},location:{search:''},URLSearchParams,
    addFire:()=>{},addLamp:()=>{},
    buildChunk:(cx)=>{chunkCalls++;if(cx===1)throw new Error('falha de chunk em frame');}
  };
  vm.createContext(context);
  vm.runInContext(match[0],context);
  const error=await new Promise(resolve=>{
    context.build(null,()=>{completed=true;},resolve);
  });
  assert.equal(error.message,'falha de chunk em frame');
  assert.equal(completed,false);
  assert.equal(chunkCalls,2);
});


test('autosnapshot periódico fica bloqueado durante recovery, mas a gravação explícita da nova época é permitida',()=>{
  const source=fs.readFileSync('js/net/snapshot-auto.js','utf8');
  const match=source.match(/function eligible\(allowRecovery=false\)\{[\s\S]*?\n \}/);
  assert.ok(match,'elegibilidade parametrizada encontrada');
  const context={
    window:{__mbRecoveryInProgress:true,__mbSnapshotRestoreBusy:false},
    document:{visibilityState:'visible'},stopped:false,
    netOn:true,netReady:true,netHost:true,
    netSessionId:'123e4567-e89b-42d3-a456-426614174000',netEpoch:2,netRevision:4,
    netCurrentUserId:'host-user',netServerHostId:'host-user',netLastHeartbeatAt:Date.now(),
    netCl:{},netBuildWorldSnapshot:()=>new Uint8Array(16),MBWorldSnapshot:{},
    Date,Number,MAX_AGE:45000
  };
  vm.createContext(context);
  vm.runInContext(match[0]+';globalThis.__eligible=eligible;',context);
  assert.equal(context.__eligible(),false);
  assert.equal(context.__eligible(true),true);
  context.window.__mbSnapshotRestoreBusy=true;
  assert.equal(context.__eligible(true),false);
});


test('falhas em download, restauração e snapshot não concluem a recuperação e liberam o bloqueio',async t=>{
  const source=fs.readFileSync('js/net/multiplayer.js','utf8');
  const match=source.match(/async function netResumeRecoveryFlow\(\)\{[\s\S]*?\n\}/);
  assert.ok(match,'fluxo de recuperação encontrado');
  for(const failurePoint of ['download','restore','save']){
    await t.test(failurePoint,async()=>{
      const calls=[];
      let failures=0,successToasts=0;
      const context={
        netStatus:()=>{},netCode:'ABCDE',netCurrentUserId:'user-host',SEED:42,
        netPeerPublicKey:null,netId:'abc123',netCh:null,netSessionId:'',netEpoch:0,netRevision:0,
        netServerHostId:'',netLastHeartbeatAt:0,netHost:false,netReady:false,netCh:null,
        netCl:{
          auth:{getSession:async()=>({data:{session:{access_token:'jwt'}}})},
          functions:{invoke:async(name)=>{
            calls.push(name);
            if(name==='manage-world-host')return{data:{ok:true,result:{ok:true,status:'recovering',room_code:'ABCDE',
              host_user_id:'user-host',session_id:'123e4567-e89b-42d3-a456-426614174000',epoch:2,revision:4,seed:'42'}}};
            if(name==='heartbeat-world-session')return{data:{ok:true,heartbeat:{session_id:'123e4567-e89b-42d3-a456-426614174000',
              host_user_id:'user-host',epoch:2,revision:4}}};
            if(name==='download-world-snapshot')return{data:{ok:true,found:true,snapshot:{snapshot_id:'snapshot-1'}}};
            throw new Error('chamada inesperada: '+name);
          }}
        },
        netStartHeartbeat:()=>{},netRefresh:()=>{},
        netDownloadRecoverySnapshot:async()=>{
          if(failurePoint==='download')throw new Error('download interrompido');
          return{bytes:new Uint8Array([1]),expected:{target_epoch:2}};
        },
        netRestoreRecoverySnapshot:async()=>{
          if(failurePoint==='restore')throw new Error('restauração interrompida');
          return{ok:true};
        },
        netSaveWorldSnapshotNow:async()=>{
          if(failurePoint==='save')throw new Error('gravação interrompida');
          return{ok:true,epoch:2,snapshot_id:'snapshot-2'};
        },
        toast:()=>{successToasts++;},
        netFailConnection:()=>{failures++;context.netHost=false;context.netReady=false;},
        location:{pathname:'/Mini-Blocos/'},window:{},console,Date,Number,String,Object,Error,encodeURIComponent
      };
      vm.createContext(context);
      vm.runInContext(match[0],context);
      await context.netResumeRecoveryFlow();
      assert.equal(failures,1,'falha de conexão deve ser sinalizada');
      assert.equal(successToasts,0,'não deve anunciar recuperação concluída');
      assert.equal(context.window.__mbRecoveryInProgress,false,'bloqueio de recovery deve ser liberado');
      assert.ok(!calls.includes('complete-world-host-recovery'),'não deve concluir a sessão');
      if(failurePoint==='download'){
        assert.ok(calls.includes('download-world-snapshot'));
      }else if(failurePoint==='restore'){
        assert.ok(calls.includes('download-world-snapshot'));
      }else{
        assert.ok(calls.includes('download-world-snapshot'));
      }
    });
  }
});


test('nova tentativa retoma a mesma época após falha sem iniciar outra eleição',async()=>{
  const source=fs.readFileSync('js/net/multiplayer.js','utf8');
  const match=source.match(/async function netResumeRecoveryFlow\(\)\{[\s\S]*?\n\}/);
  assert.ok(match,'fluxo de retomada encontrado');
  const calls=[],resumeEpochs=[];
  let downloads=0,saves=0,failures=0;
  const context={
    netStatus:()=>{},netCode:'ABCDE',netCurrentUserId:'user-host',SEED:42,
    netPeerPublicKey:null,netId:'abc123',netCh:{},netQ:new Set(),netDr:[],netSessionId:'',netEpoch:0,netRevision:0,
    netServerHostId:'',netLastHeartbeatAt:0,netHost:false,netReady:false,netOn:true,
    netCl:{
      auth:{getSession:async()=>({data:{session:{access_token:'jwt'}}})},
      functions:{invoke:async(name,args)=>{
        calls.push({name,args});
        if(name==='manage-world-host'&&args.body.action==='complete_recovery')return{data:{ok:true,result:{ok:true,status:'active',epoch:2,peer_id:'abc123'}}};
        if(name==='manage-world-host'){
          resumeEpochs.push(2);
          return{data:{ok:true,result:{ok:true,status:'recovering',room_code:'ABCDE',host_user_id:'user-host',
            session_id:'123e4567-e89b-42d3-a456-426614174000',epoch:2,revision:4,seed:'42'}}};
        }
        if(name==='heartbeat-world-session')return{data:{ok:true,heartbeat:{session_id:'123e4567-e89b-42d3-a456-426614174000',
          host_user_id:'user-host',epoch:2,revision:4}}};
        if(name==='download-world-snapshot')return{data:{ok:true,found:true,snapshot:{snapshot_id:'snapshot-1'}}};
        throw new Error('chamada inesperada: '+name);
      }}
    },
    netStartHeartbeat:()=>{},netRefresh:()=>{},
    netDownloadRecoverySnapshot:async()=>{
      downloads++;
      if(downloads===1)throw new Error('interrupção temporária');
      return{bytes:new Uint8Array([1]),expected:{target_epoch:2}};
    },
    netRestoreRecoverySnapshot:async()=>({ok:true}),
    netSaveWorldSnapshotNow:async()=>({ok:true,epoch:2,snapshot_id:'snapshot-'+(++saves)}),
    toast:()=>{},
    netFailConnection:()=>{
      failures++;
      context.netOn=false;context.netReady=false;context.netHost=false;context.netCh=null;
      context.netSessionId='';context.netEpoch=0;context.netRevision=0;
      context.netCurrentUserId='';context.netServerHostId='';
    },
    location:{pathname:'/Mini-Blocos/'},window:{},console,Date,Number,String,Object,Error,encodeURIComponent
  };
  vm.createContext(context);
  vm.runInContext(match[0],context);
  await context.netResumeRecoveryFlow();
  assert.equal(failures,1);
  assert.equal(context.netSessionId,'','a conexão local deve ser limpa após a falha');
  assert.equal(calls.filter(x=>x.name==='manage-world-host'&&x.args.body.action==='resume_by_room_code').length,1);
  context.netOn=true;context.netCh={};context.netCurrentUserId='user-host';
  await context.netResumeRecoveryFlow();
  assert.equal(failures,1,'a segunda tentativa deve concluir sem nova falha');
  assert.equal(context.netEpoch,2,'a época original deve ser preservada');
  assert.equal(context.netSessionId,'123e4567-e89b-42d3-a456-426614174000');
  assert.deepEqual(resumeEpochs,[2,2]);
  assert.equal(calls.filter(x=>x.name==='manage-world-host'&&x.args.body.action==='resume_by_room_code').length,2);
  assert.equal(calls.filter(x=>x.name==='manage-world-host'&&x.args.body.action==='complete_recovery').length,1);
  assert.equal(calls.some(x=>/claim|elect/i.test(x.name)),false,'não deve iniciar eleição');
  assert.equal(calls.some(x=>x.name==='manage-world-host'&&x.args.body.action==='complete_recovery'),true,'confirma a nova época após salvar o snapshot');
  assert.equal(saves,1,'somente a tentativa bem-sucedida deve gravar snapshot');
  assert.equal(context.window.__mbRecoveryInProgress,false);
});


test('falha em reserva, upload ou confirmação libera recursos e permite repetir o snapshot',async t=>{
  const source=fs.readFileSync('js/net/snapshot-auto.js','utf8');
  const match=source.match(/async function save\(allowRecovery=false\)\{[\s\S]*?\n \}/);
  assert.ok(match,'função save encontrada');
  for(const failurePoint of ['reserve','upload','confirm']){
    await t.test(failurePoint,async()=>{
      let attempt=0,uploads=0,confirms=0;
      const calls=[];
      const context={
        Uint8Array,
        eligible:()=>true,
        netSessionId:'123e4567-e89b-42d3-a456-426614174000',netEpoch:2,netRevision:4,
        netBuildWorldSnapshot:()=>new Uint8Array(16),
        MBWorldSnapshot:{maxBytes:1024,decode:()=>({metadata:{session_id:'123e4567-e89b-42d3-a456-426614174000',epoch:2,revision:4}})},
        fingerprint:async()=>'fingerprint-stable',
        netCl:{
          auth:{getSession:async()=>({data:{session:{access_token:'jwt'}}})},
          functions:{invoke:async(name)=>{
            calls.push(name);
            if(name==='reserve-world-snapshot'){
              attempt++;
              if(failurePoint==='reserve'&&attempt===1)throw new Error('reserva interrompida');
              return{data:{ok:true,reservation_id:'reservation-'+attempt,storage_path:'path-'+attempt,upload_token:'upload-token',reserved_bytes:16}};
            }
            if(name==='confirm-world-snapshot'){
              confirms++;
              if(failurePoint==='confirm'&&attempt===1)throw new Error('confirmação interrompida');
              return{data:{ok:true,epoch:2,revision:4,next_revision:5,snapshot_id:'snapshot-'+attempt}};
            }
            throw new Error('função inesperada: '+name);
          }}
        },
        storageUpload:async()=>{},
        release:async()=>{globalThis.releases++;},
        log:()=>{},console
      };
      context.netCl.storage={from:()=>({uploadToSignedUrl:async()=>{
        uploads++;
        if(failurePoint==='upload'&&attempt===1)return{error:new Error('upload interrompido')};
        return{data:{path:'path-'+attempt}};
      }})};
      context.releases=0;
      vm.createContext(context);
      vm.runInContext('let busy=false; let lastFingerprint=""; const eligible='+context.eligible.toString()+'; const fingerprint='+context.fingerprint.toString()+'; const release='+context.release.toString()+'; const log='+context.log.toString()+'; '+match[0]+'; globalThis.runSave=save; globalThis.isBusy=()=>busy;',context);
      const first=await context.runSave(true);
      assert.equal(first.ok,false,'primeira tentativa deve falhar');
      assert.equal(context.isBusy(),false,'busy deve ser liberado após falha');
      assert.equal(context.netRevision,4,'falha não pode avançar a revisão');
      if(failurePoint==='reserve')assert.equal(context.releases,0,'sem reserva não há o que liberar');
      else assert.equal(context.releases,1,'reserva pendente deve ser liberada');
      const second=await context.runSave(true);
      assert.equal(second.ok,true,'nova tentativa deve concluir');
      assert.equal(second.epoch,2);
      assert.equal(second.revision,5);
      assert.equal(context.netRevision,5);
      assert.equal(context.isBusy(),false);
      assert.equal(attempt, failurePoint==='reserve'?2:2);
      assert.equal(uploads,failurePoint==='reserve'?1:2);
      assert.equal(confirms,failurePoint==='confirm'?2:1);
      assert.ok(calls.includes('reserve-world-snapshot'));
    });
  }
});

test('retorno do host original nunca recupera liderança nem sobrescreve snapshot da nova época',()=>{
  const election=fs.readFileSync('supabase/migrations/20261209080000_add_atomic_world_host_election.sql','utf8');
  const join=fs.readFileSync('supabase/migrations/20261208213254_create_secure_world_member_join_rpc.sql','utf8');
  const snapshots=fs.readFileSync('supabase/migrations/20261209185613_require_recovery_snapshot_before_activation.sql','utf8');
  const endpoint=fs.readFileSync('supabase/functions/manage-world-host/index.ts','utf8');

  assert.match(election,/v_session\.status <> 'active'/,'nova eleição só pode começar com sessão ativa');
  assert.match(election,/v_candidate <> p_user_id/,'somente o candidato elegível pode assumir');
  assert.match(election,/host_user_id=p_user_id,\s*epoch=epoch\+1/,'a troca de host avança a época no servidor');
  assert.match(join,/v_session\.status <> 'active'/,'entrada normal é bloqueada durante a recuperação');
  assert.match(snapshots,/if v_host<>p_user_id then raise exception 'snapshot_host_required'/,'reserva exige o host oficial');
  assert.match(snapshots,/p_epoch<>v_epoch or p_revision<>v_revision/,'reserva rejeita época ou revisão antiga');
  assert.match(snapshots,/if v_host<>p_user_id then raise exception 'snapshot_host_required'/,'finalização exige o host oficial');
  assert.match(snapshots,/v_epoch<>v_res\.epoch or v_revision<>v_res\.revision/,'finalização rejeita upload de época antiga');
  assert.match(endpoint,/if \(action === "claim"\)/,'a única tomada de liderança usa eleição validada');
  assert.doesNotMatch(endpoint,/action === "reclaim"|action === "restore_host"/,'não existe rota privilegiada de retorno do host anterior');
});

test('mudança de época pausa gameplay e ativa ressincronização autenticada',()=>{
  const heartbeat=multiplayer.slice(multiplayer.indexOf('async function netHeartbeatTick'),multiplayer.indexOf('function netStartHeartbeat'));
  const dispatch=multiplayer.slice(multiplayer.indexOf('function netDispatch'),multiplayer.indexOf('// anfitrião: envia o mundo atual'));
  const serve=multiplayer.slice(multiplayer.indexOf('async function netServe'),multiplayer.indexOf('async function netOnWelcome'));
  assert.match(heartbeat,/hostChanged\|\|epochChanged/);
  assert.match(heartbeat,/netReady=false/);
  assert.match(heartbeat,/netResyncNeeded=netServerHostId!==netCurrentUserId/);
  assert.match(heartbeat,/netFlushGeneration\+\+/);
  assert.match(dispatch,/case 'resync_hello':if\(netHost&&netReady&&m\.i===m\.f\)netServe\(m\.f,true\)/);
  assert.match(multiplayer,/netSend\(\{t:'resync_hello',i:netId\}\)/);
  assert.match(serve,/body:\{action:'issue',session_id:netSessionId/);
  assert.match(multiplayer,/async function netOnWelcome\(m\)\{const isResync=m\.resync===true/);
  assert.match(multiplayer,/body:\{action:'consume',transfer_id:m\.transfer_id/);
  assert.match(multiplayer,/body:\{action:'complete',transfer_id:sn\.transfer_id/);
});


test('transferência inicial exige chave do anfitrião oficial e assinatura vinculada ao manifesto',()=>{
  const auth=fs.readFileSync('supabase/functions/authorize-world-peer/index.ts','utf8');
  const registry=fs.readFileSync('supabase/migrations/20261209210000_add_authenticated_world_peer_registry.sql','utf8');
  const welcome=multiplayer.slice(multiplayer.indexOf('async function netOnWelcome'),multiplayer.indexOf('function netValidMeta'));
  const part=multiplayer.slice(multiplayer.indexOf('async function netOnSnap'),multiplayer.indexOf('function netApplySnap'));
  assert.match(auth,/data\.host_user_id === authData\.user\.id/);
  assert.match(registry,/user_id=v_session\.host_user_id and epoch=v_session\.epoch/);
  assert.match(registry,/last_seen_at >= pg_catalog\.clock_timestamp\(\) - interval '45 seconds'/);
  assert.match(welcome,/m\.host_user_id!==netServerHostId/);
  assert.match(welcome,/authorize-world-peer/);
  assert.match(welcome,/MBPeerCrypto\.verify\(binding\.public_key,netWelcomePayload\(m\),m\.signature\)/);
  assert.match(part,/m\.transfer_id!==sn\.transfer_id/);
  assert.match(part,/m\.session_id!==sn\.session_id\|\|m\.epoch!==sn\.epoch/);
  assert.match(part,/MBPeerCrypto\.verify\(sn\.public_key,signed,m\.signature\)/);
  assert.match(part,/manifest!==sn\.manifest_hash/);
});


test('aplicação do snapshot de entrada é assíncrona, transacional e preserva alterações locais pendentes',()=>{
  const match=multiplayer.match(/async function netApplySnap\(\)\{[\s\S]*?\n\}/);
  assert.ok(match,'aplicador assíncrono de snapshot encontrado');
  const apply=match[0];
  assert.match(apply,/netValidMeta\(sn\.meta\)/,'metadados são validados antes de alterar o mundo');
  assert.match(apply,/const pendingBlocks=sn\.resync\?\[\]:\[\.\.\.netQ\]/,'não reaplica alterações locais antigas durante ressincronização');
  assert.match(apply,/const pendingDoors=sn\.resync\?\[\]:netDr\.map/,'não reaplica portas locais antigas durante ressincronização');
  assert.match(apply,/B\.set\(tmp\);netLast\.set\(tmp\)/,'estabelece a base remota recebida');
  assert.match(apply,/for\(const \[i,v\] of pendingBlocks\)B\[i\]=v/,'reaplica alterações locais sem substituir a base remota');
  assert.match(apply,/for\(const d of pendingDoors\)netDoorRec\(d\)/,'reaplica portas pendentes');
  assert.match(apply,/await rebuildWorld\(\)/,'aguarda a reconstrução visual terminar');
  assert.match(apply,/netQ\.clear\(\);backup\.queuedBlocks\.forEach/,'restaura fila de blocos no rollback');
  assert.match(apply,/netDr\.splice\(0,netDr\.length,\.\.\.backup\.queuedDoors\)/,'restaura fila de portas no rollback');
  assert.match(apply,/catch\(rollbackError\)/,'registra falha de rollback sem ocultar a falha original');
  assert.match(apply,/if\(sn\.resync\)\{netQ\.clear\(\);netDr\.length=0;\}/,'descarta apenas alterações antigas durante ressincronização');
  assert.match(apply,/netSnap!==sn\|\|!netOn/,'interrompe a aplicação se a transferência for cancelada');
});


test('snapshot reaplica blocos e portas pendentes e restaura o mundo se a reconstrução falhar',async()=>{
  const match=multiplayer.match(/async function netApplySnap\(\)\{[\s\S]*?\n\}/);
  assert.ok(match,'aplicador transacional encontrado');
  function harness(failFirstBuild=false){
    const B=new Uint8Array([1,2,1,1]),netLast=new Uint8Array([1,1,1,1]),netQ=new Set([1]);
    const door={cells:[[0,0,0],[0,0,1],[1,0,0],[1,0,1],[0,0,0],[1,0,1]],s:-1};
    const netDr=[door],doors=[],chests={old:{wood:2}},fires=[],hm=new Int16Array([0,0,0,0]);
    const context={
      Uint8Array,JSON,Object,Number,Array,Error,console,atob:value=>Buffer.from(value,'base64').toString('binary'),
      B,netLast,netQ,netDr,doors,chests,fires,hm,W:2,H:1,D:2,
      idx:(x,y,z)=>x+z*2+y*4,netSnap:{n:1,parts:[Buffer.from([3,4]).toString('base64')],meta:{doors:[],chests:{},water:[]},dayT:.5,pos:[1,0,1],resync:false,session_id:'123e4567-e89b-42d3-a456-426614174000',epoch:2,revision:5,transfer_id:'123e4567-e89b-42d3-a456-426614174001'},
      netValidMeta:()=>true,netOkId:()=>true,netApply:false,netOn:true,netReady:false,
      waterToSave:()=>[0,2],waterResetForRestore:()=>{},waterFromSave:()=>{},
      netDoorRec:value=>doors.push(value),removeFire:(x,y,z)=>{const i=fires.findIndex(f=>f.x===x&&f.y===y&&f.z===z);if(i>=0)fires.splice(i,1);},
      P:{x:5,y:6,z:7,vx:1,vy:2,vz:3},fallMax:9,stepOff:4,inv:{wood:1},SP0:[0,0],
      safeSpawn:()=>({x:8,y:2,z:8}),build:(progress,done,error)=>{context.buildCalls++;queueMicrotask(()=>failFirstBuild&&context.buildCalls===1?error(new Error('falha de renderização')):done());},
      buildCalls:0,dayT:0,netHostId:'',netResyncNeeded:false,netResyncAt:0,netRevision:0,
      netStartHeartbeat:()=>{},netBuf:[],netApplyBlocks:()=>{},netRefresh:()=>{},toast:()=>{},netCode:'ABCDE',netId:'local01',
      netCl:{auth:{getSession:async()=>({data:{session:{access_token:'jwt'}}})},functions:{invoke:async()=>({data:{ok:true,completion:{epoch:2,peer_id:'local01'}}})}},netSend:()=>true,
      netFailConnection:message=>{context.failed=message;},netCh:{}
    };
    vm.createContext(context);
    vm.runInContext(match[0]+';globalThis.applySnapshot=netApplySnap;',context);
    return context;
  }
  const ok=harness();
  await ok.applySnapshot();
  assert.deepEqual(Array.from(ok.B),[3,2,3,3],'patch local deve ser reaplicado ao snapshot remoto');
  assert.deepEqual(Array.from(ok.netLast),[3,3,3,3],'baseline continua refletindo o snapshot remoto');
  assert.deepEqual([...ok.netQ],[1],'bloco local continua aguardando envio');
  assert.equal(ok.netDr.length,1,'porta local continua aguardando envio');
  assert.equal(ok.doors.length,1,'porta local é reaplicada ao mundo');
  assert.equal(ok.netReady,true);
  assert.equal(ok.failed,undefined);
  const failed=harness(true);
  await failed.applySnapshot();
  assert.deepEqual(Array.from(failed.B),[1,2,1,1],'falha restaura os blocos anteriores');
  assert.deepEqual(Array.from(failed.netLast),[1,1,1,1],'falha restaura o baseline anterior');
  assert.deepEqual([...failed.netQ],[1],'rollback preserva a fila local');
  assert.equal(failed.netDr.length,1,'rollback preserva portas pendentes');
  assert.equal(failed.buildCalls,2,'reconstrói a cena anterior depois da falha');
  assert.match(failed.failed,/falha de renderização/);
  assert.equal(failed.netApply,false,'libera o bloqueio de aplicação ao terminar');
});

test('protocolo de transferência bloqueia gameplay até a confirmação do snapshot',()=>{
  assert.match(multiplayer,/case 'resync_hello':if\(netHost&&netReady&&m\.i===m\.f\)netServe\(m\.f,true\)/);
  assert.match(multiplayer,/case 'sync_complete':if\(netHost\)/);
  assert.match(multiplayer,/if\(hostChanged\|\|epochChanged\)\{[\s\S]*?netReady=false/);
  assert.match(multiplayer,/if\(sn\.resync\)\{netQ\.clear\(\);netDr\.length=0;\}/);
  const endpoint=fs.readFileSync('supabase/functions/authorize-world-message-peer/index.ts','utf8');
  assert.match(endpoint,/p_message_type: messageType/);
  assert.match(endpoint,/p_requester_peer_id: requesterPeerId/);
  assert.match(endpoint,/requester_peer_id/);
});


test('ticket de resync é emitido somente pelo host oficial para peer ativo e expira em 60 segundos',()=>{
  const sql=fs.readFileSync('supabase/migrations/20261210220349_add_one_time_world_resync_tickets.sql','utf8');
  const edge=fs.readFileSync('supabase/functions/authorize-world-resync-transfer/index.ts','utf8');
  assert.match(sql,/v_session\.host_user_id<>p_requester_user_id/);
  assert.match(sql,/v_session\.epoch<>p_epoch/);
  assert.match(sql,/v_session\.status not in \('active','recovering'\)/);
  assert.match(sql,/v_target_binding\.user_id=p_requester_user_id/);
  assert.match(sql,/member_status='online'/);
  assert.match(sql,/last_seen_at>=pg_catalog\.clock_timestamp\(\)-interval '45 seconds'/);
  assert.match(sql,/interval '60 seconds'/);
  assert.match(sql,/manifest_hash text not null check/);
  assert.match(sql,/revoke all on function public\.issue_world_resync_ticket/);
  assert.match(sql,/grant execute on function public\.issue_world_resync_ticket[\s\S]*to service_role/);
  assert.match(edge,/authClient\.auth\.getUser\(match\[1\]\)/);
  assert.match(edge,/body\.action === "issue"/);
  assert.match(edge,/issue_world_resync_ticket/);
});

test('ticket de resync é consumido uma única vez pelo peer destinatário e exige host ainda oficial',()=>{
  const sql=fs.readFileSync('supabase/migrations/20261210220349_add_one_time_world_resync_tickets.sql','utf8');
  const edge=fs.readFileSync('supabase/functions/authorize-world-resync-transfer/index.ts','utf8');
  const consume=sql.slice(sql.indexOf('create or replace function public.consume_world_resync_ticket'));
  assert.match(consume,/target_user_id=p_requester_user_id/);
  assert.match(consume,/target_peer_id=p_peer_id/);
  assert.match(consume,/consumed_at is null/);
  assert.match(consume,/expires_at>pg_catalog\.clock_timestamp\(\)/);
  assert.match(consume,/v_session\.host_user_id<>v_ticket\.host_user_id/);
  assert.match(consume,/peer_id=v_ticket\.host_peer_id and user_id=v_ticket\.host_user_id/);
  assert.match(consume,/peer_id=p_peer_id and user_id=p_requester_user_id/);
  assert.match(consume,/set consumed_at=pg_catalog\.clock_timestamp\(\)/);
  assert.match(consume,/public_key',v_host_binding\.public_key/);
  assert.match(edge,/body\.action === "consume"/);
  assert.match(edge,/consume_world_resync_ticket/);
  assert.match(edge,/authorization\.target_user_id !== authData\.user\.id/);
});



test('emissão de ticket de resync exige anfitrião e destinatário online na sessão e época atuais',()=>{
  const migration=fs.readFileSync('supabase/migrations/20261210233000_require_online_host_for_resync_ticket.sql','utf8');
  for(const part of [
    'v_host_member private.world_members%rowtype',
    'v_session.host_user_id<>p_requester_user_id',
    "user_id=p_requester_user_id and member_status='online'",
    "left_at is null and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds'",
    "user_id=v_target_binding.user_id and member_status='online'",
    'v_host_member',
    'v_target_member',
    'security definer',
    'set search_path = pg_catalog, private, public'
  ]) assert.ok(migration.includes(part),part);
});

test('o servidor só autoriza gameplay quando remetente e destinatário estão sincronizados na época atual',()=>{
  const migration=fs.readFileSync('supabase/migrations/20261224013847_add_world_member_sync_epoch.sql','utf8');
  assert.match(migration,/add column if not exists synced_epoch bigint/);
  assert.match(migration,/v_requester\.synced_epoch is distinct from p_epoch/);
  assert.match(migration,/v_sender\.synced_epoch is distinct from p_epoch/);
  assert.match(migration,/p_message_type in \('blk','ps','tm'\)/);
  assert.match(migration,/complete_world_resync_ticket/);
  assert.match(migration,/set synced_epoch=p_epoch/);
  assert.match(migration,/applied_at timestamptz/);
});

test('heartbeat mantém a conexão viva sem promover o jogador a sincronizado',()=>{
  const heartbeat=multiplayer.slice(multiplayer.indexOf('async function netHeartbeatTick'),multiplayer.indexOf('function netStartHeartbeat'));
  assert.match(heartbeat,/netEpoch=serverEpoch/);
  assert.match(heartbeat,/netReady=false/);
  assert.match(heartbeat,/netSend\(\{t:'resync_hello',i:netId\}\)/);
  assert.doesNotMatch(heartbeat,/synced_epoch|complete_world_resync_ticket/);
  assert.match(multiplayer,/if\(!netOn\|\|!netSessionId\|\|!netCl\)return/);
});

test('falha de transferência durante resync mantém a conexão e tenta novamente',()=>{
  assert.match(multiplayer,/if\(netResyncNeeded\)\{netSnap=null;netBuf\.length=0;netResyncAt=Date.now\(\);netStatus\('A transferência falhou/);
  assert.match(multiplayer,/if\(netSnap&&netSnap\.transfer_id===transferId&&!netReady\)\{if\(netResyncNeeded\)/);
});

test('marcador de sincronização é por peer e não é compartilhado entre conexões da mesma conta',()=>{
  const migration=fs.readFileSync('supabase/migrations/20261224015005_add_peer_level_sync_state.sql','utf8');
  assert.match(migration,/private\.world_peer_bindings[\s\S]*add column if not exists synced_epoch bigint/);
  assert.match(migration,/p_requester_peer_id text/);
  assert.match(migration,/v_requester_binding\.synced_epoch is distinct from p_epoch/);
  assert.match(migration,/v_sender_binding\.synced_epoch is distinct from p_epoch/);
  assert.match(migration,/update private\.world_peer_bindings set synced_epoch=p_epoch/);
  assert.match(migration,/p_peer_id text/);
  assert.match(migration,/new_host_peer_not_registered/);
  assert.match(multiplayer,/requester_peer_id:netId/);
  assert.match(multiplayer,/cacheTtl=1000/);
});

test('recuperação do anfitrião confirma a conexão peer exata que restaurou o snapshot',()=>{
  const endpoint=fs.readFileSync('supabase/functions/manage-world-host/index.ts','utf8');
  const migration=fs.readFileSync('supabase/migrations/20261224015005_add_peer_level_sync_state.sql','utf8');
  assert.match(endpoint,/const peerId = typeof body\.peer_id === "string"/);
  assert.match(endpoint,/p_peer_id: peerId/);
  assert.match(multiplayer,/action:'complete_recovery',session_id:netSessionId,epoch:netEpoch,peer_id:netId/);
  assert.match(migration,/where session_id=p_session_id and peer_id=p_peer_id and user_id=p_user_id/);
});

test('ticket de resync identifica o peer anfitrião exato que assina o welcome',()=>{
  const migration=fs.readFileSync('supabase/migrations/20261224015118_bind_resync_ticket_to_host_peer.sql','utf8');
  const endpoint=fs.readFileSync('supabase/functions/authorize-world-resync-transfer/index.ts','utf8');
  assert.match(migration,/p_host_peer_id text/);
  assert.match(migration,/peer_id=p_host_peer_id/);
  assert.match(migration,/synced_epoch=p_epoch/);
  assert.match(endpoint,/const hostPeerId = typeof body\.host_peer_id/);
  assert.match(endpoint,/p_host_peer_id: hostPeerId/);
  assert.match(multiplayer,/host_peer_id:netId,epoch:netEpoch,target_peer_id:to/);
});

test('IDs P2P e novos códigos de sala usam CSPRNG e código de oito caracteres',()=>{
  const preview=fs.readFileSync('js/net/snapshot-preview.js','utf8');
  assert.match(multiplayer,/window\.crypto\.getRandomValues/);
  assert.match(multiplayer,/const netId=netSecureRandom\('[a-z0-9]+',6\)/);
  assert.match(multiplayer,/const netRand=\(\)=>netSecureRandom\('[A-Z0-9]+',8\)/);
  assert.doesNotMatch(multiplayer,/Math\.random/);
  assert.match(preview,/\^\[A-Z0-9\]\{4,8\}\$/);
});
