import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const fence=fs.readFileSync('js/blocks/fence.js','utf8');
const animals=fs.readFileSync('js/entities/animals.js','utf8');
const keyboard=fs.readFileSync('js/input/keyboard-mouse.js','utf8');

test('portões mantêm conexão visual com cercas alinhadas',()=>{
  const source=fence.match(/const fenceConn=([^;]+);/);
  assert.ok(source,'fenceConn deve existir');
  const context={OPQ:()=>false};
  vm.runInNewContext(source[0]+';this.check=fenceConn',context);
  assert.equal(context.check(60,0),true);
  assert.equal(context.check(62,0),true);
  assert.equal(context.check(64,0),true);
  assert.equal(context.check(65,0),true);
  assert.equal(context.check(63,0),false);
  assert.equal(context.check(63,1),true);
  assert.equal(context.check(66,1),true);
  assert.equal(context.check(67,1),true);
});

test('animais atravessam os quatro estados de portão aberto',()=>{
  const start=animals.indexOf('function hitB(');
  const end=animals.indexOf('// Colisão horizontal dos animais',start);
  assert.ok(start>=0&&end>start,'hitB deve existir');
  const source=animals.slice(start,end);
  for(const gate of [64,65,66,67]){
    const context={
      get:(x,y,z)=>x===0&&y===1&&z===0?gate:0,
      solid:(x,y,z)=>{const t=x===0&&y===1&&z===0?gate:0;return t>0&&t!==8&&t!==21;},
      aSlope:()=>false,hitFence:()=>false
    };
    vm.runInNewContext(source+';this.check=hitB',context);
    assert.equal(context.check(.5,1,.5,.3,.7),false,'estado aberto '+gate+' deve permitir passagem');
  }
});

test('animais continuam bloqueados pelo portão fechado',()=>{
  const start=animals.indexOf('function hitB(');
  const end=animals.indexOf('// Colisão horizontal dos animais',start);
  const source=animals.slice(start,end);
  const context={get:()=>62,solid:()=>true,aSlope:()=>false,hitFence:()=>false};
  vm.runInNewContext(source+';this.check=hitB',context);
  assert.equal(context.check(.5,1,.5,.3,.7),true);
});

test('tecla Espaço aciona o portão próximo sem repetição automática',()=>{
  assert.match(fence,/function tryGateNearby\(\)/);
  assert.match(keyboard,/if\(e\.code==='Space'\)\{e\.preventDefault\(\);if\(playing&&!e\.repeat\)tryGateNearby\(\);\}/);
});
