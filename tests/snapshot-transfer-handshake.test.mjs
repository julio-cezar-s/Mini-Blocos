import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('js/net/multiplayer.js', 'utf8');

test('o anfitrião aguarda o jogador preparar o receptor antes de enviar o snapshot', () => {
  assert.match(source, /new Set\(\[[^\]]*'snap_ready'[^\]]*\]\)/);
  assert.match(source, /async function netWaitSnapshotReady\(tr\)/);
  assert.match(source, /const ready=await netWaitSnapshotReady\(tr\)/);
  assert.match(source, /ready:false,transfer_id:null/);
  assert.match(source, /body:\{action:'issue',session_id:netSessionId,host_peer_id:netId,epoch:netEpoch,target_peer_id:to,manifest_hash\}/);
  assert.match(source, /tr\.transfer_id=ticket\.transfer_id/);
  assert.doesNotMatch(source, /netSend\(welcome\);\s*await netSleep\(250\);/);
});

test('o jogador só confirma prontidão depois de criar netSnap', () => {
  const prepare = source.indexOf('netSnap={n:m.n,parts:[]');
  const ready = source.indexOf("netSend({t:'snap_ready',to:m.f})");
  assert.ok(prepare >= 0, 'netSnap precisa ser criado');
  assert.ok(ready > prepare, 'snap_ready deve ser enviado depois da criação de netSnap');
});

test('o anfitrião só libera a transferência para o peer que confirmou prontidão', () => {
  assert.match(source, /case 'snap_ready':if\(netHost&&m\.to===netId\)\{const tr=netTransfers\.get\(m\.f\);if\(tr&&!tr\.cancelled\)tr\.ready=true;\}break;/);
  assert.match(source, /for\(let wait=0;wait<200&&!tr\.cancelled&&!tr\.ready;wait\+\+\)await netSleep\(100\)/);
  assert.match(source, /const ready=await netWaitSnapshotReady\(tr\);\s*if\(!ready\)/);
});

test('o destinatário consome o ticket antes de aceitar as partes e confirma após aplicar o mundo',()=>{
  assert.match(source, /body:\{action:'consume',transfer_id:m\.transfer_id,session_id:netSessionId,epoch:m\.epoch,peer_id:netId\}/);
  assert.match(source, /body:\{action:'complete',transfer_id:sn\.transfer_id,session_id:sn\.session_id,epoch:sn\.epoch,peer_id:netId\}/);
  assert.match(source, /if\(completed\.error\)throw completed\.error/);
  assert.match(source, /if\(!completed\.data\|\|completed\.data\.ok!==true/);
});
