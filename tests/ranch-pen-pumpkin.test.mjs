import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source=fs.readFileSync('js/entities/nomad-ai.js','utf8');

test('curral novo não agenda instalação de abóbora como cocho',()=>{
  const match=source.match(/function penTodo\(p\)\{[\s\S]*?return L;\}/);
  assert.ok(match,'penTodo deve existir');
  assert.doesNotMatch(match[0],/id:40/);
  assert.doesNotMatch(match[0],/p\.fx/);
});

test('curral antigo remove somente a abóbora do ponto de cocho conhecido',()=>{
  assert.match(source,/function migratePenTrough\(p\)[\s\S]*?const i=idx\(p\.fx,p\.fy,p\.fz\);if\(B\[i\]===40\)\{B\[i\]=0;commit\(\[\[p\.fx,p\.fy,p\.fz\]\]\);\}/);
  assert.match(source,/p\.troughVersion=2;savePen\(p\);/);
});

test('migração do cocho antigo ocorre antes da verificação das tarefas do pastor',()=>{
  assert.match(source,/migratePenTrough\(p\);\s*if\(penTodo\(p\)\.length\)/);
});

test('versão da migração do cocho é persistida e mundos antigos são identificados',()=>{
  assert.match(source,/p\.troughVersion=Number\.isInteger\(s\.troughVersion\)\?s\.troughVersion:1/);
  assert.match(source,/troughVersion:p\.troughVersion\|\|2/);
});
