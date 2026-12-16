import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('AO pré-calculada preserva exatamente o resultado do cálculo original em todo o volume de teste',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const faces=source.match(/const FACES=\[[\s\S]*?\];/);
  const samples=source.match(/const AO_SAMPLES=FACES\.map\([\s\S]*?\n\}\)\);/);
  const ao=source.match(/const aoAt=\([\s\S]*?\n\};/);
  assert.ok(faces,'faces originais encontradas');
  assert.ok(samples,'tabela de deslocamentos AO encontrada');
  assert.ok(ao,'função AO otimizada encontrada');
  const W=7,D=6,H=5,WD=W*D,B=new Uint8Array(W*D*H);
  const OPAQUE=new Uint8Array(256);
  for(let b=1;b<256;b++)OPAQUE[b]=b!==8&&b!==15&&b!==17&&b!==20&&b!==21&&(b<26||b>33)&&(b<52||b>67)?1:0;
  const context={W,D,H,WD,B,OPAQUE,AOV:[.55,.72,.88,1],window:{__mbPerfDebug:false}};
  vm.createContext(context);
  vm.runInContext(faces[0]+';'+samples[0]+';'+ao[0]+';globalThis.runAO=aoAt;globalThis.testFaces=FACES;',context);
  const oldAO=(x,y,z,n,q)=>{
    const t1=n[0]?1:0,t2=n[2]?1:2,d1=q[t1]*2-1,d2=q[t2]*2-1,bx=x+n[0],by=y+n[1],bz=z+n[2],
      dx1=t1===0?d1:0,dy1=t1===1?d1:0,dy2=t2===1?d2:0,dz2=t2===2?d2:0,
      x1=bx+dx1,y1=by+dy1,z1=bz,x2=bx,y2=by+dy2,z2=bz+dz2,x3=bx+dx1,y3=by+dy1+dy2,z3=bz+dz2,
      i1=x1+z1*W+y1*WD,i2=x2+z2*W+y2*WD,i3=x3+z3*W+y3*WD,
      b1=x1<0||x1>=W||y1<0||y1>=H||z1<0||z1>=D?0:B[i1],
      b2=x2<0||x2>=W||y2<0||y2>=H||z2<0||z2>=D?0:B[i2],
      b3=x3<0||x3>=W||y3<0||y3>=H||z3<0||z3>=D?0:B[i3],
      s1=OPAQUE[b1]?1:0,s2=OPAQUE[b2]?1:0,c=OPAQUE[b3]?1:0;
    return context.AOV[(s1&&s2)?0:3-(s1+s2+c)];
  };
  for(let pattern=0;pattern<4;pattern++){
    for(let i=0;i<B.length;i++){
      const v=(i*37+i%11*13+pattern*19)%69;
      B[i]=pattern===0?v:pattern===1?(v<35?0:v):pattern===2?(v%3===0?15:v):((v+pattern)%5===0?8:v);
    }
    for(let y=0;y<H;y++)for(let z=0;z<D;z++)for(let x=0;x<W;x++)
      for(let fi=0;fi<6;fi++)for(let corner=0;corner<4;corner++){
        const n=context.testFaces[fi][0],q=context.testFaces[fi][1][corner];
        assert.equal(context.runAO(x,y,z,fi,corner),oldAO(x,y,z,n,q),
          'divergência em '+[pattern,x,y,z,fi,corner].join(','));
      }
  }
});

test('tabela AO contém três amostras para cada canto das seis faces',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  assert.match(source,/const AO_SAMPLES=FACES\.map/);
  assert.match(source,/aoAt\(x,y,z,fi,k\)/);
  assert.equal((source.match(/for\(let k=0;k<4;k\+\+\)aoF\[k\]=aoAt/g)||[]).length,1);
});

test('contagem de AO fica fora da função chamada por cada canto',()=>{
  const source=fs.readFileSync('js/render/chunks.js','utf8');
  const start=source.indexOf('const aoAt=');
  const end=source.indexOf('\\n};',start);
  assert.ok(start>=0&&end>start,'função AO encontrada');
  const aoSource=source.slice(start,end);
  assert.doesNotMatch(aoSource,/__mbPerfDebug|aoCalls/);
  assert.ok(source.includes('if(__perf)__perf.aoCalls+=4;'),'contador agregado por face encontrado');
});
