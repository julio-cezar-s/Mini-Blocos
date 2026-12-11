import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/ui/update-check.js','utf8');
const index=fs.readFileSync('index.html','utf8');
const start=source.indexOf('function compatibility(remote,localFormat){');
assert.notEqual(start,-1,'deve existir verificação explícita de compatibilidade');
const end=source.indexOf('\n  }',start);
assert.notEqual(end,-1,'função de compatibilidade deve estar completa');
const fn=source.slice(start,end+4);
const context={window:{}};
vm.runInNewContext(fn+';window.__miniblocosUpdateCompatibility=compatibility;',context);
const check=context.window.__miniblocosUpdateCompatibility;

test('aceita somente formato de save igual ao instalado',()=>{
 assert.equal(check({saveFormatVersion:1},1),'compatible');
 assert.equal(check({saveFormatVersion:2},1),'incompatible');
 assert.equal(check({saveFormatVersion:1},2),'incompatible');
});
test('rejeita manifesto com formato inválido ou ausente',()=>{
 assert.equal(check({},1),'invalid');
 assert.equal(check({saveFormatVersion:0},1),'invalid');
 assert.equal(check({saveFormatVersion:'1'},1),'invalid');
 assert.equal(check({saveFormatVersion:1.5},1),'invalid');
});
test('formato local é declarado no HTML publicado',()=>{
 assert.match(index,/<meta name="miniblocos-save-format" content="1">/);
});
test('aviso incompatível nunca oferece atualização',()=>{
 assert.match(source,/title\.textContent=isCompatible\?'Atualização disponível':'Atualização bloqueada'/);
 assert.match(source,/button\.textContent=isCompatible\?'Atualizar depois':'Entendi'/);
 assert.match(source,/A atualização foi bloqueada para proteger seu progresso salvo/);
});
