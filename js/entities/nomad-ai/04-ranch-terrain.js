// PARTE 4/9 — Estado do curral, seleção do local e preparação segura do terreno.
// 🐑 PASTOR: constrói o curral (cerca + portão + cocho), traz animais amarrados numa corda e cuida deles
// Curral de 9x7 blocos (cerca incluída; interior 7x5) com o portão virado para a aldeia. O local é escolhido uma vez (perto da praça,
// em terreno plano e livre, longe das casas) e guardado no navegador. Se a cerca for quebrada, o pastor conserta.
// ============================================================================================
const PW=9,PD=7,RCAP=5,RKINDS=['pig','cow','sheep','goat','chicken'];   // até 5 animais por curral
const PK='miniblocos_curral_'+SEED;
const RANCH={pen:null,init:false,nextSite:0,nextFetch:0,fails:0,bad:[],lampOwner:null};
const gY=(x,z)=>{let y=H-1;while(y>0){const t=B[idx(x,y,z)];if(t&&t!==60&&(t<62||t>67))break;y--;}return y;};   // chão (ignora cerca e portão)
const redraw=(x,y,z)=>{try{buildAt(x,y,z);}catch(e){try{rebuildCells([[x,y,z]]);}catch(_){}}};
function putBlock(x,y,z,id){B[idx(x,y,z)]=id;redraw(x,y,z);}
const inPen=(p,x,z,m)=>{m=m||0;return x>=p.x0+1-m&&x<p.x0+PW-1+m&&z>=p.z0+1-m&&z<p.z0+PD-1+m;};   // dentro do interior do curral
const penAnimals=p=>animals.filter(b=>b.pen===p&&b.k!=='nomad');
const gateBusy=(p,self)=>animals.some(b=>b!==self&&Math.hypot(b.x-p.G.x,b.z-p.G.z)<1.2&&Math.abs(b.y-p.gy)<2.5);

function makePen(x0,z0,side){   // side -1: portão no lado de z menor; 1: no lado de z maior
  const gx=x0+4,gz=side<0?z0:z0+PD-1,din=-side,ring=[],c=(x,z)=>({x:x+.5,z:z+.5});
  for(let x=x0;x<x0+PW;x++)for(let z=z0;z<z0+PD;z++){
    if(x>x0&&x<x0+PW-1&&z>z0&&z<z0+PD-1)continue;   // interior
    if(x===gx&&z===gz)continue;                      // portão
    ring.push({x,z,y:gY(x,z)+1});}
  const fz=gz+din*5;
  return{x0,z0,side,din,gx,gz,gy:gY(gx,gz)+1,ring,fx:gx,fz,fy:gY(gx,fz)+1,troughVersion:2,terrainVersion:0,terrainPlan:null,lampVersion:0,open:false,built:false,nextFeed:0,skip:new Set(),
    O2:c(gx,gz-din*4),O1:c(gx,gz-din*2),G:c(gx,gz),I1:c(gx,gz+din),I2:c(gx,gz+din*3),FS:c(gx,gz+din*4),CT:c(x0+4,z0+3)};}
function savePen(p){if(noSave)return false;try{const raw=JSON.stringify({x0:p.x0,z0:p.z0,side:p.side,troughVersion:p.troughVersion||2,terrainVersion:p.terrainVersion===1?1:0,lampVersion:p.lampVersion===1?1:0});localStorage.setItem(PK,raw);return localStorage.getItem(PK)===raw;}catch(e){return false;}}
function clearPen(){if(noSave)return;try{localStorage.removeItem(PK);}catch(e){}}
function loadPen(){if(noSave)return null;
  try{const s=JSON.parse(localStorage.getItem(PK)||'null');
    if(s&&s.terrainVersion===1&&Number.isInteger(s.x0)&&Number.isInteger(s.z0)&&(s.side===1||s.side===-1)&&inb(s.x0-3,s.z0-6)&&inb(s.x0+PW+3,s.z0+PD+6)){const p=makePen(s.x0,s.z0,s.side);p.troughVersion=Number.isInteger(s.troughVersion)?s.troughVersion:1;p.terrainVersion=1;p.lampVersion=s.lampVersion===1?1:0;return p;}}catch(e){}
  return null;}
