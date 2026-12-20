import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

import {source} from './helpers/nomad-ai-source.mjs';

test('a busca do curral ultrapassa a encosta gerada e respeita o limite planejado',()=>{
  const start=source.indexOf('function findSite(diag){');
  const end=source.indexOf('\nfunction ranchDiagToast',start);
  assert.ok(start>=0&&end>start,'a função de busca deve existir');
  const code=source.slice(start,end);
  let maxDistance=0,calls=0;
  const context={
    VILLAGE:{R:30},CX:160,CZ:160,TAU2:Math.PI*2,
    siteOK:(x0,z0,diag)=>{
      calls++;
      maxDistance=Math.max(maxDistance,Math.hypot(x0+4+0.5-160,z0+3+0.5-160));
      return 0;
    }
  };
  vm.createContext(context);
  vm.runInContext(code+';globalThis.findSite=findSite;',context);
  const diag={};
  assert.equal(context.findSite(diag),null);
  assert.equal(diag.tested,1204,'a busca cobre todos os 43 anéis previstos');
  assert.equal(calls,1204);
  assert.ok(maxDistance>70,'a busca alcança além da encosta de 70 blocos');
  assert.ok(maxDistance<=94,'a busca não ultrapassa o raio máximo planejado');
});

test('a referência natural cobre a busca máxima e a margem de validação',()=>{
  const file=new URL('../js/world/terrain-origin-village.js',import.meta.url);
  const code=fs.readFileSync(file,'utf8');
  let restricted=null;
  const context={
    VILLAGE:{R:30,cx:160,cz:160},
    window:{MBWorldOrigin:{restrict:(...args)=>{restricted=args;return true;}}}
  };
  vm.runInNewContext(code,context);
  assert.deepEqual(restricted,[160,160,108]);
});

test('aldeia compacta também recebe referência suficiente para a busca',()=>{
  const file=new URL('../js/world/terrain-origin-village.js',import.meta.url);
  const code=fs.readFileSync(file,'utf8');
  let restricted=null;
  const context={
    VILLAGE:{R:18,cx:160,cz:160},
    window:{MBWorldOrigin:{restrict:(...args)=>{restricted=args;return true;}}}
  };
  vm.runInNewContext(code,context);
  assert.deepEqual(restricted,[160,160,96]);
});
