/* MiniBlocos · Compressão do save fora da thread principal */
self.onmessage=function(e){
  const d=e.data;if(!d||!d.buffer)return;
  try{
    const source=new Uint8Array(d.buffer),out=new Uint8Array(source.length*2);let n=0,i=0;
    while(i<source.length){const v=source[i];let count=1;while(i+count<source.length&&source[i+count]===v&&count<255)count++;
      out[n++]=v;out[n++]=count;i+=count;
    }
    const bytes=out.subarray(0,n);let binary='';
    for(let k=0;k<bytes.length;k+=8192)binary+=String.fromCharCode.apply(null,bytes.subarray(k,k+8192));
    self.postMessage({id:d.id,b:btoa(binary)});
  }catch(err){self.postMessage({id:d.id,error:String(err)});}
};