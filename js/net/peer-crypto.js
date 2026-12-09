(function(root){
  'use strict';
  const encoder=new TextEncoder();
  function canonicalize(value,depth){
    depth=depth||0;
    if(depth>32)throw new TypeError('payload criptográfico profundo demais');
    if(value===null||typeof value==='string'||typeof value==='boolean')return JSON.stringify(value);
    if(typeof value==='number'){if(!Number.isFinite(value))throw new TypeError('número não finito');return JSON.stringify(value);}
    if(Array.isArray(value))return '['+value.map(v=>canonicalize(v,depth+1)).join(',')+']';
    if(typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null)throw new TypeError('payload não é JSON simples');
    const keys=Object.keys(value).sort();
    return '{'+keys.map(k=>JSON.stringify(k)+':'+canonicalize(value[k],depth+1)).join(',')+'}';
  }
  function toBase64Url(bytes){
    let binary='';
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode.apply(null,bytes.subarray(i,i+8192));
    return btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  }
  function fromBase64Url(value){
    if(typeof value!=='string'||!/^[A-Za-z0-9_-]+$/.test(value))throw new TypeError('base64url inválido');
    const raw=value.replace(/-/g,'+').replace(/_/g,'/');
    const binary=atob(raw+'='.repeat((4-raw.length%4)%4));
    return Uint8Array.from(binary,c=>c.charCodeAt(0));
  }
  function subtle(){if(!root.crypto||!root.crypto.subtle)throw new Error('WebCrypto indisponível');return root.crypto.subtle;}
  async function createKeyPair(){
    const pair=await subtle().generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    return {privateKey:pair.privateKey,publicKey:await subtle().exportKey('jwk',pair.publicKey)};
  }
  async function sign(privateKey,payload){
    const bytes=encoder.encode(canonicalize(payload));
    if(bytes.length>5*1024*1024)throw new RangeError('payload criptográfico excede o limite');
    return toBase64Url(new Uint8Array(await subtle().sign({name:'ECDSA',hash:'SHA-256'},privateKey,bytes)));
  }
  async function verify(publicJwk,payload,signature){
    try{
      if(!publicJwk||publicJwk.kty!=='EC'||publicJwk.crv!=='P-256'||typeof publicJwk.x!=='string'||typeof publicJwk.y!=='string')return false;
      const sig=fromBase64Url(signature);if(sig.length!==64)return false;
      const bytes=encoder.encode(canonicalize(payload));if(bytes.length>5*1024*1024)return false;
      const key=await subtle().importKey('jwk',publicJwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
      return await subtle().verify({name:'ECDSA',hash:'SHA-256'},key,sig,bytes);
    }catch(_){return false;}
  }
  async function digest(payload){
    const bytes=encoder.encode(canonicalize(payload));
    if(bytes.length>5*1024*1024)throw new RangeError('payload criptográfico excede o limite');
    return toBase64Url(new Uint8Array(await subtle().digest('SHA-256',bytes)));
  }
  function randomId(){
    const bytes=new Uint8Array(16);root.crypto.getRandomValues(bytes);
    return toBase64Url(bytes);
  }
  root.MBPeerCrypto=Object.freeze({canonicalize,createKeyPair,sign,verify,digest,randomId});
})(globalThis);
