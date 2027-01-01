/* Ações da lista de laudos: barra dos selecionados (gerar e compartilhar vários, excluir), duplicar e excluir laudo.
   Carregado depois do código do index.html, de onde vêm caso, indice, selecao e DB. A lista, a busca e a abertura do laudo
   continuam no index.html, porque são usadas quando o app abre. */
$('#selBar').addEventListener('click',e=>{const b=e.target.closest('[data-sel]');if(!b||!selecao)return;const a=b.dataset.sel;
  if(a==='sair')return sairSelecao();
  if(a==='excluir'){const ids=ordemLaudos().filter(x=>selecao.has(x.id));if(!ids.length)return;
    const lista=ids.slice(0,15).map(x=>'• '+rotuloLaudo(x)).join('\n')+(ids.length>15?`\n… e mais ${ids.length-15}`:'');
    if(!confirm(`Excluir definitivamente ${ids.length===1?'este laudo':`estes ${ids.length} laudos`} deste aparelho?\n\n${lista}\n\nEsta ação não pode ser desfeita. Se quiser guardar uma cópia, faça antes um Backup.`))return;
    excluirLaudos(ids.map(x=>x.id)).then(sairSelecao).catch(er=>alert('Erro ao excluir: '+er.message));return}
  if(a==='todos'){const vis=laudosVisiveis();if(vis.length&&vis.every(x=>selecao.has(x.id)))vis.forEach(x=>selecao.delete(x.id));else vis.forEach(x=>selecao.add(x.id));return renderLista()}
  const tipo=a.startsWith('pdf')?'pdf':'docx',acao=a.endsWith('Comp')?'compartilhar':a.endsWith('Drive')?'drive':'salvar';
  gerarVarios(tipo,acao).catch(er=>{setStatus('');alert(`Erro ao gerar ${tipo==='pdf'?'os PDFs':'os arquivos Word'}: `+er.message)})});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&selecao&&!$('dialog[open]'))sairSelecao()});

/* Gera Word ou PDF de vários laudos de uma vez, sem abrir um por um */
async function gerarVarios(tipo,acao){
  const ids=ordemLaudos().map(x=>x.id).filter(id=>selecao&&selecao.has(id));
  if(!ids.length){alert('Selecione ao menos um laudo.');return}
  if(caso&&!caso._vazio&&indice.some(x=>x.id===caso.id))await gravarCaso(); // grava antes a edição em andamento (laudo em branco não entra na lista)
  const atual=caso,docs=[],bloq=[],alheios=[],pend=[],usados=new Set();
  setStatus(`Preparando ${ids.length} laudo(s)…`);
  try{
    for(const id of ids){
      const c=atual&&id===atual.id?atual:await DB.get('caso:'+id);if(!c)continue;
      caso=c; // as funções que montam o texto usam o laudo "atual"; volta ao laudo aberto logo em seguida
      try{
        let nome=nomeArquivo(tipo);const base=nome.replace(/\.[^.]+$/,'');let k=2;while(usados.has(nome.toLowerCase()))nome=`${base} (${k++}).${tipo}`;
        const rot=rotuloLaudo(c);
        if(deOutroPerito(c)){alheios.push(`${rot} (${c.perito})`);continue}
        if((c.materiais||[]).some(devInvalida)){bloq.push(rot);continue}
        const d=montarLaudo(c),sf=tipo==='pdf'?avisoSemFonte(d):[],np=d.warnings.length+sf.length;if(np)pend.push(`${rot}: ${np} pendência(s)${sf.length?'. '+sf[0]:''}`);
        usados.add(nome.toLowerCase());docs.push({d,nome,id:c.id});
      }finally{caso=atual}
    }
  }finally{caso=atual}
  const TIPO=tipo==='pdf'?'PDF':'Word';
  const deOutros=alheios.length?`NÃO serão gerados (laudo de outro perito, só o autor gera):\n• ${alheios.join('\n• ')}\n\n`:'';
  if(!docs.length){setStatus('');alert(deOutros?deOutros+(bloq.length?`Massa de devolução maior que a inicial em:\n• ${bloq.join('\n• ')}`:''):bloq.length?`Nenhum laudo pôde ser gerado: a massa de devolução está maior que a inicial em:\n\n• ${bloq.join('\n• ')}`:'Nenhum laudo encontrado.');return}
  let msg=deOutros;
  if(bloq.length)msg+=`NÃO serão gerados (massa de devolução maior que a inicial — corrija antes):\n• ${bloq.join('\n• ')}\n\n`;
  if(pend.length)msg+=`Laudos com pendências:\n• ${pend.join('\n• ')}\n\n`;
  if(msg&&!confirm(msg+`Gerar ${docs.length} arquivo(s) ${TIPO} mesmo assim?`)){setStatus('');return}
  const files=[];
  const eds=contarEdicoes(docs.map(x=>x.id));
  for(const [k,x] of docs.entries()){setStatus(`Gerando ${TIPO} ${k+1} de ${docs.length}…`);
    const blob=tipo==='pdf'?await montarPdf(x.d):await docxBlob(x.d);files.push(new File([blob],x.nome,{type:blob.type}))}
  if(acao==='drive'){ // só para o Drive da instituição: vai para a fila de envio, nada é salvo em pasta do aparelho
    for(const f of files)await Nuvem.documento(f,f.name);
    await marcarGerado(docs.map(x=>x.id),eds);sairSelecao();
    setStatus(`${files.length} arquivo(s) ${TIPO} na fila para o Drive da instituição (pasta documentos).`);
    const nv=window.Nuvem?.estado||{};
    alert(`${files.length} arquivo(s) ${TIPO} na fila para o Drive da instituição (Laudos › documentos › seu e-mail).\n\n`+(!navigator.onLine?'Sem internet: sobem sozinhos quando a conexão voltar.'
      :nv.precisaLogin?'Para enviar, toque em "Entrar no Google" no topo da tela.'
      :'O envio começa agora. Se a conexão cair, o app mostra o erro na barra de status e tenta de novo sozinho a cada 2 minutos.'));return}
  if(await entregarVarios(files,acao)){await marcarGerado(docs.map(x=>x.id),eds);files.forEach(f=>copiaNoDrive(f,f.name));sairSelecao()}
}
async function entregarVarios(files,acao){
  const n=files.length,nomes=files.map(f=>f.name);
  const aoPdf=()=>gerarVarios('pdf','compartilhar').catch(e=>alert('Erro ao gerar os PDFs: '+e.message));
  if(acao==='compartilhar'&&IOS&&n>1&&navigator.canShare&&navigator.canShare({files}))return escolhaIOS(files); // iPhone: separados ou um .zip
  if(acao==='compartilhar'){
    if(navigator.canShare&&navigator.canShare({files})){
      try{await navigator.share(IOS?{files}:{files,title:n===1?nomes[0]:`${n} laudos`});setStatus(n===1?'Laudo compartilhado.':`${n} laudos compartilhados.`);return true}
      catch(e){if(e.name==='AbortError'){setStatus('Compartilhamento cancelado.');return false}
        if(e.name==='NotAllowedError')return botaoCompartilhar(files);}}
    const r=await salvarArquivos(files);if(r==='escolhida'||r==='downloads')avisoSemCompartilhar(nomes,aoPdf,r);return!!r}
  return!!await salvarArquivos(files)}
