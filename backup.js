/* Backup: salvar todos os laudos num arquivo (com ou sem senha) e restaurar. Carregado depois do código do index.html,
   de onde vêm caso, cfg, indice, DB e as telas. O lembrete de backup continua no index.html. */
/* Backup: sempre "Salvar como" (escolhe a pasta a cada vez). O seletor abre antes de montar o arquivo (o navegador exige o toque). */
async function salvarComoBackup(nome,montar){ // devolve true quando o arquivo foi salvo/compartilhado (false se cancelado)
  if(IOS){const f=new File([await montar()],nome,{type:'application/json'});
    if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f],title:nome});setStatus('Backup salvo/compartilhado.');return true}catch(e){if(e.name==='NotAllowedError'){botaoCompartilhar(f);return true}if(e.name!=='AbortError')throw e;return false}}
    baixar(f,nome);return true}
  if(!FS_SAVE){baixar(await montar(),nome);setStatus(`"${nome}" salvo (pasta Downloads).`);return true}
  let h;try{h=await showSaveFilePicker({suggestedName:nome,id:'backup',types:[{description:'Backup do app',accept:{'application/json':['.json']}}]})}
  catch(e){if(e.name==='AbortError'){setStatus('Backup cancelado.');return false}throw e}
  const w=await h.createWritable();await w.write(await montar());await w.close();setStatus(`Backup salvo: "${h.name}".`);return true}
/* Backup com senha (opcional): o conteúdo vai cifrado (AES-GCM 256) com a chave tirada da senha (PBKDF2). O app não guarda
   a senha: sem ela o arquivo não abre. Os backups sem senha têm o mesmo formato de antes. */
const SENHA_MIN=8,SENHA_ITER=600000;
const b64Blob=b=>new Promise((ok,ko)=>{const f=new FileReader();f.onload=()=>ok(f.result.slice(f.result.indexOf(',')+1));f.onerror=()=>ko(f.error);f.readAsDataURL(b)});
const b64Bytes=t=>{const x=atob(t),u=new Uint8Array(x.length);for(let i=0;i<x.length;i++)u[i]=x.charCodeAt(i);return u};
async function chaveDaSenha(senha,sal,iter,uso){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(senha.normalize('NFC')),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:sal,iterations:iter},k,{name:'AES-GCM',length:256},false,[uso])}
async function cifrarBackup(texto,senha){const sal=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),k=await chaveDaSenha(senha,sal,SENHA_ITER,'encrypt');
  const c=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(texto));
  return JSON.stringify({app:'laudos-entorpecentes',versao:2,protegido:true,exportadoEm:new Date().toISOString(),iter:SENHA_ITER,sal:await b64Blob(new Blob([sal])),iv:await b64Blob(new Blob([iv])),dados:await b64Blob(new Blob([c]))})}
async function decifrarBackup(d,senha){const it=Number(d.iter);if(!(it>=1000&&it<=5e6))throw new Error('arquivo não é um backup deste app');
  const sal=b64Bytes(d.sal),iv=b64Bytes(d.iv),dados=b64Bytes(d.dados),k=await chaveDaSenha(senha,sal,it,'decrypt');
  let t;try{t=await crypto.subtle.decrypt({name:'AES-GCM',iv},k,dados)}catch(e){return null} // senha errada (ou arquivo alterado)
  return JSON.parse(new TextDecoder().decode(t))}
/* Janela da senha. novo: devolve a senha escolhida, '' (salvar sem senha) ou null (desistiu).
   Ao restaurar, tentar(senha) devolve true quando abriu; a janela fica aberta enquanto a senha não confere. */
function janelaSenha(novo,tentar){return new Promise(resolve=>{
  let d=$('#dlgSenha');if(d)d.remove();d=document.createElement('dialog');d.id='dlgSenha';d.style.maxWidth='440px';document.body.appendChild(d);let resp=null;
  const campo=(id,rot)=>`<label for="${id}" style="display:block;margin:0 0 10px">${rot}<input type="password" id="${id}" autocomplete="${novo?'new-password':'current-password'}" style="width:100%;margin-top:4px"></label>`;
  d.innerHTML=`<div class="dlg-h"><h3>${novo?'Backup dos laudos':'Backup protegido por senha'}</h3><button type="button" class="ghost" data-close>✕</button></div><form class="dlg-b">
    ${novo?`<p style="margin:0 0 10px"><b>Proteja o arquivo com uma senha.</b> Sem ela, quem receber o arquivo consegue ler os nomes e ver as fotos.</p>`:'<p style="margin:0 0 10px">Digite a senha usada quando este backup foi feito.</p>'}
    ${campo('senha1','Senha'+(novo?` (pelo menos ${SENHA_MIN} caracteres)`:''))}${novo?campo('senha2','Repita a senha'):''}
    <label class="chk" style="margin:0 0 10px"><input type="checkbox" id="senhaVer"> Mostrar a senha</label>
    ${novo?'<p class="hint" style="margin:0 0 10px"><b>Anote a senha.</b> O app não a guarda: se for esquecida, este backup não abre mais.</p>':''}
    <p id="senhaMsg" role="alert" style="margin:0 0 10px;color:var(--warn);font-weight:600" hidden></p>
    <div style="display:grid;gap:8px"><button class="pri" id="senhaOk">${novo?'Salvar com senha':'Abrir o backup'}</button>${novo?'<button type="button" id="senhaSem">Salvar sem senha</button>':''}</div></form>`;
  const s1=d.querySelector('#senha1'),s2=d.querySelector('#senha2'),ok=d.querySelector('#senhaOk'),msg=t=>{const m=d.querySelector('#senhaMsg');m.textContent=t;m.hidden=!t};
  d.querySelector('#senhaVer').onchange=e=>[s1,s2].forEach(x=>{if(x)x.type=e.target.checked?'text':'password'});
  if(novo)d.querySelector('#senhaSem').onclick=()=>{resp='';d.close()};
  d.querySelector('form').onsubmit=async e=>{e.preventDefault();if(ok.disabled)return;const v=s1.value;
    if(novo){if(v.length<SENHA_MIN)return msg(`A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`);if(v!==s2.value)return msg('As duas senhas estão diferentes.');resp=v;return d.close()}
    if(!v)return msg('Digite a senha.');
    msg('');ok.disabled=true;ok.textContent='Abrindo…';
    try{if(await tentar(v)){resp=v;return d.close()}msg('A senha não confere. Tente de novo.');s1.select()}
    catch(err){msg('Não foi possível abrir: '+err.message+'.')}
    finally{ok.disabled=false;ok.textContent='Abrir o backup'}};
  d.addEventListener('close',()=>{d.remove();resolve(resp)});
  d.showModal();s1.focus()})}
