/* MiniBlocos · Detecção e aplicação segura de atualizações. */
(function(){
  'use strict';
  var meta=document.querySelector('meta[name="miniblocos-build-id"]');
  var currentBuildId=meta&&meta.content;
  var formatMeta=document.querySelector('meta[name="miniblocos-save-format"]');
  var currentSaveFormat=formatMeta?Number(formatMeta.content):NaN;
  if(!/^[a-f0-9]{8}$/.test(currentBuildId||'')||!Number.isInteger(currentSaveFormat)||currentSaveFormat<1)return;

  function compatibility(remote,localFormat){
    if(!remote||!Number.isInteger(remote.saveFormatVersion)||remote.saveFormatVersion<1)return 'invalid';
    return remote.saveFormatVersion===localFormat?'compatible':'incompatible';
  }
  window.__miniblocosUpdateCompatibility=compatibility;

  function verifyPublishedBuild(remote){
    var url=new URL('index.html',document.baseURI);
    return fetch(url.href,{cache:'no-store',headers:{Accept:'text/html'}})
      .then(function(response){if(!response.ok)throw new Error('HTTP '+response.status);return response.text();})
      .then(function(html){
        var buildMatch=html.match(/<meta\s+name=["']miniblocos-build-id["']\s+content=["']([a-f0-9]{8})["']/i);
        var formatMatch=html.match(/<meta\s+name=["']miniblocos-save-format["']\s+content=["'](\d+)["']/i);
        var cssMatch=html.match(/<link\b[^>]*href=["'](game\.[a-f0-9]{8}\.css)["']/i);
        var jsMatch=html.match(/\bu:["'](game\.[a-f0-9]{8}\.js)["']/i);
        if(!buildMatch||!formatMatch||!cssMatch||!jsMatch||
          buildMatch[1]!==remote.buildId||Number(formatMatch[1])!==remote.saveFormatVersion)return false;
        return Promise.all([cssMatch[1],jsMatch[1]].map(function(asset){
          var assetUrl=new URL(asset,document.baseURI);
          return fetch(assetUrl.href,{method:'HEAD',cache:'no-store'})
            .then(function(response){return response.ok;});
        })).then(function(results){return results.every(Boolean);});
      })
      .catch(function(error){console.warn('[MiniBlocos] publicação ainda não está consistente:',error);return false;});
  }

  var dismissedBuild='',notice=null,checking=false;
  function closeNotice(){
    if(notice&&notice.parentNode)notice.parentNode.removeChild(notice);
    notice=null;
  }
  function applyUpdate(button,message,isCompatible,manifest){
    if(!isCompatible)return;
    button.disabled=true;
    button.textContent='Verificando…';
    message.textContent='Conferindo conexão e salvando seu mundo com segurança…';
    try{
      if(window.__worldBuildDone!==true){
        throw new Error('Aguarde o carregamento completo e a restauração do seu mundo antes de atualizar.');
      }
      if(typeof window.__mbGetUpdateBlockReason!=='function'){
        throw new Error('Não foi possível confirmar se o modo online está desligado. Feche a sala e tente novamente.');
      }
      var blockReason=window.__mbGetUpdateBlockReason();
      if(blockReason){
        throw new Error(blockReason==='recovery'?'A atualização está bloqueada durante a recuperação do mundo. Aguarde a recuperação terminar.':'Saia da sala online antes de atualizar o jogo.');
      }
      if(typeof window.saveWorldEmergency!=='function'||typeof window.MBSaveValidation!=='object'||
        typeof window.MBSaveValidation.validate!=='function'||typeof window.saveValidationOptions!=='function'){
        throw new Error('Os recursos de verificação do salvamento ainda não estão disponíveis. Continue jogando e tente novamente.');
      }
      if(window.saveWorldEmergency()!==true){
        throw new Error('Não foi possível confirmar o salvamento do mundo. A atualização foi cancelada.');
      }
      var raw=localStorage.getItem('miniblocos_v1');
      if(!raw||!window.MBSaveValidation.validate(raw,window.saveValidationOptions())){
        throw new Error('A leitura final do mundo salvo não passou na verificação. A atualização foi cancelada.');
      }
      message.textContent='Mundo salvo e verificado. Atualizando…';
      button.textContent='Atualizando…';
      location.reload();
    }catch(error){
      console.warn('[MiniBlocos] atualização segura bloqueada:',error);
      message.textContent=error&&error.message?error.message:'Não foi possível validar o salvamento. A atualização foi cancelada.';
      button.disabled=false;
      button.textContent='Tentar novamente';
    }
  }
  window.__mbApplySafeUpdate=applyUpdate;
  function showNotice(manifest,isCompatible){
    if(dismissedBuild===manifest.buildId||notice)return;
    var style=document.getElementById('mb-update-style');
    if(!style){
      style=document.createElement('style');
      style.id='mb-update-style';
      style.textContent='#mb-update-notice{position:fixed;z-index:10020;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);max-width:520px;margin:auto;padding:14px 15px;background:#142b22;color:#fff;border:1px solid #55b879;border-radius:12px;box-shadow:0 8px 28px #0009;font:14px/1.45 system-ui,sans-serif;display:flex;align-items:center;gap:12px}#mb-update-notice .mb-update-copy{flex:1;min-width:0}#mb-update-notice strong{display:block;color:#9ee6b7;font-size:15px;margin-bottom:2px}#mb-update-notice button{flex:none;border:0;border-radius:8px;padding:9px 12px;background:#ffffff1c;color:#fff;font:600 13px system-ui,sans-serif}#mb-update-notice .mb-update-later{background:transparent;border:1px solid #ffffff66;color:#fff}';
      document.head.appendChild(style);
    }
    notice=document.createElement('div');
    notice.id='mb-update-notice';
    notice.setAttribute('role','status');
    notice.setAttribute('aria-live','polite');
    var copy=document.createElement('div');
    copy.className='mb-update-copy';
    var title=document.createElement('strong');
    title.textContent=isCompatible?'Atualização disponível':'Atualização bloqueada';
    var message=document.createElement('span');
    message.textContent=isCompatible?'Uma nova versão do MiniBlocos está publicada. A compatibilidade do formato do mundo foi confirmada; a atualização ainda depende da verificação do salvamento.':'Esta versão usa um formato de mundo diferente. A atualização foi bloqueada para proteger seu progresso salvo.';
    copy.appendChild(title);
    copy.appendChild(message);
    var button=document.createElement('button');
    button.type='button';
    button.textContent=isCompatible?'ATUALIZAR AGORA':'Entendi';
    button.addEventListener('click',function(){
      if(isCompatible){applyUpdate(button,message,true,manifest);return;}
      dismissedBuild=manifest.buildId;
      closeNotice();
    });
    notice.appendChild(copy);
    notice.appendChild(button);
    if(isCompatible){
      var later=document.createElement('button');
      later.type='button';
      later.className='mb-update-later';
      later.textContent='Atualizar depois';
      later.addEventListener('click',function(){
        dismissedBuild=manifest.buildId;
        closeNotice();
      });
      notice.appendChild(later);
    }
    document.body.appendChild(notice);
  }
  function check(){
    if(checking||document.visibilityState==='hidden')return;
    checking=true;
    var url=new URL('version.json',document.baseURI);
    fetch(url.href,{cache:'no-store',headers:{Accept:'application/json'}})
      .then(function(response){if(!response.ok)throw new Error('HTTP '+response.status);return response.json();})
      .then(function(remote){
        if(!remote||typeof remote.gameVersion!=='string'||!/^[a-f0-9]{8}$/.test(remote.buildId||'')||
          !Number.isInteger(remote.saveFormatVersion)||remote.saveFormatVersion<1)return;
        if(remote.buildId===currentBuildId)return;
        return verifyPublishedBuild(remote).then(function(verified){
          if(!verified)return;
          var state=compatibility(remote,currentSaveFormat);
          if(state!=='invalid')showNotice(remote,state==='compatible');
        });
      })
      .catch(function(error){console.warn('[MiniBlocos] não foi possível verificar atualizações:',error);})
      .finally(function(){checking=false;});
  }
  window.__miniblocosUpdateCheck=check;
  check();
  setInterval(check,30000);
  document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')check();});
})();
// Build de validação em produção: alteração sem efeito no comportamento do jogo.
