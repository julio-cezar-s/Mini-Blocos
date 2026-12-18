import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/entities/nomad-ai.js','utf8');
const start=source.indexOf('function pitOK(');
const end=source.indexOf('function obraFits(',start);
assert.ok(start>=0&&end>start,'pitOK deve estar definida antes de obraFits');

function setup({height=5,id=1,water=false,house=false,farm=false,blocked=false}={}){
  const W=20,D=20,H=12,B=new Uint8Array(W*D*H);
  const idx=(x,y,z)=>x+z*W+y*W*D;
  B[idx(8,height,8)]=id;
  if(blocked)B[idx(8,height+2,8)]=1;
  const context={
    W,D,H,B,idx,
    inb:(x,z)=>x>=2&&z>=2&&x<W-2&&z<D-2,
    wet:()=>water,inHouse:()=>house,farmAt:()=>farm,
    gY:()=>height,solid:(x,y,z)=>B[idx(x,y,z)]>0
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start,end)+';globalThis.checkPit=pitOK;',context);
  return context;
}

test('pitOK aceita piso sólido e espaço livre',()=>{
  assert.equal(setup().checkPit(8,8,5),true);
});

test('pitOK aceita diferença máxima de um bloco no acesso',()=>{
  assert.equal(setup({height:6}).checkPit(8,8,5),true);
  assert.equal(setup({height:7}).checkPit(8,8,5),false);
});

test('pitOK rejeita água, casas, plantações e blocos inadequados',()=>{
  for(const options of [{water:true},{house:true},{farm:true},{id:0},{id:8},{id:4},{id:5},{id:13},{id:40}]){
    assert.equal(setup(options).checkPit(8,8,5),false,JSON.stringify(options));
  }
});

test('pitOK rejeita piso sem colisão sólida ou com espaço ocupado até três blocos',()=>{
  assert.equal(setup({id:0}).checkPit(8,8,5),false);
  assert.equal(setup({blocked:true}).checkPit(8,8,5),false);
});

test('obraFits continua usando pitOK para validar o terreno e o acesso',()=>{
  assert.match(source,/if\(!pitOK\(x,z,g0\)/);
  assert.match(source,/if\(!pitOK\(cx\+fx\*k,cz\+fz\*k,g0\)\)/);
});
