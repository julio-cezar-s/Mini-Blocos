import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/ui/update-check.js','utf8');
const start=source.indexOf('function applyUpdate(button,message,isCompatible,manifest){');
assert.notEqual(start,-1,'deve existir o fluxo de atualização segura');
const end=source.indexOf('\n  }\n  window.__mbApplySafeUpdate=applyUpdate;',start);
assert.notEqual(end,-1,'o fluxo seguro deve ser exposto para verificação');
const functionSource=source.slice(start,end+4);

function create(options={}){
  const state={saves:0,reads:0,validations:0,reloads:0};
  const window={
    __worldBuildDone:options.worldReady===undefined?true:options.worldReady,
    __mbGetUpdateBlockReason:options.noBlocker?undefined:()=>options.blockReason||'',
    saveWorldEmergency:()=>{state.saves++;return options.saveResult!==false;},
    MBSaveValidation:options.noValidator?undefined:{
      validate:()=>{state.validations++;return options.valid!==false;}
    },
    saveValidationOptions:options.noOptions?undefined:()=>({dimensions:'expected'})
  };
  const context={
    window,
    localStorage:{getItem:()=>{state.reads++;if(options.storageError)throw new Error('Storage indisponível');return 'save-verificado';}},
    location:{reload:()=>{state.reloads++;}},
    console:{warn:()=>{}},
    Error
  };
  vm.runInNewContext(functionSource+';window.__apply=applyUpdate;',context);
  const button={disabled:false,textContent:'ATUALIZAR AGORA'};
  const message={textContent:'Atualização disponível'};
  return {state,button,message,run:compatible=>context.window.__apply(button,message,compatible!==false,{buildId:'1234abcd'})};
}

test('bloqueia atualização antes da restauração completa do mundo',()=>{
  const t=create({worldReady:false});t.run();
  assert.equal(t.state.saves,0);assert.equal(t.state.reads,0);assert.equal(t.state.reloads,0);
  assert.match(t.message.textContent,/carregamento completo e a restauração/);
});
test('bloqueia atualização em sala online sem tentar salvar',()=>{
  const t=create({blockReason:'online'});t.run();
  assert.equal(t.state.saves,0);assert.equal(t.state.reloads,0);
  assert.match(t.message.textContent,/Saia da sala online/);
  assert.equal(t.button.disabled,false);
});
test('bloqueia atualização durante recuperação do mundo',()=>{
  const t=create({blockReason:'recovery'});t.run();
  assert.equal(t.state.saves,0);assert.equal(t.state.reloads,0);
  assert.match(t.message.textContent,/recuperação/);
});
test('falha fechada se não conseguir confirmar o estado online',()=>{
  const t=create({noBlocker:true});t.run();
  assert.equal(t.state.saves,0);assert.equal(t.state.reloads,0);
  assert.match(t.message.textContent,/confirmar se o modo online está desligado/);
});
test('cancela atualização quando o salvamento de emergência falha',()=>{
  const t=create({saveResult:false});t.run();
  assert.equal(t.state.saves,1);assert.equal(t.state.reads,0);assert.equal(t.state.reloads,0);
  assert.match(t.message.textContent,/salvamento do mundo/);
});
test('cancela atualização quando os validadores não estão disponíveis',()=>{
  const t=create({noValidator:true});t.run();
  assert.equal(t.state.saves,0);assert.equal(t.state.reloads,0);
});
test('cancela atualização quando o save relido é inválido',()=>{
  const t=create({valid:false});t.run();
  assert.equal(t.state.saves,1);assert.equal(t.state.reads,1);
  assert.equal(t.state.validations,1);assert.equal(t.state.reloads,0);
  assert.match(t.message.textContent,/leitura final/);
});
test('cancela atualização se o armazenamento não puder ser lido',()=>{
  const t=create({storageError:true});t.run();
  assert.equal(t.state.saves,1);assert.equal(t.state.reloads,0);
});
test('recarrega somente depois de salvar e validar o conteúdo relido',()=>{
  const t=create();t.run();
  assert.equal(t.state.saves,1);assert.equal(t.state.reads,1);
  assert.equal(t.state.validations,1);assert.equal(t.state.reloads,1);
  assert.equal(t.button.disabled,true);
  assert.match(t.message.textContent,/Mundo salvo e verificado/);
});
test('não tenta salvar nem recarregar com manifesto incompatível',()=>{
  const t=create();t.run(false);
  assert.equal(t.state.saves,0);assert.equal(t.state.reloads,0);
});
