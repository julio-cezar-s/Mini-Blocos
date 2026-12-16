import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/entities/nomad-ai.js','utf8');
const extract=name=>{
  const re=new RegExp('function '+name+'\\([^\\n]*\\)\\{[\\s\\S]*?\\n\\}');
  const match=source.match(re);
  assert.ok(match,'função '+name+' deve existir');
  return match[0];
};

test('curral antigo remove somente a abóbora do cocho e grava a migração',()=>{
  const calls=[];
  const context={
    noSave:false,
    B:new Uint8Array(2000),
    idx:(x,y,z)=>x+z*20+y*400,
    commit:cells=>calls.push(cells),
    savePen:p=>{context.savedVersion=p.troughVersion;}
  };
  const p={fx:4,fy:2,fz:5,troughVersion:1};
  context.B[context.idx(p.fx,p.fy,p.fz)]=40;
  vm.runInNewContext(extract('migratePenTrough')+';this.migrate=migratePenTrough',context);
  context.migrate(p);
  assert.equal(context.B[context.idx(4,2,5)],0);
  assert.equal(p.troughVersion,2);
  assert.equal(context.savedVersion,2);
  assert.equal(calls.length,1);
  assert.deepEqual(Array.from(calls[0][0]),[4,2,5]);
  context.migrate(p);
  assert.equal(calls.length,1,'a migração não deve se repetir');
});

test('curral novo não instala abóbora como cocho',()=>{
  const context={
    B:new Uint8Array(2000),
    idx:(x,y,z)=>x+z*20+y*400
  };
  vm.runInNewContext(extract('penTodo')+';this.todo=penTodo',context);
  const p={ring:[],gx:4,gy:2,gz:5,fx:4,fy:2,fz:8,skip:new Set()};
  context.B[context.idx(p.gx,p.gy,p.gz)]=62;
  const todo=context.todo(p);
  assert.equal(todo.length,0);
  assert.equal(todo.some(b=>b.id===40),false);
});

test('migração do cocho antigo é chamada antes de verificar tarefas do pastor',()=>{
  assert.match(source,/migratePenTrough\\(p\\);\\s*if\\(penTodo\\(p\\)\\.length\\)/);
});
