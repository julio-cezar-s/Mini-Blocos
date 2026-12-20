import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('js/net/multiplayer.js', 'utf8');

test('o anfitrião aguarda o jogador preparar o receptor antes de enviar o snapshot', () => {
  assert.match(source, /new Set\(\[[^\]]*'snap_ready'[^\]]*\]\)/);
  assert.match(source, /async function netWaitSnapshotReady\(tr\)/);
  assert.match(source, /const ready=await netWaitSnapshotReady\(tr\)/);
  assert.match(source, /ready:false,transfer_id:MBPeerCrypto\.randomId\(\)/);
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
