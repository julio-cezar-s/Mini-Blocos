import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('lampião usa modelo 3D com vidro âmbar, armação e alça',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const helper=source.match(/function lampBox[\s\S]*?(?=function buildChunk)/);
  assert.ok(helper,'funções do modelo 3D do lampião encontradas');
  assert.match(source,/if\(t===15\)\{if\(__perf\)__perf\.specialCells\+\+;lampCell\(x,y,z,p,c,pf\);continue;\}/,
    'o bloco 15 deve usar o modelo especial em vez do cubo padrão');
  const context={TRI:[0,1,2,0,2,3],fireB:()=>.85};
  vm.createContext(context);
  vm.runInContext(helper[0]+';globalThis.renderLamp=lampCell;',context);
  const p=[],c=[],pf=[];
  context.renderLamp(4,10,6,p,c,pf);
  assert.ok(p.length>300,'modelo deve ter geometria suficiente para armação, vidro e alça');
  assert.equal(c.length,p.length,'cada vértice deve ter cor');
  assert.equal(pf.length,p.length/3,'atributo auxiliar deve acompanhar os vértices');
  assert.ok(pf.length>0&&pf.every(v=>v>.8),'todos os componentes do lampião devem receber o brilho da própria fonte de luz');
  const xs=[],ys=[],zs=[];
  for(let i=0;i<p.length;i+=3){xs.push(p[i]);ys.push(p[i+1]);zs.push(p[i+2]);}
  assert.ok(Math.min(...xs)>=4&&Math.max(...xs)<=5,'modelo permanece dentro da largura do bloco');
  assert.ok(Math.min(...ys)>=10&&Math.max(...ys)<=11,'modelo permanece dentro da altura do bloco');
  assert.ok(Math.min(...zs)>=6&&Math.max(...zs)<=7,'modelo permanece dentro da profundidade do bloco');
  const colors=new Set();
  for(let i=0;i<c.length;i+=3)colors.add(c.slice(i,i+3).join(','));
  assert.ok(colors.size>=4,'modelo deve ter variações de metal e vidro iluminado');
});

test('a fonte de luz do lampião continua sendo registrada no pré-scan',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  assert.match(source,/else if\(t===15\)addLamp\(x,y,z\)/);
});
