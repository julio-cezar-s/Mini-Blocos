/* MiniBlocos · teste isolado de upload fictício (somente sala RDNCA)
   Não lê, serializa nem envia dados do mundo. O único arquivo enviado tem 1.024 bytes fixos. */
(function(){
  'use strict';
  const TEST_SESSION='62255c0e-9fcd-4d17-b335-d6070c67efe9';
  const enabled=new URLSearchParams(location.search).get('snapshotTest')==='1';
  if(!enabled)return;

  const box=document.createElement('div');
  box.id='mbSnapshotTest';
  box.style.cssText='position:fixed;z-index:10001;left:10px;right:10px;bottom:calc(12px + env(safe-area-inset-bottom));padding:10px;background:#101b2b;border:1px solid #d6a84b;border-radius:10px;color:#fff;font:13px system-ui;box-shadow:0 4px 18px #0009;display:none';
  const title=document.createElement('div');
  title.textContent='TESTE ISOLADO — SNAPSHOT FICTÍCIO (1 KB)';
  title.style.cssText='font-weight:700;margin-bottom:6px';
  const status=document.createElement('div');
  status.textContent='Aguardando conexão autenticada com a sala RDNCA…';
  status.style.cssText='font-size:12px;opacity:.85;margin-bottom:8px;overflow-wrap:anywhere';
  const button=document.createElement('button');
  button.type='button';
  button.textContent='ENVIAR E LIMPAR TESTE FICTÍCIO';
  button.style.cssText='width:100%;padding:11px;border:0;border-radius:7px;background:#278a50;color:#fff;font-weight:700;font-size:13px';
  box.append(title,status,button);
  (document.body||document.documentElement).appendChild(box);

  let busy=false;
  const pendingKey='mb_snapshot_test_reservation';
  const setStatus=s=>{status.textContent=s;};
  const getPending=()=>{try{return sessionStorage.getItem(pendingKey)||'';}catch(e){return '';}};
  const setPending=id=>{try{if(id)sessionStorage.setItem(pendingKey,id);else sessionStorage.removeItem(pendingKey);}catch(e){}};
  const validRoom=()=>typeof netSessionId!=='undefined'&&netSessionId===TEST_SESSION&&
    typeof netCode!=='undefined'&&netCode==='RDNCA'&&typeof netCl!=='undefined'&&!!netCl&&netOn===true&&netReady===true;

  async function cleanup(id){
    const result=await netCl.functions.invoke('cleanup-test-world-snapshot',{
      body:{reservation_id:id}
    });
    if(result.error||!result.data||result.data.ok!==true)throw result.error||new Error('limpeza não confirmada');
    setPending('');
  }

  async function run(){
    if(busy)return;
    if(!validRoom()){setStatus('Bloqueado: conecte-se à sala de teste RDNCA com a conta que a criou.');return;}
    busy=true;button.disabled=true;button.style.opacity='.6';
    let reservationId=getPending(),confirmed=false;
    try{
      if(reservationId){
        setStatus('Tentando limpar o teste anterior…');
        await cleanup(reservationId);
        setStatus('Teste anterior removido e cota liberada.');
        return;
      }

      const auth=await netCl.auth.getSession();
      if(auth.error||!auth.data.session)throw auth.error||new Error('sessão autenticada indisponível');
      const headers={Authorization:'Bearer '+auth.data.session.access_token};

      setStatus('Reservando espaço de teste limitado a 1 KB…');
      const reserved=await netCl.functions.invoke('reserve-test-world-snapshot',{
        body:{session_id:TEST_SESSION,epoch:1,revision:0},headers
      });
      if(reserved.error||!reserved.data||reserved.data.ok!==true)throw reserved.error||new Error('reserva não confirmada');
      const data=reserved.data;
      reservationId=data.reservation_id;
      if(!reservationId||!data.storage_path||!data.upload_token||data.reserved_bytes!==1024)
        throw new Error('resposta de reserva inválida');
      setPending(reservationId);

      setStatus('Enviando somente 1.024 bytes fictícios…');
      const bytes=new Uint8Array(1024);bytes.fill(77);
      const blob=new Blob([bytes],{type:'application/octet-stream'});
      if(blob.size!==1024)throw new Error('tamanho do arquivo de teste inválido');
      const uploaded=await netCl.storage.from('world-snapshots').uploadToSignedUrl(
        data.storage_path,data.upload_token,blob,{contentType:'application/octet-stream',upsert:false}
      );
      if(uploaded.error)throw uploaded.error;

      setStatus('Validando tamanho e SHA-256 no servidor…');
      const confirmation=await netCl.functions.invoke('confirm-world-snapshot',{
        body:{reservation_id:reservationId},headers
      });
      if(confirmation.error||!confirmation.data||confirmation.data.ok!==true)
        throw confirmation.error||new Error('confirmação do snapshot não concluída');
      confirmed=true;

      setStatus('Snapshot fictício confirmado. Removendo arquivo e liberando a cota…');
      await cleanup(reservationId);
      reservationId='';
      setStatus('SUCESSO: upload fictício de 1 KB confirmado, arquivo removido e cota liberada. Nenhum dado do mundo foi enviado.');
    }catch(error){
      const message=String(error&&error.message||error||'erro desconhecido');
      if(reservationId){
        setStatus('Falha na etapa de teste. Tentando remover o arquivo e liberar a cota…');
        try{
          await cleanup(reservationId);
          setStatus((confirmed?'Snapshot confirmado; ':'')+'teste limpo com sucesso, mas a etapa anterior falhou: '+message);
        }catch(cleanError){
          setPending(reservationId);
          setStatus('ATENÇÃO: a limpeza não foi confirmada. Toque novamente para tentar limpar. Reserva: '+reservationId+'. Erro: '+String(cleanError&&cleanError.message||cleanError));
        }
      }else setStatus('Teste não iniciado: '+message);
    }finally{
      busy=false;button.disabled=false;button.style.opacity='1';
      button.textContent=getPending()?'TENTAR LIMPAR TESTE PENDENTE':'ENVIAR E LIMPAR TESTE FICTÍCIO';
    }
  }
  button.addEventListener('click',run);
  const refresh=()=>{
    if(validRoom()){
      box.style.display='block';
      if(!busy)setStatus(getPending()?'Existe um teste pendente de limpeza. Toque no botão para tentar limpar.':'Conectado à sessão de teste. Nenhum upload foi iniciado.');
    }
  };
  const timer=setInterval(refresh,500);
  addEventListener('pagehide',()=>clearInterval(timer),{once:true});
})();