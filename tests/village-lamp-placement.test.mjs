import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const village=fs.readFileSync('js/world/village.js','utf8');

function helperContext(){
  const W=20,D=20,H=8,B=new Uint8Array(W*D*H);
  const idx=(x,y,z)=>x+z*W+y*W*D;
  const context={W,D,H,B,idx,inW:(x,z)=>x>=1&&z>=1&&x<W-1&&z<D-1,
    solid:(x,y,z)=>B[idx(x,y,z)]!==0,
    set:(x,y,z,id)=>{if(x>=1&&z>=1&&x<W-1&&z<D-1&&y>=0&&y<H)B[idx(x,y,z)]=id;},
    nearRoad:null};
  vm.createContext(context);
  const helper=village.match(/function nearRoad\(ctx,x,z\)\{[\s\S]*?\n  \}/);
  const post=village.match(/function placeLampPost\(x,z,y0,ctx\)\{[\s\S]*?\n  \}/);
  assert.ok(helper&&post,'helpers de poste de iluminação encontrados');
  vm.runInContext(helper[0]+';'+post[0]+';globalThis.place=placeLampPost;',context);
  return context;
}

test('poste de lampião fica elevado e fora da faixa de circulação',()=>{
  const c=helperContext(),y0=1,x=5,z=7;
  c.B[c.idx(x,y0,z)]=1;
  const ctx={road:new Set(['5,5']),inBox:()=>false};
  assert.equal(c.place(x,z,y0,ctx),true);
  assert.equal(c.B[c.idx(x,y0+1,z)],6,'primeiro bloco de sustentação');
  assert.equal(c.B[c.idx(x,y0+2,z)],6,'segundo bloco de sustentação');
  assert.equal(c.B[c.idx(x,y0+3,z)],15,'lampião no alto do poste');
});

test('poste não pode ocupar a estrada nem ficar colado a ela',()=>{
  const c=helperContext(),y0=1;
  for(const z of[5,6])c.B[c.idx(5,y0,z)]=1;
  const ctx={road:new Set(['5,5']),inBox:()=>false};
  assert.equal(c.place(5,5,y0,ctx),false,'não instala sobre a estrada');
  assert.equal(c.place(5,6,y0,ctx),false,'não instala adjacente à estrada');
  assert.equal(c.B[c.idx(5,y0+1,5)],0);
});

test('poste respeita casas, terreno e espaço vertical livre',()=>{
  const c=helperContext(),y0=1,x=8,z=8;
  c.B[c.idx(x,y0,z)]=1;
  const road=new Set();
  assert.equal(c.place(x,z,y0,{road,inBox:()=>true}),false,'não instala dentro da área da casa');
  assert.equal(c.place(x,z,y0,{road,inBox:()=>false}),true);
  const x2=10,z2=10;c.B[c.idx(x2,y0,z2)]=1;c.B[c.idx(x2,y0+2,z2)]=37;
  assert.equal(c.place(x2,z2,y0,{road,inBox:()=>false}),false,'não substitui construção existente');
});

test('vila nova reduz os lampiões e mundos antigos recebem migração limitada',()=>{
  assert.doesNotMatch(village,/set\(p\[0\],y0\+1,p\[1\],15\)/);
  assert.match(village,/n%spacing===Math\.floor\(spacing\/2\)/);
  assert.match(village,/const p=loc\(h,-2,4\);ctx\.lamps\.push\(p\)/);
  assert.match(village,/\[\[6,0\],\[-6,0\],\[0,6\],\[0,-6\]\]/);
  assert.match(village,/function migrateLampLayout\(s,hs,saved\)/);
  assert.match(village,/const old=\{road:new Set\(\),lamps:\[\],y0:s\.y0/);
  assert.doesNotMatch(village,/const old=lampContext\(s,hs,7,false\)/);
  assert.match(village,/if\(B\[i\]===15\)\{B\[i\]=0;removed\+\+;\}/);
  assert.match(village,/lampLayoutVersion:2/);
});
