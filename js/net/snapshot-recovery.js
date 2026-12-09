/* MiniBlocos · aplicação transacional de snapshot no novo anfitrião.
   Não inicia eleição nem reivindica liderança. Só aplica após a autoridade ser confirmada pelo heartbeat. */
(function(g){
 'use strict';
 function clone(value){return JSON.parse(JSON.stringify(value));}
 function restoreShared(decoded,meta){
  B.set(decoded.blocks);
  for(let x=0;x<W;x++)for(let z=0;z<D;z++){let y=H-1;while(y>0&&!B[idx(x,y,z)])y--;hm[x*D+z]=y;}
  doors.length=0;meta.doors.forEach(netDoorRec);
  Object.keys(chests).forEach(k=>delete chests[k]);
  for(const k of Object.keys(meta.chests))chests[k]=clone(meta.chests[k]);
  fires.slice().forEach(f=>removeFire(f.x,f.y,f.z));
  for(let i=0;i<B.length;i++){const v=B[i],x=i%W,y=Math.floor(i/(W*D)),z=Math.floor(i/W)%D;if(v===14)addFire(x,y,z);else if(v===15)addLamp(x,y,z);}
  waterResetForRestore();waterFromSave(meta.water);
  dayT=meta.dayT;
  netLast.set(B);netQ.clear();netDr.length=0;
  build();
 }
 function netRestoreRecoverySnapshot(decoded,expected){
  if(!netOn||!netReady||!netHost||!netCurrentUserId||netServerHostId!==netCurrentUserId)
    throw new Error('somente o anfitrião confirmado pelo servidor pode restaurar');
  if(!expected||expected.target_epoch!==netEpoch||expected.session_id!==netSessionId)
    throw new Error('sessão ou época atual divergente');
  if(!MBWorldSnapshot.validateRecovery(decoded,expected))throw new Error('snapshot não aprovado');
  const meta=decoded.metadata;
  if(meta.seed!==SEED||meta.dimensions.width!==W||meta.dimensions.height!==H||meta.dimensions.depth!==D)
    throw new Error('mundo incompatível com esta instância');
  for(let i=0;i<decoded.blocks.length;i++)if(!netOkId(decoded.blocks[i]))throw new Error('snapshot contém bloco desconhecido na posição '+i);
  const backup={blocks:B.slice(),doors:clone(doors),chests:clone(chests),water:waterToSave(),dayT};
  const player={position:clone(P),inventory:clone(inv),hp,food,air,fallMax,meat,apples,cooked,cur};
  netApply=true;
  try{
    restoreShared(decoded,meta);
    Object.assign(P,player.position);
    Object.keys(inv).forEach(k=>delete inv[k]);Object.assign(inv,player.inventory);
    hp=player.hp;food=player.food;air=player.air;fallMax=player.fallMax;meat=player.meat;apples=player.apples;cooked=player.cooked;cur=player.cur;
    return {ok:true,session_id:meta.session_id,snapshot_epoch:meta.epoch,snapshot_revision:meta.revision,target_epoch:expected.target_epoch};
  }catch(error){
    try{
      restoreShared({blocks:backup.blocks},{doors:backup.doors,chests:backup.chests,water:backup.water,dayT:backup.dayT});
      Object.assign(P,player.position);
      Object.keys(inv).forEach(k=>delete inv[k]);Object.assign(inv,player.inventory);
      hp=player.hp;food=player.food;air=player.air;fallMax=player.fallMax;meat=player.meat;apples=player.apples;cooked=player.cooked;cur=player.cur;
    }catch(rollbackError){console.error('[MiniBlocos] rollback da recuperação falhou:',rollbackError);}
    throw error;
  }finally{netApply=false;}
 }
 g.netRestoreRecoverySnapshot=netRestoreRecoverySnapshot;
})(window);
