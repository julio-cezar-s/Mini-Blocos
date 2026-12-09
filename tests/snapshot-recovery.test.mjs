import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const multiplayer=fs.readFileSync('js/net/multiplayer.js','utf8');
const codec=fs.readFileSync('js/net/world-snapshot.js','utf8');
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


test('protocolo de ressincronização exige época e anfitrião oficial e preserva posição pessoal',()=>{
  assert.match(multiplayer,/case 'resync_hello':if\(netHost&&netReady&&m\.session_id===netSessionId&&m\.epoch===netEpoch/);
  assert.match(multiplayer,/netServerHostId!==netCurrentUserId/);
  assert.match(multiplayer,/host_user_id:netCurrentUserId,session_id:netSessionId,epoch:netEpoch,revision:netRevision/);
  assert.match(multiplayer,/m\.host_user_id!==netServerHostId/);
  assert.match(multiplayer,/m\.session_id!==netSessionId/);
  assert.match(multiplayer,/m\.epoch!==netEpoch/);
  assert.match(multiplayer,/if\(!sn\.resync\)\{const ps=sn\.pos/);
  assert.match(multiplayer,/netResyncNeeded&&Date\.now\(\)-netResyncAt>=2500/);
  assert.match(multiplayer,/netHostId=sn\.host;netResyncNeeded=false/);
});


test('ressincronização enfileira deltas e reinicia com segurança se o buffer lotar',()=>{
  assert.match(multiplayer,/if\(netSnap&&netSnap\.resync\)\{if\(netBuf\.length<NET_MAX_BUF\)netBuf\.push\(m\);else\{netSnap=null;netBuf\.length=0;netResyncNeeded=true;netResyncAt=Date\.now\(\);\}\}/);
});
