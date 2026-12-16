/* MiniBlocos · Inicialização: roda por último, depois que todos os módulos foram carregados */
const __mbMainStart=performance.now();
window.__mbStartupMetrics=window.__mbStartupMetrics||{};
// fundo do mundo: garante que y=0 seja sólido (cura buracos de saves antigos em que dava para cavar até o vazio)
for(let x=0;x<W;x++)for(let z=0;z<D;z++)if(!solid(x,0,z))B[idx(x,0,z)]=3;
window.__mbStartupMetrics.floorRepairMs=+(performance.now()-__mbMainStart).toFixed(1);
// A montagem do mundo é progressiva; o carregador só libera o jogo quando terminar.
window.__worldBuildDone=false;
if(window.__ldr)window.__ldr.busy();
const __mbBuildStart=performance.now();
build((done,total)=>{
  if(window.__ldr)window.__ldr.set(.92+(done/total)*.07,'Montando mundo '+done+'/'+total+'…');
},()=>{
  // hotbar e ferramenta iniciais
  pick(0);
  setTool(0);
  // restaura o estado salvo somente depois de todas as malhas-base existirem
  window.__mbStartupMetrics.chunkBuildMs=+(performance.now()-__mbBuildStart).toFixed(1);
  const __mbRestoreStart=performance.now();
  if(SV&&SV.s){try{restoreState(SV.s);toast('\ud83d\udcbe Mundo carregado');}
    catch(e){console.error('[MiniBlocos] falha ao restaurar o estado salvo:',e);toast('\u26a0\ufe0f Parte do progresso salvo n\u00e3o p\u00f4de ser restaurada');}}
  if(loadWarn)toast(loadWarn);
  window.__mbStartupMetrics.restoreMs=+(performance.now()-__mbRestoreStart).toFixed(1);
  window.__mbStartupMetrics.startupTotalMs=+(performance.now()-__mbMainStart).toFixed(1);
  console.info('[MiniBlocos] diagnóstico de inicialização:',JSON.stringify(window.__mbStartupMetrics));
  window.__mbStartupMetrics.totalMeasuredMs=+(
    (window.__mbStartupMetrics.terrainMs||0)+
    (window.__mbStartupMetrics.villageMs||0)+
    (window.__mbStartupMetrics.startupTotalMs||0)
  ).toFixed(1);
  if(new URLSearchParams(location.search).get('debugPerf')==='1'){
    const panel=document.createElement('section');
    panel.id='mb-perf-report';
    panel.style.cssText='position:fixed;z-index:10050;top:8px;left:8px;right:8px;max-height:42vh;overflow:auto;padding:12px;border:1px solid #65d36e;border-radius:10px;background:#07130fee;color:#fff;font:12px/1.5 monospace;white-space:pre-wrap;overflow-wrap:anywhere;pointer-events:auto';
    const labels={terrainMs:'Geração do terreno',villageMs:'Preparação da aldeia',floorRepairMs:'Correção do fundo',chunkBuildMs:'Montagem dos chunks',restoreMs:'Restauração do save',startupTotalMs:'Inicialização após scripts',totalMeasuredMs:'Total aproximado medido'};
    const cm=window.__mbChunkMetrics||{};
    const detail=['Filtro de fogueiras/lampiões: '+Number(cm.fireFilterMs||0).toFixed(1)+' ms','Varredura de células e faces: '+Number(cm.cellScanMs||0).toFixed(1)+' ms','Criação das geometrias: '+Number(cm.meshCreateMs||0).toFixed(1)+' ms','Busca/criação de fogueiras e lampiões: '+Number(cm.entityScanMs||0).toFixed(1)+' ms','Células examinadas: '+(cm.cellsExamined??'não medido'),'Células ocupadas: '+(cm.occupiedCells??'não medido'),'Faces verificadas: '+(cm.facesChecked??'não medido'),'Faces visíveis: '+(cm.facesVisible??'não medido'),'Chamadas de oclusão ambiente: '+(cm.aoCalls??'não medido'),'Células especiais: '+(cm.specialCells??'não medido'),'Tempo ativo nos frames: '+Number(cm.stepWorkMs||0).toFixed(1)+' ms','Espera entre frames: '+Number(cm.frameWaitMs||0).toFixed(1)+' ms','Quantidade de frames: '+(cm.frames??'não medido'),'Maior etapa por frame: '+Number(cm.maxStepMs||0).toFixed(1)+' ms','Chunks processados: '+(cm.chunks??'não medido'),'Vértices gerados: '+(cm.vertices??'não medido')];
    panel.textContent='DIAGNÓSTICO DE DESEMPENHO\n'+Object.keys(labels).map(k=>labels[k]+': '+(window.__mbStartupMetrics[k]??'não medido')+' ms').join('\n')+'\n\nDETALHAMENTO DOS CHUNKS\n'+detail.join('\n')+'\n\nEnvie uma captura desta tela.';
    document.body.appendChild(panel);
  }
  window.__worldBuildDone=true;
  requestAnimationFrame(loop);
});
