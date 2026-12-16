import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const loaderSource=fs.readFileSync('js/storage/load-world.js','utf8');
const playerSource=fs.readFileSync('js/player/player.js','utf8');
const restoreFile=fs.readFileSync('js/storage/save-world.js','utf8');
const restoreSource=restoreFile.slice(restoreFile.indexOf('const _num='),restoreFile.length);

function loadSavedWorld(saved){
  const writes=[];
  const storage={
    getItem:key=>key==='miniblocos_v1'?JSON.stringify(saved):null,
    setItem:(key,value)=>writes.push([key,value])
  };
  const context={
    NETQ:{get:()=>null},localStorage:storage,atob:value=>Buffer.from(value,'base64').toString('binary'),
    W:2,D:1,H:1,B:new Uint8Array(2),T:{1:'Pedra'},SEED:0,
    idx:(x,y,z)=>x,hm:new Int16Array(2)
  };
  const loaded=vm.runInNewContext(loaderSource+';({SV,SEED})',context);
  return {context,loaded,writes};
}

test('carrega blocos RLE e restaura progresso do save real sem criar backup',()=>{
  const saved={
    v:1,w:2,d:1,h:1,seed:12345,
    b:Buffer.from([1,1,0,1]).toString('base64'),
    p:{x:1.5,y:2,z:0.5,yaw:0.5,pitch:0.1},
    s:{hp:17,food:13,inv:{1:32},names:['Pedra'],cur:0,tool:1,chests:{'1,2,3':{1:5}},bedPos:[12,31]}
  };
  const {context,loaded,writes}=loadSavedWorld(saved);
  assert.deepEqual(Array.from(context.B),[1,0]);
  assert.equal(loaded.SV.seed,12345);
  assert.equal(loaded.SV.p.x,1.5);
  assert.equal(loaded.SV.s.hp,17);
  assert.equal(writes.length,0);

  Object.assign(context,{spawnSpot:()=>[0,0],get:()=>false,H:10,W:2,D:1});
  const player=vm.runInNewContext(playerSource+';P',context);
  assert.equal(player.x,1.5);
  assert.equal(player.y,2);
  assert.equal(player.z,0.5);
  assert.equal(player.yaw,0.5);
  assert.equal(player.pitch,0.1);

  const calls={picked:null,tool:null};
  Object.assign(context,{
    hp:20,food:20,air:10,meat:0,apples:0,cooked:0,dayT:0,arrows:0,
    inv:{'1':0},names:['Grama'],ALL:['Grama'],cur:0,tool:0,bFull:false,
    ICONS:[],BF:'cheio',BE:'vazio',chests:{},bedPos:null,doors:[],P:{y:8},
    TOOLS:[0,1],fallMax:0,hudKey:'',pick:v=>calls.picked=v,setTool:v=>calls.tool=v,
    rebuildCells:()=>{},cooksFromSave:()=>{},furnsFromSave:()=>{},
    restorePin:()=>{},waterFromSave:()=>{},twFromSave:()=>{}
  });
  context.__savedState=loaded.SV.s;
  vm.runInNewContext(restoreSource+';restoreState(__savedState)',context);
  assert.equal(context.hp,17);
  assert.equal(context.food,13);
  assert.equal(context.inv[1],32);
  assert.deepEqual(JSON.parse(JSON.stringify(context.chests)),{'1,2,3':{1:5}});
  assert.deepEqual(JSON.parse(JSON.stringify(context.bedPos)),[12,31]);
  assert.equal(calls.picked,0);
  assert.equal(calls.tool,1);
});

test('save incompatível não é aplicado e uma cópia de segurança é preservada',()=>{
  const saved={v:1,w:99,d:1,h:1,seed:7,b:'AQE='};
  const {context,loaded,writes}=loadSavedWorld(saved);
  assert.equal(loaded.SV,null);
  assert.deepEqual(Array.from(context.B),[0,0]);
  assert.equal(writes.length,1);
  assert.equal(writes[0][0],'miniblocos_v1_backup');
  assert.equal(writes[0][1],JSON.stringify(saved));
});
