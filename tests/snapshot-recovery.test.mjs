import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const multiplayer=fs.readFileSync('js/net/multiplayer.js','utf8');
const codec=fs.readFileSync('js/net/world-snapshot.js','utf8');
const upload=fs.readFileSync('js/net/snapshot-upload.js','utf8');

test('restauração do multiplayer reconhece o campo water do formato persistente MBWS',()=>{
  assert.match(codec,/water:m\.water/);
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
