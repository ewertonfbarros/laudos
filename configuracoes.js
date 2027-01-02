/* Janela Configurações: campos do perito e do gestor, listas, substâncias, protocolos e modelos rápidos.
   Usa cfg, salvarCfg, cfgAntes e ehGestor do index.html, que carrega este arquivo logo depois do próprio código.
   Faz parte do conjunto PAGINA do sw.js. */

/* Cabeçalho e rodapé conforme o "Modelo de folha para Laudo" (Word) */
const MODELO_POLITEC={
  orgLinhas:'PERÍCIA OFICIAL E IDENTIFICAÇÃO TÉCNICA – POLITEC\nDiretoria de Laboratório Forense\nCoordenadoria do Laboratório de Materiais\nGerência de Perícias em Entorpecentes',
  endLinhas:'Avenida Gonçalo Antunes\nde Barros, 3245\nNovo Mato Grosso\nCEP 78058-743\nCuiabá - MT',
  missaoTitulo:'MISSÃO POLITEC:',
  missaoTexto:'REALIZAR PERÍCIA OFICIAL E IDENTIFICAÇÃO TÉCNICA ATRAVÉS DO CONHECIMENTO CIENTÍFICO, CONTRIBUINDO PARA A CIDADANIA, SEGURANÇA, JUSTIÇA E DIREITOS HUMANOS NO ESTADO DE MATO GROSSO.',
  cor:'#193DB1'};
/* Versão dos textos do catálogo e o que, neste aparelho, está diferente do padrão do app (só informação) */
function textosDiferentes(c){const out=[];
  const cmp=(lista,padrao,campos,tipo)=>{
    (c[lista]||[]).forEach(x=>{const d=padrao.find(y=>y.id===x.id);
      if(!d){out.push(`${tipo} "${x.rotulo||x.id}": criado neste aparelho (não existe no padrão do app)`);return}
      const dif=campos.filter(([k])=>String(x[k]??'').trim()!==String(d[k]??'').trim()).map(([,n])=>n);
      if(dif.length)out.push(`${tipo} "${x.rotulo||d.rotulo}": ${dif.join(', ')} diferente${dif.length>1?'s':''} do padrão`)});
    padrao.forEach(d=>{if(!(c[lista]||[]).some(x=>x.id===d.id))out.push(`${tipo} "${d.rotulo}": excluído neste aparelho (existe no padrão do app)`)})};
  cmp('subs',DEFAULT_CFG.subs,[['rotulo','nome'],['pos','texto do positivo'],['neg','texto do negativo'],['disc','discussão'],['controlada','marcação "controlada"']],'Substância');
  cmp('exames',DEFAULT_CFG.exames,[['rotulo','nome'],['texto','texto do exame']],'Protocolo');
  return out}
function catalogoHTML(c){const d=textosDiferentes(c);
  return `<div>Textos do catálogo: <b>versão ${DEFAULT_CFG.catalogoV} do app</b>.</div>`
    +(d.length?`<div class="hint" style="margin-top:4px">Diferenças deste aparelho em relação ao padrão do app (${d.length}):</div><ul class="hint" style="margin:4px 0 0;padding-left:18px">${d.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`
      :'<div class="hint" style="margin-top:4px">Todas as substâncias e protocolos de exame estão iguais ao padrão do app.</div>')}
/* Configurações em linhas, no padrão da aba Editar: cada linha mostra o que está gravado e o toque abre o campo dela.
   Os campos são os mesmos da tela comum (coletarCfg lê deles); aqui só mudam de lugar e as escolhas viram botões. */
let cfAt='',cfTodos=false;
const cfOps=k=>{const l=n=>($(`[data-lista="${n}"]`)?.value||'').split('\n').map(x=>x.trim()).filter(Boolean); // sugestões tiradas das listas da própria janela
  return k==='balanca'?l('balancas').filter(b=>!ehBalKg(b)):k==='espectrometro'?l('espectrometros'):k==='lacreSigla'||k==='lacreSiglaComp'?['',...new Set([...l('siglasLacre'),DEFAULT_CFG[k]].filter(Boolean))]:null};
