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
  const context={P,dt:1,hit,rampWall:()=>false,stepOff:0};
  vm.runInNewContext(horizontalMovement,context);
  return {P,stepOff:context.stepOff};
}

test('uma movimentação diagonal não pode aplicar dois degraus automáticos no mesmo quadro',()=>{
  // Reproduz uma quina: X exige um degrau e, após o primeiro ajuste,
  // Z também parece exigir outro. O trecho real do loop é executado.
  const result=runMovement({hit:(x,y,z)=>{
    if(x>0&&z===0)return y<1.02;
    if(x>0&&z>0)return y<2.04;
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
