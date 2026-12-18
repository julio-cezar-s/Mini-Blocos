/* MiniBlocos · Salvar o mundo (automático e botões) */
// A compressão RLE roda em Worker; o formato v1 continua compatível com saves antigos.
function saveMeta(){return {v:1,w:W,d:D,h:H,seed:SEED,p:{x:P.x,y:P.y,z:P.z,yaw:P.yaw,pitch:P.pitch},
  s:{hp,food,air,meat,apples,cooked,dayT,inv,names,cur,tool,bFull,arrows,chests,bedPos,doors,cooks:cooksToSave(),fuelLeft,furns:furnsToSave(),pin:pin,wd:waterToSave(),tw:twToSave(),origin:(typeof window!=='undefined'&&window.MBWorldOrigin)?window.MBWorldOrigin.serialize():null}};}
function encodeWorldSync(source){const rle=[];const n=source.length;let i=0;while(i<n){const v=source[i];let c=1;while(i+c<n&&source[i+c]===v&&c<255)c++;rle.push(v,c);i+=c;}
  const u=Uint8Array.from(rle);let str='';for(let k=0;k<u.length;k+=8192)str+=String.fromCharCode.apply(null,u.subarray(k,k+8192));return btoa(str);}
function saveValidationOptions(){const ids=[0,...Object.keys(T).map(Number)];for(let id=26;id<=33;id++)ids.push(id);return {w:W,d:D,h:H,blockCount:B.length,validIds:ids};}
function saveWorldSync(msg){if(noSave)return false;try{const o=saveMeta();o.b=encodeWorldSync(B);const raw=JSON.stringify(o);
    const ok=window.MBSaveValidation&&window.MBSaveValidation.writeAndVerify(localStorage,SAVE_KEY,raw,saveValidationOptions());
    if(!ok)throw new Error('A gravação não foi confirmada pela leitura de retorno.');
    if(msg)toast('💾 Mundo salvo e verificado');return true;}
  catch(e){if(msg)toast('Não foi possível confirmar o salvamento');console.error('[MiniBlocos] falha no salvamento:',e);return false;}}
let saveWorker=null,saveBusy=false,saveQueued=false,saveQueuedMsg=false,saveSeq=0,saveMetaPending=null,saveMsgPending=false;
function stopSaveWorker(){saveSeq++;if(saveWorker){saveWorker.terminate();saveWorker=null;}saveBusy=false;saveMetaPending=null;}
function startWorkerSave(msg){if(noSave)return;
  try{
    if(!saveWorker){saveWorker=new Worker('js/storage/save-worker.js');
      saveWorker.onmessage=e=>{const d=e.data;if(!saveBusy||!d||d.id!==saveSeq)return;
        if(d.error){const show=saveMsgPending||saveQueuedMsg;stopSaveWorker();saveQueued=false;saveQueuedMsg=false;saveWorldSync(show);return;}
        try{const o=JSON.parse(saveMetaPending);o.b=d.b;const ok=window.MBSaveValidation&&window.MBSaveValidation.writeAndVerify(localStorage,SAVE_KEY,JSON.stringify(o),saveValidationOptions());
          if(!ok)throw new Error('A gravação do Worker não passou na verificação.');
          if(saveMsgPending)toast('💾 Mundo salvo e verificado');}
        catch(err){if(saveMsgPending)toast('Não foi possível confirmar o salvamento');console.error('[MiniBlocos] falha ao gravar save:',err);saveWorldSync(false);}
        saveBusy=false;saveMetaPending=null;const again=saveQueued,show=saveQueuedMsg;saveQueued=false;saveQueuedMsg=false;if(again)startWorkerSave(show);
      };
      saveWorker.onerror=()=>{const show=saveMsgPending||saveQueuedMsg;stopSaveWorker();saveQueued=false;saveQueuedMsg=false;saveWorldSync(show);};
    }
    saveBusy=true;saveMsgPending=!!msg;saveMetaPending=JSON.stringify(saveMeta());
    const snapshot=B.slice(),id=++saveSeq;saveWorker.postMessage({id,buffer:snapshot.buffer},[snapshot.buffer]);
  }catch(e){stopSaveWorker();saveQueued=false;saveQueuedMsg=false;saveWorldSync(msg);}
}
function saveWorld(msg){if(noSave)return;if(saveBusy){saveQueued=true;saveQueuedMsg=saveQueuedMsg||!!msg;return;}startWorkerSave(msg);}
function saveWorldEmergency(){if(noSave)return false;stopSaveWorker();saveQueued=false;saveQueuedMsg=false;return saveWorldSync(false);}
setInterval(()=>saveWorld(false),15000);
addEventListener('pagehide',saveWorldEmergency);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveWorldEmergency();});
document.getElementById('savenow').onclick=()=>saveWorld(true);
let nwAsk=0;const nwEl=document.getElementById('newworld');
nwEl.onclick=()=>{if(!nwAsk){nwAsk=1;nwEl.textContent='⚠️ Apagar tudo? Toque de novo';setTimeout(()=>{nwAsk=0;nwEl.textContent='🗑 Novo mundo';},3500);}
  else{noSave=true;stopSaveWorker();try{localStorage.removeItem(SAVE_KEY);}catch(e){}location.reload();}};
