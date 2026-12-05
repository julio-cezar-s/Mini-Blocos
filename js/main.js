/* MiniBlocos · Inicialização: roda por último, depois que todos os módulos foram carregados */
// fundo do mundo: garante que y=0 seja sólido (cura buracos de saves antigos em que dava para cavar até o vazio)
for(let x=0;x<W;x++)for(let z=0;z<D;z++)if(!solid(x,0,z))B[idx(x,0,z)]=3;
// A montagem do mundo é progressiva; o carregador só libera o jogo quando terminar.
window.__worldBuildDone=false;
if(window.__ldr)window.__ldr.busy();
build((done,total)=>{
  if(window.__ldr)window.__ldr.set(.92+(done/total)*.07,'Montando mundo '+done+'/'+total+'…');
},()=>{
  // hotbar e ferramenta iniciais
  pick(0);
  setTool(0);
  // restaura o estado salvo somente depois de todas as malhas-base existirem
  if(SV&&SV.s){try{restoreState(SV.s);toast('\ud83d\udcbe Mundo carregado');}
    catch(e){console.error('[MiniBlocos] falha ao restaurar o estado salvo:',e);toast('\u26a0\ufe0f Parte do progresso salvo n\u00e3o p\u00f4de ser restaurada');}}
  if(loadWarn)toast(loadWarn);
  window.__worldBuildDone=true;
  requestAnimationFrame(loop);
});
