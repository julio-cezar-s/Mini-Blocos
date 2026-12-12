import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const saveSource=fs.readFileSync('js/storage/save-world.js','utf8');
const validationSource=fs.readFileSync('js/storage/save-validation.js','utf8');
const updateSource=fs.readFileSync('js/ui/update-check.js','utf8');
const loadSource=fs.readFileSync('js/storage/load-world.js','utf8');
const playerSource=fs.readFileSync('js/player/player.js','utf8');

function section(source,startMarker,endMarker){
  const start=source.indexOf(startMarker);
  assert.notEqual(start,-1,'trecho inicial deve existir: '+startMarker);
  const end=source.indexOf(endMarker,start);
  assert.notEqual(end,-1,'trecho final deve existir: '+endMarker);
  return source.slice(start,end);
}

function createStorage(){
  const values=new Map();
  return {
    values,
    getItem:key=>values.has(key)?values.get(key):null,
    setItem:(key,value)=>values.set(key,String(value)),
    removeItem:key=>values.delete(key)
  };
}

test('fluxo entre duas inicializações salva, atualiza e restaura o mesmo mundo',()=>{
  const storage=createStorage();
  const saveState={
    W:2,D:1,H:1,SEED:987654321,
    P:{x:1.5,y:2,z:0.5,yaw:1.2,pitch:-0.3},
    B:new Uint8Array([1,0]),T:{1:'Pedra'},
    hp:17,food:13,air:8.5,meat:4,apples:6,cooked:2,dayT:0.42,
    inv:{1:32},names:['Pedra'],cur:0,tool:1,bFull:true,arrows:7,
    chests:{'1,0,0':{1:5}},bedPos:[1,0],doors:[],
    cooksToSave:()=>[{x:1}],fuelLeft:4,furnsToSave:()=>[{x:2}],
    pin:{x:3},waterToSave:()=>({water:1}),twToSave:()=>({time:2}),
    noSave:false,SAVE_KEY:'miniblocos_v1',localStorage:storage,
    window:{},atob:value=>Buffer.from(value,'base64').toString('binary'),
    btoa:value=>Buffer.from(value,'binary').toString('base64'),
    console,setInterval:()=>1
  };
  vm.createContext(saveState);
  vm.runInContext(validationSource,saveState);
  const saveFunctions=[
    section(saveSource,'function saveMeta(){','\nfunction encodeWorldSync'),
    section(saveSource,'function encodeWorldSync(source){','\nfunction saveValidationOptions'),
    section(saveSource,'function saveValidationOptions(){','\nfunction saveWorldSync'),
    section(saveSource,'function saveWorldSync(msg){','\nlet saveWorker'),
    'function stopSaveWorker(){}',
    'let saveQueued=false,saveQueuedMsg=false;',
    section(saveSource,'function saveWorldEmergency(){','\naddEventListener')
  ].join('\n');
  vm.runInContext(saveFunctions+';window.saveWorldEmergency=saveWorldEmergency;window.saveValidationOptions=saveValidationOptions;',saveState);

  const saved=saveState.window.saveWorldEmergency();
  assert.equal(saved,true,'o salvamento real deve confirmar a gravação');
  const originalRaw=storage.getItem('miniblocos_v1');
  assert.ok(originalRaw,'o save deve permanecer no armazenamento compartilhado');
  assert.equal(saveState.window.MBSaveValidation.validate(originalRaw,saveState.saveValidationOptions()),true);

  let reloads=0;
  const updateWindow={
    __worldBuildDone:true,
    __mbGetUpdateBlockReason:()=> '',
    saveWorldEmergency:saveState.window.saveWorldEmergency,
    saveValidationOptions:saveState.saveValidationOptions,
    MBSaveValidation:saveState.window.MBSaveValidation
  };
  const head={children:[],appendChild(node){this.children.push(node);}};
  const body={children:[],appendChild(node){this.children.push(node);}};
  const document={
    visibilityState:'hidden',baseURI:'https://miniblocos.test/game/',head,body,
    querySelector:selector=>({content:selector.includes('save-format')?'1':'abcdef12'}),
    createElement:tag=>({tagName:tag,children:[],appendChild(child){this.children.push(child);}}),
    getElementById:()=>null,addEventListener:()=>{}
  };
  const updateContext={
    window:updateWindow,document,URL,localStorage:storage,
    location:{reload:()=>{reloads++;}},
    fetch:()=>Promise.reject(new Error('não deve consultar rede neste teste')),
    setInterval:()=>1,console:{warn:()=>{},error:()=>{}}
  };
  vm.runInNewContext(updateSource,updateContext);
  const button={disabled:false,textContent:'ATUALIZAR AGORA'};
  const message={textContent:''};
  updateWindow.__mbApplySafeUpdate(button,message,true,{buildId:'12345678',saveFormatVersion:1});
  assert.equal(reloads,1,'a atualização só pode recarregar depois de salvar e validar');
  assert.equal(storage.getItem('miniblocos_v1'),originalRaw,'a etapa de atualização não pode substituir o save');

  const loadContext={
    NETQ:{get:()=>null},localStorage:storage,
    atob:value=>Buffer.from(value,'base64').toString('binary'),
    W:2,D:1,H:1,B:new Uint8Array(2),T:{1:'Pedra'},SEED:0,
    idx:x=>x,hm:new Int16Array(2)
  };
  vm.createContext(loadContext);
  vm.runInContext(loadSource+';globalThis.__loaded={SV,SEED};',loadContext);
  assert.ok(loadContext.__loaded.SV,'a segunda inicialização deve aceitar o save anterior');
  assert.equal(loadContext.__loaded.SEED,987654321);

  Object.assign(loadContext,{
    spawnSpot:()=>[0,0],get:()=>false,solid:()=>false
  });
  vm.runInContext(playerSource+';globalThis.__player=P;',loadContext);
  assert.deepEqual(
    [loadContext.__player.x,loadContext.__player.y,loadContext.__player.z,loadContext.__player.yaw,loadContext.__player.pitch],
    [1.5,2,0.5,1.2,-0.3],
    'a posição e a rotação do jogador devem sobreviver à atualização'
  );

  const restored={...loadContext,
    hp:20,food:20,air:10,meat:0,apples:0,cooked:0,dayT:0,arrows:0,
    inv:{1:0},names:['Pedra'],ALL:['Pedra'],cur:0,tool:0,bFull:false,
    ICONS:[],BF:'cheio',BE:'vazio',chests:{},bedPos:null,doors:[],
    P:loadContext.__player,__saved:loadContext.__loaded.SV.s,TOOLS:[0,1],fallMax:0,hudKey:'',
    pick:()=>{},setTool:()=>{},rebuildCells:()=>{},cooksFromSave:()=>{},
    furnsFromSave:()=>{},restorePin:()=>{},waterFromSave:()=>{},twFromSave:()=>{}
  };
  const restoreSource=saveSource.slice(saveSource.indexOf('const _num='));
  vm.createContext(restored);
  vm.runInContext(restoreSource+';restoreState(globalThis.__saved);',restored);
  assert.equal(restored.hp,17);
  assert.equal(restored.food,13);
  assert.equal(restored.inv[1],32);
  assert.equal(restored.chests['1,0,0'][1],5);
  assert.deepEqual(Array.from(restored.bedPos),[1,0]);
  assert.equal(restored.bFull,true);
  assert.equal(storage.getItem('miniblocos_v1'),originalRaw,'o save original deve permanecer intacto após a restauração');
});


