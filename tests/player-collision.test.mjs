import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const loop=fs.readFileSync('js/core/loop.js','utf8');
const start=loop.indexOf('let nx=P.x+P.vx*dt;');
const end=loop.indexOf('const gnd0=P.ground,prevY=P.y;',start);
assert.ok(start>=0&&end>start,'o trecho real de movimentação horizontal deve existir');
const horizontalMovement=loop.slice(start,end);

function runMovement({hit}) {
  const P={x:0,y:0,z:0,vx:1,vy:0,vz:1,ground:true};
  const context={P,dt:1,hit,rampWall:()=>false,stepOff:0,PLAYER_STEP_UP:1.001};
  vm.runInNewContext(horizontalMovement,context);
  return {P,stepOff:context.stepOff};
}

test('uma movimentação diagonal não pode aplicar dois degraus automáticos no mesmo quadro',()=>{
  // Reproduz uma quina: X exige um degrau e, após o primeiro ajuste,
  // Z também parece exigir outro. O trecho real do loop é executado.
  const result=runMovement({hit:(x,y,z)=>{
    if(x>0&&z===0)return y<1.001;
    if(x>0&&z>0)return y<2.002;
    return false;
  }});
  assert.ok(result.P.y<=1.020001,'a elevação horizontal deve ser limitada a um degrau por quadro');
  assert.ok(result.stepOff>=-1.020001,'a compensação da câmera não deve acumular dois degraus');
});

test('movimentação livre nos dois eixos não altera a altura nem a compensação da câmera',()=>{
  const result=runMovement({hit:()=>false});
  assert.equal(result.P.x,1);
  assert.equal(result.P.z,1);
  assert.equal(result.P.y,0);
  assert.equal(result.stepOff,0);
});

test('a câmera permanece dentro do volume vertical do personagem após subidas repetidas',()=>{
  const cameraStart=loop.indexOf('stepOff=Math.max(-.75,Math.min(PH-EY-.1,stepOff));');
  const cameraEnd=loop.indexOf('camera.rotation.y=',cameraStart);
  assert.ok(cameraStart>=0&&cameraEnd>cameraStart,'o posicionamento real da câmera deve existir');
  const cameraMovement=loop.slice(cameraStart,cameraEnd);
  const P={x:4,y:10,z:4};
  const camera={position:{set(x,y,z){this.x=x;this.y=y;this.z=z;}}};
  const context={P,camera,EY:1.6/.6,PH:1.79/.6,stepOff:-4.5,dt:1/60};
  vm.runInNewContext(cameraMovement,context);
  const relativeY=camera.position.y-P.y;
  assert.ok(relativeY>=.1,'a câmera não pode ficar abaixo dos pés');
  assert.ok(relativeY<=context.PH-.1,'a câmera não pode ultrapassar o topo físico do personagem');
});

test('a suavização normal da câmera continua funcionando sem exceder o limite seguro',()=>{
  const cameraStart=loop.indexOf('stepOff=Math.max(-.75,Math.min(PH-EY-.1,stepOff));');
  const cameraEnd=loop.indexOf('camera.rotation.y=',cameraStart);
  const cameraMovement=loop.slice(cameraStart,cameraEnd);
  const P={x:4,y:10,z:4};
  const camera={position:{set(x,y,z){this.x=x;this.y=y;this.z=z;}}};
  const context={P,camera,EY:1.6/.6,PH:1.79/.6,stepOff:-.4,dt:1/60};
  vm.runInNewContext(cameraMovement,context);
  assert.ok(Math.abs((camera.position.y-P.y)-(context.EY-.4))<1e-9);
});

test('permite subir um bloco sob cobertura com três blocos de altura livre',()=>{
  const player=fs.readFileSync('js/player/player.js','utf8');
  const hitStart=player.indexOf('function hit(px,py,pz){');
  const hitEnd=player.indexOf('\n',player.indexOf('return false;}',hitStart))+1;
  assert.ok(hitStart>=0&&hitEnd>hitStart,'a função real de colisão deve existir');
  const hitSource=player.slice(hitStart,hitEnd);
  const P={x:.5,y:0,z:.5,vx:2,vy:0,vz:0,ground:true};
  const solid=(x,y,z)=>(x===1&&y===0&&z===0)||(x===1&&y===4&&z===0);
  const context={P,dt:.1,stepOff:0,PRAD:.35,PH:1.79/.6,PLAYER_STEP_UP:1.001,solid,rampWall:()=>false};
  vm.runInNewContext(hitSource,context);
  assert.match(loop,/const PLAYER_STEP_UP=1\\.001;/,'a subida deve usar um bloco exato com margem mínima');
  const horizontalStart=loop.indexOf('let stepped=false;');
  const horizontalEnd=loop.indexOf('const gnd0=P.ground,prevY=P.y;',horizontalStart);
  assert.ok(horizontalStart>=0&&horizontalEnd>horizontalStart,'a resolução horizontal real deve existir');
  vm.runInNewContext(loop.slice(horizontalStart,horizontalEnd),context);
  assert.ok(P.y>=1&&P.y<1.01,'o jogador deve subir exatamente um bloco, com pequena margem numérica');
});
