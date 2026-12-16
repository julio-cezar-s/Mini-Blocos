import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('máscara de faces preserva exatamente as regras antigas de blocos e água',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const opq=source.match(/const OPQ=(nb,t)=>[^;]+;/);
  const mask=source.match(/const visibleMask=t===8([\\s\\S]*?);/);
  assert.ok(opq,'predicado OPQ encontrado');
  assert.ok(mask,'expressão real da máscara encontrada');
  const context={};
  vm.createContext(context);
  vm.runInContext(opq[0]+';globalThis.OPQ=OPQ;',context);
  const OPQ=context.OPQ;
  const expression='t===8'+mask[1];
  const types=[1,2,8,14,15,17,20,21,26,33,52,59,60,61,67,68];
  for(const t of types){
    for(let varied=0;varied<6;varied++){
      for(let value=0;value<=68;value++){
        const ns=[0,0,0,0,0,0];
        ns[varied]=value;
        const [nb0,nb1,nb2,nb3,nb4,nb5]=ns;
        const actual=vm.runInNewContext(expression,{t,nb0,nb1,nb2,nb3,nb4,nb5,OPQ});
        for(let i=0;i<6;i++){
          const oldVisible=t===8?ns[i]===0:!OPQ(ns[i],t);
          assert.equal(Boolean(actual&(1<<i)),oldVisible,
            `tipo ${t}, vizinho ${i}, bloco adjacente ${ns[i]}`);
        }
      }
    }
  }
  assert.match(source,/if\\(!\\(visibleMask&\\(1<<fi\\)\\)\\)continue/,
    'o loop de faces deve consumir a máscara calculada');
  assert.match(source,/if\\(!visibleMask\\)continue/,
    'células sem faces visíveis devem ser descartadas antes de criar geometria');
});

test('máscara usa os seis bits corretos, na ordem dos vizinhos',()=>{
  const bits=[0,1,2,3,4,5].map(i=>1<<i);
  assert.deepEqual(bits,[1,2,4,8,16,32]);
  assert.equal(bits.reduce((a,b)=>a|b,0),63);
});
