import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

import {source} from './helpers/nomad-ai-source.mjs';
const start=source.indexOf('const PEN_FULL=');
const end=source.indexOf('function siteOK(',start);
assert.ok(start>=0&&end>start,'planejador do terreno deve existir');
const helpers=source.slice(start,end);

function setup({heights,stock={},natural=()=>true,failCommit=false,failSave=false,failPen=false}={}){
  const W=40,D=40,H=16,PW=9,PD=7,x0=12,z0=14,side=-1,B=new Uint8Array(W*D*H),hm=new Int16Array(W*D);
  const idx=(x,y,z)=>x+z*W+y*W*D;
  const floor=[];
  for(let x=x0-1;x<=x0+PW;x++)for(let z=z0-1;z<=z0+PD;z++)floor.push([x,z]);
  const gx=x0+4,gz=z0;
  for(let k=2;k<=4;k++)floor.push([gx,gz+side*k]);
  floor.forEach(([x,z],i)=>{
    const g=heights?heights(i,floor.length):5;
    for(let y=1;y<g;y++)B[idx(x,y,z)]=2;
    B[idx(x,g,z)]=1;
  });
  const stockBox={...stock},window={MBWorldOrigin:{isNatural:natural}},saved=new Map();
  const localStorage={getItem:k=>saved.has(k)?saved.get(k):null,setItem:(k,v)=>saved.set(k,String(v)),removeItem:k=>saved.delete(k)};
  let commits=0,saves=0,penSaves=0;
  const context={
    W,D,H,PW,PD,B,hm,idx,window,localStorage,PK:'ranch-test',noSave:false,Uint8Array,Set,Math,Number,ALL:[1,2,3,4,6,7,9,10,11,12,17,19,34,35,36,37,38,39,41,42,43,44,45,46,47,48,49,50],
    inb:(x,z)=>x>=2&&z>=2&&x<W-2&&z<D-2,
    wet:()=>false,inHouse:()=>false,farmAt:()=>false,nearMan:()=>false,
    gY:(x,z)=>{for(let y=H-1;y>0;y--)if(B[idx(x,y,z)])return y;return 0;},
    solid:(x,y,z)=>B[idx(x,y,z)]>0,chestOK:()=>true,store:()=>stockBox,
    makePen:(x,z,s)=>({x0:x,z0:z,side:s,terrainVersion:0,terrainPlan:null,troughVersion:2}),
    savePen:()=>{penSaves++;return !failPen;},saveWorldEmergency:()=>{saves++;return !failSave;},
    commit:cells=>{
      commits++;
      const cols=new Set(cells.map(c=>c[0]+','+c[2]));
      for(const key of cols){const[x,z]=key.split(',').map(Number);let y=H-1;while(y>0&&!B[idx(x,y,z)])y--;hm[x*D+z]=y;}
      if(failCommit)throw new Error('simulated render failure');
    },
    console
  };
  vm.createContext(context);
  vm.runInContext(helpers+';globalThis.PEN_FULL=PEN_FULL;globalThis.planPenTerrain=planPenTerrain;globalThis.applyPenTerrain=applyPenTerrain;',context);
  return{context,B,hm,idx,floor,stock:stockBox,get commits(){return commits;},get saves(){return saves;},get penSaves(){return penSaves;},x0,z0,side};
}

test('planeja preenchimento com cubos inteiros e calcula a maioria das alturas',()=>{
  const w=setup({heights:i=>i<60?5:6,stock:{2:60}});
  const plan=w.context.planPenTerrain(w.x0,w.z0,w.side);
  assert.ok(plan);
  assert.equal(plan.target,6);
  assert.equal(plan.fillCount,60);
  assert.equal(plan.cutCount,0);
  assert.equal(plan.fillBlocks.length,60);
  assert.ok(plan.fillBlocks.every(id=>w.context.PEN_FULL.has(id)));
  assert.ok(plan.fillBlocks.every(id=>![5,8,13,24,25,26,27,28,29,30,31,32,33,40,60,61].includes(id)));
});

test('rejeita local sem referência natural, sem estoque suficiente ou com bloco inseguro',()=>{
  const changed=setup({stock:{2:100},natural:(x,z)=>!(x===12&&z===14)});
  const diag={reasons:{}};
  assert.equal(changed.context.planPenTerrain(changed.x0,changed.z0,changed.side,diag),null);
  assert.equal(diag.reasons['terreno alterado ou sem referência natural'],1,'o diagnóstico identifica a primeira condição que reprova o local');
  const short=setup({heights:i=>i<60?5:6,stock:{2:59}});
  assert.equal(short.context.planPenTerrain(short.x0,short.z0,short.side),null);
  const unsafe=setup({stock:{2:100}});
  unsafe.B[unsafe.idx(12,5,14)]=5;
  assert.equal(unsafe.context.planPenTerrain(unsafe.x0,unsafe.z0,unsafe.side),null);
});

