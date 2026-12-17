import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('minérios usam o caminho normal de textura do atlas, sem malha colorida especial',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  assert.doesNotMatch(source,/if\(t>=10&&t<=12\)/,'não deve existir um caminho separado que substitua a textura');
  assert.match(source,/if\(t!==8\)\{const tile=TILE\(t,ci\)/,'minérios devem passar pelo renderizador texturizado');
  assert.match(source,/tu\.push\(\(\(tile%6\)/,'o UV deve apontar para o tile correto do atlas');
  assert.match(source,/new THREE\.Mesh\(geo\(tp,tc,tu,tf\),matT\)/,'a malha texturizada deve usar o material do atlas');
});

test('atlas mantém tiles pixel art dedicados para carvão, ferro e ouro',()=>{
  const source=fs.readFileSync('js/render/textures.js','utf8');
  assert.match(source,/10:\[10,10,10\],11:\[11,11,11\],12:\[12,12,12\]/,'IDs de carvão, ferro e ouro devem apontar para seus tiles');
  assert.match(source,/oreP\(10,\[\[28,28,28\],\[44,44,44\],\[60,60,60\]\]\)/,'carvão deve manter minério escuro pixelado');
  assert.match(source,/oreP\(11,\[\[216,170,128\],\[190,140,100\],\[236,200,160\]\]\)/,'ferro deve manter minério marrom/alaranjado pixelado');
  assert.match(source,/oreP\(12,\[\[246,214,60\],\[220,180,30\],\[255,240,130\]\]\)/,'ouro deve manter minério amarelo pixelado');
});
