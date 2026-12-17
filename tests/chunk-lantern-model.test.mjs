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
  const corners=source.match(/const LAMP_FACE_CORNERS=\[[\s\S]*?\];/);
  const shades=source.match(/const LAMP_FACE_SHADE=\[[^;]+;/);
  assert.ok(corners,'coordenadas fixas das faces do lampião encontradas');
  assert.ok(shades,'sombreamento fixo das faces do lampião encontrado');
  const context={TRI:[0,1,2,0,2,3],fireB:()=>1};
  vm.createContext(context);
  vm.runInContext(corners[0]+';'+shades[0]+';'+helper[0]+';globalThis.renderLamp=lampCell;',context);
  const p=[],c=[],pf=[];
  context.renderLamp(4,10,6,p,c,pf);
  assert.ok(p.length>300,'modelo deve ter geometria suficiente para armação, vidro e alça');
  assert.equal(c.length,p.length,'cada vértice deve ter cor');
  assert.equal(pf.length,p.length/3,'atributo auxiliar deve acompanhar os vértices');
  assert.ok(Math.max(...pf)>=1.3&&Math.max(...pf)<=1.5,'vidro recebe brilho controlado, sem saturar a cena');
  assert.ok(Math.min(...pf)<=.03,'armação metálica deve permanecer escura e não parecer emitir luz');
  const xs=[],ys=[],zs=[];
  for(let i=0;i<p.length;i+=3){xs.push(p[i]);ys.push(p[i+1]);zs.push(p[i+2]);}
  assert.ok(Math.min(...xs)>=4&&Math.max(...xs)<=5,'modelo permanece dentro da largura do bloco');
  assert.equal(Math.min(...ys),10,'base metálica encosta no limite inferior do bloco, eliminando a fresta sobre o poste');
  const lampModel=source.match(/function lampCell[\s\S]*?(?=function buildChunk)/)?.[0]||'';
  assert.ok(lampModel.includes('lampBox(x+dx*.205,y+.45,z+dz*.205,.055,.74,.055,iron,p,c,pf);'),'as quatro barras devem descer até tocar a base e continuar conectadas à tampa');
  assert.ok(lampModel.includes('lampBox(x,y+.25,z,.46,.08,.46,edge,p,c,pf);'),'o aro inferior deve sobrepor a borda inferior do vidro, sem deixar fresta');
  assert.ok(Math.max(...ys)<=11,'modelo permanece dentro da altura do bloco');
  assert.ok(Math.min(...zs)>=6&&Math.max(...zs)<=7,'modelo permanece dentro da profundidade do bloco');
  const colors=new Set();
  for(let i=0;i<c.length;i+=3)colors.add(c.slice(i,i+3).join(','));
  assert.ok(colors.size>=4,'modelo deve ter variações de metal e vidro iluminado');
});

test('a fonte de luz do lampião continua sendo registrada no pré-scan',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  assert.match(source,/else if\(t===15\)addLamp\(x,y,z\)/);
});

test('lampiões iluminam uma área maior sem aumentar a intensidade das fogueiras',()=>{
  const source=fs.readFileSync('js/render/fire.js','utf8');
  assert.match(source,/r=f\.lamp\?9:8/,'lampião deve ter alcance controlado, próximo ao da fogueira');
  assert.match(source,/lampGlow=Math\.max\(lampGlow,Math\.pow\(w,1\.5\)\*\.75\)/,'deve prevalecer apenas a contribuição do lampião mais forte, sem somar fontes próximas');
  assert.match(source,/return Math\.min\(b,1\)\+Math\.min\(lampGlow,\.75\)/,'brilho das fogueiras e dos lampiões deve ser limitado separadamente');
});
