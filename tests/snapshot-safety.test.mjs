import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=(path)=>fs.readFileSync(path,'utf8');
const client=read('js/net/snapshot-test.js');
const reserve=read('supabase/functions/reserve-test-world-snapshot/index.ts');
const confirm=read('supabase/functions/confirm-world-snapshot/index.ts');
const cleanup=read('supabase/functions/cleanup-test-world-snapshot/index.ts');
const quota=read('supabase/migrations/20261208225000_add_atomic_world_snapshot_reservations.sql');
const finalize=read('supabase/migrations/20261208231000_finalize_world_snapshot_uploads.sql');
const isolated=read('supabase/migrations/20261209020000_generalize_test_snapshot_room.sql');
const storage=read('supabase/migrations/20261208220000_create_world_snapshot_storage.sql');
const orphanCleanup=read('supabase/functions/cleanup-expired-world-snapshot/index.ts');
const orphanMigration=read('supabase/migrations/20261209030000_add_expired_snapshot_orphan_cleanup.sql');

test('painel só aparece quando solicitado e em sala nova cujo usuário é anfitrião',()=>{
 assert.match(client,/get\('snapshotTest'\)==='1'/);
 assert.match(client,/netHost===true/);
 assert.match(client,/netOn===true&&netReady===true/);
 assert.match(client,/netSessionId/);
 assert.doesNotMatch(client,/RDNCA|62255c0e/);
});
test('resultado do teste não é sobrescrito pelo atualizador periódico do painel',()=>{ assert.match(client,/hasRun=true;busy=true/); assert.match(client,/if\(!busy&&!hasRun\)setStatus/); });
test('cliente envia somente fixture binária fixa de 1 KiB',()=>{
 assert.match(client,/new Uint8Array\(1024\)/);assert.match(client,/bytes\.fill\(77\)/);assert.match(client,/blob\.size!==1024/);
 for(const forbidden of ['saveMeta(','netEncodeWorld(','miniblocos_v1','localStorage'])assert.equal(client.includes(forbidden),false,'cliente de teste não pode acessar '+forbidden);
});
test('reserva exige JWT, UUID e versão dinâmica validada pelo banco',()=>{
 assert.match(reserve,/auth\.auth\.getUser\(token\)/);assert.match(reserve,/Number\.isSafeInteger\(body\.epoch\)/);assert.match(reserve,/Number\.isSafeInteger\(body\.revision\)/);
 assert.match(reserve,/reserve_test_world_snapshot/);assert.match(isolated,/host_user_id=p_user_id and status='active'/);assert.match(isolated,/p_session_id,p_user_id,p_epoch,p_revision,1024/);
});
test('confirmação valida tamanho e SHA-256 antes de finalizar',()=>{
 assert.match(confirm,/file\.size!==r\.reserved_bytes/);assert.match(confirm,/file\.size>20971520/);assert.match(confirm,/crypto\.subtle\.digest\("SHA-256"/);assert.match(confirm,/finalize_world_snapshot/);
 assert.match(finalize,/p_checksum !~ '\^\[0-9a-f\]\{64\}\$'/);
});
test('limpeza só remove fixture de 1 KiB do anfitrião e da sessão confirmada pelo banco',()=>{
 assert.match(cleanup,/auth\.auth\.getUser\(token\)/);assert.match(cleanup,/info\.size_bytes!==1024/);assert.match(cleanup,/info\.session_id/);
 assert.match(cleanup,/info\.storage_path\.startsWith\(info\.session_id\+"\/"\)/);
 assert.ok(cleanup.includes('bucket.remove([info.storage_path])'));assert.ok(cleanup.includes('bucket.list(folder,{search:fileName,limit:2})'));
 assert.ok(cleanup.includes('storage_object_still_exists'));assert.match(cleanup,/cleanup_test_world_snapshot/);assert.match(isolated,/s\.is_test=true/);assert.match(isolated,/w\.host_user_id=p_user_id/);
});
test('limites de armazenamento e privilégios continuam restritos',()=>{
 assert.match(quota,/p_size_bytes > 20971520/);assert.match(storage,/max_bytes bigint not null default 209715200/);
 assert.match(isolated,/revoke all on function public\.reserve_test_world_snapshot/);assert.match(isolated,/grant execute on function public\.reserve_test_world_snapshot[\s\S]*to service_role/);
});
test('limpeza de órfãos só remove snapshots de produção expirados, falhos e do próprio usuário',()=>{
 assert.match(orphanMigration,/r\.status = 'released'/);
 assert.match(orphanMigration,/s\.status = 'failed'/);
 assert.match(orphanMigration,/s\.is_test = false/);
 assert.match(orphanMigration,/r\.created_at <=[\s\S]*interval '3 hours'/);
 assert.match(orphanMigration,/r\.user_id = p_user_id/);
 assert.match(orphanMigration,/s\.created_by = p_user_id/);
 assert.match(orphanCleanup,/auth\.auth\.getUser\(token\)/);
 assert.match(orphanCleanup,/get_expired_world_snapshot_cleanup_info/);
 assert.ok(orphanCleanup.includes('bucket.remove([info.storage_path])'));
 assert.ok(orphanCleanup.includes('storage_object_still_exists'));
});

const versioning=read('supabase/migrations/20261209040000_advance_world_revision_on_snapshot_finalize.sql');
test('reserva e finalização serializam locks na ordem sessão, quota e reserva',()=>{
 const reserveFn=versioning.slice(versioning.indexOf('function public.reserve_world_snapshot'),versioning.indexOf('function public.finalize_world_snapshot'));
 const finalizeFn=versioning.slice(versioning.indexOf('function public.finalize_world_snapshot'));
 assert.ok(reserveFn.indexOf('from private.world_sessions where session_id=p_session_id for update')<reserveFn.indexOf('from private.world_storage_quota where singleton=true for update'));
 assert.ok(finalizeFn.indexOf('from private.world_sessions where session_id=v_session_id for update')<finalizeFn.indexOf('from private.world_storage_quota where singleton=true for update'));
 assert.ok(finalizeFn.indexOf('from private.world_storage_quota where singleton=true for update')<finalizeFn.indexOf('where reservation_id=p_reservation_id and user_id=p_user_id for update'));
});
test('finalização avança revisão exatamente uma vez e repetição idêntica é idempotente',()=>{
 assert.match(versioning,/set revision=revision\+1/);
 assert.match(versioning,/v_res\.status='finalized'/);
 assert.match(versioning,/v_snapshot_status='complete' and v_snapshot_checksum=p_checksum and v_snapshot_size=p_actual_size/);
 assert.match(confirm,/r\.status!=="reserved"&&r\.status!=="finalized"/);
 assert.match(confirm,/r\.status==="reserved"&&new Date\(r\.expires_at\)/);
});

const latestMigration=read('supabase/migrations/20261209050000_add_latest_world_snapshot_lookup.sql');
const download=read('supabase/functions/download-world-snapshot/index.ts');
test('consulta do snapshot mais recente só permite membro ativo ou desconectado e exclui fixtures',()=>{
 assert.match(latestMigration,/s\.status='complete'/);
 assert.match(latestMigration,/s\.is_test=false/);
 assert.match(latestMigration,/m\.member_status in \('online','disconnected'\)/);
 assert.match(latestMigration,/m\.left_at is null/);
 assert.match(latestMigration,/order by s\.epoch desc,s\.revision desc,s\.created_at desc/);
 assert.match(latestMigration,/grant execute on function public\.get_latest_world_snapshot\(uuid,uuid\) to service_role/);
});
test('download exige JWT, valida membro no RPC e emite URL assinada curta sem expor storage path',()=>{
 assert.match(download,/auth\.auth\.getUser\(match\[1\]\)/);
 assert.match(download,/get_latest_world_snapshot/);
 assert.match(download,/createSignedUrl\(snapshot\.storage_path,60\)/);
 assert.match(download,/snapshot\.size_bytes>20971520/);
 assert.match(download,/snapshot\.checksum/);
 assert.doesNotMatch(download,/SUPABASE_SECRET_KEYS[^\n]*return/);
});


const manualUpload=read('js/net/snapshot-upload.js');
const release=read('supabase/functions/release-world-snapshot/index.ts');
test('upload real só existe no modo manual e exige anfitrião conectado e clique explícito',()=>{
 assert.match(manualUpload,/get\('snapshotUpload'\)!=='1'/);
 assert.match(manualUpload,/netOn===true&&netReady===true&&netHost===true/);
 assert.match(manualUpload,/button\.addEventListener\('click'/);
 assert.match(manualUpload,/confirm\('Enviar uma cópia do mundo compartilhado/);
 assert.ok(manualUpload.indexOf("button.addEventListener('click'")<manualUpload.indexOf("functions.invoke('reserve-world-snapshot'"));
 assert.match(manualUpload,/setInterval\(refresh,500\)/);
});
test('upload valida identidade e revisão do MBWS, limite, reserva, upload assinado e confirmação',()=>{
 assert.match(manualUpload,/MBWorldSnapshot\.decode\(bytes\)/);
 assert.match(manualUpload,/meta\.session_id!==expected\.session/);
 assert.match(manualUpload,/bytes\.length>MBWorldSnapshot\.maxBytes/);
 assert.match(manualUpload,/reserve-world-snapshot/);
 assert.match(manualUpload,/uploadToSignedUrl\(r\.storage_path,r\.upload_token,bytes/);
 assert.match(manualUpload,/confirm-world-snapshot/);
 assert.match(manualUpload,/netRevision=done\.next_revision/);
 assert.match(manualUpload,/release-world-snapshot/);
});
test('liberação de reserva autentica JWT e deriva usuário do token',()=>{
 assert.match(release,/auth\.auth\.getUser\(m\[1\]\)/);
 assert.match(release,/release_world_snapshot_reservation/);
 assert.match(release,/p_user_id:ud\.user\.id/);
 assert.ok(release.includes('Bearer\\s+(.+)'));
});

const manualDownload=read('js/net/snapshot-download.js');
test('download de snapshot é manual, exige participante conectado e nunca restaura automaticamente',()=>{
 assert.match(manualDownload,/get\('snapshotDownload'\)!=='1'/);
 assert.match(manualDownload,/netOn===true&&netReady===true/);
 assert.match(manualDownload,/button\.addEventListener\('click'/);
 assert.match(manualDownload,/confirm\('Baixar a cópia mais recente/);
 assert.match(manualDownload,/download-world-snapshot/);
 assert.match(manualDownload,/fetch\(data\.download_url/);
 assert.ok(manualDownload.includes("crypto.subtle.digest('SHA-256'"));
 assert.match(manualDownload,/MBWorldSnapshot\.decode\(bytes\)/);
 assert.match(manualDownload,/meta\.session_id!==expectedSession/);
 assert.match(manualDownload,/Mundo atual preservado; nenhuma restauração foi feita/);
 assert.doesNotMatch(manualDownload,/\bB\s*=|localStorage\.setItem|saveMeta\(|netApplyBlocks\(/);
});

test('limpeza de snapshots expirados reconhece Bearer e segmentos numéricos válidos',()=>{
 assert.ok(orphanCleanup.includes('match(/^Bearer\\s+(.+)$/i)'));
 assert.ok(orphanCleanup.includes('!/^\\d+$/.test(parts[1])'));
 assert.ok(orphanCleanup.includes('!/^\\d+$/.test(parts[2])'));
});

test('vínculos P2P privados também ficam protegidos por RLS',()=>{
 const migration=read('supabase/migrations/20261224015334_enable_rls_world_peer_bindings.sql');
 assert.match(migration,/alter table private\.world_peer_bindings enable row level security/);
});
