// PARTE 2/9 — Planejamento A*, suavização de rotas e procura/cache de alvos.
// ---------- planejador de caminhos (A*) ----------
// altura de pé em (x,z) vindo de y (degrau de 1 para cima, até 2 para baixo); null = não dá para ficar ali
function cellY(x,z,y,ok){
  if(wet(x+.5,z+.5)||(!ok&&(inHouse(x+.5,z+.5)||farmAt(x+.5,z+.5))))return null;
  for(const d of[0,1,-1])if(standOK(x,y+d,z))return y+d;   // degrau de 1 para cima ou para baixo (simétrico: nunca planeja uma descida sem volta)
  return null;}
function findPath(a,gx,gz,ok){
  const sx=Math.floor(a.x),sz=Math.floor(a.z),tx=Math.floor(gx),tz=Math.floor(gz),M=14;
  const minx=Math.max(2,Math.min(sx,tx)-M),maxx=Math.min(W-3,Math.max(sx,tx)+M),minz=Math.max(2,Math.min(sz,tz)-M),maxz=Math.min(D-3,Math.max(sz,tz)+M);
  const bw=maxx-minx+1,bh=maxz-minz+1,N=bw*bh;if(N>44000||bw<1||bh<1)return null;   // longe demais
  const G=new Float32Array(N).fill(1e9),Pr=new Int32Array(N).fill(-1),Yv=new Int16Array(N),St=new Uint8Array(N),ci=(x,z)=>(x-minx)+(z-minz)*bw;
  // heap binário [f,idx]
  const hf=[],hi=[];
  const push=(f,i)=>{let k=hf.length;hf.push(f);hi.push(i);while(k>0){const p=(k-1)>>1;if(hf[p]<=f)break;hf[k]=hf[p];hi[k]=hi[p];k=p;}hf[k]=f;hi[k]=i;};
  const pop=()=>{const top=hi[0],lf=hf.pop(),li=hi.pop();const n=hf.length;if(n>0){let k=0;while(true){let c=2*k+1;if(c>=n)break;if(c+1<n&&hf[c+1]<hf[c])c++;if(hf[c]>=lf)break;hf[k]=hf[c];hi[k]=hi[c];k=c;}hf[k]=lf;hi[k]=li;}return top;};
  const hh=(x,z)=>{const dx=Math.abs(x-tx),dz=Math.abs(z-tz);return Math.max(dx,dz)+.41*Math.min(dx,dz);};
  const s0=ci(sx,sz);G[s0]=0;Yv[s0]=Math.floor(a.y);push(hh(sx,sz),s0);
  const DIRS=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  let goal=-1,best=-1,bestH=1e9,exp=0;
  while(hf.length&&exp<7000){
    const cur=pop();if(St[cur]===2)continue;St[cur]=2;exp++;
    const cx=minx+(cur%bw),cz=minz+Math.floor(cur/bw),cy_=Yv[cur];
    const dh=hh(cx,cz);if(dh<bestH){bestH=dh;best=cur;}
    if(cx===tx&&cz===tz){goal=cur;break;}
    for(const[dx,dz]of DIRS){
      const nx=cx+dx,nz=cz+dz;if(nx<minx||nx>maxx||nz<minz||nz>maxz)continue;
      const ni=ci(nx,nz);if(St[ni]===2)continue;
      const ny=cellY(nx,nz,cy_,ok);if(ny===null)continue;
      if(ny>cy_&&get(cx,cy_+3,cz)!==0)continue;   // sem espaço para pular o degrau
      if(dx&&dz){if(cellY(cx+dx,cz,cy_,ok)===null||cellY(cx,cz+dz,cy_,ok)===null)continue;}   // não corta quina
      let cost=(dx&&dz?1.41:1)+(ny!==cy_?.6:0);
      for(const[ax,az]of[[1,0],[-1,0],[0,1],[0,-1]])if(solid(nx+ax,ny,nz+az)||solid(nx+ax,ny+1,nz+az))cost+=2;   // prefere longe de paredes (o corpo mal cabe colado nelas)
      for(const[ax,az]of[[1,1],[1,-1],[-1,1],[-1,-1]])if(solid(nx+ax,ny,nz+az)||solid(nx+ax,ny+1,nz+az))cost+=.6;
      const g=G[cur]+cost;if(g<G[ni]){G[ni]=g;Pr[ni]=cur;Yv[ni]=ny;St[ni]=1;push(g+hh(nx,nz),ni);}}}
  let end=goal;if(end<0)return null;
  const path=[];for(let i=end;i>=0;i=Pr[i])path.push({x:minx+(i%bw)+.5,z:minz+Math.floor(i/bw)+.5,y:Yv[i]});
  path.reverse();return path;}
