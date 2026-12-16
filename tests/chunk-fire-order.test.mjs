import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('build registra fogueiras e lampiões de todos os chunks antes da primeira malha',async()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const match=source.match(/function build\(onProgress,onDone,onError\)\{[\s\S]*?\n\}/);
  assert.ok(match,'função build encontrada');
  const blocks=new Uint8Array(32*16);
  blocks[20+0*32]=14; // fogueira no segundo chunk
  blocks[3+0*32]=15;  // lampião no primeiro chunk
  const lights=[],meshSnapshots=[],frames=[],progress=[];
  const context={
    W:32,D:16,H:1,CS:16,WD:512,B:blocks,
    window:{__mbPerfDebug:false},location:{search:''},URLSearchParams,
    performance:{now:()=>0},Math,spawnSpot:()=>[8,8],
    addFire:(x,y,z)=>lights.push({kind:'fire',x,y,z}),
    addLamp:(x,y,z)=>lights.push({kind:'lamp',x,y,z}),
    buildChunk:(cx,cz)=>meshSnapshots.push({cx,cz,lights:lights.map(x=>x.kind+':'+x.x)}),
    requestAnimationFrame:fn=>frames.push(fn),
    console
  };
  vm.createContext(context);
  vm.runInContext(match[0]+';globalThis.runBuild=build;',context);
  let done=false;
  context.runBuild((n,total)=>progress.push([n,total]),()=>{done=true;},error=>{throw error;});
  let guard=0;
  while(frames.length&&guard++<10)frames.shift()();
  assert.equal(done,true,'a montagem deve concluir');
  assert.equal(meshSnapshots.length,2,'os dois chunks devem ser construídos');
  assert.equal(meshSnapshots[0].lights.includes('fire:20'),true,
    'a primeira malha já deve enxergar a fogueira que está no chunk vizinho');
  assert.equal(meshSnapshots[0].lights.includes('lamp:3'),true,
    'a primeira malha deve enxergar também o lampião registrado no pré-scan');
  assert.deepEqual(progress,[[1,2],[2,2]]);
});

test('falha durante o pré-scan é encaminhada ao callback de erro',async()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const match=source.match(/function build\(onProgress,onDone,onError\)\{[\s\S]*?\n\}/);
  const frames=[];
  const context={
    W:16,D:16,H:1,CS:16,WD:256,B:new Uint8Array(256),
    window:{__mbPerfDebug:false},location:{search:''},URLSearchParams,
    performance:{now:()=>0},Math,spawnSpot:()=>[8,8],
    addFire:()=>{throw new Error('falha no pré-scan');},addLamp:()=>{},
    buildChunk:()=>{},requestAnimationFrame:fn=>frames.push(fn),console
  };
  context.B[0]=14;
  vm.createContext(context);
  vm.runInContext(match[0]+';globalThis.runBuild=build;',context);
  const errors=[];
  context.runBuild(null,()=>assert.fail('não deveria concluir'),error=>errors.push(error.message));
  frames.shift()();
  assert.deepEqual(errors,['falha no pré-scan']);
  assert.equal(frames.length,0,'não deve agendar a fase de malha após falha');
});
