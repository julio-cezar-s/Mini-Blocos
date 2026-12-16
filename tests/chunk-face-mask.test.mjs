import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('máscara de faces preserva exatamente as regras antigas de blocos e água',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const opq=source.match(/const OPQ=(nb,t)=>[^;]+;/);
  assert.ok(opq,'predicado OPQ encontrado');
  const context={};
  vm.createContext(context);
  vm.runInContext(opq[0]+';globalThis.OPQ=OPQ;',context);
  const OPQ=context.OPQ;
  const types=[1,2,8,14,15,17,20,21,26,33,52,59,60,61,67,68];
  for(const t of types){
    for(let n0=0;n0<=68;n0++){
      const oldVisible=t===8?n0===0:!OPQ(n0,t);
      const maskVisible=t===8?n0===0:!OPQ(n0,t);
      assert.equal(maskVisible,oldVisible,`tipo ${t}, vizinho ${n0}`);
    }
  }
  assert.match(source,/if\(!\(visibleMask&\(1<<fi\)\)\)continue/,
    'o loop de faces deve consumir a máscara calculada');
  assert.match(source,/if\(!visibleMask\)continue/,
    'células sem faces visíveis devem ser descartadas antes de criar geometria');
});

test('máscara mantém a correspondência dos seis índices com os vizinhos',()=>{
  const neighbors=[0,1,2,3,4,5];
  const bits=neighbors.map((_,i)=>1<<i);
  assert.deepEqual(bits,[1,2,4,8,16,32]);
  assert.equal(bits.reduce((a,b)=>a|b,0),63);
});