// restauração tolerante: cada campo é validado; o que estiver inválido mantém o valor padrão
const _num=(v,d,lo,hi)=>(typeof v==='number'&&isFinite(v))?Math.min(hi,Math.max(lo,v)):d;
const _int=(v,d,lo,hi)=>Math.floor(_num(v,d,lo,hi));
const _has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function restoreState(s){
  if(!s||typeof s!=='object')return;
  hp=_int(s.hp,hp,1,20);food=_int(s.food,food,0,20);air=_num(s.air,air,0,10);
  meat=_int(s.meat,meat,0,99999);apples=_int(s.apples,apples,0,99999);cooked=_int(s.cooked,cooked,0,99999);
  dayT=_num(s.dayT,dayT,0,.999999);arrows=_int(s.arrows,arrows,0,99999);
  if(s.inv&&typeof s.inv==='object')for(const k in s.inv)if(_has(inv,k))inv[k]=_int(s.inv[k],inv[k],0,99999);
  if(Array.isArray(s.names))for(let i=0;i<names.length;i++)if(ALL.includes(s.names[i]))names[i]=s.names[i];
  bFull=!!s.bFull;ICONS[4]=bFull?BF:BE;
  if(s.chests&&typeof s.chests==='object')for(const k in s.chests){const c=s.chests[k];if(!/^\d+,\d+,\d+$/.test(k)||!c||typeof c!=='object')continue;
    const o={};for(const q in c){const v=_int(c[q],0,0,99999);if(v>0&&_has(inv,q))o[q]=v;}chests[k]=o;}
  if(Array.isArray(s.bedPos)&&s.bedPos.length>=2&&s.bedPos.slice(0,2).every(v=>typeof v==='number'&&isFinite(v)))bedPos=[s.bedPos[0],s.bedPos[1]];
  if(Array.isArray(s.doors))for(const d of s.doors)if(d&&Array.isArray(d.cells)&&d.cells.length>0&&d.cells.every(c=>Array.isArray(c)&&c.length===3&&c.every(Number.isInteger)
    &&c[0]>=0&&c[0]<W&&c[1]>=0&&c[1]<H&&c[2]>=0&&c[2]<D&&(B[idx(c[0],c[1],c[2])]===20||B[idx(c[0],c[1],c[2])]===21)))doors.push({cells:d.cells.map(c=>[c[0],c[1],c[2]]),s:d.s===-1?-1:1});
  doors.forEach(d=>rebuildCells(d.cells));   // as malhas foram montadas antes de as portas serem restauradas
  cooksFromSave(s.cooks);fuelLeft=_num(s.fuelLeft,0,0,8);furnsFromSave(s.furns);restorePin(s.pin);waterFromSave(s.wd);
  twFromSave(s.tw);
  pick(_int(s.cur,0,0,names.length-1));setTool(_int(s.tool,0,0,TOOLS.length-1));fallMax=P.y;hudKey='';}