function cfLinha(k,els,antes){const b=document.createElement('button'),c=document.createElement('div');b.type='button';b.className='cf-l';b.dataset.cf=k;c.className='grid cf-g';c.dataset.cg=k;
  antes.before(b,c);els.forEach(e=>{e.className='c12';c.append(e)});return c}
function cfgMontar(){const B=$('#cfgBody'),G=B.firstElementChild,on=fraseOn();B.classList.toggle('cf',on&&!cfTodos);if(!on)return;
  const bt=document.createElement('div');bt.className='fr-fora';bt.style.cssText='margin:0 0 10px';bt.innerHTML=`<button class="sm" data-cft="todos">${cfTodos?'Voltar ao resumo':'Ver todos os campos'}</button>`;G.before(bt);if(cfTodos)return;
  let C=null;[...G.children].forEach(e=>{if(e.matches('.sec')){C=document.createElement('div');C.className='card';C.innerHTML=`<h2>${esc(e.textContent.replace(' (uma opção por linha)',''))} <span class="sp"></span></h2>`;B.append(C)}else C.append(e)});G.remove();
  const m=$('#cfgModelo');m.textContent='Aplicar modelo POLITEC';const mv=m.parentElement;mv.closest('.card').querySelector('h2').append(m);mv.remove();
  B.append($('#cfgReset').parentElement);
  $$('.card>div',B).forEach(d=>{if(d.hidden)return;const e=d.querySelector(':scope [data-cfg],:scope [data-lista],:scope #cfgFrase,:scope #cfgLogo');if(!e||d.querySelector('.rowed'))return;
    const k=e.dataset.cfg||(e.dataset.lista?'l:'+e.dataset.lista:e.id),c=cfLinha(k,[d],d.nextElementSibling||d.parentElement.appendChild(document.createElement('span')));
    if(e.type==='checkbox'){e.parentElement.hidden=true;c.insertAdjacentHTML('beforeend','<div class="c12 fr-ops" data-ops></div>')}
    else if(e.matches('select')||cfOps(k)){e.hidden=true;c.insertAdjacentHTML(e.matches('select')?'beforeend':'afterbegin','<div class="c12 fr-ops" data-ops></div>');if(!e.matches('select'))c.prepend(d.querySelector('label'))}
    else if(e.dataset.lista){e.hidden=true;c.insertAdjacentHTML('beforeend','<div class="c12" data-led></div>');cfLista(c)}});
  $$('.rowed',B).forEach(d=>{const k=d.dataset.sub?'s:'+d.dataset.sub:d.dataset.ex?'x:'+d.dataset.ex:'m:'+d.dataset.mod,b=document.createElement('button');b.type='button';b.className='cf-l';b.dataset.cf=k;d.before(b);
    d.classList.add('cf-g');d.dataset.cg=k;if(d.dataset.mod)return;[...d.children].forEach(x=>x.className='c12');
    $$('.chk',d).forEach(l=>{l.hidden=true;l.insertAdjacentHTML('afterend',`<button class="sm" data-cft="tog">${esc(l.textContent.trim())}</button>`)});const s=d.querySelector('span');if(s&&d.dataset.sub)s.className='fr-ops'});
  $$('.card',B).forEach(d=>{d.hidden=!d.querySelector('h2 button')&&[...d.children].slice(1).every(x=>x.hidden||x.matches('span'))}); // cartão só com campos do gestor
  cfTexto();cfVer()}
