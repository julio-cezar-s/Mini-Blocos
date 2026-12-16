/* MiniBlocos · Aldeia nômade: acha um terreno plano, nivela e constrói a VILA: 12 casas (anel interno e externo), praça com fogueira, poço, estradas com lampiões e hortas de abóbora
   Carrega DEPOIS de js/storage/load-world.js e ANTES de js/main.js (a fogueira e os lampiões são ligados no main.js).
   O resultado fica em VILLAGE ({cx,cz,y0,R,doors,farms}); os nômades (js/entities/nomads.js) nascem a partir dele (1 por casa + 1 na fogueira). */
const __mbVillageStart=performance.now();
const VILLAGE=(function(){
  let R=30;                                     // raio do terreno nivelado (blocos): 30 = vila grande (12 casas); 18 = versão compacta (5 casas) quando o terreno é acidentado demais
  const VKEY='miniblocos_aldeia_'+SEED;         // guarda onde a aldeia foi feita (mundos salvos)
  // casas: posição em relação à praça. A porta sempre olha para a praça
  const OFFS=[[0,-12],[11,-4],[7,10],[-7,10],[-11,-4]];                       // anel interno (as 5 casas originais, nesta ordem)
  OFFS.push([23,5],[10,21],[-10,21],[-23,5],[-18,-15],[0,-23],[18,-15]);   // anel externo: mais 7 casas (a 2 blocos de folga entre os telhados)
  // wall/stripe/corner/roof/floor = ids de bloco (36 tijolo, 6 tábua, 4 madeira, 41 feno, 42 lã, 43-45 terracota, 19 telha)
  const KINDS=[
    {wall:42,stripe:45,corner:45,roof:42,band:45,floor:41,glass:false},   // tenda branca com faixas laranja
    {wall:36,stripe:0,corner:36,roof:41,band:0,floor:6,glass:true},       // casinha de tijolo com teto de feno
    {wall:6,stripe:0,corner:4,roof:19,band:0,floor:6,glass:true},         // casinha de madeira com telhas
    {wall:41,stripe:43,corner:4,roof:41,band:43,floor:41,glass:false},    // tenda de feno com faixas amarelas
    {wall:43,stripe:0,corner:45,roof:45,band:0,floor:39,glass:true},      // casa de barro (adobe)
    {wall:37,stripe:0,corner:36,roof:19,band:0,floor:37,glass:true},      // casa de pedra com telhas
    {wall:6,stripe:42,corner:4,roof:41,band:0,floor:6,glass:true}         // casa de madeira com faixa de lã e teto de feno
  ];
  const MAN=new Uint8Array(256);[6,14,15,16,17,18,19,20,21,22,23,36,37,39,41,42,43,44,45,60,61].forEach(i=>MAN[i]=1);
  for(let i=24;i<=33;i++)MAN[i]=1;for(let i=51;i<=67;i++)MAN[i]=1;
  const inW=(x,z)=>x>=1&&z>=1&&x<W-1&&z<D-1;
  const set=(x,y,z,id)=>{if(inW(x,z)&&y>=0&&y<H)B[idx(x,y,z)]=id;};
  // altura do chão: ignora árvores (madeira, folhas), cacto e abóbora
  const gy=(x,z)=>{for(let y=H-1;y>0;y--){const t=B[idx(x,y,z)];if(t&&t!==4&&t!==5&&t!==13&&t!==40)return y;}return 0;};
  // ---------- 1) procura o terreno plano ----------
  function findSite(Rr){
    const man=new Uint8Array(W*D);   // colunas com construção do jogador: a vila nunca nasce em cima delas
    for(let i=0;i<B.length;i++)if(MAN[B[i]])man[(i%W)*D+(Math.floor(i/W)%D)]=1;
    const sp=spawnSpot();let best=null;
    // tenta primeiro um terreno bem plano e seco; se não houver, aceita um pouco de água (o lago é aterrado) e mais desnível
    for(const tier of[{diff:8,bad:0},{diff:11,bad:3},{diff:16,bad:8}]){
      let bs=1e9;
      for(let cx=Rr+3;cx<W-Rr-3;cx+=6)for(let cz=Rr+3;cz<D-Rr-3;cz+=6){
        let mn=99,mx=0,bads=0,over=false;const hs=[];
        for(let dx=-Rr;dx<=Rr&&!over;dx+=5)for(let dz=-Rr;dz<=Rr;dz+=5){
          if(dx*dx+dz*dz>Rr*Rr)continue;
          const x=cx+dx,z=cz+dz,y=gy(x,z);
          if(man[x*D+z]){over=true;break;}
          if(y<=WL+1||y>=26||B[idx(x,y,z)]===8){if(++bads>tier.bad){over=true;break;}continue;}
          mn=Math.min(mn,y);mx=Math.max(mx,y);hs.push(y);}
        if(over||hs.length<20||mx-mn>tier.diff)continue;
        const d=Math.hypot(cx+.5-sp[0],cz+.5-sp[1]);if(d<20)continue;
        const sc=(mx-mn)*10+bads*15+Math.abs(d-55)*.2;   // o mais plano e a uns 55 blocos do início
        if(sc<bs){bs=sc;hs.sort((a,b)=>a-b);best={cx,cz,y0:hs[hs.length>>1]};}}
      if(best)break;}
    return best;}
  // ---------- 2) nivela o terreno ----------
  function flatten(s){
    const t=B[idx(s.cx,gy(s.cx,s.cz),s.cz)],top=(t===7||t===9)?t:1;
    for(let dx=-R;dx<=R;dx++)for(let dz=-R;dz<=R;dz++){
      if(dx*dx+dz*dz>R*R)continue;const x=s.cx+dx,z=s.cz+dz;if(!inW(x,z))continue;
      const g=gy(x,z);let lo=g+1;
      if(B[idx(x,g,z)]===8){lo=g;while(lo>1&&B[idx(x,lo-1,z)]===8)lo--;}   // lago: aterra do fundo da água até o nível da vila
      for(let y=lo;y<=s.y0;y++)B[idx(x,y,z)]=2;                           // enche buracos
      for(let y=s.y0+1;y<=H-1;y++)B[idx(x,y,z)]=0;                         // corta morros e árvores
      B[idx(x,s.y0,z)]=top;if(!B[idx(x,s.y0-1,z)])B[idx(x,s.y0-1,z)]=2;
      hm[x*D+z]=s.y0;}}
  // ---------- 2b) encosta suave ao redor do platô ----------
  // sem isso o platô termina num paredão (os nômades só sobem 1 bloco e só descem 2): fica no máximo 1 bloco de desnível a cada 2 colunas
  function skirt(s){
    const K=40,xs=s.cx-R-K,zs=s.cz-R-K;
    for(let x=Math.max(1,xs);x<=Math.min(W-2,s.cx+R+K);x++)for(let z=Math.max(1,zs);z<=Math.min(D-2,s.cz+R+K);z++){
      const d=Math.hypot(x-s.cx,z-s.cz);if(d<=R||d>R+K)continue;
      const g=gy(x,z);if(B[idx(x,g,z)]===8)continue;                         // não mexe em lagos
      const allow=Math.ceil((d-R)/2),t=Math.max(s.y0-allow,Math.min(s.y0+allow,g));
      if(t===g)continue;
      if(t>g)for(let y=g+1;y<=t;y++)B[idx(x,y,z)]=2;                          // aterra
      for(let y=t+1;y<=H-1;y++)B[idx(x,y,z)]=0;                               // corta o que sobra (morro, árvores)
      B[idx(x,t,z)]=1;if(!B[idx(x,t-1,z)])B[idx(x,t-1,z)]=2;
      hm[x*D+z]=t;}}
  // ---------- casas ----------
  function houses(s){return OFFS.slice(0,R>=30?OFFS.length:5).map((o,n)=>{const dx=-o[0],dz=-o[1],f=Math.abs(dx)>Math.abs(dz)?[Math.sign(dx),0]:[0,Math.sign(dz)];
    return{x:s.cx+o[0],z:s.cz+o[1],fx:f[0],fz:f[1],kind:KINDS[n%KINDS.length]};});}
  // coordenadas locais da casa: i = lado, j = profundidade (j=+3 é a parede da porta, virada para a praça)
  const loc=(h,i,j)=>[h.x+h.fx*j-h.fz*i,h.z+h.fz*j+h.fx*i];
  // Planeja as estradas e os pontos de iluminação sem colocar obstáculos no caminho.
  function roadPlan(h,cx,cz,ctx,spacing=12,writeRoad=false){
    let x=h.x+h.fx*4,z=h.z+h.fz*4;
    for(let n=0;n<90&&Math.hypot(x-cx,z-cz)>5;n++){
      for(const[px,pz]of[[x,z],[x-h.fz,z+h.fx]])if(!ctx.inBox(px,pz)){
        if(writeRoad)set(px,ctx.y0,pz,34);
        ctx.road.add(px+','+pz);
      }
      if(n%spacing===Math.floor(spacing/2)){
        const lx=x+h.fz*2,lz=z-h.fx*2;
        if(inW(lx,lz)&&!ctx.inBox(lx,lz))ctx.lamps.push([lx,lz]);
      }
      if(Math.abs(cx-x)>Math.abs(cz-z))x+=Math.sign(cx-x);else z+=Math.sign(cz-z);
    }
  }
  function lampContext(s,hs,spacing=12,writeRoad=false){
    const ctx={road:new Set(),lamps:[],y0:s.y0,inBox:(x,z)=>hs.some(h=>Math.abs(x-h.x)<=3&&Math.abs(z-h.z)<=3)};
    for(const h of hs){
      roadPlan(h,s.cx,s.cz,ctx,spacing,writeRoad);
      const p=loc(h,-2,4);ctx.lamps.push(p); // um poste ao lado da entrada, fora da faixa da estrada
    }
    // iluminação da praça no perímetro, sem ocupar o centro ou a passagem do poço.
    for(const[dx,dz]of[[6,0],[-6,0],[0,6],[0,-6]])ctx.lamps.push([s.cx+dx,s.cz+dz]);
    return ctx;
  }
  function nearRoad(ctx,x,z){
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)if(ctx.road.has((x+dx)+','+(z+dz)))return true;
    return false;
  }
  function placeLampPost(x,z,y0,ctx){
    if(!inW(x,z)||ctx.road.has(x+','+z)||nearRoad(ctx,x,z)||ctx.inBox(x,z)||!solid(x,y0,z))return false;
    if(B[idx(x,y0+1,z)]!==0||B[idx(x,y0+2,z)]!==0||B[idx(x,y0+3,z)]!==0)return false;
    // Dois blocos de madeira sustentam o lampião acima da altura de colisão dos nômades.
    set(x,y0+1,z,6);set(x,y0+2,z,6);set(x,y0+3,z,15);
    return true;
  }
  function placeLampPosts(ctx,y0,limit=Infinity){
    const seen=new Set();let placed=0;
    for(const[x,z]of ctx.lamps){
      const key=x+','+z;if(seen.has(key))continue;seen.add(key);
      if(placed>=limit)break;
      if(placeLampPost(x,z,y0,ctx))placed++;
    }
    return placed;
  }
  function oldLampCoords(s,hs){
    const coords=new Set(),add=(x,z)=>coords.add(x+','+z);
    for(const h of hs){for(const p of[loc(h,2,-2),loc(h,-2,4),loc(h,2,4)])add(p[0],p[1]);}
    for(const[dx,dz]of[[4,3],[-4,3],[4,-3],[-4,-3]])add(s.cx+dx,s.cz+dz);
    const old={road:new Set(),lamps:[],y0:s.y0,inBox:(x,z)=>hs.some(h=>Math.abs(x-h.x)<=3&&Math.abs(z-h.z)<=3)};
    for(const h of hs)roadPlan(h,s.cx,s.cz,old,7,false);
    for(const p of old.lamps)add(p[0],p[1]);
    return coords;
  }
  function migrateLampLayout(s,hs,saved){
    if(!saved||saved.lampLayoutVersion>=2)return false;
    let removed=0;
    for(const key of oldLampCoords(s,hs)){
      const[x,z]=key.split(',').map(Number),i=idx(x,s.y0+1,z);
      if(B[i]===15){B[i]=0;removed++;}
    }
    const ctx=lampContext(s,hs,12,false);
    placeLampPosts(ctx,s.y0,removed);
    return true;
  }
  function buildHouse(h,y0){
    const k=h.kind;
    for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
      const a=Math.max(Math.abs(i),Math.abs(j)),p=loc(h,i,j);
      if(a<=3)set(p[0],y0,p[1],k.floor);                                       // piso
      if(a===3){for(let y=1;y<=4;y++){let id=k.wall;
          if(Math.abs(i)===3&&Math.abs(j)===3)id=k.corner;else if(k.stripe&&y===2)id=k.stripe;
          if(j===3&&Math.abs(i)<=1&&y<=3)id=0;                                  // porta: 3 de largura por 3 de altura
          else if(k.glass&&y>=2&&y<=3&&((Math.abs(i)===3&&j===0)||(i===0&&j===-3)))id=17;   // janelas
          set(p[0],y0+y,p[1],id);}}}
    for(let l=0;l<4;l++)for(let i=-(4-l);i<=4-l;i++)for(let j=-(4-l);j<=4-l;j++){   // telhado em degraus, com beiral
      const p=loc(h,i,j);set(p[0],y0+5+l,p[1],(k.band&&l%2===1)?k.band:k.roof);}
    const p=loc(h,-2,-2);set(p[0],y0+1,p[1],16);                                  // cama no canto do fundo
  }
  // hortas: cerca com abertura de 3 blocos virada para a praça e abóboras que os nômades colhem e replantam
  function farms(s,ctx,hs){
    const out=[],y0=s.y0,cx=s.cx,cz=s.cz,cand=[];
    const bad=(x,z)=>{const d=Math.hypot(x-cx,z-cz);if(d<7.5||d>R-1)return true;
      if(hs.some(h=>Math.abs(x-h.x)<=5&&Math.abs(z-h.z)<=5))return true;   // casa + beiral + 1 de folga
      if(ctx.road.has(x+','+z))return true;
      return ctx.lamps.some(l=>l[0]===x&&l[1]===z);};
    for(let fx=cx-R+4;fx<=cx+R-4;fx++)for(let fz=cz-R+4;fz<=cz+R-4;fz++){const d=Math.hypot(fx-cx,fz-cz);if(d<9||d>R-3)continue;cand.push([fx,fz,d]);}
    cand.sort((a,b)=>a[2]-b[2]);
    const placed=[];
    for(const[fx,fz]of cand){if(placed.length>=3)break;
      if(placed.some(p=>Math.abs(p[0]-fx)<10&&Math.abs(p[1]-fz)<8))continue;
      let ok=true;for(let dx=-4;dx<=4&&ok;dx++)for(let dz=-3;dz<=3;dz++)if(bad(fx+dx,fz+dz)){ok=false;break;}
      if(!ok)continue;placed.push([fx,fz]);
      const vx=cx-fx,vz=cz-fz,gz=Math.abs(vz)>=Math.abs(vx),sg=gz?Math.sign(vz):Math.sign(vx),cells=[];
      for(let dx=-4;dx<=4;dx++)for(let dz=-3;dz<=3;dz++){
        const edge=Math.abs(dx)===4||Math.abs(dz)===3,x=fx+dx,z=fz+dz;
        if(edge){const gap=gz?(dz===sg*3&&Math.abs(dx)<=1):(dx===sg*4&&Math.abs(dz)<=1);if(!gap)set(x,y0+1,z,60);}
        else{set(x,y0,z,2);if((dx+dz)%2===0){set(x,y0+1,z,40);cells.push([x,y0+1,z]);}}}
      // por onde se entra na horta: ponto fora da abertura e ponto logo dentro (os nômades usam como caminho)
      const via=gz?[[fx+.5,fz+sg*5+.5],[fx+.5,fz+sg*2+.5]]:[[fx+sg*5+.5,fz+.5],[fx+sg*2+.5,fz+.5]];
      out.push({cells,via,c:[fx,fz]});}
    return out;}
  function build(s){
    flatten(s);skirt(s);
    const hs=houses(s),cx=s.cx,cz=s.cz,y0=s.y0,ctx=lampContext(s,hs,12,true);
    for(let dx=-6;dx<=6;dx++)for(let dz=-6;dz<=6;dz++)if(dx*dx+dz*dz<=30)set(cx+dx,y0,cz+dz,34);   // praça de cascalho (raio ~5,5)
    set(cx,y0+1,cz,14);                                                         // fogueira no meio
    for(const[dx,dz]of[[2,2],[-2,2],[2,-2],[-2,-2]])set(cx+dx,y0+1,cz+dz,41);   // fardos de feno para sentar
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){if(i||j)set(cx+i,y0+1,cz+4+j,37);}   // poço: anel de pedra lapidada...
    set(cx, y0, cz+4,8);                                                        // ...com água no meio (contida pelo cascalho)
    hs.forEach(h=>buildHouse(h,y0));
    placeLampPosts(ctx,y0);
    return R>=30?farms(s,ctx,hs):[];}
  // a aldeia ainda existe? (fogueira + camas)
  function exists(s){let n=B[idx(s.cx,s.y0+1,s.cz)]===14?1:0;
    houses(s).forEach(h=>{const p=loc(h,-2,-2);if(get(p[0],s.y0+1,p[1])===16)n++;});return n;}
  // ---------- decide o que fazer ----------
  let site=null,need=true,saved=null,farmCells=[];
  if(!noSave){try{saved=JSON.parse(localStorage.getItem(VKEY));}catch(e){saved=null;}}
  if(saved&&Number.isInteger(saved.cx)&&Number.isInteger(saved.cz)&&Number.isInteger(saved.y0)&&saved.cx>17&&saved.cz>17&&saved.cx<W-17&&saved.cz<D-17&&saved.y0>1&&saved.y0<H-14){
    R=saved.R||17;                                  // aldeias antigas (sem R guardado) tinham raio 17
    site={cx:saved.cx,cz:saved.cz,y0:saved.y0};
    // mundo salvo: só refaz se a vila sumiu há pouco tempo (save que não chegou a gravar); depois disso respeita o que o jogador fez
    need=exists(site)<3&&(Date.now()-(saved.t||0))<600000;
    if(!need&&Array.isArray(saved.farms))farmCells=saved.farms;
  }else{
    R=30;site=findSite(30);                         // primeiro tenta a vila grande...
    if(!site){R=18;site=findSite(18);}              // ...se o terreno for acidentado demais, a versão compacta
  }
  if(!site)return null;
  if(need){
    farmCells=build(site);
    if(!noSave){try{localStorage.setItem(VKEY,JSON.stringify({cx:site.cx,cz:site.cz,y0:site.y0,R:R,t:Date.now(),farms:farmCells,lampLayoutVersion:2}));}catch(e){}}
  }else if(saved&&migrateLampLayout(site,houses(site),saved)){
    // Migra somente lampiões ainda presentes nas coordenadas exatas do layout antigo.
    if(!noSave){try{localStorage.setItem(VKEY,JSON.stringify({...saved,lampLayoutVersion:2}));}catch(e){}}
  }
  // só conta as casas que existem de verdade (mundo salvo com a aldeia antiga tem só as 5 primeiras)
  const alive=houses(site).filter(h=>{const p=loc(h,-2,-2);return get(p[0],site.y0+1,p[1])===16;});
  window.__mbStartupMetrics=window.__mbStartupMetrics||{};
  window.__mbStartupMetrics.villageMs=+(performance.now()-__mbVillageStart).toFixed(1);
  console.info('[MiniBlocos] preparação da aldeia:',window.__mbStartupMetrics.villageMs+' ms');
  return{cx:site.cx+.5,cz:site.cz+.5,y0:site.y0,R,doors:alive.map(h=>({x:h.x+h.fx*5+.5,z:h.z+h.fz*5+.5})),houses:alive.map(h=>({x:h.x+.5,z:h.z+.5,fx:h.fx,fz:h.fz})),farms:farmCells};   // houses: centro e direção da porta de cada casa
})();