/* iPhone, vários laudos: alguns apps de e-mail (ex.: Gmail) aproveitam só o 1º arquivo do compartilhamento.
   O perito escolhe: arquivos separados ou tudo num único .zip (um anexo só). O toque no botão libera o compartilhamento.
   Devolve (Promise) true só depois de compartilhar; false se cancelou ou fechou a janela. */
function zipDeArquivos(files){return Promise.all(files.map(async f=>({name:f.name,data:new Uint8Array(await f.arrayBuffer())}))).then(fs=>zip(fs,'application/zip'))}
function escolhaIOS(files){
  let d=$('#dlgIOS');if(!d){d=document.createElement('dialog');d.id='dlgIOS';document.body.appendChild(d)}
  const n=files.length,hoje=new Date().toISOString().slice(0,10);
  d.innerHTML=`<div class="dlg-h"><h3>Compartilhar ${n} laudos</h3><button class="ghost" data-close>✕</button></div><div class="dlg-b"><p style="margin-top:0">Alguns apps de e-mail do iPhone (como o Gmail) anexam só o primeiro arquivo quando recebem vários. Para garantir que todos cheguem, envie num único arquivo <b>.zip</b>.</p></div>
    <div class="dlg-f"><button id="iosSep">Arquivos separados</button><button class="pri" id="iosZip">📦 Um arquivo .zip</button></div>`;
  return new Promise(res=>{
  let ocupado=false; // compartilhamento em andamento: quem responde é ele, não o fechamento da janela
  const fim=(msg,ok=false)=>{res(ok);d.close();setStatus(msg)};
  const falhou=e=>e.name==='AbortError'?'Compartilhamento cancelado.':'Não foi possível compartilhar. Tente de novo.';
  d.onclose=()=>{if(!ocupado){res(false);setStatus('Compartilhamento cancelado.')}};d.showModal();
  d.querySelector('#iosSep').onclick=async()=>{ocupado=true;try{await navigator.share({files});fim(`${n} laudos compartilhados.`,true)}catch(e){fim(falhou(e))}};
  d.querySelector('#iosZip').onclick=async()=>{ocupado=true;const f=new File([await zipDeArquivos(files)],`laudos-${hoje}.zip`,{type:'application/zip'});
    try{await navigator.share({files:[f]});fim(`${n} laudos compartilhados em "${f.name}".`,true)}catch(e){if(e.name==='NotAllowedError'){d.close();res(botaoCompartilhar(f))}else fim(falhou(e))}}})}