function segClear(p,q,ok){const dx=q.x-p.x,dz=q.z-p.z,n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.5)),r=SPEC.nomad.r/S+.1,hh=SPEC.nomad.hh/S,y=Math.min(p.y,q.y)+.01;   // folga pequena: o atalho tem que caber também em aberturas de 1 bloco
  for(let k=1;k<n;k++)if(!canStep(p.x+dx*k/n,y,p.z+dz*k/n,r,hh,ok))return false;return true;}
function smooth(path,ok){const out=[];let i=0;while(i<path.length-1){let j=Math.min(path.length-1,i+12);while(j>i+1&&!segClear(path[i],path[j],ok))j--;out.push(path[j]);i=j;}return out;}
// anda até (gx,gz) seguindo uma rota planejada; devolve 'arrived' | 'moving' | 'stuck'
function travel(a,gx,gz,tol,sp){
  const ai=a.ai,dt=ai.dt;let pp=ai.pp;
  const plan=()=>{const ok=okIn(a),path=findPath(a,gx,gz,ok);if(!path)return null;
    const wp=smooth(path,ok).filter(w=>Math.hypot(w.x-a.x,w.z-a.z)>1.2);wp.push({x:gx,z:gz,y:path[path.length-1].y});return wp;};
  if(!pp||Math.hypot(gx-pp.gx,gz-pp.gz)>2){const wp=plan();if(!wp){ai.pp=null;ai.lg=null;return'stuck';}pp=ai.pp={gx,gz,wp,i:0,t:0,rp:0};}
  pp.t+=dt;if(pp.t>80){ai.pp=null;ai.lg=null;return'stuck';}
  const last=pp.i>=pp.wp.length-1,w=pp.wp[pp.i],r=walk(a,w.x,w.z,last?tol:.8,sp,true);
  if(r==='arrived'){if(last){ai.pp=null;return'arrived';}pp.i++;return'moving';}
  if(r==='stuck'){if(pp.rp<2){const wp=plan();if(wp){pp.rp++;pp.wp=wp;pp.i=0;ai.lg=null;return'moving';}}ai.pp=null;ai.lg=null;return'stuck';}
  return'moving';}
function follow(a,path,tol){const ai=a.ai;if(ai.pi===undefined)ai.pi=0;
  const p=path[Math.min(ai.pi,path.length-1)],r=travel(a,p.x,p.z,ai.pi>=path.length-1?tol:1.1,WALK);
  if(r==='arrived'&&ai.pi<path.length-1){ai.pi++;return'moving';}if(r==='arrived'&&ai.pi>=path.length-1)return'arrived';return r;}

// ---------- reservas de alvos ----------
const claims=new Map(),bad=new Map();
const isBad=k=>(bad.get(k)||0)>tnow();
const markBad=(k,s)=>bad.set(k,tnow()+(s||90));
function release(a){const t=a.ai&&a.ai.tg;if(t&&claims.get(t.key)===a)claims.delete(t.key);if(a.ai)a.ai.tg=null;if(a.ai&&a.ai.r)ranchAbort(a);}   // ranchAbort: larga o animal que estava puxando e fecha o portão
const free=(k,a)=>(!claims.has(k)||claims.get(k)===a)&&!isBad(k);
const fruitCd=new Map();

