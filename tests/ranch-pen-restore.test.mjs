import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/entities/nomad-ai.js','utf8');
const match=source.match(/function loadPen\(\)\{[\s\S]*?\n\}/);
assert.ok(match,'restauração do curral deve existir');

function load(saved){
  const context={
    noSave:false,PK:'pen',PW:9,PD:7,
    localStorage:{getItem:()=>saved===null?null:JSON.stringify(saved)},
    inb:()=>true,
    makePen:(x0,z0,side)=>({x0,z0,side,terrainVersion:0,lampVersion:0,troughVersion:2})
  };
  vm.createContext(context);
  vm.runInContext(match[0]+';globalThis.loadPen=loadPen;',context);
  return context.loadPen();
}

test('não restaura curral antigo sem confirmação de nivelamento',()=>{
  assert.equal(load({x0:12,z0:14,side:-1}),null);
  assert.equal(load({x0:12,z0:14,side:-1,terrainVersion:0}),null);
});

test('restaura somente curral com terreno confirmado e preserva a versão do cocho',()=>{
  const p=load({x0:12,z0:14,side:-1,terrainVersion:1,troughVersion:2,lampVersion:1});
  assert.ok(p);
  assert.equal(p.terrainVersion,1);
  assert.equal(p.troughVersion,2);
  assert.equal(p.lampVersion,1);
});

test('curral nivelado sem versão de lampião deve instalar os dois postes',()=>{
  const p=load({x0:12,z0:14,side:1,terrainVersion:1,troughVersion:2});
  assert.ok(p);
  assert.equal(p.terrainVersion,1);
  assert.equal(p.lampVersion,0);
});

test('não restaura coordenadas inválidas nem quando o save está desativado',()=>{
  assert.equal(load({x0:12,z0:14,side:0,terrainVersion:1}),null);
  const context={noSave:true,loadPen:null};
  vm.createContext(context);
  vm.runInContext(match[0]+';globalThis.loadPen=loadPen;',context);
  assert.equal(context.loadPen(),null);
});
