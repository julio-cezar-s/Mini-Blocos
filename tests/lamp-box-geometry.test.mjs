import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const legacyLampBox = `function lampBox(x,y,z,sx,sy,sz,hex,p,c,pf){
  const x0=x+.5-sx/2,x1=x+.5+sx/2,y0=y-sy/2,y1=y+sy/2,z0=z+.5-sz/2,z1=z+.5+sz/2;
  const quads=[
    [[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1]],
    [[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[x0,y0,z0]],
    [[x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0]],
    [[x0,y0,z1],[x0,y0,z0],[x1,y0,z0],[x1,y0,z1]],
    [[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],
    [[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]]
  ];
  const r=((hex>>16)&255)/255,g=((hex>>8)&255)/255,b=(hex&255)/255,shade=[.78,.78,1,.48,.66,.66],glow=fireB(x,y,z,[0,0,0])*(hex===0xffb52e?1.15:hex===0xffe58a?1.4:.01);
  for(let f=0;f<6;f++)for(const k of TRI){const q=quads[f][k];p.push(q[0],q[1],q[2]);c.push(r*shade[f],g*shade[f],b*shade[f]);pf.push(glow);}
}`;

function runLampBox(fnSource, args) {
  const context = {
    TRI: [0,1,2,0,2,3],
    LAMP_FACE_CORNERS: [
      1,0,0, 1,1,0, 1,1,1, 1,0,1,
      0,0,1, 0,1,1, 0,1,0, 0,0,0,
      0,1,0, 0,1,1, 1,1,1, 1,1,0,
      0,0,1, 0,0,0, 1,0,0, 1,0,1,
      0,0,1, 1,0,1, 1,1,1, 0,1,1,
      1,0,0, 0,0,0, 0,1,0, 1,1,0
    ],
    LAMP_FACE_SHADE: [.78,.78,1,.48,.66,.66],
    fireB: (x,y,z,n) => ((x*17+y*13+z*7+n[0]*3+n[1]*5+n[2]*11)%101)/100
  };
  vm.createContext(context);
  vm.runInContext(fnSource + ';globalThis.run=lampBox;', context);
  const p=[],c=[],pf=[];
  context.run(...args,p,c,pf);
  return {p:Array.from(p),c:Array.from(c),pf:Array.from(pf)};
}

test('lampBox otimizada mantém vértices, cores e brilho exatamente iguais ao desenho anterior',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const fn=source.match(/function lampBox\([\s\S]*?\n\}/);
  const corners=source.match(/const LAMP_FACE_CORNERS=\[[\s\S]*?\];/);
  const shades=source.match(/const LAMP_FACE_SHADE=\[[^;]+;/);
  assert.ok(fn,'função lampBox encontrada');
  assert.ok(corners,'tabela estática de vértices encontrada');
  assert.ok(shades,'tabela estática de sombreamento encontrada');
  const optimized=corners[0]+';'+shades[0]+';'+fn[0];
  const cases=[
    [0,0,0,.4,.48,.4,0xffb52e],
    [12,7,19,.055,.74,.055,0x30363d],
    [4,9,2,.51,.08,.51,0x30363d],
    [-3,2,8,.46,.08,.46,0x59616a],
    [21,11,-5,.035,.30,.012,0xffe58a],
    [1.25,3.5,9.75,.245,.035,.035,0x30363d]
  ];
  for(const args of cases){
    assert.deepEqual(runLampBox(optimized,args),runLampBox(legacyLampBox,args),
      'diferença de geometria para '+args.join(','));
  }
});

test('lampBox não cria quads ou tabela shade por chamada',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const fn=source.match(/function lampBox\([\s\S]*?\n\}/);
  assert.ok(fn);
  assert.doesNotMatch(fn[0],/const quads\s*=|shade\s*=\s*\[/);
  assert.match(fn[0],/LAMP_FACE_CORNERS/);
  assert.match(fn[0],/LAMP_FACE_SHADE/);
});
