import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/ui/update-check.js','utf8');

function harness({remote={gameVersion:'1.0.1',buildId:'12345678',saveFormatVersion:1},localBuild='abcdef12',localFormat=1,saveResult=true,valid=true,blocked='',worldBuildDone=true,fetchError=null,httpOk=true,fetchSequence=null,visibility='visible',deferFetch=false,jsonError=null,publishedBuildId=remote.buildId,publishedFormat=remote.saveFormatVersion,htmlOk=true,htmlError=null,invalidAssets=false,assetOk=true}={}){
  const events={reloads:0,saves:0,interval:null,intervalMs:null,fetchCalls:[],htmlCalls:0,assetCalls:0,visibilityListener:null,resolveFetch:null};
  let deployedBuildId=publishedBuildId,deployedFormat=publishedFormat,deployedHtmlError=htmlError;
  function publishedHtml(){return '<meta name="miniblocos-build-id" content="'+deployedBuildId+'"><meta name="miniblocos-save-format" content="'+deployedFormat+'"><link rel="stylesheet" href="game.1234abcd.css"><script>var FILES=[{u:"three.js"},{u:"'+(invalidAssets?'bundle.js':'game.1234abcd.js')+'"}]</script>';}
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.parentNode=null;this.textContent='';this.disabled=false;this.attributes={};}
    appendChild(child){child.parentNode=this;this.children.push(child);return child;}
    removeChild(child){this.children=this.children.filter(x=>x!==child);child.parentNode=null;return child;}
    setAttribute(key,value){this.attributes[key]=value;}
    addEventListener(name,fn){this.listeners[name]=fn;}
    click(){if(this.listeners.click)this.listeners.click();}
  }
  const head=new Element('head'),body=new Element('body');
  const document={
    visibilityState:visibility,baseURI:'https://miniblocos.test/game/',head,body,
    querySelector(selector){return {content:selector.includes('save-format')?String(localFormat):localBuild};},
    createElement:tag=>new Element(tag),
    getElementById:id=>head.children.find(x=>x.id===id)||null,
    addEventListener:(name,fn)=>{if(name==='visibilitychange')events.visibilityListener=fn;}
  };
  const window={
    __worldBuildDone:worldBuildDone,
    __mbGetUpdateBlockReason:()=>blocked,
    saveWorldEmergency:()=>{events.saves++;return saveResult;},
    saveValidationOptions:()=>({w:2}),
    MBSaveValidation:{validate:(raw,options)=>raw==='valid-save'&&options.w===2&&valid}
  };
  const context={
    window,document,URL,
    fetch:(url,options)=>{if(String(url).endsWith('/index.html')){events.htmlCalls++;if(deployedHtmlError)return Promise.reject(deployedHtmlError);return Promise.resolve({ok:htmlOk,text:async()=>publishedHtml()});}if(String(url).endsWith('.css')||String(url).endsWith('.js')){events.assetCalls++;return Promise.resolve({ok:assetOk});}events.fetchCalls.push({url,options});if(fetchSequence&&fetchSequence(events.fetchCalls.length))return Promise.reject(new Error('network unavailable'));if(fetchError)return Promise.reject(fetchError);if(deferFetch)return new Promise(resolve=>{events.resolveFetch=()=>resolve({ok:httpOk,json:async()=>{if(typeof jsonError==='function'?jsonError():jsonError)throw new SyntaxError('Invalid JSON');return remote;}});});return Promise.resolve({ok:httpOk,json:async()=>{if(typeof jsonError==='function'?jsonError():jsonError)throw new SyntaxError('Invalid JSON');return remote;}});},
    setInterval:(fn,ms)=>{events.interval=fn;events.intervalMs=ms;return 1;},
    localStorage:{getItem:key=>key==='miniblocos_v1'?'valid-save':null},
    location:{reload:()=>{events.reloads++;}},
    console:{warn:()=>{}}
  };
  vm.runInNewContext(source,context);
  return {events,document,window,setPublishedBuild:(buildId,format)=>{deployedBuildId=buildId;deployedFormat=format;deployedHtmlError=null;},setAssetsAvailable:value=>{assetOk=value;}};
}
async function settle(){await new Promise(resolve=>setImmediate(resolve));}

function noticeOf(document){return document.body.children.find(x=>x.id==='mb-update-notice')||null;}
function buttonOf(notice){return notice&&notice.children[1];}
function messageOf(notice){return notice&&notice.children[0].children[1];}


