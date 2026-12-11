import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/storage/save-world.js','utf8');
const restoreSource=source.slice(source.indexOf('const _num='),source.length);

function runRestore(saved){
  const calls={picked:null,tool:null,doors:0,cooks:null,furnaces:null,pin:null,water:null,time:null};
  const context={
    W:64,D:64,H:48,B:new Uint8Array(64*64*48),idx:()=>0,
    hp:20,food:20,air:10,meat:0,apples:0,cooked:0,dayT:0,arrows:0,
    inv:{'1':0,'3':0,'4':0},names:['Grama','Pedra'],ALL:['Grama','Pedra'],
    cur:0,tool:0,bFull:false,ICONS:[],BF:'cheio',BE:'vazio',chests:{},bedPos:null,
    doors:[],P:{y:8},TOOLS:[0,1,2],fallMax:0,hudKey:'',
    pick:v=>calls.picked=v,setTool:v=>calls.tool=v,rebuildCells:()=>{calls.doors++;},
    cooksFromSave:v=>{calls.cooks=v;},furnsFromSave:v=>{calls.furnaces=v;},
    restorePin:v=>{calls.pin=v;},waterFromSave:v=>{calls.water=v;},
    twFromSave:v=>{calls.time=v;},__saved:saved
  };
  if(saved.doors?.length)context.B[0]=20;
  vm.runInNewContext(restoreSource+';restoreState(__saved)',context);
  return {state:context,calls};
}

test('restoreState real restaura inventário, vida, fome, posição de hotbar e progresso',()=>{
  const {state,calls}=runRestore({
    hp:17,food:13,air:8.5,meat:4,apples:6,cooked:2,dayT:0.42,arrows:7,
    inv:{1:32,3:18,4:9,999:500},names:['Pedra','inválido'],cur:1,tool:2,bFull:true
  });
  assert.equal(state.hp,17);
  assert.equal(state.food,13);
  assert.equal(state.air,8.5);
  assert.equal(state.meat,4);
  assert.equal(state.apples,6);
  assert.equal(state.cooked,2);
  assert.equal(state.dayT,0.42);
  assert.equal(state.arrows,7);
  assert.equal(state.inv[1],32);
  assert.equal(state.inv[3],18);
  assert.equal(state.inv[4],9);
  assert.equal(state.names[0],'Pedra');
  assert.equal(state.names[1],'Pedra');
  assert.equal(state.bFull,true);
  assert.equal(calls.picked,1);
  assert.equal(calls.tool,2);
});

test('restoreState real preserva estruturas e dados auxiliares do mundo',()=>{
  const saved={
    chests:{'1,2,3':{1:5,3:0},'ruim':{1:99}},
    bedPos:[12,31],
    doors:[{cells:[[1,2,3]],s:-1}],
    cooks:[{x:1}],fuelLeft:4,furns:[{x:2}],pin:{x:3},wd:{water:1},tw:{time:2}
  };
  const {state,calls}=runRestore(saved);
  assert.deepEqual(JSON.parse(JSON.stringify(state.chests)),{'1,2,3':{1:5}});
  assert.deepEqual(JSON.parse(JSON.stringify(state.bedPos)),[12,31]);
  assert.equal(state.doors.length,1);
  assert.equal(state.doors[0].s,-1);
  assert.equal(calls.doors,1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.cooks)),saved.cooks);
  assert.equal(state.fuelLeft,4);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.furnaces)),saved.furns);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.pin)),saved.pin);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.water)),saved.wd);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.time)),saved.tw);
});

test('restoreState ignora valores inválidos sem sobrescrever os padrões',()=>{
  const {state,calls}=runRestore({hp:'muito',food:-50,air:Infinity,dayT:'noite',inv:{1:'trinta'},bedPos:['x',2],cur:99,tool:-4});
  assert.equal(state.hp,20);
  assert.equal(state.food,0);
  assert.equal(state.air,10);
  assert.equal(state.dayT,0);
  assert.equal(state.inv[1],0);
  assert.equal(state.bedPos,null);
  assert.equal(calls.picked,1);
  assert.equal(calls.tool,0);
});