// botões de escolha da linha aberta; "Outra (digitar)…" mostra o campo
function cfBotoes(c,outra){const o=$('[data-ops]',c);if(!o)return;const e=$('[data-cfg],#cfgFrase',c),bt=(v,t,on)=>`<button data-cft="op" data-v="${esc(v)}" class="${on?'on':''}">${esc(t)}</button>`;
  if(e.type==='checkbox'){o.innerHTML=bt('1','Sim',e.checked)+bt('','Não',!e.checked);return}
  if(e.matches('select')){o.innerHTML=[...e.options].map(x=>bt(x.value,x.text,x.selected)).join('');return}
  const L=cfOps(e.dataset.cfg),livre=outra||!L.includes(e.value);e.hidden=!livre;
  o.innerHTML=L.map(v=>bt(v,v||'Sem sigla padrão',!livre&&v===e.value)).join('')+`<button data-cft="outra" class="${livre?'on':''}">${/^lacre/.test(e.dataset.cfg)?'Outra':e.dataset.cfg==='balanca'?'Outra':'Outro'} (digitar)…</button>`}
/* Lista (delegados, municípios…): cada opção é um botão; o toque leva a opção ao campo, para corrigir ou excluir */
const cfItens=c=>$('[data-lista]',c).value.split('\n').map(x=>x.trim()).filter(Boolean);
function cfLista(c,ed=''){const L=cfItens(c),D=$('[data-led]',c),topo=$('.cf-it',D)?.scrollTop||0;c.dataset.ed=ed;
  D.innerHTML=`<div class="cf-add"><input data-novo value="${esc(ed)}" placeholder="Digite para acrescentar" autocomplete="off">${ed?'<button class="pri" data-cft="lgrava">Gravar</button><button class="danger" data-cft="lexc">Excluir</button><button data-cft="lcanc">Cancelar</button>':'<button class="pri" data-cft="lgrava">Adicionar</button>'}</div>`
    +`<div class="fr-ops cf-it">${L.map(x=>`<button data-cft="led" data-v="${esc(x)}" class="${x===ed?'on':''}">${esc(x)}</button>`).join('')}</div>`;$('.cf-it',D).scrollTop=topo}
