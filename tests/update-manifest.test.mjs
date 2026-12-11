import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

test('build gera manifesto versionado sem acoplar versão do jogo ao formato do mundo',()=>{
  execFileSync(process.execPath,['build.mjs'],{stdio:'pipe'});
  const manifest=JSON.parse(fs.readFileSync('dist/version.json','utf8'));
  const html=fs.readFileSync('dist/index.html','utf8');

  assert.equal(manifest.gameVersion,'1.0.0');
  assert.match(manifest.buildId,/^[a-f0-9]{8}$/);
  assert.equal(manifest.saveFormatVersion,1);
  const embeddedBuildId=html.match(/name="miniblocos-build-id" content="([a-f0-9]{8})"/);
  assert.ok(embeddedBuildId,'HTML deve identificar o build que está executando');
  assert.equal(embeddedBuildId[1],manifest.buildId);
  const jsName=fs.readdirSync('dist').find(name=>name.startsWith('game.')&&name.endsWith('.js'));
  const bundle=fs.readFileSync('dist/'+jsName,'utf8');
  assert.ok(bundle.includes('version.json'));
  assert.match(bundle,/Atualização disponível/);
  assert.match(bundle,/ATUALIZAR AGORA/);\n  assert.match(bundle,/saveWorldEmergency/);\n  assert.match(bundle,/__mbGetUpdateBlockReason/);
  assert.match(html,/game\.[a-f0-9]{8}\.css/);
  assert.ok(fs.readdirSync('dist').some(name=>/^game\.[a-f0-9]{8}\.js$/.test(name)));
});