test('não inicia consultas simultâneas enquanto uma resposta anterior ainda está pendente',async()=>{
  const env=harness({deferFetch:true});
  await settle();
  assert.equal(env.events.fetchCalls.length,1,'a consulta inicial deve permanecer pendente');
  env.window.__miniblocosUpdateCheck();
  env.events.interval();
  await settle();
  assert.equal(env.events.fetchCalls.length,1,'chamadas concorrentes devem ser ignoradas');
  env.events.resolveFetch();
  await settle();
  assert.ok(noticeOf(env.document),'a resposta pendente deve ser processada normalmente');
  env.window.__miniblocosUpdateCheck();
  await settle();
  assert.equal(env.events.fetchCalls.length,2,'uma nova consulta deve ser permitida após concluir a anterior');
});

test('consulta o manifesto sem cache e registra verificação periódica de 30 segundos',async()=>{
  const env=harness();
  await settle();
  assert.equal(env.events.fetchCalls.length,1,'deve verificar imediatamente ao iniciar');
  assert.equal(env.events.fetchCalls[0].url,'https://miniblocos.test/game/version.json');
  assert.equal(env.events.fetchCalls[0].options.cache,'no-store');
  assert.equal(env.events.fetchCalls[0].options.headers.Accept,'application/json');
  assert.equal(env.events.intervalMs,30000);
  env.events.interval();
  await settle();
  assert.equal(env.events.fetchCalls.length,2,'o polling deve consultar novamente');
});

test('verifica novamente quando o aplicativo volta para primeiro plano',async()=>{
  const env=harness();
  await settle();
  assert.equal(typeof env.events.visibilityListener,'function');
  env.document.visibilityState='visible';
  env.events.visibilityListener();
  await settle();
  assert.equal(env.events.fetchCalls.length,2);
});

test('não consulta o manifesto enquanto o aplicativo está em segundo plano e retoma ao voltar',async()=>{
  const env=harness({visibility:'hidden'});
  await settle();
  assert.equal(env.events.fetchCalls.length,0,'a consulta inicial deve ser ignorada enquanto oculto');
  env.events.interval();
  await settle();
  assert.equal(env.events.fetchCalls.length,0,'o polling não deve consultar enquanto oculto');
  assert.equal(noticeOf(env.document),null);
  env.document.visibilityState='visible';
  env.events.visibilityListener();
  await settle();
  assert.equal(env.events.fetchCalls.length,1,'deve consultar assim que voltar ao primeiro plano');
  assert.ok(noticeOf(env.document),'deve detectar a atualização ao voltar');
});

test('falha temporária de rede não impede uma nova tentativa de detectar atualização',async()=>{
  const env=harness({fetchSequence:count=>count===1});
  await settle();
  assert.equal(env.events.fetchCalls.length,1);
  assert.equal(noticeOf(env.document),null);
  env.events.interval();
  await settle();
  assert.equal(env.events.fetchCalls.length,2);
  assert.ok(noticeOf(env.document),'a segunda consulta deve detectar a atualização');
});

test('resposta HTTP com erro não exibe aviso e permite nova consulta',async()=>{
  const env=harness({httpOk:false});
  await settle();
  assert.equal(noticeOf(env.document),null);
  env.events.interval();
  await settle();
  assert.equal(env.events.fetchCalls.length,2);
  assert.equal(noticeOf(env.document),null);
});


test('JSON inválido no manifesto não derruba o detector e permite nova tentativa',async()=>{
  let invalidResponses=1;
  const env=harness({jsonError:()=>invalidResponses-->0});
  await settle();
  assert.equal(noticeOf(env.document),null,'manifesto malformado não deve exibir aviso');
  env.events.interval();
  await settle();
  assert.equal(env.events.fetchCalls.length,2,'o detector deve tentar novamente no próximo ciclo');
  assert.ok(noticeOf(env.document),'uma resposta válida posterior deve ser processada');
});

test('não oferece atualização enquanto o HTML publicado identifica outra build',async()=>{
  const env=harness({publishedBuildId:'87654321'});
  await settle();
  assert.equal(noticeOf(env.document),null,'HTML de outra build não deve liberar atualização');
  assert.equal(env.events.htmlCalls,1);
  env.setPublishedBuild('12345678',1);
  env.events.interval();
  await settle();
  assert.ok(noticeOf(env.document),'deve tentar novamente e liberar quando HTML e manifesto coincidirem');
});

