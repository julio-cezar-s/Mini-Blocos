import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/net/multiplayer.js','utf8');
const start=source.indexOf('window.__mbGetUpdateBlockReason=function(){');
assert.notEqual(start,-1,'multiplayer deve expor a proteção de atualização');
const end=source.indexOf('\n};',start);
assert.notEqual(end,-1,'função de proteção deve estar completa');
const helper=source.slice(start,end+3);
function check(state={}){
  const context={
    window:{__mbRecoveryInProgress:!!state.recovery,__mbOnlineConnectPending:!!state.pending},
    location:{search:state.search||''},
    URLSearchParams,
    netRecoveryAuto:state.recoveryAuto||'',
    NETQ:{get:key=>key==='sala'?(state.room||''):null},
    netAuto:state.autoRoom||'',
    netOn:!!state.netOn,
    netReady:!!state.netReady,
    netCh:state.channel||null
  };
  vm.runInNewContext(helper,context);
  return context.window.__mbGetUpdateBlockReason();
}

test('bloqueia atualização durante conexão online ainda pendente',()=>{
  assert.equal(check({pending:true}),'online');
});
test('bloqueia atualização em sala aberta por link, antes da conexão',()=>{
  assert.equal(check({room:'ABC12'}),'online');
});
test('bloqueia atualização enquanto conectado ou pronto para jogar online',()=>{
  assert.equal(check({netOn:true}),'online');
  assert.equal(check({netReady:true}),'online');
  assert.equal(check({channel:{}}),'online');
});
test('bloqueia atualização durante recuperação, inclusive antes da retomada',()=>{
  assert.equal(check({recovery:true}),'recovery');
  assert.equal(check({recoveryAuto:'ABC12'}),'recovery');
  assert.equal(check({search:'?recover=ABC12'}),'recovery');
});
test('permite prosseguir apenas quando o jogo está em modo solo',()=>{
  assert.equal(check({}),'');
});
test('código limpa estado de conexão pendente após falha, entrada e saída',()=>{
  assert.match(source,/function netFailConnection\(message,ch\)\{\s*if\(ch&&netCh!==ch\)return;\s*window\.__mbOnlineConnectPending=false;/);
  assert.match(source,/if\(st==='SUBSCRIBED'\)\{window\.__mbOnlineConnectPending=false;/);
  assert.match(source,/s\.onerror=\(\)=>\{window\.__mbOnlineConnectPending=false;/);
  assert.match(source,/window\.__mbOnlineConnectPending=false;netOn=false;netReady=false;netHost=false;netCh=null/);
});


const updateSource=fs.readFileSync('js/ui/update-check.js','utf8');
function updateEnv({blocked='',guardState=null,saveResult=true,valid=true,hasGate=true,worldBuildDone=true,readError=false,validationError=false}={}){
  let reloads=0,saves=0;
  const stored='save-v1-validado';
  const window={
    __worldBuildDone:worldBuildDone,
    saveWorldEmergency:()=>{saves++;return saveResult;},
    saveValidationOptions:()=>({w:1,d:1,h:1}),
    MBSaveValidation:{validate:(raw,expected)=>{if(validationError)throw new Error('validação interrompida');return raw===stored&&expected.w===1&&valid;}}
  };
  if(hasGate&&!guardState)window.__mbGetUpdateBlockReason=()=>blocked;
  const document={visibilityState:'hidden',querySelector:selector=>({content:selector.indexOf('save-format')>=0?'1':'abcdef12'}),addEventListener:()=>{},getElementById:()=>null};
  const location={search:guardState&&guardState.search||'',reload:()=>{reloads++;}};
  const localStorage={getItem:key=>{if(readError)throw new Error('Storage indisponível');return key==='miniblocos_v1'?stored:null;}};
  const context={window,document,location,localStorage,URL,URLSearchParams,NETQ:{get:key=>key==='sala'?(guardState&&guardState.room||''):null},netRecoveryAuto:guardState&&guardState.recoveryAuto||'',netAuto:guardState&&guardState.autoRoom||'',netOn:!!(guardState&&guardState.netOn),netReady:!!(guardState&&guardState.netReady),netCh:guardState&&guardState.channel||null,fetch:()=>Promise.reject(new Error('unused')),setInterval:()=>0,console:{warn:()=>{},error:()=>{}}};
  if(guardState){window.__mbRecoveryInProgress=!!guardState.recovery;window.__mbOnlineConnectPending=!!guardState.pending;vm.runInNewContext(helper,context);}
  vm.runInNewContext(updateSource,context);
  return {window,reloads:()=>reloads,saves:()=>saves};
}
function updateControls(){return {button:{disabled:false,textContent:''},message:{textContent:''}};}

test('atualiza somente depois de salvar e validar o conteúdo persistido',()=>{
  const env=updateEnv(),ui=updateControls();
  env.window.__mbApplySafeUpdate(ui.button,ui.message,true,{buildId:'12345678'});
  assert.equal(env.saves(),1);
  assert.equal(env.reloads(),1);
  assert.equal(ui.button.textContent,'Atualizando…');
  assert.match(ui.message.textContent,/Mundo salvo e verificado/);
});
test('bloqueia atualização quando o estado online ou recuperação está ativo',()=>{
  const env=updateEnv({blocked:'online'}),ui=updateControls();
  env.window.__mbApplySafeUpdate(ui.button,ui.message,true,{buildId:'12345678'});
  assert.equal(env.saves(),0);
  assert.equal(env.reloads(),0);
  assert.equal(ui.button.disabled,false);
  assert.match(ui.message.textContent,/Saia da sala online/);
});
test('integra o bloqueio real do multiplayer ao atualizador e não salva nem recarrega',()=>{
  const scenarios=[
    {state:{pending:true},message:/Saia da sala online/},
    {state:{room:'ABC12'},message:/Saia da sala online/},
    {state:{netOn:true},message:/Saia da sala online/},
    {state:{netReady:true},message:/Saia da sala online/},
    {state:{channel:{}},message:/Saia da sala online/},
    {state:{recovery:true},message:/recuperação do mundo/},
    {state:{recoveryAuto:'ABC12'},message:/recuperação do mundo/},
    {state:{search:'?recover=ABC12'},message:/recuperação do mundo/}
  ];
  for(const scenario of scenarios){
    const env=updateEnv({guardState:scenario.state}),ui=updateControls();
    env.window.__mbApplySafeUpdate(ui.button,ui.message,true,{buildId:'12345678'});
    assert.equal(env.saves(),0,'o bloqueio deve ocorrer antes de salvar');
    assert.equal(env.reloads(),0,'o bloqueio deve impedir o reload');
    assert.equal(ui.button.disabled,false,'o jogador deve poder tentar novamente após sair da sala');
    assert.match(ui.message.textContent,scenario.message);
  }
});

test('bloqueia atualização quando o salvamento de emergência falha',()=>{
  const env=updateEnv({saveResult:false}),ui=updateControls();
  env.window.__mbApplySafeUpdate(ui.button,ui.message,true,{buildId:'12345678'});
  assert.equal(env.reloads(),0);
  assert.match(ui.message.textContent,/salvamento do mundo/);
});
test('bloqueia atualização quando a leitura final do save não passa na integridade',()=>{
  const env=updateEnv({valid:false}),ui=updateControls();
  env.window.__mbApplySafeUpdate(ui.button,ui.message,true,{buildId:'12345678'});
  assert.equal(env.reloads(),0);
  assert.match(ui.message.textContent,/leitura final/);
});
test('falha de forma segura quando não é possível confirmar o estado online',()=>{
  const env=updateEnv({hasGate:false}),ui=updateControls();
  env.window.__mbApplySafeUpdate(ui.button,ui.message,true,{buildId:'12345678'});
  assert.equal(env.saves(),0);
  assert.equal(env.reloads(),0);
  assert.match(ui.message.textContent,/modo online está desligado/);
});


test('compatibilidade permite atualização apenas quando o formato do save é igual',()=>{
  const context={
    window:{},
    document:{visibilityState:'hidden',querySelector:selector=>({content:selector.indexOf('save-format')>=0?'1':'abcdef12'}),addEventListener:()=>{},getElementById:()=>null},
    URL,fetch:()=>Promise.reject(new Error('unused')),setInterval:()=>0,
    console:{warn:()=>{},error:()=>{}}
  };
  vm.runInNewContext(updateSource,context);
  const compatibility=context.window.__miniblocosUpdateCompatibility;
  assert.equal(compatibility({saveFormatVersion:1},1),'compatible');
  assert.equal(compatibility({saveFormatVersion:2},1),'incompatible');
  assert.equal(compatibility({saveFormatVersion:0},1),'invalid');
  assert.equal(compatibility({},1),'invalid');
});


test('bloqueia atualização antes da conclusão da montagem do mundo',()=>{
  const env=updateEnv({worldBuildDone:false}),ui=updateControls();
  env.window.__mbApplySafeUpdate(ui.button,ui.message,true,{buildId:'12345678'});
  assert.equal(env.saves(),0);
  assert.equal(env.reloads(),0);
  assert.match(ui.message.textContent,/carregamento completo/);
});
test('bloqueia atualização se a leitura final do armazenamento lançar erro',()=>{
  const env=updateEnv({readError:true}),ui=updateControls();
  env.window.__mbApplySafeUpdate(ui.button,ui.message,true,{buildId:'12345678'});
  assert.equal(env.saves(),1);
  assert.equal(env.reloads(),0);
  assert.match(ui.message.textContent,/Storage indisponível/);
});
test('bloqueia atualização se o validador do save lançar erro',()=>{
  const env=updateEnv({validationError:true}),ui=updateControls();
  env.window.__mbApplySafeUpdate(ui.button,ui.message,true,{buildId:'12345678'});
  assert.equal(env.saves(),1);
  assert.equal(env.reloads(),0);
});
test('não recarrega quando o formato do mundo é incompatível',()=>{
  const env=updateEnv(),ui=updateControls();
  env.window.__mbApplySafeUpdate(ui.button,ui.message,false,{buildId:'12345678',saveFormatVersion:2});
  assert.equal(env.saves(),0);
  assert.equal(env.reloads(),0);
});