// ---------- procura de alvos ----------
function scanArea(fn){const R=searchR(),x0=Math.max(2,Math.floor(CX-R)),x1=Math.min(W-3,Math.floor(CX+R)),z0=Math.max(2,Math.floor(CZ-R)),z1=Math.min(D-3,Math.floor(CZ+R));
  for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){const dv=dVil(x+.5,z+.5);if(dv<VR||dv>R)continue;fn(x,z);}}
// listas em cache (refeitas a cada 8 s e compartilhadas por todos os nômades): evita varrer o mapa a cada busca
const cache={};
function cached(kind,build){const c=cache[kind];if(c&&tnow()-c.t<8)return c.list;const list=build();cache[kind]={t:tnow(),list};return list;}
function treeAt(x,z){let y=topY(x,z);while(y>0&&B[idx(x,y,z)]===5)y--;if(B[idx(x,y,z)]!==4)return null;
  let by=y;while(by>1&&B[idx(x,by-1,z)]===4)by--;const g=B[idx(x,by-1,z)];if(g!==1&&g!==2)return null;   // árvore natural: tronco em grama/terra
  let lv=0;for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++)for(let dy=0;dy<=3;dy++)if(get(x+dx,y+dy,z+dz)===5)lv++;
  if(lv<4||nearMan(x,by,z,3))return null;return{by,top:y};}
function standNear(bx,by,bz,a,reach){reach=reach||1;let best=null,bd=1e9;   // reach 1: só os 4 lados; reach 2: também diagonais e 2 blocos de distância (copa baixa de árvore)
  for(let dx=-reach;dx<=reach;dx++)for(let dz=-reach;dz<=reach;dz++){if(!dx&&!dz)continue;if(reach===1&&dx&&dz)continue;
    const sx=bx+dx,sz=bz+dz;if(!standOK(sx,by,sz))continue;const d=(sx+.5-a.x)**2+(sz+.5-a.z)**2+6*(dx*dx+dz*dz);if(d<bd){bd=d;best={x:sx+.5,z:sz+.5,y:by};}}
  return best;}
const treeCols=()=>cached('tree',()=>{const L=[];scanArea((x,z)=>{const t=treeAt(x,z);if(t)L.push({x,z,by:t.by,top:t.top});});return L;});
const rockCells=()=>cached('rock',()=>{const L=[];
  scanArea((x,z)=>{const t=topY(x,z);for(let y=t;y>=Math.max(2,t-8);y--){const id=B[idx(x,y,z)],ore=id===10||id===11||id===12||id===46;if(!ore&&!(id===3&&y>=t-3))continue;
    if(y<WL+2)continue;if(B[idx(x+1,y,z)]&&B[idx(x-1,y,z)]&&B[idx(x,y,z+1)]&&B[idx(x,y,z-1)])continue;   // enterrada: ninguém alcança
    if(nextToWater(x,y,z)||nearMan(x,y,z,2))continue;L.push({x,y,z,id,ore});}});return L;});
const shoreCells=()=>cached('shore',()=>{const L=[];
  scanArea((x,z)=>{const ws=topY(x,z);if(B[idx(x,ws,z)]!==8||B[idx(x,ws-1,z)]!==8)return;
    for(const[dx,dz]of[[1,0],[-1,0],[0,1],[0,-1]]){const sx=x+dx,sz=z+dz;if(!inb(sx,sz))continue;const g=topY(sx,sz);if(B[idx(sx,g,sz)]===8||g<ws-1||g>ws+1)continue;if(!standOK(sx,g+1,sz))continue;L.push({sx,sz,g,wx:x,wz:z});}});return L;});