function cfListaGravar(c,v){const L=cfItens(c),ed=c.dataset.ed,j=ed?L.indexOf(ed):-1;if(v)j>=0?L[j]=v:L.push(v);else if(j>=0)L.splice(j,1);$('[data-lista]',c).value=[...new Set(L)].join('\n');cfLista(c);cfTexto();if(v&&j<0)$('.cf-it',c).scrollTop=1e6}
// texto digitado e ainda sem "Adicionar"/"Gravar": entra na lista ao fechar a linha ou salvar
function cfPendente(){$$('#cfgBody [data-novo]').forEach(i=>{const v=i.value.trim(),c=i.closest('.cf-g');if(v&&v!==c.dataset.ed)cfListaGravar(c,v)})}
function cfVer(){$$('#cfgBody .cf-g').forEach(c=>{c.hidden=c.dataset.cg!==cfAt;if(!c.hidden)cfBotoes(c)});$$('#cfgBody .cf-l').forEach(b=>b.setAttribute('aria-expanded',b.dataset.cf===cfAt))}
function cfTexto(){const B=$('#cfgBody');if(!B.matches('.cf'))return;
  const tr=$('[data-cfg="peritoGenero"]',B),g=generoNome($('[data-cfg="perito"]',B).value);if(tr)tr.options[0].text='Automático pelo nome'+(g?` (${g==='F'?'feminino':'masculino'})`:'');
  $$('.cf-l',B).forEach(b=>{const k=b.dataset.cf,c=b.nextElementSibling,v=f=>$(`[data-f="${f}"]`,c);let t,x;
    if(/^[sxm]:/.test(k)){t=v(k[0]==='m'?'nome':'rotulo').value.trim()||'(sem nome)';
      x=k[0]==='s'?[v('controlada').checked?'controlada':'não controlada',v('solvente').checked&&'solvente'].filter(Boolean).join(', '):k[0]==='x'?v('texto').value.trim():'';
      if(k[0]==='s')$$('[data-cft="tog"]',c).forEach(o=>o.classList.toggle('on',o.previousElementSibling.querySelector('input').checked));
      b.innerHTML=`<b>${esc(t)}${x?': ':''}</b>${esc(x)}`;return}
    const e=$('[data-cfg],[data-lista],#cfgFrase,#cfgLogo',c);
    if(e.dataset.lista){const l=$('label',c),n=cfItens(c).length;l.textContent=l.textContent.replace(/ \(\d+\)$/,'')+` (${n})`;t=l.textContent.replace(/ \(.*$/,'');x=n?`${n} ${n>1?'opções':'opção'}`:'nenhuma opção'}
    else if(e.type==='checkbox'){t=e.parentElement.textContent.trim();x=e.id==='cfgFrase'?(e.checked?'ligada':'desligada'):e.checked?'sim':'não'}
    else{t=$('label',c).textContent.replace(/ \((?:uma por linha|substitui .*|PNG ou JPG)\)$/,'');x=e.matches('select')?e.selectedOptions[0].text:e.value.split('\n').map(y=>y.trim()).filter(Boolean).join(' · ')||'________'}
    b.classList.toggle('falta',['perito','matricula'].includes(k)&&!e.value.trim());
    b.innerHTML=`<b>${esc(t)}: </b>`+(k==='cor'?`<i style="background:${esc(e.value)}"></i>`:k==='cfgLogo'?(cfg.logo?`<img src="${imgSrc(cfg.logo)}" alt="">`:'nenhum'):esc(x))})}
function cfClique(e){const l=e.target.closest('.cf-l'),b=e.target.closest('[data-cft]'),D=$('#dlgCfg');
  if(l){const y=l.getBoundingClientRect().top;cfPendente();cfAt=cfAt===l.dataset.cf?'':l.dataset.cf;cfTexto();cfVer();D.scrollTop+=l.getBoundingClientRect().top-y; // a linha tocada não sai do lugar
    const f=cfAt&&$('input[data-cfg],textarea[data-cfg]',l.nextElementSibling);if(f&&!f.hidden&&!/checkbox|color/.test(f.type))f.focus({preventScroll:true});return}
  if(!b)return;const c=b.closest('.cf-g'),a=b.dataset.cft,v=b.dataset.v;
  if(a==='todos'){coletarCfg();cfTodos=!cfTodos;abrirCfg();D.scrollTop=0}
  else if(a==='op'){const f=$('[data-cfg],#cfgFrase',c);cfAt='';if(f.type==='checkbox'){if(f.checked!==!!v){f.checked=!!v;f.dispatchEvent(new Event('change',{bubbles:true}))}}else f.value=v;cfTexto();cfVer()}
  else if(a==='outra'){const f=$('[data-cfg]',c);cfBotoes(c,true);f.focus();f.select()}
  else if(a==='tog'){const f=b.previousElementSibling.querySelector('input');f.checked=!f.checked;cfTexto()}
  else if(a==='led'){cfPendente();cfLista(c,v);$('[data-novo]',c).focus()}
  else if(a==='lcanc')cfLista(c);
  else if(a==='lexc')cfListaGravar(c,'');
  else if(a==='lgrava'){const t=$('[data-novo]',c).value.trim();if(t)cfListaGravar(c,t);$('[data-novo]',c).focus()}}
$('#cfgBody').addEventListener('input',cfTexto);
$('#cfgBody').addEventListener('keydown',e=>{if(e.key!=='Enter'||!e.target.matches('.cf-g input'))return;const c=e.target.closest('.cf-g');e.preventDefault();
  if(e.target.matches('[data-novo]'))$('[data-cft="lgrava"]',c).click();else if(!c.matches('.rowed'))c.previousElementSibling.click()});
/* O perito vê só o que usa; o gestor (conta institucional ligada) vê tudo. Os campos escondidos continuam na janela com o valor salvo,
   porque coletarCfg lê deles: nada do que já foi mudado neste aparelho se perde. */
let cfgGestor=false; // como a janela aberta foi montada
const CFG_PERITO=/^(Perito|Em teste|Salvar Word|Conta institucional|Modelos rápidos)/;
function cfgSoPerito(){let ver=true;[...$('#cfgBody').firstElementChild.children].forEach(e=>{
  if(e.matches('.sec')){const t=e.textContent;ver=CFG_PERITO.test(t);
    if(/^Textos fixos/.test(t))e.textContent='Fotos';else e.hidden=!ver&&!/^Cabeçalho/.test(t);return}
  e.hidden=!!e.querySelector('#cfgReset')||(!ver&&!e.querySelector('#cfgModelo,[data-cfg="incluirFotos"]'))})}
// a conta foi ligada, ou deixou de ser de gestor, com a janela aberta
function cfgTrocouGestor(){if($('#dlgCfg').open&&cfgGestor!==ehGestor()){coletarCfg();abrirCfg()}}
function abrirCfg(){
  cfgGestor=ehGestor();
  if(!$('#dlgCfg').open){cfAt='';cfTodos=false}
  const c=cfg;const f=(k,lab,cls,ta)=>`<div class="${cls}"><label>${lab}</label>${ta?`<textarea data-cfg="${k}" rows="${ta}">${esc(c[k])}</textarea>`:`<input data-cfg="${k}" value="${esc(c[k])}">`}</div>`;
  $('#cfgBody').innerHTML=`
  <div class="grid">
   <div class="sec">Perito</div>${f('perito','Nome','c6')}${f('cargo','Cargo','c4')}${f('matricula','Matrícula','c2')}<div class="c4"><label>Tratamento no laudo</label><select data-cfg="peritoGenero">${opt([['','Automático pelo nome'+(generoNome(c.perito)?` (${generoNome(c.perito)==='F'?'feminino':'masculino'})`:'')],['M','Masculino (o signatário, Perito)'],['F','Feminino (a signatária, Perita)']],c.peritoGenero||'')}</select></div>
   <div class="sec">Cabeçalho e rodapé</div>
   <div class="c12"><button class="sm" id="cfgModelo" title="Preenche cabeçalho, endereço, rodapé, cor e brasão conforme o 'Modelo de folha para Laudo'">Aplicar modelo POLITEC (cabeçalho, rodapé e brasão)</button></div>
   ${f('orgLinhas','Linhas do órgão (uma por linha)','c6',4)}${f('endLinhas','Endereço (uma por linha)','c6',4)}
   ${f('missaoTitulo','Título do rodapé','c4')}${f('missaoTexto','Texto do rodapé','c8',2)}
   <div class="c3"><label>Cor institucional</label><input type="color" data-cfg="cor" value="${esc(c.cor)}" style="height:34px;padding:2px"></div>
   <div class="c9"><label>Brasão / logo (PNG ou JPG)</label><div style="display:flex;gap:8px;align-items:center">${c.logo?`<img src="${imgSrc(c.logo)}" style="height:40px">`:''}<input type="file" id="cfgLogo" accept="image/*" style="width:auto">${c.logo?'<button class="sm" id="cfgLogoDel">Remover</button>':''}</div></div>
   <div class="sec">Textos fixos</div>
   ${f('diretoriaIntro','Diretoria (parágrafo inicial)','c6')}${f('diretoriaGuarda','Diretoria (guarda do material)','c6')}
   ${f('balanca','Balança das massas em gramas (Marte)','c4')}${f('espectrometro','Espectrômetro (substitui {espectrometro})','c5')}${f('lacreSigla','Sigla padrão do lacre','c3')}${f('lacreSiglaComp','Sigla do lacre (exame complementar)','c3')}
   ${f('natureza','Natureza padrão','c8')}${f('destino','Destino padrão','c4')}
   <div class="c12"><label class="chk"><input type="checkbox" data-cfg="incluirFotos" ${c.incluirFotos?'checked':''}> Incluir as fotos dos itens no laudo</label></div>
   ${!FRASE_TODOS&&(cfgGestor||fraseOn())?`<div class="sec">Em teste (só neste aparelho)</div>
   <div class="c12"><label class="chk"><input type="checkbox" id="cfgFrase" ${fraseOn()?'checked':''}> Descrição dos materiais por frase</label><div class="hint">Vale na hora, só neste aparelho. Os laudos continuam os mesmos: pode desligar quando quiser.</div></div>`:''}
   <div class="sec">Salvar Word/PDF neste aparelho</div>
   ${IOS?'<div class="c12 hint">No iPhone, o botão Salvar abre as opções do iOS: toque em <b>Salvar em Arquivos</b> e escolha a pasta (o iOS sugere a última usada). O Backup funciona do mesmo jeito.</div>'
   :`<div class="c12 hint">${FS_SAVE?'O botão Salvar sempre pergunta onde salvar ("Salvar como"); o navegador sugere a última pasta usada. Com vários laudos, você escolhe a pasta uma vez. O app não cria pastas sozinho.':'Este navegador não permite escolher a pasta: o Word/PDF vai para Downloads (ou o navegador pergunta, conforme as configurações dele).'} O Backup também pergunta onde salvar.</div>`}
   <div class="sec">Conta institucional (Google do Estado)</div>
   <div class="c12" id="nuvemCfg"></div>
   <div class="sec">Listas (uma opção por linha)</div>
   ${[['delegados','Delegados',6],['delegacias','Tipos de delegacia',6],['municipios','Municípios',6],['balancas','Balanças (nomes com Toledo ou AMIRA = kg)',3],['espectrometros','Espectrômetros (texto após "no espectrômetro")',3],['siglasLacre','Siglas de lacre',3]].map(([k,lab,cls])=>`<div class="c${cls}"><label>${lab} (${(c[k]||[]).length})</label><textarea data-lista="${k}" rows="${cls===6?8:3}">${esc((c[k]||[]).join('\n'))}</textarea></div>`).join('')}
   <div class="sec">Textos do catálogo</div>
   <div class="c12" id="cfgCatalogo">${catalogoHTML(c)}</div>
   <div class="sec">Substâncias (resultado e discussão)</div>
   <div class="c12" id="cfgSubs">${c.subs.map(subHTML).join('')}</div>
   <div class="c12"><button class="sm" id="addSub">+ Substância</button> <span class="hint">"Controlada" (listada na Portaria 344/98 ou em portaria do MJSP) conta nas estatísticas e entra no parágrafo da 344/98 (os solventes têm parágrafo próprio); as não controladas (adulterantes) ganham parágrafo próprio.</span></div>
   <div class="sec">Protocolos de exame</div>
   <div class="c12" id="cfgEx">${c.exames.map(exHTML).join('')}</div>
   <div class="c12"><button class="sm" id="addEx">+ Protocolo</button></div>
   <div class="sec">Modelos rápidos</div>
   <div class="c12" id="cfgMod">${c.modelos.map(m=>`<div class="rowed" data-mod="${esc(m.id)}" style="display:flex;gap:8px;align-items:center"><input data-f="nome" value="${esc(m.nome)}"><button class="sm danger" data-rm>Excluir</button></div>`).join('')}</div>
   <div class="c12 hint">Crie modelos com o botão "★ Modelo" em qualquer item.</div>
   <div class="c12" style="margin-top:6px"><button class="sm danger" id="cfgReset">Restaurar textos padrão</button></div>
  </div>`;
  $('#cfgLogo').onchange=async e=>{const file=e.target.files[0];if(!file)return;const fr=new FileReader();fr.onload=()=>{const img=new Image();img.onload=()=>{if(!$('#dlgCfg').open)return;const k=Math.min(1,400/Math.max(img.naturalWidth,img.naturalHeight));const cv=document.createElement('canvas');cv.width=Math.round(img.naturalWidth*k);cv.height=Math.round(img.naturalHeight*k);cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);cfg.logo=cv.toDataURL('image/png');cfg.logoW=cv.width;cfg.logoH=cv.height;coletarCfg();abrirCfg()};img.src=fr.result};fr.readAsDataURL(file)};
  $('#cfgModelo').onclick=async()=>{coletarCfg();Object.assign(cfg,MODELO_POLITEC);
    try{const b=await (await fetch('modelo/brasao-politec.png')).blob();const u=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(b)});
      const im=await new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=u});if(!$('#dlgCfg').open)return;cfg.logo=u;cfg.logoW=im.naturalWidth;cfg.logoH=im.naturalHeight}
    catch(e){if(!$('#dlgCfg').open)return;alert('Não foi possível carregar o brasão (verifique a internet). Os textos foram aplicados.')}
    abrirCfg();setStatus('Modelo POLITEC aplicado — clique em "Salvar configurações".')};
  const cf=$('#cfgFrase');if(cf)cf.onchange=()=>{ligarFrase(cf.checked);coletarCfg();abrirCfg()};
  if(window.Nuvem)Nuvem.renderCfg($('#nuvemCfg'));
  const del=$('#cfgLogoDel');if(del)del.onclick=()=>{cfg.logo='';coletarCfg();abrirCfg()};
  $('#addSub').onclick=()=>{coletarCfg();const id=uid();cfAt='s:'+id;cfg.subs.push({id,rotulo:'',pos:'',neg:'',controlada:true,disc:''});abrirCfg()};
  $('#addEx').onclick=()=>{coletarCfg();const id=uid();cfAt='x:'+id;cfg.exames.push({id,rotulo:'',texto:'ao exame de '});abrirCfg()};
  $('#cfgReset').onclick=()=>{if(!confirm('Restaurar substâncias, protocolos e textos fixos para o padrão? Perito, logo e modelos rápidos são mantidos.'))return;const keep={perito:cfg.perito,cargo:cfg.cargo,matricula:cfg.matricula,peritoGenero:cfg.peritoGenero,logo:cfg.logo,logoW:cfg.logoW,logoH:cfg.logoH,modelos:cfg.modelos};cfg=Object.assign(clone(DEFAULT_CFG),keep);abrirCfg()};
  $('#cfgBody').onclick=e=>{const rm=e.target.closest('[data-rm]');if(rm){const d=rm.closest('.rowed'),nome=$('[data-f="rotulo"],[data-f="nome"]',d).value.trim();
    if(nome&&!confirm(`Excluir ${d.dataset.sub?'a substância':d.dataset.ex?'o protocolo':'o modelo'} “${nome}”?\n\nA exclusão só vale depois de “Salvar configurações”.`))return;if(d.matches('.cf-g'))d.previousElementSibling.remove();d.remove();return}cfClique(e)};
  if(!cfgGestor)cfgSoPerito();
  cfgMontar();
  if(!$('#dlgCfg').open){cfgAntes=clone(cfg);$('#dlgCfg').showModal()}
}
const subHTML=s=>`<div class="rowed grid" data-sub="${esc(s.id)}"><div class="c3"><label>Rótulo (botão)</label><input data-f="rotulo" value="${esc(s.rotulo)}"></div><div class="c6"><label>Texto quando POSITIVO</label><input data-f="pos" value="${esc(s.pos)}"></div><div class="c3"><label>Texto quando NEGATIVO</label><input data-f="neg" value="${esc(s.neg)}"></div><div class="c12"><label>Discussão</label><textarea data-f="disc" rows="2">${esc(s.disc)}</textarea></div><div class="c12" style="display:flex;justify-content:space-between"><span><label class="chk"><input type="checkbox" data-f="controlada" ${s.controlada?'checked':''}> Controlada (Portaria 344/98)</label> <label class="chk"><input type="checkbox" data-f="solvente" ${s.solvente?'checked':''}> Solvente (só itens líquidos; discussão própria)</label></span><button class="sm danger" data-rm>Excluir</button></div></div>`;
const exHTML=x=>`<div class="rowed grid" data-ex="${esc(x.id)}"><div class="c4"><label>Rótulo</label><input data-f="rotulo" value="${esc(x.rotulo)}"></div><div class="c8"><label>Texto (após "foi submetida")</label><textarea data-f="texto" rows="2">${esc(x.texto)}</textarea></div><div class="c12" style="text-align:right"><button class="sm danger" data-rm>Excluir</button></div></div>`;
function coletarCfg(){
  cfPendente();
  $$('[data-cfg]').forEach(el=>{cfg[el.dataset.cfg]=el.type==='checkbox'?el.checked:el.value});
  $$('[data-lista]').forEach(el=>{cfg[el.dataset.lista]=[...new Set(el.value.split('\n').map(s=>s.trim()).filter(Boolean))]});
  const rd=(sel,attr,keys)=>$$(sel).map(r=>{const o={id:r.dataset[attr]};keys.forEach(k=>{const el=$(`[data-f="${k}"]`,r);o[k]=el.type==='checkbox'?el.checked:el.value});return o});
  cfg.subs=rd('#cfgSubs [data-sub]','sub',['rotulo','pos','neg','disc','controlada','solvente']);marcarSint(cfg);
  cfg.exames=rd('#cfgEx [data-ex]','ex',['rotulo','texto']);
  const mods=Object.fromEntries(cfg.modelos.map(m=>[m.id,m]));
  cfg.modelos=$$('#cfgMod [data-mod]').map(r=>({...mods[r.dataset.mod],nome:$('[data-f="nome"]',r).value}));
}
/* Há algo na janela diferente do que está gravado? Compara os campos com cfgAntes, sem mexer no rascunho */
function cfgMudou(){const a=cfgAntes;if(!a)return false;const t=v=>String(v??'').replace(/\s+/g,' ').trim(),val=e=>e.type==='checkbox'?String(e.checked):e.type==='color'?e.value.toLowerCase():t(e.value),
    era=(e,v)=>e.type==='checkbox'?String(!!v):e.type==='color'?t(v).toLowerCase():t(v),linhas=l=>[...new Set(l.map(x=>x.trim()).filter(Boolean))].join('\n');
  const quadro=(sel,at,L)=>{const R=$$(sel);return R.length!==(L||[]).length||R.some((r,i)=>r.dataset[at]!==String(L[i].id)||$$('[data-f]',r).some(e=>val(e)!==era(e,L[i][e.dataset.f])))};
  return $$('#cfgBody [data-cfg]').some(e=>val(e)!==era(e,a[e.dataset.cfg]))||$$('#cfgBody [data-lista]').some(e=>linhas(e.value.split('\n'))!==linhas(a[e.dataset.lista]||[]))
    ||(cfg.logo||'')!==(a.logo||'')||$$('#cfgBody [data-novo]').some(i=>t(i.value)&&t(i.value)!==t(i.closest('.cf-g').dataset.ed))
    ||quadro('#cfgSubs [data-sub]','sub',a.subs)||quadro('#cfgEx [data-ex]','ex',a.exames)||quadro('#cfgMod [data-mod]','mod',a.modelos)}
$('#dlgCfg').antesDeFechar=()=>!cfgMudou()||confirm('As alterações feitas nas Configurações não foram salvas.\n\nOK: fechar e descartar as alterações.\nCancelar: continuar nas Configurações.');
$('#bCfg').onclick=abrirCfg;
$('#cfgExp').onclick=()=>{coletarCfg();baixar(new Blob([JSON.stringify({app:'laudos-entorpecentes',versao:1,exportadoEm:new Date().toISOString(),cfg,casos:[]})],{type:'application/json'}),'configuracoes-laudos.json')};
$('#cfgSave').onclick=async()=>{coletarCfg();await salvarCfg();window.Nuvem?.configSalva?.();renderMarca();medirTopo();$('#dlgCfg').close();renderForm();atualizarPreviewAgora();setStatus('Configurações salvas.')};
