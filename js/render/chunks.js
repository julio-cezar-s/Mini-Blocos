/* MiniBlocos · Malha dos chunks: faces, minério, água, build/buildAt */
const FACES=[[[1,0,0],[[1,0,0],[1,1,0],[1,1,1],[1,0,1]],.8,1],[[-1,0,0],[[0,0,0],[0,0,1],[0,1,1],[0,1,0]],.8,1],
[[0,1,0],[[0,1,0],[0,1,1],[1,1,1],[1,1,0]],1,0],[[0,-1,0],[[0,0,0],[1,0,0],[1,0,1],[0,0,1]],.5,2],
[[0,0,1],[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],.65,1],[[0,0,-1],[[0,0,0],[0,1,0],[1,1,0],[1,0,0]],.65,1]];
// constantes reaproveitadas na montagem das malhas (antes eram arrays novos a cada face)
// Vértices das seis faces do lampião, na mesma ordem usada por TRI.
// Coordenadas normalizadas (0/1) evitam criar matrizes temporárias em cada caixa.
const LAMP_FACE_CORNERS=[
  1,0,0, 1,1,0, 1,1,1, 1,0,1,
  0,0,1, 0,1,1, 0,1,0, 0,0,0,
  0,1,0, 0,1,1, 1,1,1, 1,1,0,
  0,0,1, 0,0,0, 1,0,0, 1,0,1,
  0,0,1, 1,0,1, 1,1,1, 0,1,1,
  1,0,0, 0,0,0, 0,1,0, 1,1,0
];
const LAMP_FACE_SHADE=[.78,.78,1,.48,.66,.66];
const TRI=[0,1,2,0,2,3],WD=W*D,cellV=(x,y,z)=>.9+((x*73856093^y*19349663^z*83492791)>>>0)%100/500;
// a face entre uma célula de tipo t e o vizinho nb fica escondida?  (mesma regra de antes, em forma de função)
const OPAQUE=new Uint8Array(256);for(let b=1;b<256;b++)OPAQUE[b]=b!==8&&b!==15&&b!==17&&b!==20&&b!==21&&(b<26||b>33)&&(b<52||b>67)?1:0;
const OPQ=(nb,t)=>nb&&nb!==8&&nb!==15&&(OPAQUE[nb]||t===nb);
// oclusão ambiente: escurece cantos e encontros de blocos
const AOV=[.55,.72,.88,1],aoF=[1,1,1,1];
// Deslocamentos AO pré-calculados por face e canto; evita refazer a geometria dos três samples em cada chamada.
const AO_SAMPLES=FACES.map(([n,cs])=>cs.map(q=>{
  const t1=n[0]?1:0,t2=n[2]?1:2,d1=q[t1]*2-1,d2=q[t2]*2-1,
    dx1=t1===0?d1:0,dy1=t1===1?d1:0,dy2=t2===1?d2:0,dz2=t2===2?d2:0;
  return [[n[0]+dx1,n[1]+dy1,n[2]],[n[0],n[1]+dy2,n[2]+dz2],[n[0]+dx1,n[1]+dy1+dy2,n[2]+dz2]];
}));
const aoAt=(x,y,z,fi,corner)=>{

  const samples=AO_SAMPLES[fi][corner],base=x+z*W+y*WD;
  const a=samples[0],b=samples[1],c=samples[2],
    x1=x+a[0],y1=y+a[1],z1=z+a[2],x2=x+b[0],y2=y+b[1],z2=z+b[2],x3=x+c[0],y3=y+c[1],z3=z+c[2],
    b1=x1<0||x1>=W||y1<0||y1>=H||z1<0||z1>=D?0:B[base+a[0]+a[2]*W+a[1]*WD],
    b2=x2<0||x2>=W||y2<0||y2>=H||z2<0||z2>=D?0:B[base+b[0]+b[2]*W+b[1]*WD],
    b3=x3<0||x3>=W||y3<0||y3>=H||z3<0||z3>=D?0:B[base+c[0]+c[2]*W+c[1]*WD],
    s1=OPAQUE[b1]?1:0,s2=OPAQUE[b2]?1:0,s3=OPAQUE[b3]?1:0;
  return AOV[(s1&&s2)?0:3-(s1+s2+s3)];
};
function buildNear(x,z){for(let cx=Math.max(0,(x-8)>>4);cx<=Math.min(W/CS-1,(x+8)>>4);cx++)for(let cz=Math.max(0,(z-8)>>4);cz<=Math.min(D/CS-1,(z+8)>>4);cz++)buildChunk(cx,cz);}
const CS=16,cmesh={};
const matS=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
const matW=new THREE.MeshBasicMaterial({map:waterTex,vertexColors:true,transparent:true,opacity:.7,side:THREE.DoubleSide,depthWrite:false});
function geo(p,c,u,f){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));if(u)g.setAttribute('uv',new THREE.Float32BufferAttribute(u,2));if(f)g.setAttribute('fb',new THREE.Float32BufferAttribute(f,1));return g;}
function lampBox(x,y,z,sx,sy,sz,hex,p,c,pf){
  const x0=x+.5-sx/2,x1=x+.5+sx/2,y0=y-sy/2,y1=y+sy/2,z0=z+.5-sz/2,z1=z+.5+sz/2;
  const r=((hex>>16)&255)/255,g=((hex>>8)&255)/255,b=(hex&255)/255,glow=fireB(x,y,z,[0,0,0])*(hex===0xffb52e?1.15:hex===0xffe58a?1.4:.01);
  for(let f=0;f<6;f++){
    const shade=LAMP_FACE_SHADE[f],base=f*12;
    for(const k of TRI){
      const i=base+k*3;
      p.push(LAMP_FACE_CORNERS[i]?x1:x0,LAMP_FACE_CORNERS[i+1]?y1:y0,LAMP_FACE_CORNERS[i+2]?z1:z0);
      c.push(r*shade,g*shade,b*shade);
      pf.push(glow);
    }
  }
}
function lampCell(x,y,z,p,c,pf){
  const iron=0x30363d,edge=0x59616a;
  // Vidro âmbar central, com armação escura nos quatro cantos.
  lampBox(x,y+.49,z,.40,.48,.40,0xffb52e,p,c,pf);
  for(const dx of[-1,1])for(const dz of[-1,1])
    lampBox(x+dx*.205,y+.45,z+dz*.205,.055,.74,.055,iron,p,c,pf);
  // Base e tampa metálicas, com uma pequena faixa de reforço.
  lampBox(x,y+.04,z,.51,.08,.51,iron,p,c,pf); // base encosta no bloco de madeira abaixo, sem deixar fresta
  lampBox(x,y+.78,z,.51,.08,.51,iron,p,c,pf);
  lampBox(x,y+.25,z,.46,.08,.46,edge,p,c,pf); // aro inferior sobreposto ao vidro, fecha a junção com a base
  lampBox(x,y+.31,z,.455,.035,.455,edge,p,c,pf);
  // Brilho frontal do vidro.
  lampBox(x,y+.50,z+.205,.035,.30,.012,0xffe58a,p,c,pf);
  // Alça superior em formato de U, como a alça do lampião do Minecraft.
  lampBox(x-.105,y+.88,z,.035,.13,.035,iron,p,c,pf);
  lampBox(x+.105,y+.88,z,.035,.13,.035,iron,p,c,pf);
  lampBox(x,y+.955,z,.245,.035,.035,iron,p,c,pf);
}
function buildChunk(cx,cz){
  const __perf=window.__mbPerfDebug===true?window.__mbChunkMetrics:null;
  let __t=__perf?performance.now():0;
  fireChunk(cx,cz);
  if(__perf)__perf.fireFilterMs+=performance.now()-__t;
  const __cellStart=__perf?performance.now():0;
  const p=[],c=[],wp=[],wc=[],wu=[],tp=[],tc=[],tu=[],pf=[],wf=[],tf=[];
  for(let y=0;y<H;y++)for(let z=cz*CS;z<cz*CS+CS;z++)for(let x=cx*CS;x<cx*CS+CS;x++){
    if(__perf)__perf.cellsExamined++;
    const row=y*WD+z*W;
    const t=B[row+x];if(!t)continue;
    if(__perf)__perf.occupiedCells++;
    if(t===15){if(__perf)__perf.specialCells++;lampCell(x,y,z,p,c,pf);continue;}
    if(t>=26&&t<=33){if(__perf)__perf.specialCells++;shapeCell(t,x,y,z,cellV(x,y,z),tp,tc,tu,tf);continue;}
    if(t>=52&&t<=59){if(__perf)__perf.specialCells++;hatchCell(t,x,y,z,cellV(x,y,z),tp,tc,tu,tf);continue;}
    if((t===20||t===21)&&doorCell(t,x,y,z,cellV(x,y,z),tp,tc,tu,tf)){if(__perf)__perf.specialCells++;continue;}
    if(t===60){if(__perf)__perf.specialCells++;fenceCell(t,x,y,z,cellV(x,y,z),tp,tc,tu,tf);continue;}
    if(t>=62&&t<=67){if(__perf)__perf.specialCells++;gateCell(t,x,y,z,cellV(x,y,z),tp,tc,tu,tf);continue;}
    // Lê os seis vizinhos uma única vez e reutiliza os valores na oclusão e nas faces.
    const i0=x+z*W+y*WD,
      nb0=x<W-1?B[i0+1]:0,nb1=x>0?B[i0-1]:0,
      nb2=y<H-1?B[i0+WD]:0,nb3=y>0?B[i0-WD]:0,
      nb4=z<D-1?B[i0+W]:0,nb5=z>0?B[i0-W]:0;
    // Calcula uma única máscara de faces visíveis; evita repetir o predicado dos vizinhos no loop.
    // Água mantém a regra própria: só expõe faces diante de células vazias.
    const visibleMask=t===8
      ? ((nb0===0?1:0)|(nb1===0?2:0)|(nb2===0?4:0)|(nb3===0?8:0)|(nb4===0?16:0)|(nb5===0?32:0))
      : ((!OPQ(nb0,t)?1:0)|(!OPQ(nb1,t)?2:0)|(!OPQ(nb2,t)?4:0)|(!OPQ(nb3,t)?8:0)|(!OPQ(nb4,t)?16:0)|(!OPQ(nb5,t)?32:0));
    if(!visibleMask)continue;
    const v=cellV(x,y,z);   // variação de brilho por bloco (só calculada para células com alguma face visível)
    for(let fi=0;fi<6;fi++){if(__perf)__perf.facesChecked++;const FC=FACES[fi],n=FC[0],cs=FC[1],sh=FC[2],ci=FC[3];
      if(!(visibleMask&(1<<fi)))continue;if(y===0&&n[1]<0)continue;if(__perf)__perf.facesVisible++;
      const k=col[t][ci],f=sh*v,pp=t===8?wp:p,cc=t===8?wc:c,dy=t===8?-.12:0;const fb=fireB(x,y,z,n);
      if(t!==8){const tile=TILE(t,ci),side=n[1]===0;
        for(let k=0;k<4;k++)aoF[k]=aoAt(x,y,z,fi,k);
        if(__perf)__perf.aoCalls+=4;
        for(const i of TRI){const q=cs[i],ao=aoF[i];tp.push(x+q[0],y+q[1],z+q[2]);tc.push(f*ao,f*ao,f*ao);tf.push(fb);
          const u=side?(n[0]!==0?q[2]:q[0]):q[0],w=side?q[1]:q[2];tu.push(((tile%6)+.03+u*.94)/6,1-(Math.floor(tile/6)+1)/ATR+(.03+w*.94)/ATR);}
        continue;}
      if(t>=10&&t<=12){const base=col[3][ci],sp=ORE[t],c0=cs[0],c1=cs[1],c3=cs[3];
        for(let a=0;a<4;a++)for(let b=0;b<4;b++){const k2=rnd(x*7+a+ci*3,z*11+b+y*5,SEED+t+n[0]*2+n[1]*3+n[2]*5)<.4?sp:base;
          const Q=(u,w)=>[x+c0[0]+u*(c1[0]-c0[0])+w*(c3[0]-c0[0]),y+c0[1]+u*(c1[1]-c0[1])+w*(c3[1]-c0[1]),z+c0[2]+u*(c1[2]-c0[2])+w*(c3[2]-c0[2])];
          const qq=[Q(a/4,b/4),Q((a+1)/4,b/4),Q((a+1)/4,(b+1)/4),Q(a/4,(b+1)/4)];
          for(const m2 of TRI){p.push(qq[m2][0],qq[m2][1],qq[m2][2]);c.push(k2.r*f,k2.g*f,k2.b*f);pf.push(fb);}}
        continue;}
      for(const i of TRI){const q=cs[i];pp.push(x+q[0],y+q[1]+(q[1]?dy:0),z+q[2]);cc.push(k.r*f,k.g*f,k.b*f);(t===8?wf:pf).push(fb);if(t===8)wu.push(n[1]?(x+q[0])*.25:(x+q[0]+z+q[2])*.25,n[1]?(z+q[2])*.25:(y+q[1])*.25);}
    }
  }
  if(__perf)__perf.cellScanMs+=performance.now()-__cellStart;
  const __meshStart=__perf?performance.now():0;
  const o=cmesh[cx+','+cz]||(cmesh[cx+','+cz]={});
  if(o.m){scene.remove(o.m);o.m.geometry.dispose();}
  if(o.w){scene.remove(o.w);o.w.geometry.dispose();}
  if(o.t){scene.remove(o.t);o.t.geometry.dispose();}
  o.m=p.length?new THREE.Mesh(geo(p,c,null,pf),matS):null;if(o.m)scene.add(o.m);
  o.w=wp.length?new THREE.Mesh(geo(wp,wc,wu,wf),matW):null;if(o.w)scene.add(o.w);
  o.t=tp.length?new THREE.Mesh(geo(tp,tc,tu,tf),matT):null;if(o.t)scene.add(o.t);fireCand=null;
  if(__perf){__perf.meshCreateMs+=performance.now()-__meshStart;__perf.chunks++;__perf.vertices+=(p.length+wp.length+tp.length)/3;}
}
function build(onProgress,onDone,onError){
  // Instrumentação somente no modo debugPerf; não altera o caminho normal.
  window.__mbPerfDebug=new URLSearchParams(location.search).get('debugPerf')==='1';
  if(window.__mbPerfDebug)window.__mbChunkMetrics={fireFilterMs:0,cellScanMs:0,meshCreateMs:0,entityScanMs:0,chunks:0,vertices:0,cellsExamined:0,occupiedCells:0,facesChecked:0,facesVisible:0,aoCalls:0,specialCells:0,stepWorkMs:0,frameWaitMs:0,frames:0,maxStepMs:0};
  // Primeiro registra TODAS as fontes de luz; só depois constrói qualquer malha.
  // Assim fireChunk() sempre enxerga fogueiras/lampiões dos chunks vizinhos,
  // independentemente da ordem de proximidade usada na montagem visual.
  const sp=spawnSpot(),queue=[];
  for(let cx=0;cx<W/CS;cx++)for(let cz=0;cz<D/CS;cz++)
    queue.push({cx,cz,d:Math.hypot(cx*CS+CS/2-sp[0],cz*CS+CS/2-sp[1])});
  queue.sort((a,b)=>a.d-b.d);
  let phase='entities',i=0,__lastStepEnd=0;
  function step(){
    try{
      const start=performance.now();
      if(window.__mbPerfDebug){const m=window.__mbChunkMetrics;m.frames++;if(__lastStepEnd)m.frameWaitMs+=Math.max(0,start-__lastStepEnd);}
      do{
        const q=queue[i++];
        if(phase==='entities'){
          const __entityStart=window.__mbPerfDebug?performance.now():0;
          for(let y=0;y<H;y++)for(let z=q.cz*CS;z<(q.cz+1)*CS;z++)for(let x=q.cx*CS;x<(q.cx+1)*CS;x++){
            const row=y*WD+z*W,t=B[row+x];
            if(t===14)addFire(x,y,z);else if(t===15)addLamp(x,y,z);
          }
          if(window.__mbPerfDebug)window.__mbChunkMetrics.entityScanMs+=performance.now()-__entityStart;
        }else{
          buildChunk(q.cx,q.cz);
          if(onProgress)onProgress(i,queue.length);
        }
      }while(i<queue.length&&performance.now()-start<8);
      if(window.__mbPerfDebug){const m=window.__mbChunkMetrics,work=performance.now()-start;m.stepWorkMs+=work;m.maxStepMs=Math.max(m.maxStepMs,work);__lastStepEnd=performance.now();}
      if(i<queue.length)requestAnimationFrame(step);
      else if(phase==='entities'){
        // A segunda fase começa em outro frame, depois do pré-scan global completo.
        phase='build';i=0;requestAnimationFrame(step);
      }else{
        if(window.__mbPerfDebug)console.info('[MiniBlocos] diagnóstico interno dos chunks:',JSON.stringify(window.__mbChunkMetrics));
        if(onDone)onDone();
      }
    }catch(error){
      if(onError)onError(error);
      else throw error;
    }
  }
  requestAnimationFrame(step);
}
function buildAt(x,y,z){const cx=x>>4,cz=z>>4,lx=x&15,lz=z&15;buildChunk(cx,cz);
  if(lx===0&&cx>0)buildChunk(cx-1,cz);if(lx===15&&cx<W/CS-1)buildChunk(cx+1,cz);
  if(lz===0&&cz>0)buildChunk(cx,cz-1);if(lz===15&&cz<D/CS-1)buildChunk(cx,cz+1);}