const pumpkinCells=()=>cached('pump',()=>{const L=[];scanArea((x,z)=>{const t=topY(x,z);if(B[idx(x,t,z)]===40&&!nearMan(x,t,z,2))L.push({x,y:t,z});});return L;});
// hortas da vila (renováveis): as abóboras colhidas são replantadas depois de um tempo
const FARM=[],regrow=[];
(VILLAGE.farms||[]).forEach(f=>{if(f&&f.cells)f.cells.forEach(c=>FARM.push({x:c[0],y:c[1],z:c[2],via:f.via,c:f.c}));});
let lastFarm=0;
function tickFarm(){const n=tnow();if(n-lastFarm<2)return;lastFarm=n;if(!regrow.length||online())return;
  for(let i=regrow.length-1;i>=0;i--){const g=regrow[i];if(g.t>n)continue;
    if(animals.some(b=>Math.abs(b.x-g.x-.5)<1.2&&Math.abs(b.z-g.z-.5)<1.2&&Math.abs(b.y-g.y)<3))continue;   // tem alguém em cima: espera
    const fz=farmAt(g.x+.5,g.z+.5);if(fz&&animals.some(b=>b.k==='nomad'&&farmAt(b.x,b.z)===fz))continue;   // tem nômade dentro da horta: não replanta (as abóboras fechariam a saída dele)
    regrow.splice(i,1);if(get(g.x,g.y,g.z)===0&&solid(g.x,g.y-1,g.z)){B[idx(g.x,g.y,g.z)]=40;commit([[g.x,g.y,g.z]]);}}}
function findTree(a,fruit){let best=null,bd=1e9;
  for(const c of treeCols()){const key=(fruit?'a':'t')+c.x+','+c.z;if(!free(key,a))continue;if(fruit&&(fruitCd.get(key)||0)>tnow())continue;
    const d=(c.x-a.x)**2+(c.z-a.z)**2;if(d>=bd||B[idx(c.x,c.by,c.z)]!==4)continue;
    const st=standNear(c.x,c.by,c.z,a,2);if(!st)continue;bd=d;best={kind:fruit?'fruit':'tree',key,bx:c.x,bz:c.z,by:c.by,top:c.top,x:c.x+.5,z:c.z+.5,stand:st};}
  return best;}
function findRock(a){let best=null,bd=1e9;
  for(const c of rockCells()){if(B[idx(c.x,c.y,c.z)]!==c.id)continue;const key='r'+c.x+','+c.y+','+c.z;if(!free(key,a))continue;
    const d=((c.x-a.x)**2+(c.z-a.z)**2+(c.y-a.y)**2)*(c.ore?.3:1);if(d>=bd)continue;
    const st=standNear(c.x,c.y,c.z,a);if(!st)continue;bd=d;best={kind:'rock',key,bx:c.x,by:c.y,bz:c.z,id:c.id,x:c.x+.5,z:c.z+.5,stand:st};}
  return best;}
function findShore(a){let best=null,bd=1e9;
  for(const c of shoreCells()){const key='f'+c.sx+','+c.sz;if(!free(key,a))continue;const d=(c.sx+.5-a.x)**2+(c.sz+.5-a.z)**2;if(d>=bd)continue;
    if(!standOK(c.sx,c.g+1,c.sz))continue;bd=d;best={kind:'fish',key,x:c.wx+.5,z:c.wz+.5,stand:{x:c.sx+.5,z:c.sz+.5,y:c.g+1}};}
  return best;}
function findPumpkin(a){let best=null,bd=1e9;
  for(const f of FARM){if(B[idx(f.x,f.y,f.z)]!==40)continue;const key='p'+f.x+','+f.y+','+f.z;if(!free(key,a))continue;
    const d=(f.x-a.x)**2+(f.z-a.z)**2;if(d>=bd)continue;const st=standNear(f.x,f.y,f.z,a);if(!st)continue;
    bd=d;best={kind:'pumpkin',key,bx:f.x,by:f.y,bz:f.z,x:f.x+.5,z:f.z+.5,stand:st,via:f.via,fc:f.c,farm:true};}
  if(best)return best;   // a horta da vila vem primeiro (renovável)
  for(const c of pumpkinCells()){if(B[idx(c.x,c.y,c.z)]!==40)continue;const key='p'+c.x+','+c.y+','+c.z;if(!free(key,a))continue;
    const d=(c.x-a.x)**2+(c.z-a.z)**2;if(d>=bd)continue;const st=standNear(c.x,c.y,c.z,a);if(!st)continue;bd=d;best={kind:'pumpkin',key,bx:c.x,by:c.y,bz:c.z,x:c.x+.5,z:c.z+.5,stand:st};}
  return best;}
