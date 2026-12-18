import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/entities/nomad-ai.js','utf8');
const start=source.indexOf('function penTodo(p)');
const end=source.indexOf('// abre/fecha o portão',start);
assert.ok(start>=0&&end>start,'construtor atômico da cerca deve existir');
const helpers=source.slice(start,end);

function setup({conflict=false,failSave=false,existing=false}={}){
  const W=10,D=10,H=5,B=new Uint8Array(W*D*H),idx=(x,y,z)=>x+z*W+y*W*D;
  const ring=[{x:2,y:2,z:2},{x:3,y:2,z:2},{x:4,y:2,z:2}];
  const p={ring,gx:4,gy:2,gz:3,skip:new Set(['3,2']),built:false};
  for(const c of ring)B[idx(c.x,c.y-1,c.z)]=1;
  B[idx(p.gx,p.gy-1,p.gz)]=1;
  if(conflict)B[idx(3,2,2)]=6;
  if(existing){B[idx(2,2,2)]=60;B[idx(p.gx,p.gy,p.gz)]=64;}
  let commits=0,saves=0;
  const context={B,idx,solid:(x,y,z)=>B[idx(x,y,z)]>0,commit:()=>{commits++;},
    saveWorldEmergency:()=>{saves++;return !failSave;}};
  vm.createContext(context);
  vm.runInContext(helpers+';globalThis.penTodo=penTodo;globalThis.applyPenFence=applyPenFence;',context);
  return{B,idx,p,context,get commits(){return commits;},get saves(){return saves;}};
}

test('constrói todos os lados e o portão sem respeitar skips antigos',()=>{
  const w=setup();
  assert.equal(w.context.penTodo(w.p).length,4);
  assert.equal(w.context.applyPenFence(w.p),true);
  for(const c of w.p.ring)assert.equal(w.B[w.idx(c.x,c.y,c.z)],60);
  assert.equal(w.B[w.idx(w.p.gx,w.p.gy,w.p.gz)],62);
  assert.equal(w.p.built,true);
  assert.equal(w.commits,1);
  assert.equal(w.saves,1);
});

test('se houver um obstáculo, não coloca nenhuma parte da cerca',()=>{
  const w=setup({conflict:true});
  assert.equal(w.context.applyPenFence(w.p),false);
  assert.equal(w.B[w.idx(2,2,2)],0);
  assert.equal(w.B[w.idx(4,2,2)],0);
  assert.equal(w.B[w.idx(w.p.gx,w.p.gy,w.p.gz)],0);
  assert.equal(w.commits,0);
  assert.equal(w.saves,0);
});

test('se o salvamento falhar, desfaz todos os blocos da cerca e do portão',()=>{
  const w=setup({failSave:true});
  assert.equal(w.context.applyPenFence(w.p),false);
  for(const c of w.p.ring)assert.equal(w.B[w.idx(c.x,c.y,c.z)],0);
  assert.equal(w.B[w.idx(w.p.gx,w.p.gy,w.p.gz)],0);
  assert.equal(w.p.built,false);
  assert.equal(w.commits,2);
  assert.equal(w.saves,1);
});

test('completa trechos ausentes sem substituir cerca ou portão já existentes',()=>{
  const w=setup({existing:true});
  assert.equal(w.context.applyPenFence(w.p),true);
  assert.equal(w.B[w.idx(2,2,2)],60);
  assert.equal(w.B[w.idx(3,2,2)],60);
  assert.equal(w.B[w.idx(4,2,2)],60);
  assert.equal(w.B[w.idx(w.p.gx,w.p.gy,w.p.gz)],64);
  assert.equal(w.commits,1);
});
