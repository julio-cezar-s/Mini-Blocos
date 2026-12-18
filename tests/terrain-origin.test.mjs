import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/world/terrain-origin.js','utf8');
function makeWorld(){
  const W=4,D=3,H=5,B=new Uint8Array(W*D*H);
  for(let x=0;x<W;x++)for(let z=0;z<D;z++)for(let y=0;y<H;y++)B[x+z*W+y*W*D]=(x+y+z)%7;
  const window={};
  const context={W,D,H,B,idx:(x,y,z)=>x+z*W+y*W*D,window,Uint8Array,Uint32Array,Math,Number,JSON,
    atob:s=>Buffer.from(s,'base64').toString('binary'),btoa:s=>Buffer.from(s,'binary').toString('base64')};
  vm.runInNewContext(source,context);
  return{B,window,idx:context.idx,W,D,H};
}

test('captura o terreno original e reconhece colunas ainda intactas',()=>{
  const w=makeWorld();
  assert.equal(w.window.MBWorldOrigin.isNatural(1,1),false);
  assert.equal(w.window.MBWorldOrigin.restrict(1,1,1),true);
  assert.equal(w.window.MBWorldOrigin.isNatural(1,1),true);
  assert.equal(w.window.MBWorldOrigin.isNatural(0,0),true);
  assert.equal(w.window.MBWorldOrigin.isNatural(3,2),false);
});

test('qualquer alteração na coluna protege a coluna inteira',()=>{
  const w=makeWorld();w.window.MBWorldOrigin.restrict(1,1,2);
  w.B[w.idx(1,2,1)]=99;
  assert.equal(w.window.MBWorldOrigin.isNatural(1,1),false);
});

test('salva e restaura a referência natural sem depender do terreno recém-gerado',()=>{
  const first=makeWorld();first.window.MBWorldOrigin.restrict(1,1,2);
  const saved=first.window.MBWorldOrigin.serialize();
  const second=makeWorld();
  assert.equal(second.window.MBWorldOrigin.restore(saved),true);
  assert.equal(second.window.MBWorldOrigin.isNatural(1,1),true);
  second.B[second.idx(1,2,1)]=99;
  assert.equal(second.window.MBWorldOrigin.isNatural(1,1),false);
});

test('rejeita referência corrompida e mantém todas as colunas protegidas',()=>{
  const w=makeWorld();
  assert.equal(w.window.MBWorldOrigin.restore({v:1,x0:0,z0:0,w:2,h:2,b:'%%%'}),false);
  assert.equal(w.window.MBWorldOrigin.isNatural(1,1),false);
});

test('a referência é persistida no save e restaurada depois de carregar os blocos',()=>{
  const load=fs.readFileSync('js/storage/load-world.js','utf8');
  const save=fs.readFileSync('js/storage/save-world.js','utf8');
  assert.match(load,/MBWorldOrigin\.restore\(o\.s\.origin\)/);
  assert.match(load,/MBWorldOrigin\.disable\(\)/);
  assert.match(save,/origin:\(typeof window!=='undefined'&&window\.MBWorldOrigin\)\?window\.MBWorldOrigin\.serialize\(\):null/);
});
