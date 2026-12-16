import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/net/world-snapshot.js','utf8');
const context={TextEncoder,TextDecoder,Uint8Array,DataView,JSON,Number,Object,Array,Math,Error};
vm.runInNewContext(source,context);
const codec=context.MBWorldSnapshot;
const meta=(count)=>({format_version:1,session_id:'986fd7cf-7ae4-4561-a0ad-1f884a23ebcd',epoch:1,revision:0,seed:797,dayT:.4,dimensions:{width:count,height:1,depth:1},
  doors:[],chests:{'2,0,0':{'4':3}},water:[1,8]});

test('codifica e decodifica blocos e metadados sem alterar conteúdo',()=>{
 const blocks=Uint8Array.from([0,0,0,3,3,8,8,8,8,1,0]);
 const m=meta(blocks.length);
 const encoded=codec.encode({blocks,metadata:m});
 const decoded=codec.decode(encoded);
 assert.deepEqual(Array.from(decoded.blocks),Array.from(blocks));
 assert.deepEqual(JSON.parse(JSON.stringify(decoded.metadata)),m);
 assert.equal(String.fromCharCode(...encoded.slice(0,4)),'MBWS');
});

test('compacta sequências longas em blocos RLE menores',()=>{
 const blocks=new Uint8Array(10000);blocks.fill(7);
 const m={format_version:1,session_id:'986fd7cf-7ae4-4561-a0ad-1f884a23ebcd',epoch:1,revision:0,seed:797,dayT:0,dimensions:{width:10000,height:1,depth:1},doors:[],chests:{},water:[]};
 const encoded=codec.encode({blocks,metadata:m});
 assert.ok(encoded.length<=new TextEncoder().encode(JSON.stringify(m)).length+16+Math.ceil(blocks.length/255)*2);
 assert.equal(codec.decode(encoded).blocks.length,10000);
});

test('rejeita arquivo truncado, assinatura inválida e RLE inconsistente',()=>{
 const blocks=Uint8Array.from([1,1,1,1]);
 const encoded=codec.encode({blocks,metadata:{format_version:1,session_id:'986fd7cf-7ae4-4561-a0ad-1f884a23ebcd',epoch:1,revision:0,seed:797,dayT:0,dimensions:{width:4,height:1,depth:1},doors:[],chests:{},water:[]}});
 assert.throws(()=>codec.decode(encoded.slice(0,-1)),/snapshot inválido/);
 const bad=encoded.slice();bad[0]=0;assert.throws(()=>codec.decode(bad),/assinatura/);
 const badRle=encoded.slice();badRle[17]=0;assert.throws(()=>codec.decode(badRle),/RLE/);
});

test('rejeita dimensões, portas, baús e água fora dos limites',()=>{
 const blocks=Uint8Array.from([0,0,0,0]);
 const base={format_version:1,session_id:'986fd7cf-7ae4-4561-a0ad-1f884a23ebcd',epoch:1,revision:0,seed:797,dayT:0,dimensions:{width:4,height:1,depth:1},doors:[],chests:{},water:[]};
 assert.throws(()=>codec.encode({blocks,metadata:{...base,dimensions:{width:2,height:1,depth:1}}}),/dimensões/);
 assert.throws(()=>codec.encode({blocks,metadata:{...base,water:[9,8]}}),/água/);
 assert.throws(()=>codec.encode({blocks,metadata:{...base,chests:{'99,0,0':{}}}}),/baú/);
 assert.throws(()=>codec.encode({blocks,metadata:{...base,doors:[{cells:[],s:1}]}}),/porta/);
});

test('não permite inventário ou dados individuais no esquema compartilhado',()=>{
 const blocks=Uint8Array.from([0,0]);
 const m={format_version:1,session_id:'986fd7cf-7ae4-4561-a0ad-1f884a23ebcd',epoch:1,revision:0,seed:797,dayT:0,dimensions:{width:2,height:1,depth:1},doors:[],chests:{},water:[],inventory:{wood:10},hp:20};
 assert.throws(()=>codec.encode({blocks,metadata:m}),/campo individual ou desconhecido/);
});

test('mundo completo 320×320×36 cabe no limite mesmo no pior caso de RLE',()=>{
 const blocks=new Uint8Array(320*320*36);
 for(let i=0;i<blocks.length;i++)blocks[i]=i&1;
 const m={format_version:1,session_id:'986fd7cf-7ae4-4561-a0ad-1f884a23ebcd',epoch:1,revision:0,seed:797,dayT:.5,dimensions:{width:320,height:36,depth:320},doors:[],chests:{},water:[]};
 const encoded=codec.encode({blocks,metadata:m});
 assert.ok(encoded.length<20*1024*1024);
 const decoded=codec.decode(encoded);
 assert.equal(decoded.blocks.length,320*320*36);
 assert.equal(decoded.blocks[0],0);
 assert.equal(decoded.blocks[decoded.blocks.length-1],1);
});

test('validador do mundo é local e nunca faz upload ou grava dados',()=>{
 const preview=fs.readFileSync('js/net/snapshot-preview.js','utf8');
 assert.match(preview,/get\('snapshotPreview'\)!=='1'/);
 assert.match(preview,/netBuildWorldSnapshot\(\)/);
 assert.match(preview,/crypto\.subtle\.digest\('SHA-256'/);
 assert.match(preview,/Nada foi enviado nem salvo/);
 for(const forbidden of ['functions.invoke','storage.from(','fetch(','localStorage','sessionStorage','uploadToSignedUrl'])assert.equal(preview.includes(forbidden),false,'validador local não pode usar '+forbidden);
});