test('aplica o nivelamento inteiro, consome o baú e devolve os blocos cortados',()=>{
  const w=setup({heights:i=>i<60?5:6,stock:{2:60}});
  const plan=w.context.planPenTerrain(w.x0,w.z0,w.side);
  const pen={x0:w.x0,z0:w.z0,side:w.side,troughVersion:2,terrainVersion:0,terrainPlan:plan};
  assert.equal(w.context.applyPenTerrain(pen),true);
  for(const[x,z]of w.floor)assert.equal(w.context.gY(x,z),6);
  assert.equal(w.stock[2],0,'os 60 blocos de aterro foram consumidos do baú');
  assert.equal(pen.terrainVersion,1);
  assert.equal(pen.terrainPlan,null);
  assert.equal(w.penSaves,1);
  assert.equal(w.saves,1);
  assert.equal(w.commits,1);
});

test('se a atualização do terreno falhar, restaura blocos, estoque e altura',()=>{
  const w=setup({heights:i=>i<60?5:6,stock:{2:60},failCommit:true});
  const before=Bcopy(w.B),stockBefore={...w.stock},hmBefore=Array.from(w.hm);
  const plan=w.context.planPenTerrain(w.x0,w.z0,w.side);
  const pen={x0:w.x0,z0:w.z0,side:w.side,troughVersion:2,terrainVersion:0,terrainPlan:plan};
  assert.equal(w.context.applyPenTerrain(pen),false);
  assert.deepEqual(Array.from(w.B),before);
  assert.deepEqual({...w.stock},stockBefore);
  assert.deepEqual(Array.from(w.hm),hmBefore);
  assert.equal(w.penSaves,0);
  function Bcopy(b){return Array.from(b);}
});

test('quando há mais terreno alto, corta para o nível inferior e devolve os blocos ao baú',()=>{
  const w=setup({heights:i=>i<42?5:6,stock:{}});
  const plan=w.context.planPenTerrain(w.x0,w.z0,w.side);
  assert.ok(plan);
  assert.equal(plan.target,5);
  assert.equal(plan.fillCount,0);
  assert.equal(plan.fillBlocks.length,0);
  assert.equal(plan.cutCount,60);
  const pen={x0:w.x0,z0:w.z0,side:w.side,troughVersion:2,terrainVersion:0,terrainPlan:plan};
  assert.equal(w.context.applyPenTerrain(pen),true);
  for(const[x,z]of w.floor)assert.equal(w.context.gY(x,z),5);
  assert.equal(w.stock[2],60,'os blocos retirados retornam ao baú');
});

test('se o salvamento verificado falhar, desfaz o nivelamento e não deixa o curral marcado como pronto',()=>{
  const w=setup({heights:i=>i<60?5:6,stock:{2:60},failSave:true});
  const before=Array.from(w.B),stockBefore={...w.stock},hmBefore=Array.from(w.hm);
  const plan=w.context.planPenTerrain(w.x0,w.z0,w.side);
  const pen={x0:w.x0,z0:w.z0,side:w.side,troughVersion:2,terrainVersion:0,terrainPlan:plan};
  assert.equal(w.context.applyPenTerrain(pen),false);
  assert.deepEqual(Array.from(w.B),before);
  assert.deepEqual({...w.stock},stockBefore);
  assert.deepEqual(Array.from(w.hm),hmBefore);
  assert.equal(w.context.localStorage.getItem('ranch-test'),null);
  assert.equal(w.penSaves,0);
  assert.equal(w.saves,1);
});

test('se o marcador do curral não puder ser salvo, não cria curral nem deixa metadado falso',()=>{
  const w=setup({heights:i=>i<60?5:6,stock:{2:60},failPen:true});
  const plan=w.context.planPenTerrain(w.x0,w.z0,w.side);
  const pen={x0:w.x0,z0:w.z0,side:w.side,troughVersion:2,terrainVersion:0,terrainPlan:plan};
  assert.equal(w.context.applyPenTerrain(pen),false);
  for(const[x,z]of w.floor)assert.equal(w.context.gY(x,z),6,'o mundo salvo permanece nivelado');
  assert.equal(w.stock[2],0,'o estoque consumido corresponde ao terreno salvo');
  assert.equal(w.context.localStorage.getItem('ranch-test'),null);
  assert.equal(w.penSaves,1);
  assert.equal(w.saves,1);
});
