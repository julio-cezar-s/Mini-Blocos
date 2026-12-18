/* MiniBlocos · Referência do terreno natural para obras seguras dos nômades.
   Captura as colunas antes de carregar o save e restringe a região após a aldeia.
   Uma coluna só pode ser alterada pelo pastor se continuar idêntica à referência natural. */
(function(){
  'use strict';
  let full=null,state=null,disabled=false;
  const hashColumn=(x,z)=>{
    let a=2166136261,b=2246822519;
    for(let y=0;y<H;y++){
      const v=B[idx(x,y,z)];
      a^=v;a=Math.imul(a,16777619);
      b^=(v+ y*17);b=Math.imul(b,3266489917);
    }
    return[a>>>0,b>>>0];
  };
  const count=W*D;
  full=new Uint32Array(count);
  for(let x=0;x<W;x++)for(let z=0;z<D;z++){const h=hashColumn(x,z),p=(x*D+z)*2;full[p]=h[0];full[p+1]=h[1];}
  function restrict(cx,cz,radius){
    if(disabled||state)return !!state;
    if(!full||![cx,cz,radius].every(Number.isFinite)||radius<1)return false;
    const x0=Math.max(0,Math.floor(cx-radius)),z0=Math.max(0,Math.floor(cz-radius));
    const x1=Math.min(W-1,Math.ceil(cx+radius)),z1=Math.min(D-1,Math.ceil(cz+radius));
    const w=x1-x0+1,h=z1-z0+1,hashes=new Uint32Array(w*h*2);
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){const p=((x-x0)*h+(z-z0))*2,q=(x*D+z)*2;hashes[p]=full[q];hashes[p+1]=full[q+1];}
    state={x0,z0,w,h,hashes};
    full=null;
    return true;
  }
  function restore(data){
    full=null;state=null;disabled=true;
    try{
      if(!data||data.v!==1||![data.x0,data.z0,data.w,data.h].every(Number.isInteger)||
        data.x0<0||data.z0<0||data.w<1||data.h<1||data.x0+data.w>W||data.z0+data.h>D||
        typeof data.b!=='string')return false;
      const bin=atob(data.b);
      if(bin.length!==data.w*data.h*8)return false;
      const hashes=new Uint32Array(data.w*data.h*2);
      for(let i=0;i<hashes.length;i++){
        const p=i*4;
        hashes[i]=(bin.charCodeAt(p)|(bin.charCodeAt(p+1)<<8)|(bin.charCodeAt(p+2)<<16)|(bin.charCodeAt(p+3)<<24))>>>0;
      }
      state={x0:data.x0,z0:data.z0,w:data.w,h:data.h,hashes};disabled=false;return true;
    }catch(e){state=null;return false;}
  }
  function isNatural(x,z){
    if(disabled||!state||!Number.isInteger(x)||!Number.isInteger(z))return false;
    const lx=x-state.x0,lz=z-state.z0;
    if(lx<0||lz<0||lx>=state.w||lz>=state.h)return false;
    const h=hashColumn(x,z),p=(lx*state.h+lz)*2;
    return h[0]===state.hashes[p]&&h[1]===state.hashes[p+1];
  }
  function serialize(){
    if(disabled||!state)return null;
    const bytes=new Uint8Array(state.hashes.length*4);
    for(let i=0;i<state.hashes.length;i++){
      const v=state.hashes[i],p=i*4;
      bytes[p]=v&255;bytes[p+1]=(v>>>8)&255;bytes[p+2]=(v>>>16)&255;bytes[p+3]=(v>>>24)&255;
    }
    let bin='';for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+8192));
    return{v:1,x0:state.x0,z0:state.z0,w:state.w,h:state.h,b:btoa(bin)};
  }
  function disable(){full=null;state=null;disabled=true;}
  window.MBWorldOrigin={restrict,restore,isNatural,serialize,disable};
})();