$('#bExp').onclick=async()=>{const senha=window.crypto&&crypto.subtle?await janelaSenha(true):'';if(senha===null)return;
  salvarComoBackup(`backup-laudos-${new Date().toISOString().slice(0,10)}${senha?'-com-senha':''}.json`,async()=>{const casos=[];for(const x of indice){const c=await DB.get('caso:'+x.id);if(c)casos.push(c)}
  const t=JSON.stringify({app:'laudos-entorpecentes',versao:1,exportadoEm:new Date().toISOString(),cfg,casos});
  return new Blob([senha?await cifrarBackup(t,senha):t],{type:'application/json'})})
  .then(ok=>{if(ok){ultimoBackup={em:Date.now()};DB.set('ultimoBackup',ultimoBackup).catch(()=>{});renderLembreteBackup()}}).catch(e=>alert('Erro ao salvar o backup: '+e.message))};
$('#bImp').onclick=()=>$('#fImp').click();
$('#fImp').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{await gravarPendente();let d=JSON.parse(await f.text());
    if(d&&d.protegido){const a=d;d=null;if(await janelaSenha(false,async v=>!!(d=await decifrarBackup(a,v)))===null||!d)return}
    if(!d||!Array.isArray(d.casos))throw new Error('arquivo não é um backup deste app');
    // Regra: um backup com laudos NUNCA altera as configurações deste aparelho (perito, matrícula, cabeçalho etc.).
    // Só o arquivo de "Exportar configurações" (sem laudos) aplica cabeçalho, logo, listas e modelos,
    // e mesmo ele nunca troca o nome, o cargo e a matrícula do perito deste aparelho.
    if(!confirm(d.casos.length?`Restaurar ${d.casos.length} laudo(s)? Os laudos são somados aos que já estão neste aparelho; quando o mesmo laudo existir nos dois, fica a versão alterada por último.\n\nAs configurações deste aparelho (perito, matrícula, cabeçalho etc.) não serão alteradas.`:'Aplicar as configurações deste arquivo (cabeçalho, logo, listas e modelos)?\n\nO nome, o cargo e a matrícula do perito deste aparelho serão mantidos.'+(d.cfg&&(d.cfg.catalogoV||1)<DEFAULT_CFG.catalogoV?`\n\nAtenção: os textos do catálogo deste arquivo são de uma versão mais antiga (versão ${d.cfg.catalogoV||1}; o app está na versão ${DEFAULT_CFG.catalogoV}). Substâncias e exames novos do app serão acrescentados, mas textos alterados no arquivo podem estar desatualizados.${ehGestor()?' Confira em Configurações → Textos do catálogo.':''}`:'')))return;
    const trocarCfg=!!d.cfg&&!d.casos.length;
    const mantidos=[],gravados=new Set(); // laudos em que a versão deste aparelho é mais nova que a do backup: ficam como estão
    for(const c of d.casos){const atual=await DB.get('caso:'+c.id);
      if(atual&&(atual.atualizadoEm||0)>(c.atualizadoEm||0)){mantidos.push(rotuloLaudo(atual));continue}
      carimbarCaso(c,d.cfg);await DB.set('caso:'+c.id,c);gravados.add(c.id);if(window.Nuvem)Nuvem.restaurado(c);const e2=entradaIndice(c);const i=indice.findIndex(x=>x.id===c.id);if(i>=0)indice[i]=e2;else indice.push(e2)}
    if(caso&&gravados.has(caso.id)){const c=await DB.get('caso:'+caso.id);if(c)caso=c} // laudo aberto substituído pelo do backup: a tela mostra a versão restaurada
    await DB.set('indice',indice);if(trocarCfg){const id={perito:cfg.perito,cargo:cfg.cargo,matricula:cfg.matricula,peritoGenero:cfg.peritoGenero};cfg=atualizarCatalogo(Object.assign(clone(DEFAULT_CFG),d.cfg,id),d.cfg.catalogoV);await salvarCfg()}renderForm();renderLista();atualizarPreviewAgora();const nm=mantidos.length;alert(trocarCfg?'Configurações aplicadas (perito deste aparelho mantido).':`Backup restaurado: ${d.casos.length-nm} laudo(s) gravado(s). As configurações deste aparelho foram mantidas.`+(d.casos.some(deOutroPerito)?`\n\n${d.casos.filter(deOutroPerito).length} laudo(s) de outro perito: ficam só para consulta (o Word e o PDF são gerados pelo autor).`:'')+(nm?`\n\n${nm} laudo(s) mantido(s) como estavam, porque a versão deste aparelho é mais nova que a do backup:\n• ${mantidos.slice(0,30).join('\n• ')}${nm>30?`\n… e mais ${nm-30}`:''}`:''))}
  catch(err){alert('Falha ao restaurar: '+err.message)}};