async function baixarVarios(files){for(const [i,f] of files.entries()){if(i)await new Promise(r=>setTimeout(r,400));baixar(f,f.name)}}
/* A cópia do laudo serve de modelo: fica com os materiais (tipo, descrição, exames e resultados), a autoridade e a delegacia.
   Fotos, lacres, massas, identificação dos tubos e texto editado à mão saem sempre; investigados, vítimas, documento, BO,
   recebimento e protocolos do preliminar e do complementar só ficam se for a mesma requisição (o app pergunta). */
function limparDadosDoCaso(n,mesmaReq){
  const v=novoCaso(),limpar=ks=>ks.forEach(k=>{if(k in v)n[k]=v[k];else delete n[k]});
  limpar(['lacreDevolucao','lacreEncComp','numAno','protAno','subsInfo']);
  if(!mesmaReq)limpar(['docNumero','docData','docSemNum','recebData','recebHora','bo','procTipo','procNumero','infoLivre','infos','investigados','vitimas','protPreliminar','protComp','ppAno','pcAno']);
  n.fotosLacre=[];n.fotosEmb2=[];
  (n.materiais||[]).forEach(m=>{m.fotos=[];m.lacre='';delete m.fitaLacre;delete m.lacreIgual;m.tuboId='';(m.embs||[]).forEach(e=>{e.tuboId=''});m.massa='';m.massaDev='';if(!m.encTodo){m.semDevolucao=false;m.plDev=''}
    m.override=false;m.textoManual='';if(Array.isArray(m.aliq))m.aliq=m.aliq.map(a=>({...a,id:'',massa:''}))});
}
function perguntarDuplicar(){
  let d=$('#dlgDup');if(!d){d=document.createElement('dialog');d.id='dlgDup';document.body.appendChild(d)}
  d.innerHTML=`<div class="dlg-h"><h3>Duplicar laudo</h3><button class="ghost" data-close>✕</button></div><div class="dlg-b"><p style="margin:0 0 10px"><b>O novo laudo é da mesma requisição?</b></p>
    <p style="margin:0 0 10px">Se for, a cópia mantém investigados, vítimas, documento, BO, recebimento e protocolos do preliminar e do complementar.</p>
    <p style="margin:0 0 12px">Fotos, lacres e massas não são copiados.</p>
    <div style="display:grid;gap:8px"><button class="pri" data-dup="sim">Sim, mesma requisição</button><button class="pri" data-dup="">Não, é outro caso</button></div></div>`;
  d.querySelectorAll('[data-dup]').forEach(b=>b.onclick=()=>{d.close();duplicarLaudo(!!b.dataset.dup)});
  d.showModal()}
function duplicarLaudo(mesmaReq){gravarPendente();const n=clone(caso);delete n._vazio;delete n.geradoEm;delete n.alteradoAposGerar;limparDadosDoCaso(n,mesmaReq);n.id=uid();delete n.perito;delete n.matricula;n.criadoEm=n.atualizadoEm=Date.now();n.numero='';n.protocolo='';n.encData='';n.encHora='';caso=n;renderForm();alterado();$('#form').scrollTop=0;setStatus(`Cópia criada: preencha ${mesmaReq?'número':'número, documento, investigados'}, lacres, massas e fotos.`)}
async function excluirLaudoAberto(){
  if(!indice.some(x=>x.id===caso.id)){if(!confirm('Descartar este laudo em branco?'))return;cancelarReq(caso.id);salvarCaso.cancelar();caso=novoCaso();caso._vazio=true;renderForm();atualizarPreviewAgora();return}
  if(!confirm(`Excluir definitivamente o laudo "${rotuloLaudo(caso)}" deste aparelho? Esta ação não pode ser desfeita.`))return;
  await excluirLaudos([caso.id])}
/* Exclui um ou vários laudos; se o laudo aberto for excluído, abre o mais recente que sobrou (ou um em branco) */
async function excluirLaudos(ids){const del=new Set(ids);ids.forEach(id=>{semGravar.delete(id);cancelarReq(id)});renderFalhaGravar();
  if(caso&&del.has(caso.id))salvarCaso.cancelar(); // o laudo excluído não pode ser gravado de novo
  for(const id of del)await DB.del('caso:'+id);
  indice=indice.filter(x=>!del.has(x.id));await DB.set('indice',indice);
  if(window.Nuvem)Nuvem.excluidos([...del]); // no Drive da instituição o laudo vai para a lixeira (não é apagado)
  if(caso&&del.has(caso.id)){if(indice.length)await abrirCaso(ordemLaudos()[0].id);else{caso=novoCaso();caso._vazio=true;try{await DB.set('atual','')}catch(e){}renderForm();atualizarPreviewAgora()}}
  if(selecao)ids.forEach(id=>selecao.delete(id));
  renderLista();setStatus(del.size===1?'Laudo excluído.':`${del.size} laudos excluídos.`)}