test('falha real de gravação e rollback bloqueia a atualização sem recarregar',()=>{
  const values=new Map([['miniblocos_v1','save-antigo']]);
  let writes=0,saveCalls=0,reloads=0;
  const storage={
    getItem:key=>values.has(key)?values.get(key):null,
    setItem:(key,value)=>{
      writes++;
      if(writes===1){values.set(key,String(value));throw new Error('Falha após gravação parcial');}
      throw new Error('Rollback indisponível');
    },
    removeItem:key=>values.delete(key)
  };
  const saveState={
    W:2,D:1,H:1,SEED:123,
    P:{x:1,y:2,z:0,yaw:0,pitch:0},
    B:new Uint8Array([1,0]),T:{1:'Pedra'},
    hp:20,food:20,air:10,meat:0,apples:0,cooked:0,dayT:0,
    inv:{1:2},names:['Pedra'],cur:0,tool:0,bFull:false,arrows:0,
    chests:{},bedPos:null,doors:[],
    cooksToSave:()=>[],fuelLeft:0,furnsToSave:()=>[],
    pin:null,waterToSave:()=>null,twToSave:()=>null,
    noSave:false,SAVE_KEY:'miniblocos_v1',localStorage:storage,
    window:{},atob:value=>Buffer.from(value,'base64').toString('binary'),
    btoa:value=>Buffer.from(value,'binary').toString('base64'),
    console:{error:()=>{}},setInterval:()=>1
  };
  vm.createContext(saveState);
  vm.runInContext(validationSource,saveState);
  const saveFunctions=[
    section(saveSource,'function saveMeta(){','\\nfunction encodeWorldSync'),
    section(saveSource,'function encodeWorldSync(source){','\\nfunction saveValidationOptions'),
    section(saveSource,'function saveValidationOptions(){','\\nfunction saveWorldSync'),
    section(saveSource,'function saveWorldSync(msg){','\\nlet saveWorker'),
    'function stopSaveWorker(){}',
    'let saveQueued=false,saveQueuedMsg=false;',
    section(saveSource,'function saveWorldEmergency(){','\\naddEventListener')
  ].join('\\n');
  vm.runInContext(saveFunctions+';window.saveWorldEmergency=saveWorldEmergency;window.saveValidationOptions=saveValidationOptions;',saveState);

  const updateWindow={
    __worldBuildDone:true,
    __mbGetUpdateBlockReason:()=> '',
    saveWorldEmergency:()=>{saveCalls++;return saveState.window.saveWorldEmergency();},
    saveValidationOptions:saveState.window.saveValidationOptions,
    MBSaveValidation:saveState.window.MBSaveValidation
  };
  const head={appendChild:()=>{}},body={appendChild:()=>{}};
  const document={
    visibilityState:'hidden',baseURI:'https://miniblocos.test/game/',head,body,
    querySelector:selector=>({content:selector.includes('save-format')?'1':'abcdef12'}),
    createElement:tag=>({tagName:tag,appendChild:()=>{},setAttribute:()=>{},addEventListener:()=>{}}),
    getElementById:()=>null,addEventListener:()=>{}
  };
  vm.runInNewContext(updateSource,{
    window:updateWindow,document,URL,localStorage:storage,
    location:{reload:()=>{reloads++;}},
    fetch:()=>Promise.reject(new Error('rede não necessária neste teste')),
    setInterval:()=>1,console:{warn:()=>{},error:()=>{}}
  });
  const button={disabled:false,textContent:'ATUALIZAR AGORA'};
  const message={textContent:''};
  updateWindow.__mbApplySafeUpdate(button,message,true,{buildId:'12345678',saveFormatVersion:1});

  assert.equal(writes,2,'deve simular gravação parcial e tentativa de rollback');
  assert.equal(saveCalls,1,'o atualizador deve executar o salvamento de emergência real');
  assert.equal(reloads,0,'a página não pode recarregar se o salvamento falhar');
  assert.equal(button.disabled,false,'o botão deve permitir nova tentativa');
  assert.equal(button.textContent,'Tentar novamente');
  assert.match(message.textContent,/Não foi possível confirmar o salvamento do mundo/);
  assert.notEqual(values.get('miniblocos_v1'),'save-antigo','o teste deve confirmar que o cenário de rollback falhou de verdade');
});
