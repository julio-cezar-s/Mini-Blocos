import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const saver=fs.readFileSync('js/storage/save-world.js','utf8');
const loader=fs.readFileSync('js/player/player.js','utf8');
const restore=fs.readFileSync('js/storage/save-world.js','utf8');

function savedMetadata(){
  const start=saver.indexOf('function saveMeta(){');
  const end=saver.indexOf('\nfunction encodeWorldSync',start);
  assert.notEqual(start,-1,'saveMeta deve existir');
  assert.notEqual(end,-1,'saveMeta deve estar completo antes de encodeWorldSync');
  const saveFunction=saver.slice(start,end);
  const state={
    W:64,D:64,H:48,SEED:987654321,
    P:{x:12.5,y:9.25,z:31.75,yaw:1.2,pitch:-0.3},
    hp:17,food:13,air:8.5,meat:4,apples:6,cooked:2,dayT:0.42,
    inv:{1:32,3:18,4:9,68:1},names:['Grama','Pedra'],cur:2,tool:1,
    bFull:true,arrows:7,chests:{'1,2,3':{1:5}},bedPos:[12,31],
    doors:[{cells:[[1,2,3]],s:1}],cooksToSave:()=>[{x:1}],
    fuelLeft:4,furnsToSave:()=>[{x:2}],pin:{x:3},waterToSave:()=>({a:1}),
    twToSave:()=>({b:2})
  };
  return vm.runInNewContext(saveFunction+';saveMeta()',state);
}

test('save inclui posição, rotação, inventário, hotbar e progresso do jogador',()=>{
  const save=savedMetadata();
  assert.deepEqual(JSON.parse(JSON.stringify(save.p)),{x:12.5,y:9.25,z:31.75,yaw:1.2,pitch:-0.3});
  assert.equal(save.s.hp,17);
  assert.equal(save.s.food,13);
  assert.equal(save.s.inv[1],32);
  assert.equal(save.s.inv[3],18);
  assert.equal(save.s.cur,2);
  assert.equal(save.s.tool,1);
  assert.equal(save.s.dayT,0.42);
});

test('save inclui baús, cama, portas, fornos, culinária, combustível e dados auxiliares',()=>{
  const s=savedMetadata().s;
  assert.deepEqual(JSON.parse(JSON.stringify(s.chests)),{'1,2,3':{1:5}});
  assert.deepEqual(JSON.parse(JSON.stringify(s.bedPos)),[12,31]);
  assert.equal(s.doors.length,1);
  assert.equal(s.cooks[0].x,1);
  assert.equal(s.fuelLeft,4);
  assert.equal(s.furns[0].x,2);
  assert.equal(s.pin.x,3);
  assert.equal(s.wd.a,1);
  assert.equal(s.tw.b,2);
});

test('restauração da posição aceita somente coordenadas numéricas dentro do mundo',()=>{
  assert.match(loader,/if\(SV&&SV\.p\)/);
  assert.match(loader,/q\.x>=0&&q\.x<W&&q\.z>=0&&q\.z<D&&q\.y>-5&&q\.y<H\+5/);
  assert.match(loader,/\[q\.x,q\.y,q\.z,q\.yaw,q\.pitch\]\.every\(num\)/);
});

test('restauração do inventário valida chaves e quantidades sem descartar itens válidos',()=>{
  assert.match(restore,/if\(s\.inv&&typeof s\.inv==='object'\)for\(const k in s\.inv\)if\(_has\(inv,k\)\)inv\[k\]=_int\(s\.inv\[k\],inv\[k\],0,99999\)/);
  assert.match(restore,/if\(Array\.isArray\(s\.names\)\)/);
  assert.match(restore,/pick\(_int\(s\.cur,0,0,names\.length-1\)\)/);
  assert.match(restore,/setTool\(_int\(s\.tool,0,0,TOOLS\.length-1\)\)/);
});

test('a atualização só recarrega depois da gravação e validação do mesmo save',()=>{
  const update=fs.readFileSync('js/ui/update-check.js','utf8');
  assert.match(update,/saveWorldEmergency\(\)!==true/);
  assert.match(update,/localStorage\.getItem\('miniblocos_v1'\)/);
  assert.match(update,/MBSaveValidation\.validate\(raw,window\.saveValidationOptions\(\)\)/);
  assert.match(update,/location\.reload\(\)/);
});
