import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const loop=fs.readFileSync('js/core/loop.js','utf8');

test('escada não eleva o jogador para dentro de um teto baixo',()=>{
  const start=loop.indexOf('    {const rs=rampSurface(P.x,P.y,P.z);');
  const end=loop.indexOf('\n    if(P.y<-10)',start);
  assert.ok(start>=0&&end>start,'o trecho real de resolução da escada deve existir');
  const source=loop.slice(start,end);
  const P={x:1,y:0,z:1,vx:1,vy:0,vz:0,ground:true};
  const context={
    P,dt:1/60,stepOff:0,fallMax:0,gnd0:true,prevY:0,
    rampSurface:()=>.5,rampWall:()=>false,RAMP_STEP:.62,RAMP_AIR:.3,
    hit:(x,y,z)=>y>=.5,moveStartX:0,moveStartZ:1
  };
  vm.runInNewContext(source,context);
  assert.equal(P.y,0,'os pés não podem subir quando o volume do jogador colide com o teto');
  assert.equal(P.x,0,'o avanço para dentro da escada deve ser desfeito quando não há altura livre');
});

test('escada continua elevando normalmente quando há espaço livre acima',()=>{
  const start=loop.indexOf('    {const rs=rampSurface(P.x,P.y,P.z);');
  const end=loop.indexOf('\n    if(P.y<-10)',start);
  const source=loop.slice(start,end);
  const P={x:1,y:0,z:1,vx:1,vy:0,vz:0,ground:true};
  const context={
    P,dt:1/60,stepOff:0,fallMax:0,gnd0:true,prevY:0,
    rampSurface:()=>.5,rampWall:()=>false,RAMP_STEP:.62,RAMP_AIR:.3,
    hit:()=>false,moveStartX:0,moveStartZ:1
  };
  vm.runInNewContext(source,context);
  assert.equal(P.y,.5);
  assert.equal(P.ground,true);
});

test('o caminho de subida em bloco comum mantém a verificação de espaço para a cabeça',()=>{
  assert.match(loop,/!hit\(nx,P\.y\+PLAYER_STEP_UP,P\.z\)/);
  assert.match(loop,/!hit\(P\.x,P\.y\+PLAYER_STEP_UP,nz\)/);
});
