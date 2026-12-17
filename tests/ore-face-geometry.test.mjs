import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const TRI=[0,1,2,0,2,3];

function legacyOreFace(x,y,z,c0,c1,c3,a,b,shade,fb){
  const Q=(u,w)=>[x+c0[0]+u*(c1[0]-c0[0])+w*(c3[0]-c0[0]),y+c0[1]+u*(c1[1]-c0[1])+w*(c3[1]-c0[1]),z+c0[2]+u*(c1[2]-c0[2])+w*(c3[2]-c0[2])];
  const qq=[Q(a/4,b/4),Q((a+1)/4,b/4),Q((a+1)/4,(b+1)/4),Q(a/4,(b+1)/4)];
  const p=[],c=[],pf=[];
  for(const m2 of TRI){p.push(qq[m2][0],qq[m2][1],qq[m2][2]);c.push(shade.r,shade.g,shade.b);pf.push(fb);}
  return {p,c,pf};
}

function optimizedOreFace(x,y,z,c0,c1,c3,a,b,shade,fb){
  const p=[],c=[],pf=[];
  for(const m2 of TRI){
    const u=(a+(m2===1||m2===2?1:0))/4,w=(b+(m2>=2?1:0))/4;
    p.push(x+c0[0]+u*(c1[0]-c0[0])+w*(c3[0]-c0[0]),
      y+c0[1]+u*(c1[1]-c0[1])+w*(c3[1]-c0[1]),
      z+c0[2]+u*(c1[2]-c0[2])+w*(c3[2]-c0[2]));
    c.push(shade.r,shade.g,shade.b);pf.push(fb);
  }
  return {p,c,pf};
}

test('geometria otimizada do minério preserva exatamente vértices, cores e brilho',()=>{
  const faces=[
    [[1,0,0],[[1,0,0],[1,1,0],[1,1,1],[1,0,1]]],
    [[-1,0,0],[[0,0,0],[0,0,1],[0,1,1],[0,1,0]]],
    [[0,1,0],[[0,1,0],[0,1,1],[1,1,1],[1,1,0]]],
    [[0,-1,0],[[0,0,0],[1,0,0],[1,0,1],[0,0,1]]],
    [[0,0,1],[[0,0,1],[1,0,1],[1,1,1],[0,1,1]]],
    [[0,0,-1],[[0,0,0],[0,1,0],[1,1,0],[1,0,0]]]
  ];
  for(let fi=0;fi<faces.length;fi++){
    const cs=faces[fi][1],c0=cs[0],c1=cs[1],c3=cs[3];
    for(let a=0;a<4;a++)for(let b=0;b<4;b++){
      const args=[17,9,23,c0,c1,c3,a,b,{r:.13+fi/10,g:.27,b:.41},.63];
      assert.deepEqual(optimizedOreFace(...args),legacyOreFace(...args),`face ${fi}, célula ${a},${b}`);
    }
  }
});

test('montagem real do minério não cria closure Q nem array qq por subface',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const start=source.indexOf('if(t>=10&&t<=12){');
  assert.notEqual(start,-1,'ramo de minério encontrado');
  const end=source.indexOf('      for(const i of TRI)',start);
  assert.notEqual(end,-1,'fim do ramo de minério encontrado');
  const block=source.slice(start,end);
  assert.doesNotMatch(block,/const Q\s*=|const qq\s*=/);
  assert.match(block,/const u=\(a\+\(m2===1\|\|m2===2\?1:0\)\)\/4,w=\(b\+\(m2>=2\?1:0\)\)\/4/);
});

test('ramo especial dos minérios é avaliado antes do caminho genérico dos blocos',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const ore=source.indexOf('if(t>=10&&t<=12)');
  const generic=source.indexOf('if(t!==8){const tile=TILE(t,ci)');
  assert.notEqual(ore,-1,'ramo especial dos minérios encontrado');
  assert.notEqual(generic,-1,'ramo genérico dos blocos encontrado');
  assert.ok(ore<generic,'minérios devem ser tratados antes do continue genérico');
  const oreEnd=source.indexOf('continue;}',ore);
  assert.ok(oreEnd>ore&&oreEnd<generic,'ramo especial termina antes do caminho genérico');
});
