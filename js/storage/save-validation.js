/* MiniBlocos · Validação e gravação verificável do save local */
(function(){
  'use strict';
  function validate(raw,expected){
    try{
      if(typeof raw!=='string'||!expected)return false;
      const o=JSON.parse(raw);
      if(!o||o.v!==1||o.w!==expected.w||o.d!==expected.d||o.h!==expected.h||
        typeof o.b!=='string'||!o.p||typeof o.p!=='object'||!o.s||typeof o.s!=='object')return false;
      const bin=atob(o.b);
      if(!bin.length||bin.length%2!==0)return false;
      const validIds=new Set(expected.validIds);
      let total=0;
      for(let i=0;i<bin.length;i+=2){
        const id=bin.charCodeAt(i),count=bin.charCodeAt(i+1);
        if(count<1||!validIds.has(id))return false;
        total+=count;
        if(total>expected.blockCount)return false;
      }
      return total===expected.blockCount;
    }catch(e){return false;}
  }
  function writeAndVerify(storage,key,raw,expected){
    let previous,previousRead=false,writeAttempted=false;
    try{
      previous=storage.getItem(key);previousRead=true;
      writeAttempted=true;storage.setItem(key,raw);
      const readback=storage.getItem(key);
      if(readback!==raw||!validate(readback,expected))throw new Error('A gravação do mundo não passou na verificação de integridade.');
      return true;
    }catch(error){
      try{if(writeAttempted&&previousRead){if(previous===null||typeof previous==='undefined')storage.removeItem(key);else storage.setItem(key,previous);}}catch(rollbackError){
        console.error('[MiniBlocos] não foi possível restaurar o save anterior:',rollbackError);
      }
      console.error('[MiniBlocos] falha ao gravar/verificar o save:',error);
      return false;
    }
  }
  window.MBSaveValidation={validate:validate,writeAndVerify:writeAndVerify};
})();