test('não oferece atualização quando o formato declarado no HTML diverge do manifesto',async()=>{
  const env=harness({publishedFormat:2});
  await settle();
  assert.equal(noticeOf(env.document),null);
  env.setPublishedBuild('12345678',1);
  env.events.interval();
  await settle();
  assert.ok(noticeOf(env.document));
});

test('não oferece atualização se o HTML publicado não referencia bundles com hash',async()=>{
  const env=harness({invalidAssets:true});
  await settle();
  assert.equal(noticeOf(env.document),null);
});

test('não oferece atualização quando um bundle publicado ainda não está disponível',async()=>{
  const env=harness({assetOk:false});
  await settle();
  assert.equal(noticeOf(env.document),null);
  assert.equal(env.events.assetCalls,2,'deve verificar os bundles CSS e JS');
  env.setAssetsAvailable(true);
  env.events.interval();
  await settle();
  assert.ok(noticeOf(env.document),'deve liberar quando os dois bundles estiverem disponíveis');
});

test('falha ao consultar o HTML publicado permite nova tentativa',async()=>{
  const env=harness({htmlError:new Error('HTML indisponível')});
  await settle();
  assert.equal(noticeOf(env.document),null);
  env.setPublishedBuild('12345678',1);
  env.events.interval();
  await settle();
  assert.ok(noticeOf(env.document));
});

test('detecção exibe aviso e botão quando a versão nova tem formato compatível',async()=>{
  const env=harness();
  await settle();
  const notice=noticeOf(env.document);
  assert.ok(notice,'aviso de atualização deve aparecer');
  assert.equal(notice.children[0].children[0].textContent,'Atualização disponível');
  assert.equal(buttonOf(notice).textContent,'ATUALIZAR AGORA');
  assert.match(messageOf(notice).textContent,/compatibilidade do formato do mundo foi confirmada/);
});

test('permite adiar uma atualização compatível sem salvar nem recarregar',async()=>{
  const env=harness();
  await settle();
  const notice=noticeOf(env.document);
  const later=notice.children[2];
  assert.equal(later.textContent,'Atualizar depois');
  later.click();
  assert.equal(env.events.saves,0);
  assert.equal(env.events.reloads,0);
  assert.equal(noticeOf(env.document),null);
  env.events.interval();
  await settle();
  assert.equal(noticeOf(env.document),null);
});

test('formato incompatível mostra aviso bloqueado e não oferece atualização',async()=>{
  const env=harness({remote:{gameVersion:'2.0.0',buildId:'87654321',saveFormatVersion:2}});
  await settle();
  const notice=noticeOf(env.document);
  assert.ok(notice);
  assert.equal(notice.children[0].children[0].textContent,'Atualização bloqueada');
  assert.equal(buttonOf(notice).textContent,'Entendi');
  buttonOf(notice).click();
  assert.equal(env.events.saves,0);
  assert.equal(env.events.reloads,0);
  assert.equal(noticeOf(env.document),null);
});

test('clique só recarrega depois de salvar e validar o mundo',async()=>{
  const env=harness();
  await settle();
  buttonOf(noticeOf(env.document)).click();
  assert.equal(env.events.saves,1);
  assert.equal(env.events.reloads,1);
});

test('falha na validação mantém o jogo aberto e permite tentar novamente',async()=>{
  const env=harness({valid:false});
  await settle();
  const button=buttonOf(noticeOf(env.document));
  button.click();
  assert.equal(env.events.saves,1);
  assert.equal(env.events.reloads,0);
  assert.equal(button.disabled,false);
  assert.equal(button.textContent,'Tentar novamente');
});

test('não exibe aviso quando o build publicado já é o build atual',async()=>{
  const env=harness({remote:{gameVersion:'1.0.0',buildId:'abcdef12',saveFormatVersion:1}});
  await settle();
  assert.equal(noticeOf(env.document),null);
});

test('ignora manifesto inválido sem oferecer atualização',async()=>{
  const env=harness({remote:{gameVersion:'2.0.0',buildId:'not-a-hash',saveFormatVersion:1}});
  await settle();
  assert.equal(noticeOf(env.document),null);
});
