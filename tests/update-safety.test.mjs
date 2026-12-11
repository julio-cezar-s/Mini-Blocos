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