// Somente cubos inteiros podem ser usados como piso. Rampas, escadas, lajes,
// folhas, cercas, portas, água e blocos funcionais ficam fora da lista.
const PEN_FULL=new Set([1,2,3,4,6,7,9,10,11,12,17,19,34,35,36,37,38,39,41,42,43,44,45,46,47,48,49,50]);
const PEN_FILL_IDS=[2,1,3,6,4,7,9,34,35,36,37,38,39,41,42,43,44,45,47,48,49,50,10,11,12,46,17,19];
// Planeja a área inteira (curral + margem + saída) sem tocar no mundo.
// A impressão digital precisa confirmar que cada coluna continua natural e intacta.
function planPenTerrain(x0,z0,side,diag){
  const reject=reason=>{if(diag)diag.reasons[reason]=(diag.reasons[reason]||0)+1;return null;};
  const origin=typeof window!=='undefined'&&window.MBWorldOrigin;
  if(noSave)return reject('modo sem salvamento');
  if(!origin||typeof origin.isNatural!=='function')return reject('referência natural inativa');
  if(!chestOK())return reject('baú fora da posição esperada');
  const gx=x0+4,gz=side<0?z0:z0+PD-1,coords=new Map();
  let prevPathY=null;for(let k=0;k<=4;k++){const py=gY(gx,gz+side*k);if(prevPathY!==null&&Math.abs(py-prevPathY)>1)return reject('saída com desnível');prevPathY=py;}
  for(let x=x0-3;x<=x0+PW+2;x++)for(let z=z0-3;z<=z0+PD+2;z++){if(!inb(x,z))return reject('área fora dos limites');if(!origin.isNatural(x,z))return reject('terreno alterado ou sem referência natural');}
  for(let x=x0-1;x<=x0+PW;x++)for(let z=z0-1;z<=z0+PD;z++)coords.set(x+','+z,[x,z]);
  for(let k=2;k<=4;k++){const z=gz+side*k;coords.set(gx+','+z,[gx,z]);}
  const cells=[],heights=[];
  for(const[x,z]of coords.values()){
    if(!inb(x,z))return reject('célula fora dos limites');
    if(!origin.isNatural(x,z))return reject('célula alterada ou sem referência natural');
    if(wet(x+.5,z+.5))return reject('água na área');
    if(inHouse(x+.5,z+.5))return reject('casa na área');
    if(farmAt(x+.5,z+.5))return reject('plantação na área');
    const g=gY(x,z),top=B[idx(x,g,z)];
    if(g<=1||g>=H-5)return reject('altura do terreno fora do limite');
    if(!PEN_FULL.has(top)||top===4)return reject('bloco de piso não permitido');
    if(!solid(x,g,z))return reject('piso sem colisão sólida');
    if(nearMan(x,g+1,z,2))return reject('estrutura ou bloco funcional próximo');
    for(let y=g+1;y<=g+3;y++)if(B[idx(x,y,z)]!==0)return reject('espaço superior obstruído');
    heights.push(g);cells.push({x,z,g,top,delta:0});
  }
  heights.sort((a,b)=>a-b);
  if(!heights.length)return reject('área sem células válidas');
  if(heights[heights.length-1]-heights[0]>6)return reject('desnível acima de 6 blocos');
  const mean=heights.reduce((sum,h)=>sum+h,0)/heights.length;
  const highCount=heights.filter(h=>h>mean).length,lowCount=heights.filter(h=>h<mean).length;
  const target=lowCount>highCount?heights[heights.length-1]:heights[0];
  if(target<2||target>H-5)return reject('nível final fora do limite');
  let fillCount=0,cutCount=0;
  for(const c of cells){c.delta=target-c.g;if(c.delta>0)fillCount+=c.delta;else if(c.delta<0){cutCount-=c.delta;for(let y=target;y<c.g;y++)if(!ALL.includes(B[idx(c.x,y,c.z)]))return reject('bloco do corte não pode ser devolvido');}}
  const st=store(),fillBlocks=[];
  for(const id of PEN_FILL_IDS){const available=Math.max(0,Math.floor(Number(st[id])||0));for(let n=0;n<available&&fillBlocks.length<fillCount;n++)fillBlocks.push(id);if(fillBlocks.length===fillCount)break;}
  if(fillBlocks.length<fillCount)return reject('materiais de aterro insuficientes');
  return{target,cells,fillBlocks,fillCount,cutCount};
}// Aplica o plano como uma transação: ou nivela toda a área, ou restaura blocos e estoque.
function applyPenTerrain(p){
  const plan=p&&p.terrainPlan,origin=typeof window!=='undefined'&&window.MBWorldOrigin;
  if(!plan||!origin||!chestOK())return false;
  for(const c of plan.cells){
    if(!origin.isNatural(c.x,c.z)||gY(c.x,c.z)!==c.g||B[idx(c.x,c.g,c.z)]!==c.top)return false;
    for(let y=c.g+1;y<=c.g+3;y++)if(B[idx(c.x,y,c.z)]!==0)return false;
  }
  let oldPenRaw=null;try{oldPenRaw=localStorage.getItem(PK);}catch(e){return false;}
  const st=store(),stockBefore={...st},blockBefore=[],hmBefore=[],changed=[],seen=new Set();
  const write=(x,y,z,id)=>{const i=idx(x,y,z);if(!seen.has(i)){seen.add(i);blockBefore.push([i,B[i]]);}B[i]=id;changed.push([x,y,z]);};
  try{
    let fi=0;
    for(const c of plan.cells){
      if(c.delta>0){
        for(let y=c.g+1;y<=plan.target;y++){
          const id=plan.fillBlocks[fi++];if(!PEN_FULL.has(id)||(st[id]||0)<1)throw new Error('material de aterro indisponível');
          st[id]--;write(c.x,y,c.z,id);
        }
      }else if(c.delta<0){
        const oldTop=B[idx(c.x,plan.target,c.z)];if(!ALL.includes(oldTop))throw new Error('bloco de corte não pode ser devolvido');
        st[oldTop]=(st[oldTop]||0)+1;
        for(let y=plan.target+1;y<c.g;y++){
          const id=B[idx(c.x,y,c.z)];if(!ALL.includes(id))throw new Error('bloco de corte não pode ser devolvido');
          st[id]=(st[id]||0)+1;write(c.x,y,c.z,0);
        }
        write(c.x,plan.target,c.z,c.top);write(c.x,c.g,c.z,0);
      }
      hmBefore.push([c.x,c.z,hm[c.x*D+c.z]]);
    }
    commit(changed);
    for(const c of plan.cells){
      if(gY(c.x,c.z)!==plan.target||!PEN_FULL.has(B[idx(c.x,plan.target,c.z)])||!solid(c.x,plan.target,c.z))throw new Error('nivelamento não ficou uniforme');
      for(let y=plan.target+1;y<=plan.target+3;y++)if(B[idx(c.x,y,c.z)]!==0)throw new Error('espaço superior obstruído');
    }
    const troughVersion=p.troughVersion,fresh=makePen(p.x0,p.z0,p.side);
    if(typeof saveWorldEmergency!=='function'||saveWorldEmergency()!==true)throw new Error('não foi possível confirmar o salvamento do terreno nivelado');
    Object.assign(p,fresh);p.troughVersion=troughVersion;p.terrainVersion=1;p.terrainPlan=null;
    if(savePen(p)!==true){try{if(oldPenRaw===null)localStorage.removeItem(PK);else localStorage.setItem(PK,oldPenRaw);}catch(_){}return false;}
    return true;
  }catch(e){
    for(const[i,v]of blockBefore)B[i]=v;
    for(const k in st)delete st[k];Object.assign(st,stockBefore);
    try{commit(changed);}catch(_){}
    for(const[x,z,v]of hmBefore)hm[x*D+z]=v;
    try{if(oldPenRaw===null)localStorage.removeItem(PK);else localStorage.setItem(PK,oldPenRaw);}catch(_){}
    return false;
  }
}
function siteOK(x0,z0,diag){
  const reject=reason=>{if(diag)diag.reasons[reason]=(diag.reasons[reason]||0)+1;return 0;};
  if(!inb(x0-3,z0-6)||!inb(x0+PW+3,z0+PD+6))return reject('limite do mapa');
  for(const b of RANCH.bad)if(Math.abs(b.x0-x0)<PW&&Math.abs(b.z0-z0)<PD)return reject('local previamente reprovado');
  const cx=x0+PW/2,cz=z0+PD/2;
  if(Math.hypot(cx-CX,cz-CZ)<9)return reject('perto demais da praça');
  for(const h of HOMES){if(Math.abs(h.c.x-cx)<PW/2+6&&Math.abs(h.c.z-cz)<PD/2+6)return reject('perto de uma casa');for(const q of h.path)if(Math.abs(q.x-cx)<PW/2+3&&Math.abs(q.z-cz)<PD/2+3)return reject('bloqueia caminho de uma casa');}
  const side=CZ<cz?-1:1,plan=planPenTerrain(x0,z0,side,diag);
  return plan?{side,plan}:0;
}
function findSite(diag){
  if(diag){diag.reasons={};diag.tested=0;}
  for(let rr=10;rr<=VR+18;rr+=2)for(let k=0;k<28;k++){
    const ang=(k+rr*.31)*TAU2/28,cx=Math.floor(CX+Math.sin(ang)*rr),cz=Math.floor(CZ+Math.cos(ang)*rr),x0=cx-4,z0=cz-3;
    if(diag)diag.tested++;
    const s=siteOK(x0,z0,diag);
    if(s){const p=makePen(x0,z0,s.side);p.terrainPlan=s.plan;return p;}}
  return null;
}
function ranchDiagToast(diag){
  const origin=typeof window!=='undefined'&&window.MBWorldOrigin,originOK=!!origin&&typeof origin.isNatural==='function';
  const stock=store(),available=PEN_FILL_IDS.reduce((n,id)=>n+Math.max(0,Math.floor(Number(stock[id])||0)),0);
  const reasons=Object.entries(diag.reasons).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([name,count])=>name+' ('+count+')').join('; ')||'nenhuma condição registrada';
  const msg='🐑 Curral: '+diag.tested+' locais avaliados. Origem: '+(originOK?'ativa':'inativa')+'; baú '+(chestOK()?'OK':'não reconhecido')+' em '+CHEST.x+','+CHEST.y+','+CHEST.z+'; blocos de aterro: '+available+'. Motivos: '+reasons;
  RANCH.lastDiag={tested:diag.tested,reasons:{...diag.reasons},originOK,chestOK:chestOK(),chestPosition:{...CHEST},availableFillBlocks:available};
  if(typeof toast==='function')toast(msg,8000);
}
// Migração única dos currais antigos: remove somente a abóbora que o próprio pastor instalava como cocho.
// O ponto de alimentação continua existindo, mas fica no chão, sem bloco que sirva de degrau aos animais.