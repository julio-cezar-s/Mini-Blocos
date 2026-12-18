// PARTE 8/9 — Decisão diária dos nômades, perigos, tarefas e ferramentas.
function think(a,dt){
  if(a.flee>.02){if(a.ai){a.ai.st='idle';release(a);}return 1;}   // levou pancada: foge como antes
  tickFarm();fxTick();ranchTick();
  const ai=a.ai||newAI(a);ai.dt=dt;ai.t+=dt;ai.sp=WALK;
  // preso dentro da horta (abóboras replantadas fecharam o caminho até a abertura)? 40 s sem colher nada: reaparece do lado de fora
  const fm=farmAt(a.x,a.z);
  if(fm){ai.farmT=(ai.farmT||0)+dt;
    if(ai.farmT>40){ai.farmT=0;release(a);ai.st='idle';ai.cool=1.5;ai.pp=null;ai.lg=null;ai.pi=undefined;a.x=fm.via[0][0];a.z=fm.via[0][1];a.y=Y0+1.01;a.vy=0;}}
  else ai.farmT=0;
  const ph=phase(),live=typeof playing!=='undefined'&&playing&&hp>0,pd=Math.hypot(P.x-a.x,P.z-a.z);

  // presente para o jogador
  ai.gift=Math.max(0,(ai.gift||0)-dt);
  if(live&&RULES.gift&&pd<3.2&&ai.gift<=0&&(FOOD.cooked>0||FOOD.apples>0)&&ai.gw===undefined)ai.gw=1.6;
  if(ai.gw!==undefined){ai.gw-=dt;a.mv=false;a.th=Math.atan2(P.x-a.x,P.z-a.z);
    if(ai.gw<=0){ai.gw=undefined;ai.gift=150+rnd()*60;
      if(FOOD.cooked>0&&(rnd()<.6||FOOD.apples<=0)){const n=Math.min(FOOD.cooked,1+Math.floor(rnd()*2));FOOD.cooked-=n;cooked+=n;toast('🍖 '+a.nm+' te deu '+n+(n>1?' peixes assados!':' peixe assado!'));}
      else if(FOOD.apples>0){const n=Math.min(FOOD.apples,1+Math.floor(rnd()*2));FOOD.apples-=n;apples+=n;toast('🍎 '+a.nm+' te deu '+n+(n>1?' maçãs!':' maçã!'));}}
    return 1;}

  // conversa: fala com o jogador quando ele chega perto ou fica olhando (sem parar o trabalho; o texto e o limite entre falas vêm do nomads.js)
  if(RULES.talk&&window.NOMAD_TALK&&ai.st!=='panic')window.NOMAD_TALK.check(a,false);

  // ferramenta pronta (o artesão fabricou): entrega quando o jogador chega perto
  if(ai.toolHold!==undefined&&live&&pd<3.2&&ai.gw===undefined){const ti=ai.toolHold;ai.toolHold=undefined;
    if(typeof OWN!=='undefined'&&!OWN[ti]){OWN[ti]=true;TD[ti]=TOOLS[ti].mx||0;TWARN[ti]=false;toast('🔨 '+a.nm+' fabricou e te deu: '+TOOLS[ti].n+'!');try{setTool(tool===0?ti:tool);}catch(_){}}}

  // perigo: corre para a fogueira da praça
  if(ai.st!=='panic'&&RULES.panic&&danger(a)&&dVil(a.x,a.z)>5){release(a);ai.st='panic';ai.safeT=0;ai.pi=undefined;}
  if(ai.st==='panic'){ai.safeT=danger(a)?0:ai.safeT+dt;
    const r=travel(a,CX+Math.sin(a.ai.t)*2.5,CZ+2.5,2.2,RUN);if(ai.safeT>5||(r==='arrived'&&!danger(a)))setIdle(a);return RUN;}

  // noite: dorme em casa
  if(ph==='sleep'){
    if(ai.st!=='home'){release(a);ai.st='home';ai.pi=0;ai.pd=1e9;ai.sk=0;ai.h0=hour();}
    if((hour()-ai.h0+24)%24>3&&Math.hypot(a.x-ai.home.c.x,a.z-ai.home.c.z)>8){const d0=ai.home.path[0];a.x=d0.x;a.z=d0.z;a.y=Y0+1.01;a.vy=0;ai.pi=0;ai.h0=hour();ai.pp=null;ai.lg=null;}   // há 3 horas do jogo tentando chegar em casa (ex.: ficou preso num buraco): aparece na porta
    const r=follow(a,ai.home.path,.8);if(r==='arrived'){a.mv=false;a.gz=false;}else if(r==='stuck'){ai.pi=0;}
    return ai.sp;}
  if(ai.st==='home'){release(a);ai.st='exit';ai.q=0;ai.pi=0;ai.pd=1e9;ai.sk=0;ai.ex=ai.home.path.slice().reverse();}   // amanheceu: sai pela porta e ganha nova cota do dia

  // fim da tarde: leva o que carrega ao baú e se reúne na fogueira
  if(ph==='social'){
    if(carried(a)>0&&chestOK()&&ai.st!=='deposit'){release(a);ai.st='deposit';ai.pi=undefined;ai.wt=0;}
    if(ai.st!=='deposit'){
      if(ai.st!=='social'){release(a);ai.st='social';ai.seat=wander(a,2.8,5);ai.pd=1e9;ai.sk=0;}
      const r=travel(a,ai.seat.x,ai.seat.z,.9,WALK);if(r==='arrived'){a.mv=false;a.gz=false;a.th=Math.atan2(CX-a.x,CZ-a.z);}else if(r==='stuck'){ai.seat=wander(a,3,5);}
      return ai.sp;}}

  // dia: trabalho
  const canEdit=!online();
  switch(ai.st){
    case'idle':{
      ai.cool-=dt;a.mv=false;
      if(pd<5&&live){a.th=Math.atan2(P.x-a.x,P.z-a.z);}
      if(ai.cool>0)break;
      if(carried(a)>=CAP[ai.job]&&CAP[ai.job]>0||(carried(a)>0&&ai.job!=='artesao'&&ai.nojob>2)){if(chestOK()){ai.st='deposit';ai.pi=undefined;ai.wt=0;ai.nojob=0;break;}}
      let tg=null;
      if(ai.job==='lenhador'&&canEdit&&RULES.tree&&ai.q<QUOTA.tree)tg=findTree(a,false);
      else if(ai.job==='minerador'&&canEdit&&RULES.rock&&ai.q<QUOTA.rock)tg=findRock(a);
      else if(ai.job==='pescador'&&RULES.fish)tg=findShore(a);
      else if(ai.job==='coletor')tg=(canEdit&&RULES.pump&&findPumpkin(a))||(RULES.fruit&&findTree(a,true))||null;
      else if(ai.job==='pastor'){if(canEdit&&RULES.ranch&&pastorPick(a))break;}
      else if(ai.job==='construtor'){if(canEdit&&RULES.build&&builderPick(a))break;}
      else if(ai.job==='artesao'&&(RULES.craft||RULES.tools)){
        if(RULES.craft&&FOOD.fish>0){ai.tg={kind:'cook',key:'cook',x:CX,z:CZ,stand:{x:CX,z:CZ+1.6,y:cy}};ai.st='goto';ai.pd=1e9;ai.sk=0;break;}   // peixe primeiro (vira presente)
        const tr=(RULES.tools&&chestOK()&&ai.toolHold===undefined)?pickTool():null;   // ferramenta que o jogador não tem
        if(tr){ai.tg={kind:'tool',key:'tool',rc:tr,x:BENCH.x+.5,z:BENCH.z+.5,stand:{x:BENCH.x+.5+1.3,z:BENCH.z+.5,y:cy}};ai.st='goto';ai.pd=1e9;ai.sk=0;break;}
        const rc=(RULES.craft&&chestOK())?pickCraft():null;
        if(rc){ai.tg={kind:'craft',key:'craft',rc,x:BENCH.x+.5,z:BENCH.z+.5,stand:{x:BENCH.x+.5+1.3,z:BENCH.z+.5,y:cy}};ai.st='goto';ai.pd=1e9;ai.sk=0;break;}}
      if(tg){claims.set(tg.key,a);ai.tg=tg;ai.st='goto';ai.pd=1e9;ai.sk=0;ai.nojob=0;break;}
      ai.nojob=(ai.nojob||0)+1;ai.st='wander';ai.wp=wander(a,4,ai.job==='artesao'?7:16);ai.pd=1e9;ai.sk=0;break;}
    case'exit':{const r=follow(a,ai.ex,1.2);if(r==='arrived'||r==='stuck')setIdle(a);break;}
    case'wander':{const r=travel(a,ai.wp.x,ai.wp.z,1.2,1);if(r!=='moving')setIdle(a);break;}
    case'goto':{const tg=ai.tg;if(!tg||!valid(tg)){setIdle(a);break;}
      const r=travel(a,tg.stand.x,tg.stand.z,.7,WALK);
      if(r==='arrived'||(r==='moving'&&Math.hypot(a.x-tg.stand.x,a.z-tg.stand.z)<.9&&Math.abs(a.y-(tg.stand.y+.01))<1.6)){ai.st='work';ai.wt=0;a.mv=false;}
      else if(r==='stuck'){markBad(tg.key,120);setIdle(a);}
      break;}
    case'work':{const tg=ai.tg;if(!tg||!valid(tg)){setIdle(a);break;}
      a.mv=false;a.gz=false;a.th=Math.atan2(tg.x-a.x,tg.z-a.z);ai.wt+=dt;
      if(tg.kind==='craft'){if(ai.wt%.7<dt)sfx(a,'wood','dig');if(ai.wt>=5){const rc=tg.rc,st=store();
          if(chestOK()&&Object.keys(rc.inp).every(k=>(st[k]||0)>=rc.inp[k]*1)){for(const k in rc.inp)st[k]-=rc.inp[k];st[rc.out[0]]=(st[rc.out[0]]||0)+rc.out[1];sfx(a,'wood','place');}setIdle(a);}break;}
      if(tg.kind==='tool'){if(ai.wt%.6<dt)sfx(a,'wood','dig');if(ai.wt>=6){const rc=tg.rc,st=store();
          if(chestOK()&&!OWN[rc.tool]&&Object.keys(rc.inp).every(k=>(st[k]||0)>=rc.inp[k])){for(const k in rc.inp)st[k]-=rc.inp[k];ai.toolHold=rc.tool;toolCd[rc.tool]=tnow()+400;sfx(a,'wood','place');}setIdle(a);}break;}
      if(tg.kind==='cook'){if(ai.wt%.9<dt)sfx(a,'leaf','dig',.5);if(ai.wt>=4){if(FOOD.fish>0){FOOD.fish--;FOOD.cooked++;}setIdle(a);}break;}
      tick(a,tg);
      if(ai.wt>=DUR[tg.kind]*(tg.kind==='fish'?(.7+rnd()*.6):1)){finish(a,tg);const k=tg.key;release(a);
        if(tg.kind==='fish'&&carried(a)<CAP.pescador&&phase()==='work'){ai.tg=tg;claims.set(k,a);ai.wt=0;}   // continua pescando no mesmo lugar
        else setIdle(a);}
      break;}
    case'deposit':{const r=travel(a,CHEST.x+.5-1.3,CHEST.z+.5,.8,WALK);
      if(r==='arrived'){a.mv=false;a.th=Math.atan2(CHEST.x+.5-a.x,CHEST.z+.5-a.z);ai.wt+=dt;if(ai.wt>1.3){deposit(a);setIdle(a);}}
      else if(r==='stuck'){setIdle(a);}
      break;}
    case'ranch':ranchStep(a,dt);break;
    case'obra':obraStep(a,dt);break;
    default:setIdle(a);}
  return ai.sp;
}
const toolCd={};   // ferramentas fabricadas há pouco (não repete)
function pickTool(){if(typeof TOOL_RECIPES==='undefined'||typeof OWN==='undefined')return null;const st=store();
  for(const r of TOOL_RECIPES){if(OWN[r.tool]||(toolCd[r.tool]||0)>tnow())continue;
    if(Object.keys(r.inp).every(k=>(st[k]||0)>=r.inp[k]))return r;}
  return null;}
function pickCraft(){const st=store();
  for(const n of CRAFTS){const r=RECIPES.find(q=>q.n===n);if(!r)continue;if((st[r.out[0]]||0)>=(r.out[0]===6&&RULES.build&&RULES.bcost?160:40))continue;   // tábuas: junta mais quando há obras para pagar
    if(Object.keys(r.inp).every(k=>(st[k]||0)>=r.inp[k]*2))return r;}   // só fabrica se sobrar o dobro: guarda matéria-prima
  return null;}
