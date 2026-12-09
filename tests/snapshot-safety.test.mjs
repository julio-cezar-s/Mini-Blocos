import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(path, 'utf8');
const fixtureId = '62255c0e-9fcd-4d17-b335-d6070c67efe9';

const client = read('js/net/snapshot-test.js');
const reserve = read('supabase/functions/reserve-test-world-snapshot/index.ts');
const confirm = read('supabase/functions/confirm-world-snapshot/index.ts');
const cleanup = read('supabase/functions/cleanup-test-world-snapshot/index.ts');
const quota = read('supabase/migrations/20261208225000_add_atomic_world_snapshot_reservations.sql');
const finalize = read('supabase/migrations/20261208231000_finalize_world_snapshot_uploads.sql');
const isolated = read('supabase/migrations/20261209001000_add_isolated_test_snapshot_cleanup.sql');
const storage = read('supabase/migrations/20261208220000_create_world_snapshot_storage.sql');

test('painel de teste só pode aparecer quando solicitado e na sessão fictícia', () => {
  assert.match(client, /get\('snapshotTest'\)==='1'/);
  assert.ok(client.includes(fixtureId));
  assert.match(client, /netCode==='RDNCA'/);
  assert.match(client, /netOn===true&&netReady===true/);
});

test('cliente envia somente fixture binária fixa de 1 KiB', () => {
  assert.match(client, /new Uint8Array\(1024\)/);
  assert.match(client, /bytes\.fill\(77\)/);
  assert.match(client, /blob\.size!==1024/);
  for (const forbidden of ['saveMeta(', 'netEncodeWorld(', 'miniblocos_v1', 'localStorage']) {
    assert.equal(client.includes(forbidden), false, 'cliente de teste não pode acessar ' + forbidden);
  }
});

test('reserva exige usuário autenticado e sessão/versão fixas', () => {
  assert.match(reserve, /auth\.auth\.getUser\(token\)/);
  assert.ok(reserve.includes(fixtureId));
  assert.match(reserve, /body\.epoch !== 1/);
  assert.match(reserve, /body\.revision !== 0/);
  assert.match(reserve, /reserve_test_world_snapshot/);
  assert.match(isolated, /p_session_id,p_user_id,p_epoch,p_revision,1024/);
});

test('confirmação valida tamanho e SHA-256 antes de finalizar', () => {
  assert.match(confirm, /file\.size!==r\.reserved_bytes/);
  assert.match(confirm, /file\.size>20971520/);
  assert.match(confirm, /crypto\.subtle\.digest\("SHA-256"/);
  assert.match(confirm, /finalize_world_snapshot/);
  assert.match(finalize, /p_checksum !~ '\^\[0-9a-f\]\{64\}\$'/);
});

test('limpeza só remove fixture do dono, sala e tamanho permitidos', () => {
  assert.match(cleanup, /auth\.auth\.getUser\(token\)/);
  assert.match(cleanup, /info\.size_bytes !== 1024/);
  assert.ok(cleanup.includes(fixtureId + '/'));
  assert.match(cleanup, /storage\.from\("world-snapshots"\)\.remove\(\[info\.storage_path\]\)/);
  assert.ok(cleanup.includes('bucket.list(folder, { search: fileName, limit: 2 })'));
  assert.ok(cleanup.includes('storage_object_still_exists'));
  assert.ok(cleanup.includes('info.reservation_id !== body.reservation_id'));
  assert.match(cleanup, /cleanup_test_world_snapshot/);
  assert.match(isolated, /s\.is_test=true/);
  assert.match(isolated, /w\.room_code='RDNCA'/);
});

test('limites de armazenamento permanecem restritos ao plano de teste', () => {
  assert.match(quota, /p_size_bytes > 20971520/);
  assert.match(storage, /max_bytes bigint not null default 209715200/);
  assert.match(isolated, /revoke all on function public\.reserve_test_world_snapshot/);
  assert.match(isolated, /grant execute on function public\.reserve_test_world_snapshot[\s\S]*to service_role/);
});
