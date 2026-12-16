import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source=fs.readFileSync('js/entities/nomad-ai.js','utf8');

test('curral novo não agenda instalação de abóbora como cocho',()=>{
  const start=source.indexOf('function penTodo(p)');
  const end=source.indexOf('\n}',start)+2;
  assert.ok(start>=0&&end>start,'penTodo deve existir');
  const fn=source.slice(start,end);
  assert.doesNotMatch(fn,/id:40/);
  assert.doesNotMatch(fn,/p\.fx/);
});

test('curral antigo remove somente a abóbora do ponto de cocho conhecido',()=>{
  assert.match(source,/function migratePenTrough\(p\)[\s\S]*?const i=idx\(p\.fx,p\.fy,p\.fz\);if\(B\[i\]===40\)\{B\[i\]=0;commit\(\[\[p\.fx,p\.fy,p\.fz\]\]\);\}/);
  assert.match(source,/p\.troughVersion=2;savePen\(p\);/);
});

test('migração do cocho antigo ocorre antes da verificação das tarefas do pastor',()=>{
  assert.match(source,/migratePenTrough\(p\);\s*if\(penTodo\(p\)\.length\)/);
});

test('versão da migração do cocho é persistida e mundos antigos são identificados',()=>{
  assert.match(source,/troughVersion:Number\.isInteger\(s\.troughVersion\)\?s\.troughVersion:1/);
  assert.match(source,/troughVersion:p\.troughVersion\|\|2/);
});