(x,y,z)=>.9+((x*73856093^y*19349663^z*83492791)>>>0)%100/500;
// a face entre uma célula de tipo t e o vizinho nb fica escondida?  (mesma regra de antes, em forma de função)
const OPAQUE=new Uint8Array(256);for(let b=1;b<256;b++)OPAQUE[b]=b!==8&&b!==15&&b!==17&&b!==20&&b!==21&&(b<26||b>33)&&(b<52||b>67)?1:0;
const OPQ=(nb,t)=>nb&&nb!==8&&nb!==15&&(OPAQUE[nb]||t===nb);
// oclusão ambiente: escurece cantos e encontros de blocos
const AOV=[.55,.72,.88,1],aoF=[1,1,1,1];
// Deslocamentos AO pré-calculados por face e canto; evita refazer a geometria dos três samples em cada chamada.
const AO_SAMPLES=FACES.map(([n,cs])=>cs.map(q=>{
  const t1=n[0]?1:0,t2=n[2]?1:2,d1=q[t1]*2-1,d2=q[t2]*2-1,
    dx1=t1===0?d1:0,dy1=t1===1?d1:0,dy2=t2===1?d2:0,dz2=t2===2?d2:0;
  return [[n[0]+dx1,n[1]+dy1,n[2]],[n[0],n[1]+dy2,n[2]+dz2],[n[0]+dx1,n[1]+dy1+dy2,n[2]+dz2]];
}));
const aoAt=(x,y,z,fi,corner)=>{

  const samples=AO_SAMPLES[fi][corner],base=x+z*W+y*WD;
  const a=samples[0],b=samples[1],c=samples[2],
    x1=x+a[0],y1=y+a[1],z1=z+a[2],x2=x+b[0],y2=y+b[1],z2=z+b[2],x3=x+c[0],y3=y+c[1],z3=z+c[2],
    b1=x1<0||x1>=W||y1<0||y1>=H||z1<0||z1>=D?0:B[base+a[0]+a[2]*W+a[1]*WD],
    b2=x2<0||x2>=W||y2<0||y2>=H||z2<0||z2>=D?0:B[base+b[0]+b[2]*W+b[1]*WD],
    b3=x3<0||x3>=W||y3<0||y3>=H||z3<0||z3>=D?0:B[base+c[0]+c[2]*W+c[1]*WD],
    s1=OPAQUE[b1]?1:0,s2=OPAQUE[b2]?1:0,s3=OPAQUE[b3]?1:0;
  return AOV[(s1&&s2)?0:3-(s1+s2+s3)];
};
function buildNear(x,z){for(let cx=Math.max(0,(x-8)>>4);cx<=Math.min(W/CS-1,(x+8)>>4);cx++)for(let cz=Math.max(0,(z-8)>>4);cz<=Math.min(D/CS-1,(z+8)>>4);cz++)buildChunk(cx,cz);}
const CS=16,cmesh={};
const matS=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
const matW=new THREE.MeshBasicMaterial({map:waterTex,vertexColors:true,transparent:true,opacity:.7,side:THREE.DoubleSide,depthWrite:false});
function geo(p,c,u,f){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));if(u)g.setAttribute('uv',new THREE.Float32BufferAttribute(u,2));if(f)g.setAttribute('fb',new THREE.Float32BufferAttribute(f,1));return g;}
function lampBox(x,y,z,sx,sy,sz,hex,p,c,pf){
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
}
function lampCell(x,y,z,p,c,pf){
  const iron=0x30363d,edge=0x59616a;
  // Vidro âmbar central, com armação escura nos quatro cantos.
  lampBox(x,y+.49,z,.40,.48,.40,0xffb52e,p,c,pf);
  for(const dx of[-1,1])for(const dz of[-1,1])
    lampBox(x+dx*.205,y+.45,z+dz*.205,.055,.74,.055,iron,p,c,pf);
  // Base e tampa metálicas, com uma pequena faixa de reforço.
  lampBox(x,y+.04,z,.51,.08,.51,iron,p,c,pf); // base encosta no bloco de madeira abaixo, sem deixar fresta
  lampBox(x,y+.78,z,.51,.08,.51,iron,p,c,pf);
  lampBox(x,y+.25,z,.46,.08,.46,edge,p,c,pf); // aro inferior sobreposto ao vidro, fecha a junção com a base
  lampBox(x,y+.31,z,.455,.035,.455,edge,p,c,pf);
  // Brilho frontal do vidro.
  lampBox(x,y+.50,z+.205,.035,.30,.012,0xffe58a,p,c,pf);
  // Alça superior em formato de U, como a alça do lampião do Minecraft.
  lampBox(x-.105,y+.88,z,.035,.13,.035,iron,p,c,pf);
  lampBox(x+.105,y+.88,z,.035,.13,.035,iron,p,c,pf);
  lampBox(x,y+.955,z,.245,.035,.035,iron,p,c,pf);
}
function buildChunk(cx,cz){
  const __perf=window.__mbPerfDebug===true?window.__mbChunkMetrics:null;
  let __t=__perf?performance.now():0;
  fireChunk(cx,cz);
  if(__perf)__perf.fireFilterMs+=performance.now()-__t;
  const __cellStart=__perf?performance.now():0;
  const p=[],c=[],wp=[],wc=[],wu=[],tp=[],tc=[],tu=[],pf=[],wf=[],tf=[];
  for(let y=0;y<H;y++)for(let z=cz*CS;z<cz*CS+CS;z++)for(let x=cx*CS;x<cx*CS+CS;x++){
    if(__perf)__perf.cellsExamined++;
    const row=y*WD+z*W;
    const t=B[row+x];if(!t)continue;
    if(__perf)__perf.occupiedCells++;
    if(t===15){if(__perf)__perf.specialCells++;lampCell(x,y,z,p,c,pf);continue;}
    if(t>=26&&t<=33){if(__perf)__perf.specialCells++;shapeCell(t,x,y,z,cellV(x,y,z),tp,tc,tu,tf);continue;}
    if(t>=52&&t<=59){if(__perf)__perf.specialCells++;hatchCell(t,x,y,z,cellV(x,y,z),tp,tc,tu,tf);continue;}
    if((t===20||t===21)&&doorCell(t,x,y,z,cellV(x,y,z),tp,tc,tu,tf)){if(__perf)__perf.specialCells++;continue;}
    if(t===60){if(__perf)__perf.specialCells++;fenceCell(t,x,y,z,cellV(x,y,z),tp,tc,tu,tf);continue;}
    if(t>=62&&t<=67){if(__perf)__perf.specialCells++;gateCell(t,x,y,z,cellV(x,y,z),tp,tc,tu,tf);continue;}
    // Lê os seis vizinhos uma única vez e reutiliza os valores na oclusão e nas faces.
    const i0=x+z*W+y*WD,
      nb0=x<W-1?B[i0+1]:0,nb1=x>0?B[i0-1]:0,
      nb2=y<H-1?B[i0+WD]:0,nb3=y>0?B[i0-WD]:0,
      nb4=z<D-1?B[i0+W]:0,nb5=z>0?B[i0-W]:0;
    // Calcula uma única máscara de faces visíveis; evita repetir o predicado dos vizinhos no loop.
    // Água mantém a regra própria: só expõe faces diante de células vazias.
    const visibleMask=t===8
      ? ((nb0===0?1:0)|(nb1===0?2:0)|(nb2===0?4:0)|(nb3===0?8:0)|(nb4===0?16:0)|(nb5===0?32:0))
      : ((!OPQ(nb0,t)?1:0)|(!OPQ(nb1,t)?2:0)|(!OPQ(nb2,t)?4:0)|(!OPQ(nb3,t)?8:0)|(!OPQ(nb4,t)?16:0)|(!OPQ(nb5,t)?32:0));
    if(!visibleMask)continue;
    const v=cellV(x,y,z);   // variação de brilho por bloco (só calculada para células com alguma face visível)
    for(let fi=0;fi<6;fi++){if(__perf)__perf.facesChecked++;const FC=FACES[fi],n=FC[0],cs=FC[1],sh=FC[2],ci=FC[3];
      if(!(visibleMask&(1<<fi)))continue;if(y===0&&n[1]<0)continue;if(__perf)__perf.facesVisible++;
      const k=col[t][ci],f=sh*v,pp=t===8?wp:p,cc=t===8?wc:c,dy=t===8?-.12:0;const fb=fireB(x,y,z,n);
      if(t!==8){const tile=TILE(t,ci),side=n[1]===0;
        for(let k=0;k<4;k++)aoF[k]=aoAt(x,y,z,fi,k);
        if(__perf)__perf.aoCalls+=4;
        for(const i of TRI){const q=cs[i],ao=aoF[i];tp.push(x+q[0],y+q[1],z+q[2]);tc.push(f*ao,f*ao,f*ao);tf.push(fb);
          const u=side?(n[0]!==0?q[2]:q[0]):q[0],w=side?q[1]:q[2];tu.push(((tile%6)+.03+u*.94)/6,1-(Math.floor(tile/6)+1)/ATR+(.03+w*.94)/ATR);}
        continue;}
      if(t>=10&&t<=12){const base=col[3][ci],sp=ORE[t],c0=cs[0],c1=cs[1],c3=cs[3];
        for(let a=0;a<4;a++)for(let b=0;b<4;b++){const k2=rnd(x*7+a+ci*3,z*11+b+y*5,SEED+t+n[0]*2+n[1]*3+n[2]*5)<.4?sp:base;
          const Q=(u,w)=>[x+c0[0]+u*(c1[0]-c0[0])+w*(c3[0]-c0[0]),y+c0[1]+u*(c1[1]-c0[1])+w*(c3[1]-c0[1]),z+c0[2]+u*(c1[2]-c0[2])+w*(c3[2]-c0[2])];
          const qq=[Q(a/4,b/4),Q((a+1)/4,b/4),Q((a+1)/4,(b+1)/4),Q(a/4,(b+1)/4)];
          for(const m2 of TRI){p.push(qq[m2][0],qq[m2][1],qq[m2][2]);c.push(k2.r*f,k2.g*f,k2.b*f);pf.push(fb);}}
        continue;}
      for(const i of TRI){const q=cs[i];pp.push(x+q[0],y+q[1]+(q[1]?dy:0),z+q[2]);cc.push(k.r*f,k.g*f,k.b*f);(t===8?wf:pf).push(fb);if(t===8)wu.push(n[1]?(x+q[0])*.25:(x+q[0]+z+q[2])*.25,n[1]?(z+q[2])*.25:(y+q[1])*.25);}
    }
  }
  if(__perf)__perf.cellScanMs+=performance.now()-__cellStart;
  const __meshStart=__perf?performance.now():0;
  const o=cmesh[cx+','+cz]||(cmesh[cx+','+cz]={});
  if(o.m){scene.remove(o.m);o.m.geometry.dispose();}
  if(o.w){scene.remove(o.w);o.w.geometry.dispose();}
  if(o.t){scene.remove(o.t);o.t.geometry.dispose();}
  o.m=p.length?new THREE.Mesh(geo(p,c,null,pf),matS):null;if(o.m)scene.add(o.m);
  o.w=wp.length?new THREE.Mesh(geo(wp,wc,wu,wf),matW):null;if(o.w)scene.add(o.w);
  o.t=tp.length?new THREE.Mesh(geo(tp,tc,tu,tf),matT):null;if(o.t)scene.add(o.t);fireCand=null;
  if(__perf){__perf.meshCreateMs+=performance.now()-__meshStart;__perf.chunks++;__perf.vertices+=(p.length+wp.length+tp.length)/3;}
}
function build(onProgress,onDone,onError){
  // Instrumentação somente no modo debugPerf; não altera o caminho normal.
  window.__mbPerfDebug=new URLSearchParams(location.search).get('debugPerf')==='1';
  if(window.__mbPerfDebug)window.__mbChunkMetrics={fireFilterMs:0,cellScanMs:0,meshCreateMs:0,entityScanMs:0,chunks:0,vertices:0,cellsExamined:0,occupiedCells:0,facesChecked:0,facesVisible:0,aoCalls:0,specialCells:0,stepWorkMs:0,frameWaitMs:0,frames:0,maxStepMs:0};
  // Primeiro registra TODAS as fontes de luz; só depois constrói qualquer malha.
  // Assim fireChunk() sempre enxerga fogueiras/lampiões dos chunks vizinhos,
  // independentemente da ordem de proximidade usada na montagem visual.
  const sp=spawnSpot(),queue=[];
  for(let cx=0;cx<W/CS;cx++)for(let cz=0;cz<D/CS;cz++)
    queue.push({cx,cz,d:Math.hypot(cx*CS+CS/2-sp[0],cz*CS+CS/2-sp[1])});
  queue.sort((a,b)=>a.d-b.d);
  let phase='entities',i=0,__lastStepEnd=0;
  function step(){
    try{
      const start=performance.now();
      if(window.__mbPerfDebug){const m=window.__mbChunkMetrics;m.frames++;if(__lastStepEnd)m.frameWaitMs+=Math.max(0,start-__lastStepEnd);}
      do{
        const q=queue[i++];
        if(phase==='entities'){
          const __entityStart=window.__mbPerfDebug?performance.now():0;
          for(let y=0;y<H;y++)for(let z=q.cz*CS;z<(q.cz+1)*CS;z++)for(let x=q.cx*CS;x<(q.cx+1)*CS;x++){
            const row=y*WD+z*W,t=B[row+x];
            if(t===14)addFire(x,y,z);else if(t===15)addLamp(x,y,z);
          }
          if(window.__mbPerfDebug)window.__mbChunkMetrics.entityScanMs+=performance.now()-__entityStart;
        }else{
          buildChunk(q.cx,q.cz);
          if(onProgress)onProgress(i,queue.length);
        }
      }while(i<queue.length&&performance.now()-start<8);
      if(window.__mbPerfDebug){const m=window.__mbChunkMetrics,work=performance.now()-start;m.stepWorkMs+=work;m.maxStepMs=Math.max(m.maxStepMs,work);__lastStepEnd=performance.now();}
      if(i<queue.length)requestAnimationFrame(step);
      else if(phase==='entities'){
        // A segunda fase começa em outro frame, depois do pré-scan global completo.
        phase='build';i=0;requestAnimationFrame(step);
      }else{
        if(window.__mbPerfDebug)console.info('[MiniBlocos] diagnóstico interno dos chunks:',JSON.stringify(window.__mbChunkMetrics));
        if(onDone)onDone();
      }
    }catch(error){
      if(onError)onError(error);
      else throw error;
    }
  }
  requestAnimationFrame(step);
}
function buildAt(x,y,z){const cx=x>>4,cz=z>>4,lx=x&15,lz=z&15;buildChunk(cx,cz);
  if(lx===0&&cx>0)buildChunk(cx-1,cz);if(lx===15&&cx<W/CS-1)buildChunk(cx+1,cz);
  if(lz===0&&cz>0)buildChunk(cx,cz-1);if(lz===15&&cz<D/CS-1)buildChunk(cx,cz+1);}
