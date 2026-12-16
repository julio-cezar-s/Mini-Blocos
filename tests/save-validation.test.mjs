import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/storage/save-validation.js','utf8');
const window={};
vm.runInNewContext(source,{window,atob:value=>Buffer.from(value,'base64').toString('binary'),Set,JSON,console});
const api=window.MBSaveValidation;
const expected={w:2,d:2,h:1,blockCount:4,validIds:[0,1,3,26]};
const encoded=Buffer.from([0,1,1,1,3,2]).toString('base64');
const valid=JSON.stringify({v:1,w:2,d:2,h:1,seed:42,p:{x:1},s:{hp:20},b:encoded});

test('aceita save v1 íntegro com dimensões e IDs de blocos válidos',()=>{
  assert.equal(api.validate(valid,expected),true);
});
test('rejeita JSON, versão, dimensões e estrutura inválidos',()=>{
  for(const raw of ['{',JSON.stringify({v:2,w:2,d:2,h:1,p:{},s:{},b:encoded}),
    JSON.stringify({v:1,w:3,d:2,h:1,p:{},s:{},b:encoded}),
    JSON.stringify({v:1,w:2,d:2,h:1,p:{},b:encoded}),
    JSON.stringify({v:1,w:2,d:2,h:1,p:{},s:{},b:'%%%'} )])assert.equal(api.validate(raw,expected),false);
});
test('rejeita RLE truncado, contagem excedente, insuficiente e IDs desconhecidos',()=>{
  const make=b=>JSON.stringify({v:1,w:2,d:2,h:1,p:{},s:{},b:Buffer.from(b).toString('base64')});
  for(const raw of [make([0]),make([0,5]),make([0,2]),make([99,4]),make([0,1,0,1,0,1])])
    assert.equal(api.validate(raw,expected),false);
});
test('grava, lê de volta e valida sem alterar o conteúdo',()=>{
  const values=new Map();
  const storage={getItem:k=>values.has(k)?values.get(k):null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
  assert.equal(api.writeAndVerify(storage,'world',valid,expected),true);
  assert.equal(values.get('world'),valid);
});
test('restaura o save anterior se a leitura de retorno divergir',()=>{
  const values=new Map([['world','save-antigo']]);
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
  const original=storage.getItem.bind(storage);let reads=0;
  storage.getItem=k=>{reads++;return reads===2?'conteudo-corrompido':original(k);};
  assert.equal(api.writeAndVerify(storage,'world',valid,expected),false);
  assert.equal(values.get('world'),'save-antigo');
});
test('restaura o save anterior quando o conteúdo gravado falha na validação de integridade',()=>{
  const values=new Map([['world','save-antigo']]);
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
  const invalid=JSON.stringify({v:1,w:2,d:2,h:1,p:{},s:{},b:Buffer.from([0,1]).toString('base64')});
  assert.equal(api.writeAndVerify(storage,'world',invalid,expected),false);
  assert.equal(values.get('world'),'save-antigo');
});

test('preserva save anterior quando localStorage lança erro de quota',()=>{
  const values=new Map([['world','save-antigo']]);
  const storage={getItem:k=>values.get(k)??null,setItem:()=>{throw new Error('QuotaExceededError');},removeItem:k=>values.delete(k)};
  assert.equal(api.writeAndVerify(storage,'world',valid,expected),false);
  assert.equal(values.get('world'),'save-antigo');
});
test('o salvamento de emergência retorna o resultado da gravação verificada',()=>{
  const saver=fs.readFileSync('js/storage/save-world.js','utf8');
  assert.match(saver,/function saveWorldEmergency\(\)\{if\(noSave\)return false;[\s\S]*return saveWorldSync\(false\);\}/);
  assert.match(saver,/MBSaveValidation\.writeAndVerify/);
});

test('não tenta remover o save se a leitura inicial do armazenamento falhar',()=>{
  let removed=false;
  const storage={getItem:()=>{throw new Error('Storage indisponível');},setItem:()=>{},removeItem:()=>{removed=true;}};
  assert.equal(api.writeAndVerify(storage,'world',valid,expected),false);
  assert.equal(removed,false);
});

test('remove a primeira gravação quando não existe save anterior e a validação falha',()=>{
  const values=new Map();
  const storage={getItem:k=>values.has(k)?values.get(k):null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
  const invalid=JSON.stringify({v:1,w:2,d:2,h:1,p:{},s:{},b:Buffer.from([0,1]).toString('base64')});
  assert.equal(api.writeAndVerify(storage,'world',invalid,expected),false);
  assert.equal(values.has('world'),false);
});

test('reverte gravação parcial quando setItem altera o armazenamento e depois lança erro',()=>{
  const invalid=JSON.stringify({v:1,w:2,d:2,h:1,p:{},s:{},b:Buffer.from([0,1]).toString('base64')});
  const emptyValues=new Map();
  const emptyStorage={getItem:k=>emptyValues.has(k)?emptyValues.get(k):null,setItem:(k,v)=>{emptyValues.set(k,String(v));throw new Error('Falha após gravação parcial');},removeItem:k=>emptyValues.delete(k)};
  assert.equal(api.writeAndVerify(emptyStorage,'world',invalid,expected),false);
  assert.equal(emptyValues.has('world'),false);

  const previousValues=new Map([['world','save-antigo']]);
  const previousStorage={getItem:k=>previousValues.get(k)??null,setItem:(k,v)=>{previousValues.set(k,String(v));throw new Error('Falha após gravação parcial');},removeItem:k=>previousValues.delete(k)};
  assert.equal(api.writeAndVerify(previousStorage,'world',invalid,expected),false);
  assert.equal(previousValues.get('world'),'save-antigo');
});

test('não deixa uma primeira gravação quando o armazenamento recusa por quota',()=>{
  const values=new Map();
  let removals=0;
  const storage={getItem:k=>values.has(k)?values.get(k):null,setItem:()=>{throw new Error('QuotaExceededError');},removeItem:k=>{removals++;values.delete(k);}};
  assert.equal(api.writeAndVerify(storage,'world',valid,expected),false);
  assert.equal(values.has('world'),false);
  assert.equal(removals,1);
});
test('retorna falha e registra quando o rollback também falha',()=>{
  const values=new Map([['world','save-antigo']]);
  let writes=0;
  const storage={
    getItem:k=>values.get(k)??null,
    setItem:(k,v)=>{
      writes++;
      if(writes===1){values.set(k,String(v));throw new Error('Falha após gravação parcial');}
      throw new Error('Rollback indisponível');
    },
    removeItem:k=>values.delete(k)
  };
  const errors=[];
  const originalError=console.error;
  console.error=(...args)=>errors.push(args);
  try{
    assert.equal(api.writeAndVerify(storage,'world',valid,expected),false);
  }finally{console.error=originalError;}
  assert.equal(values.get('world'),valid);
  assert.equal(errors.some(args=>String(args[0]).includes('não foi possível restaurar')),true);
  assert.equal(errors.some(args=>String(args[0]).includes('falha ao gravar/verificar')),true);
});
