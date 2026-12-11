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
  assert.match(html,/game\.[a-f0-9]{8}\.css/);
  assert.ok(fs.readdirSync('dist').some(name=>/^game\.[a-f0-9]{8}\.js$/.test(name)));
});
