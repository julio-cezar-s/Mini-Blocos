import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';

test('duas builds reais geram identificadores diferentes sem mudar o formato do mundo',()=>{
  const root=process.cwd();
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'miniblocos-build-pair-'));
  const first=path.join(temp,'build-a');
  const second=path.join(temp,'build-b');
  const copyOptions={
    recursive:true,
    filter:source=>{
      const relative=path.relative(root,source).split(path.sep);
      return !relative.some(part=>part==='.git'||part==='node_modules'||part==='dist');
    }
  };
  try{
    fs.cpSync(root,first,copyOptions);
    fs.cpSync(root,second,copyOptions);

    const html=fs.readFileSync(path.join(second,'index.html'),'utf8');
    const lists=html.match(/var CSS=\[([\s\S]*?)\],JS=\[([\s\S]*?)\];/);
    assert.ok(lists,'as listas de arquivos do jogo devem existir');
    const firstJs=lists[2].match(/'([^']+)'/);
    assert.ok(firstJs,'a lista de JavaScript deve conter ao menos um arquivo');
    const changedFile=path.join(second,firstJs[1]);
    fs.appendFileSync(changedFile,'\n// alteração controlada exclusiva para validar uma segunda build.\n');

    execFileSync(process.execPath,['build.mjs'],{cwd:first,stdio:'pipe'});
    execFileSync(process.execPath,['build.mjs'],{cwd:second,stdio:'pipe'});

    const manifestA=JSON.parse(fs.readFileSync(path.join(first,'dist/version.json'),'utf8'));
    const manifestB=JSON.parse(fs.readFileSync(path.join(second,'dist/version.json'),'utf8'));
    assert.match(manifestA.buildId,/^[a-f0-9]{8}$/);
    assert.match(manifestB.buildId,/^[a-f0-9]{8}$/);
    assert.notEqual(manifestA.buildId,manifestB.buildId,'a alteração de código precisa produzir outra identidade de build');
    assert.equal(manifestA.gameVersion,manifestB.gameVersion,'a versão comercial pode permanecer igual');
    assert.equal(manifestA.saveFormatVersion,manifestB.saveFormatVersion,'a alteração de código não pode alterar o formato do mundo');

    for(const [dir,manifest] of [[first,manifestA],[second,manifestB]]){
      const output=fs.readFileSync(path.join(dir,'dist/index.html'),'utf8');
      const js=output.match(/var L=window\.__ldr,FILES=\[\{u:"[^"]+"[^}]*\},\{u:"([^"]+)"/);
      const css=output.match(/href="(game\.[a-f0-9]{8}\.css)"/);
      assert.ok(js,'o HTML publicado deve apontar para o bundle JS versionado');
      assert.ok(css,'o HTML publicado deve apontar para o CSS versionado');
      const runtimeCss=output.match(/<link\b[^>]*href=["'](game\.[a-f0-9]{8}\.css)["']/i);
      const runtimeJs=output.match(/\bu:["'](game\.[a-f0-9]{8}\.js)["']/i);
      assert.ok(runtimeCss,'o verificador em tempo de execução deve reconhecer o CSS da build real');
      assert.ok(runtimeJs,'o verificador em tempo de execução deve reconhecer o JS da build real');
      assert.equal(runtimeCss[1],css[1],'o verificador deve identificar o mesmo CSS produzido pelo build');
      assert.equal(runtimeJs[1],js[1],'o verificador deve identificar o mesmo JS produzido pelo build');
      const htmlBuildId=output.match(/<meta name="miniblocos-build-id" content="([a-f0-9]{8})">/);
      const htmlSaveFormat=output.match(/<meta name="miniblocos-save-format" content="(\d+)">/);
      assert.ok(htmlBuildId,'o HTML deve receber o identificador real da build');
      assert.equal(htmlBuildId[1],manifest.buildId,'o HTML e o manifesto devem identificar a mesma build');
      assert.ok(!output.includes('__MINIBLOCOS_BUILD_ID__'),'o marcador de build não pode chegar ao site publicado');
      assert.ok(htmlSaveFormat,'o HTML deve declarar o formato do mundo');
      assert.equal(Number(htmlSaveFormat[1]),manifest.saveFormatVersion,'o HTML e o manifesto devem declarar o mesmo formato do mundo');
      assert.ok(fs.existsSync(path.join(dir,'dist',js[1])),'o bundle JS referenciado deve existir');
      assert.ok(fs.existsSync(path.join(dir,'dist',css[1])),'o bundle CSS referenciado deve existir');
      assert.equal(manifest.saveFormatVersion,1);
    }
  }finally{
    fs.rmSync(temp,{recursive:true,force:true});
  }
});


test('detector reconhece a segunda build real e só atualiza após validar o save',async()=>{
  const root=process.cwd();
  const updateSource=fs.readFileSync(path.join(root,'js/ui/update-check.js'),'utf8');
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'miniblocos-update-runtime-'));
  const first=path.join(temp,'build-a');
  const second=path.join(temp,'build-b');
  const copyOptions={recursive:true,filter:source=>!path.relative(root,source).split(path.sep).some(part=>part==='.git'||part==='node_modules'||part==='dist')};
  try{
    fs.cpSync(root,first,copyOptions);
    fs.cpSync(root,second,copyOptions);
    const sourceHtml=fs.readFileSync(path.join(second,'index.html'),'utf8');
    const lists=sourceHtml.match(/var CSS=\[([\s\S]*?)\],JS=\[([\s\S]*?)\];/);
    assert.ok(lists,'a segunda build deve ter lista de bundles');
    const changed=lists[2].match(/'([^']+)'/);
    assert.ok(changed,'a segunda build deve conter um bundle JavaScript');
    fs.appendFileSync(path.join(second,changed[1]),'\n// build exclusiva para teste integrado do detector.\n');
    execFileSync(process.execPath,['build.mjs'],{cwd:first,stdio:'pipe'});
    execFileSync(process.execPath,['build.mjs'],{cwd:second,stdio:'pipe'});
    const oldManifest=JSON.parse(fs.readFileSync(path.join(first,'dist/version.json'),'utf8'));
    const newManifest=JSON.parse(fs.readFileSync(path.join(second,'dist/version.json'),'utf8'));
    const oldHtml=fs.readFileSync(path.join(first,'dist/index.html'),'utf8');
    const newHtml=fs.readFileSync(path.join(second,'dist/index.html'),'utf8');
    assert.notEqual(oldManifest.buildId,newManifest.buildId);

    class Element{
      constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.parentNode=null;this.textContent='';this.disabled=false;this.attributes={};}
      appendChild(child){child.parentNode=this;this.children.push(child);return child;}
      removeChild(child){this.children=this.children.filter(item=>item!==child);child.parentNode=null;return child;}
      setAttribute(key,value){this.attributes[key]=value;}
      addEventListener(name,fn){this.listeners[name]=fn;}
      click(){if(this.listeners.click)this.listeners.click();}
    }
    const head=new Element('head'),body=new Element('body');
    const document={
      visibilityState:'visible',baseURI:'https://miniblocos.test/game/',head,body,
      querySelector(selector){return {content:selector.includes('save-format')?String(oldManifest.saveFormatVersion):oldManifest.buildId};},
      createElement:tag=>new Element(tag),
      getElementById(id){return [...head.children,...body.children].find(node=>node.id===id)||null;},
      addEventListener(){}
    };
    let saves=0,reloads=0,htmlCalls=0,assetCalls=0,manifestCalls=0;
    const saved='valid-save';
    const context={
      window:{
        __worldBuildDone:true,
        __mbGetUpdateBlockReason:()=> '',
        saveWorldEmergency:()=>{saves++;return true;},
        saveValidationOptions:()=>({format:1}),
        MBSaveValidation:{validate:(raw,options)=>raw===saved&&options.format===1}
      },
      document,URL,localStorage:{getItem:key=>key==='miniblocos_v1'?saved:null},
      location:{reload:()=>{reloads++;}},
      setInterval:()=>1,
      console:{warn:()=>{}},
      fetch:async(url,options={})=>{
        const value=String(url);
        if(value.endsWith('/version.json')){manifestCalls++;return {ok:true,json:async()=>newManifest};
        if(value.endsWith('/index.html'))return {ok:true,text:async()=>newHtml};
        if(options.method==='HEAD'&&(/\\.css$|\\.js$/).test(value))return {ok:true};
        throw new Error('recurso inesperado no teste: '+value);
      }
    };
    vm.runInNewContext(updateSource,context);
    await new Promise(resolve=>setImmediate(resolve));
    const notice=body.children.find(node=>node.id==='mb-update-notice');
    assert.ok(notice,'o detector deve exibir aviso ao reconhecer a segunda build; fetches='+JSON.stringify({htmlCalls,assetCalls,manifestCalls}));
    assert.equal(notice.children[0].children[0].textContent,'Atualização disponível');
    assert.equal(saves,0,'detectar uma build não deve salvar automaticamente');
    assert.equal(reloads,0,'detectar uma build não deve recarregar automaticamente');
    notice.children[1].click();
    assert.equal(saves,1,'a confirmação deve executar o salvamento de emergência');
    assert.equal(reloads,1,'o reload só pode ocorrer após a validação do save');
    assert.equal(oldManifest.saveFormatVersion,newManifest.saveFormatVersion,'as builds devem manter o formato do mundo');
    assert.ok(oldHtml.includes(oldManifest.buildId)&&newHtml.includes(newManifest.buildId),'cada HTML deve identificar sua própria build');
  }finally{
    fs.rmSync(temp,{recursive:true,force:true});
  }
});
