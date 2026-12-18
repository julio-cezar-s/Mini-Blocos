import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('js/entities/nomad-ai.js','utf8');
const match=source.match(/function applyPenLamps\(p\)\{[\s\S]*?\n\}/);
assert.ok(match,'instalador dos dois lampiões deve existir');

function setup({conflict=false,failSave=false,complete=false,failPen=false}={}){
  const W=12,D=16,H=8,PW=9,PD=7,B=new Uint8Array(W*D*H),idx=(x,y,z)=>x+z*W+y*W*D;
  const p={x0:1,z0:3,side:-1,gy:3,lampVersion:0};
  const z=p.z0+PD,xs=[p.x0+1,p.x0+PW-2],added=[],removed=[];
  for(const x of xs){B[idx(x,1,z)]=1;B[idx(x,2,z)]=1;if(complete){B[idx(x,3,z)]=6;B[idx(x,4,z)]=6;B[idx(x,5,z)]=15;}}
  if(conflict)B[idx(xs[1],3,z)]=37;
  let commits=0,saves=0,penSaves=0;
  const context={W,D,H,PW,PD,B,idx,p,RANCH:{lampNoticeAt:0},tnow:()=>10,toast:()=>{},solid:(x,y,z)=>B[idx(x,y,z)]>0,
    gY:(x,z)=>{for(let y=H-1;y>0;y--)if(B[idx(x,y,z)])return y;return 0;},
    commit:()=>{commits++;},addLamp:(x,y,z)=>added.push([x,y,z]),removeFire:(x,y,z)=>removed.push([x,y,z]),
    saveWorldEmergency:()=>{saves++;return !failSave;},savePen:()=>{penSaves++;return !failPen;}};
  vm.createContext(context);
  vm.runInContext(match[0]+';globalThis.applyPenLamps=applyPenLamps;',context);
  return{context,p,B,idx,xs,z,added,removed,get commits(){return commits;},get saves(){return saves;},get penSaves(){return penSaves;}};
}

test('instala dois postes de madeira com lampiões no mesmo lado do curral',()=>{
  const w=setup();
  assert.equal(w.context.applyPenLamps(w.p),true);
  for(const x of w.xs){
    assert.equal(w.B[w.idx(x,3,w.z)],6);
    assert.equal(w.B[w.idx(x,4,w.z)],6);
    assert.equal(w.B[w.idx(x,5,w.z)],15);
  }
  assert.deepEqual(w.added,[[w.xs[0],5,w.z],[w.xs[1],5,w.z]]);
  assert.equal(w.p.lampVersion,1);
  assert.equal(w.commits,1);
  assert.equal(w.saves,1);
  assert.equal(w.penSaves,1);
});

test('não substitui construções ou blocos colocados pelo jogador no local dos postes',()=>{
  const w=setup({conflict:true});
  assert.equal(w.context.applyPenLamps(w.p),false);
  for(const x of w.xs)assert.equal(w.B[w.idx(x,3,w.z)],x===w.xs[1]?37:0);
  assert.equal(w.added.length,0);
  assert.equal(w.commits,0);
  assert.equal(w.saves,0);
});

test('se o salvamento falhar, desfaz os dois postes e remove suas fontes de luz',()=>{
  const w=setup({failSave:true});
  assert.equal(w.context.applyPenLamps(w.p),false);
  for(const x of w.xs){
    assert.equal(w.B[w.idx(x,3,w.z)],0);
    assert.equal(w.B[w.idx(x,4,w.z)],0);
    assert.equal(w.B[w.idx(x,5,w.z)],0);
  }
  assert.equal(w.added.length,2);
  assert.equal(w.removed.length,2);
  assert.equal(w.p.lampVersion,0);
  assert.equal(w.penSaves,0);
});

test('reconhece postes já completos sem duplicar fontes de luz',()=>{
  const w=setup({complete:true});
  assert.equal(w.context.applyPenLamps(w.p),true);
  assert.equal(w.added.length,0);
  assert.equal(w.saves,0);
  assert.equal(w.penSaves,1);
  assert.equal(w.p.lampVersion,1);
});

test('mundo novo descarta coordenadas de curral do mundo anterior',()=>{
  assert.match(source,/if\(!SV&&!noSave\)clearPen\(\)/);
  assert.match(source,/p\.lampVersion=s\.lampVersion===1\?1:0/);
});

test('reserva a instalação dos lampiões para apenas um pastor por vez',()=>{
  assert.match(source,/lampOwner:null/);
  assert.match(source,/if\(RANCH\.lampOwner&&RANCH\.lampOwner!==a\)return false;RANCH\.lampOwner=a;startRanch\(a,\{ph:'blamp'\}\)/);
  assert.match(source,/if\(RANCH\.lampOwner===a\)RANCH\.lampOwner=null;ai\.r=null;const p=RANCH\.pen/);
  assert.match(source,/if\(RANCH\.lampOwner===a\)RANCH\.lampOwner=null;ai\.r=null;setIdle\(a\)/);
  assert.match(source,/function setIdle\(a\)\{const ai=a\.ai;if\(RANCH\.lampOwner===a\)RANCH\.lampOwner=null;/);
  assert.match(source,/p\.lampError=reason/);
  assert.match(source,/sem piso de apoio/);
  assert.match(source,/espaço ocupado/);
  assert.match(source,/não foi possível salvar o estado do curral/);
});
