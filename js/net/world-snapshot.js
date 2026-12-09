/* MiniBlocos · Formato binário versionado para snapshots do mundo compartilhado.
   Cabeçalho MBWS + versão + tamanhos; blocos em RLE; metadados em UTF-8 JSON.
   Inventário, atributos e posição individual nunca entram neste pacote. */
var MBWorldSnapshot = (function(){
  'use strict';
  const VERSION=1,HEADER=16,MAX_BYTES=20*1024*1024,MAX_BLOCKS=10_000_000,MAX_META=10*1024*1024;
  const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
  function fail(message){throw new Error('snapshot inválido: '+message);}
  function validateMetadata(m,blockLength){
    if(!m||typeof m!=='object'||Array.isArray(m)||m.format_version!==VERSION)fail('versão dos metadados');
    const allowed=['format_version','session_id','epoch','revision','seed','dayT','dimensions','doors','chests','water'];
    if(Object.keys(m).some(key=>!allowed.includes(key)))fail('campo individual ou desconhecido');
    if(typeof m.session_id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(m.session_id))fail('identidade da sessão');
    if(!Number.isSafeInteger(m.epoch)||m.epoch<1||!Number.isSafeInteger(m.revision)||m.revision<0)fail('versão do mundo');
    if(!Number.isInteger(m.seed)||m.seed<1||m.seed>900)fail('seed');
    if(typeof m.dayT!=='number'||!Number.isFinite(m.dayT)||m.dayT<0||m.dayT>1)fail('dia/noite');
    const d=m.dimensions;
    if(!d||!Number.isInteger(d.width)||!Number.isInteger(d.height)||!Number.isInteger(d.depth)||
       d.width<1||d.height<1||d.depth<1||d.width*d.height*d.depth!==blockLength)fail('dimensões');
    if(!Array.isArray(m.doors)||m.doors.length>1000)fail('portas');
    for(const door of m.doors){
      if(!door||!Array.isArray(door.cells)||door.cells.length!==6||(door.s!==1&&door.s!==-1))fail('porta');
      for(const c of door.cells)if(!Array.isArray(c)||c.length!==3||!c.every(Number.isInteger)||
        c[0]<0||c[0]>=d.width||c[1]<0||c[1]>=d.height||c[2]<0||c[2]>=d.depth)fail('célula de porta');
    }
    if(!m.chests||typeof m.chests!=='object'||Array.isArray(m.chests))fail('baús');
    const chestKeys=Object.keys(m.chests);if(chestKeys.length>2000)fail('quantidade de baús');
    for(const key of chestKeys){
      const match=/^(\d+),(\d+),(\d+)$/.exec(key),chest=m.chests[key];
      if(!match||+match[1]>=d.width||+match[2]>=d.height||+match[3]>=d.depth||
         !chest||typeof chest!=='object'||Array.isArray(chest))fail('baú');
      const items=Object.keys(chest);if(items.length>64)fail('itens do baú');
      for(const item of items)if(!/^\d+$/.test(item)||!Number.isSafeInteger(chest[item])||chest[item]<0||chest[item]>99999)fail('quantidade de item');
    }
    if(!Array.isArray(m.water)||m.water.length>400000||m.water.length%2!==0)fail('água');
    for(let i=0;i<m.water.length;i+=2)if(!Number.isInteger(m.water[i])||m.water[i]<0||m.water[i]>=blockLength||
      !Number.isInteger(m.water[i+1])||m.water[i+1]<1||m.water[i+1]>8)fail('célula de água');
    return true;
  }
  function validateRecovery(decoded,expected){
    if(!decoded||!(decoded.blocks instanceof Uint8Array)||!decoded.metadata)fail('pacote de recuperação');
    if(!expected||typeof expected!=='object')fail('contexto de recuperação');
    const m=decoded.metadata;
    validateMetadata(m,decoded.blocks.length);
    if(typeof expected.session_id!=='string'||m.session_id!==expected.session_id)fail('sessão de recuperação');
    if(!Number.isSafeInteger(expected.target_epoch)||expected.target_epoch<2||m.epoch>=expected.target_epoch)fail('época de origem não anterior à nova época');
    if(!Number.isInteger(expected.seed)||m.seed!==expected.seed)fail('seed incompatível');
    const d=expected.dimensions;
    if(!d||m.dimensions.width!==d.width||m.dimensions.height!==d.height||m.dimensions.depth!==d.depth)fail('dimensões incompatíveis');
    if(expected.snapshot_epoch!==undefined&&m.epoch!==expected.snapshot_epoch)fail('época divergente do manifesto');
    if(expected.snapshot_revision!==undefined&&m.revision!==expected.snapshot_revision)fail('revisão divergente do manifesto');
    return true;
  }
  function encode(input){
    if(!input||!(input.blocks instanceof Uint8Array))fail('blocos');
    const blocks=input.blocks;
    if(!blocks.length||blocks.length>MAX_BLOCKS)fail('tamanho do mundo');
    validateMetadata(input.metadata,blocks.length);
    // Pré-aloca no máximo 2 bytes por bloco; evita milhões de números boxed em arrays JS.
    const rleBuffer=new Uint8Array(blocks.length*2);let rleLength=0;
    for(let i=0;i<blocks.length;){
      const value=blocks[i];let count=1;
      while(i+count<blocks.length&&blocks[i+count]===value&&count<255)count++;
      rleBuffer[rleLength++]=value;rleBuffer[rleLength++]=count;i+=count;
    }
    const rle=rleBuffer.subarray(0,rleLength),meta=encoder.encode(JSON.stringify(input.metadata));
    const total=HEADER+rle.length+meta.length;
    if(meta.length>MAX_META||total>MAX_BYTES)fail('snapshot excede limite de 20 MiB');
    const out=new Uint8Array(total),view=new DataView(out.buffer);
    out.set([77,66,87,83],0);view.setUint16(4,VERSION,true);view.setUint16(6,0,true);
    view.setUint32(8,blocks.length,true);view.setUint32(12,meta.length,true);
    out.set(rle,HEADER);out.set(meta,HEADER+rle.length);
    return out;
  }
  function decode(input){
    const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
    if(bytes.length<HEADER||bytes.length>MAX_BYTES)fail('tamanho do arquivo');
    if(bytes[0]!==77||bytes[1]!==66||bytes[2]!==87||bytes[3]!==83)fail('assinatura');
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(view.getUint16(4,true)!==VERSION||view.getUint16(6,true)!==0)fail('versão/cabeçalho');
    const blockLength=view.getUint32(8,true),metaLength=view.getUint32(12,true);
    if(!blockLength||blockLength>MAX_BLOCKS||!metaLength||metaLength>MAX_META||HEADER+metaLength>=bytes.length)fail('comprimentos');
    const rleEnd=bytes.length-metaLength,rleLength=rleEnd-HEADER;
    if(rleLength<2||rleLength%2)fail('dados RLE truncados');
    let meta;
    try{meta=JSON.parse(decoder.decode(bytes.subarray(rleEnd)));}catch(e){fail('metadados corrompidos');}
    validateMetadata(meta,blockLength);
    const blocks=new Uint8Array(blockLength);let offset=0;
    for(let i=HEADER;i<rleEnd;i+=2){
      const value=bytes[i],count=bytes[i+1];
      if(count===0||offset+count>blockLength)fail('execução RLE inválida');
      blocks.fill(value,offset,offset+count);offset+=count;
    }
    if(offset!==blockLength)fail('mundo incompleto');
    return {blocks,metadata:meta};
  }
  return Object.freeze({encode,decode,validateMetadata,validateRecovery,version:VERSION,maxBytes:MAX_BYTES});
})();
