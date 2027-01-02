/* Leitura da requisição (Atena, PJC, PM e outras): PDF, fotos com OCR e os campos tirados do texto.
   Usa funções do index.html (lacres, fotos, nomes), que carrega este arquivo logo depois do próprio código.
   Faz parte do conjunto PAGINA do sw.js. */

let reqPags=[]; // páginas da requisição: {nome, txt, thumb}
function limparReq(){reqPags=[];reqAntes=null;renderReqPags();$('#reqTxt').value='';$('#reqOut').textContent='';$('#reqProg').textContent=''}
function abrirReq(){
  const j=reqJobs.find(j=>j.id===caso.id);if(j){reabrirReq(j);return} // a requisição deste laudo está sendo lida
  $('#reqOut').textContent='';$('#reqProg').textContent='';reqPags=[];reqAntes=null;renderReqPags();
  $('#reqFileWarn').innerHTML=location.protocol==='file:'?'<p class="hint" style="color:var(--warn);margin-top:0"><b>Para ler PDF ou foto, abra o app pelo atalho "Abrir Laudos.cmd".</b> Aberto direto pelo arquivo, o navegador bloqueia a leitura. Colar o texto funciona normalmente.</p>':'';
  $('#dlgReq').showModal()}
/* ---- Leitura em segundo plano: a janela é minimizada, o perito segue no laudo e os campos são preenchidos quando a leitura termina ----
   Cada leitura fica presa ao laudo em que começou, mesmo que outro seja aberto. O que o perito digitar durante a leitura não é trocado. */
let reqJobs=[],reqLendo=null,reqAntes=null; // reqLendo: página que o OCR está lendo agora; reqAntes: campos do laudo quando a leitura que voltou à janela foi minimizada
const REQ_UNID=['delegaciaTipo','municipio','orgao'];
function progReq(t){if(reqLendo)reqLendo.msg=t;if(!reqLendo||reqPags.includes(reqLendo))$('#reqProg').textContent=t}
function minimizarReq(){
  reqJobs.push({id:caso.id,caso,antes:reqAntes||clone({...caso,materiais:[],fotosLacre:[],fotosEmb2:[]}),pags:reqPags});
  limparReq();$('#dlgReq').close();mostrarPill()}
function reabrirReq(j){reqJobs=reqJobs.filter(x=>x!==j);limparReq();reqPags=j.pags;reqAntes=j.antes;renderReqPags();juntarPaginas();
  if(reqPags.includes(reqLendo))$('#reqProg').textContent=reqLendo.msg||'';mostrarPill();$('#dlgReq').showModal()}
function cancelarReq(id){reqJobs=reqJobs.filter(j=>j.id!==id);mostrarPill()} // laudo descartado ou excluído
function mostrarPill(){const P=reqJobs.flatMap(j=>j.pags),b=$('#reqPill');b.hidden=!P.length;
  b.textContent=`⏳ Lendo requisição ${Math.min(P.length,P.filter(p=>!p.lendo).length+1)}/${P.length}`}
$('#reqPill').onclick=()=>{const j=reqJobs.find(j=>j.id===caso.id);if(j)reabrirReq(j);else aviso('A requisição que está sendo lida é de outro laudo. Os campos dele serão preenchidos sozinhos.')};
$('#dlgReq').addEventListener('close',()=>{if(reqPags.some(p=>p.lendo))limparReq()}); // fechou sem minimizar: desiste da leitura
$('#dlgReq').antesDeFechar=()=>!reqPags.some(p=>p.lendo)||confirm('A requisição ainda está sendo lida.\n\nOK: fechar e desistir da leitura.\nCancelar: continuar lendo. Para seguir no laudo enquanto o app lê, toque em “Minimizar”.');
let reqTecla=0;$('#form').addEventListener('input',()=>{reqTecla=Date.now()});
// espera o perito terminar de digitar num campo da Identificação ou do Histórico (nos materiais não precisa)
async function esperarDigitacao(){for(;;){const e=document.activeElement;
  if(!(e&&e.matches('input,select,textarea')&&['#idC','#histC'].some(q=>$(q)?.closest('.card').contains(e)))||Date.now()-reqTecla>3000)return;await new Promise(r=>setTimeout(r,300))}}
async function concluirReq(j){
  if(caso.id===j.id)await esperarDigitacao();
  let c=caso;if(c.id!==j.id){c=semGravar.get(j.id)||await DB.get('caso:'+j.id)||(j.caso._vazio?j.caso:null);if(caso.id===j.id)c=caso}
  if(!reqJobs.includes(j))return;reqJobs=reqJobs.filter(x=>x!==j);mostrarPill();
  if(!c||!DB.db)return; // laudo excluído durante a leitura, ou app aberto em outra aba
  const txt=j.pags.map(p=>p.txt.trim()).filter(Boolean).join('\n\n'),falhas=j.pags.filter(p=>p.erro).map(p=>p.nome),aberto=c===caso;
  if(!aberto&&c.geradoEm&&!c.alteradoAposGerar&&!perguntaGerado(c))return; // laudo já gerado, fora da tela: pergunta antes de preencher
  const atual=caso;let R;
  caso=c;try{R=preencherReq(txt,j.pags,j.antes)}finally{caso=atual} // as funções de preenchimento usam o laudo "atual"
  if(R.ok.length){
    if(aberto){atualizarTopo();if(alterado()===false)return;piscarReq(R.r)}
    else{delete c._vazio;edicoes[c.id]=(edicoes[c.id]||0)+1;if(c.geradoEm)c.alteradoAposGerar=true;await gravarCaso(c)
      if(caso.id===c.id&&caso!==c){caso=c;renderForm();atualizarPreviewAgora()}}} // o laudo foi aberto bem na hora da gravação
  resultadoReq(c,R,falhas,aberto)}
function resultadoReq(c,R,falhas,aberto){
  const L=[],campos=l=>l.map(([k,v])=>`${NOMES[k]||NOME_DUV[k]}${v?` (${v})`:''}`).join('; '),data=(k,v)=>k.endsWith('Data')?fmtData(v):v;
  if(R.mantidos.length)L.push('Mantive o que você digitou em: '+campos(R.mantidos.map(([k,v])=>[k,'na requisição: '+data(k,v)]))+'.');
  if(R.trocados.length)L.push('Troquei o que já estava em: '+campos(R.trocados.map(([k,v])=>[k,'antes: '+data(k,v)]))+'.');
  if(R.semNum)L.push('Nº do documento não encontrado: ficou como “sem número”. Confira.');
  if(R.ok.length&&R.faltam.length)L.push('Não encontrei: '+R.faltam.map(f=>f[1]).join(', ')+'.');
  const nd=duvidasDe(c).length;if(R.ok.length&&nd)L.push(`Leitura com dúvida em ${nd} campo${nd>1?'s':''}: confira no Histórico.`);
  R.avisos.forEach(a=>L.push('Atenção: '+a+'.'));
  if(falhas.length)L.push('Não consegui ler: '+falhas.join(', ')+'.');
  const d=document.createElement('div'),bom=!!R.ok.length;d.className=bom?'':'ruim';
  d.innerHTML=`<button type="button" class="sm" title="Fechar este aviso">✕</button><b>${bom?'✓ Requisição preenchida':'Nenhum campo reconhecido na requisição'}${aberto?'':' – '+esc(rotuloLaudo(c))}</b>${L.map(x=>`<p>${esc(x)}</p>`).join('')}`;
  d.querySelector('button').onclick=()=>d.remove();$('#reqRes').append(d);if(bom&&!L.length)setTimeout(()=>d.remove(),6000)}
let _pdfjs=null,_tess=null;
async function pdfjs(){if(!_pdfjs){_pdfjs=await import(libURL('pdfjs/pdf.min.mjs'));_pdfjs.GlobalWorkerOptions.workerSrc=libURL('pdfjs/pdf.worker.min.mjs')}return _pdfjs}
function semTinta(cv){ // apaga assinatura/carimbo coloridos e corrige sombra
  const W=cv.width,H=cv.height;const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(cv,0,0);
  const bw=Math.max(8,Math.round(W/24)),bh=Math.max(8,Math.round(H/24));const bc=document.createElement('canvas');bc.width=bw;bc.height=bh;bc.getContext('2d').drawImage(cv,0,0,bw,bh);
  const fb=document.createElement('canvas');fb.width=W;fb.height=H;const fg=fb.getContext('2d',{willReadFrequently:true});fg.filter='blur(2px)';fg.drawImage(bc,0,0,W,H);
  const img=g.getImageData(0,0,W,H),d=img.data,f=fg.getImageData(0,0,W,H).data;
  for(let i=0;i<d.length;i+=4){const r=d[i],gg=d[i+1],b=d[i+2];const mx=Math.max(r,gg,b),mn=Math.min(r,gg,b);
    const fy=Math.max(60,0.299*f[i]+0.587*f[i+1]+0.114*f[i+2]);
    const v=(mx-mn>32)?255:Math.min(255,(0.299*r+0.587*gg+0.114*b)/fy*255);d[i]=d[i+1]=d[i+2]=v}
  g.putImageData(img,0,0);return c}
function recortarFaixa(cv,y0,y1){y0=Math.max(0,Math.round(y0));y1=Math.min(cv.height,Math.round(y1));const h=y1-y0;const k=Math.min(2,3000/cv.width);
  const c=document.createElement('canvas');c.width=Math.round(cv.width*k);c.height=Math.round(h*k);const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(cv,0,y0,cv.width,h,0,0,c.width,c.height);return c}
/* Foto ruim (baixa resolução, fundo de granito/mesa, marca d'água clara, papel com sombra):
   recorta a folha, amplia e "limpa" o fundo (divide pelo fundo estimado, clareia a marca d'água e escurece o texto). Mantém as cores. */
function melhorarFoto(cv){
  const W0=cv.width,H0=cv.height;
  // 1) folha: maior região clara (análise numa cópia pequena e borrada)
  const sw=160,sh=Math.max(1,Math.round(H0*sw/W0));const s=document.createElement('canvas');s.width=sw;s.height=sh;
  const sg=s.getContext('2d',{willReadFrequently:true});sg.filter='blur(2px)';sg.drawImage(cv,0,0,sw,sh);const sd=sg.getImageData(0,0,sw,sh).data;
  const lum=new Float32Array(sw*sh);for(let i=0;i<lum.length;i++)lum[i]=0.299*sd[i*4]+0.587*sd[i*4+1]+0.114*sd[i*4+2];
  const ord=Float32Array.from(lum).sort(),p95=ord[Math.floor(ord.length*0.95)],lim=p95*0.86;
  const vis=new Int32Array(lum.length);let melhor=null,rot=0;
  for(let i0=0;i0<lum.length;i0++){if(vis[i0]||lum[i0]<lim)continue;rot++;const pilha=[i0];vis[i0]=rot;let n=0,x0=sw,x1=0,y0=sh,y1=0;
    while(pilha.length){const i=pilha.pop(),x=i%sw,y=(i-x)/sw;n++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      for(const j of [x>0?i-1:-1,x<sw-1?i+1:-1,y>0?i-sw:-1,y<sh-1?i+sw:-1])if(j>=0&&!vis[j]&&lum[j]>=lim){vis[j]=rot;pilha.push(j)}}
    if(!melhor||n>melhor.n)melhor={n,x0,x1,y0,y1,rot}}
  if(melhor){ // tira das bordas as faixas que são só "pontas" (outro papel encostado, reflexo na mesa)
    const cheio=(x,y)=>vis[y*sw+x]===melhor.rot?1:0,lin=y=>{let c=0;for(let x=melhor.x0;x<=melhor.x1;x++)c+=cheio(x,y);return c/(melhor.x1-melhor.x0+1)},col=x=>{let c=0;for(let y=melhor.y0;y<=melhor.y1;y++)c+=cheio(x,y);return c/(melhor.y1-melhor.y0+1)};
    for(let k=0;k<4;k++){while(melhor.y1-melhor.y0>sh/4&&lin(melhor.y0)<0.6)melhor.y0++;while(melhor.y1-melhor.y0>sh/4&&lin(melhor.y1)<0.6)melhor.y1--;
      while(melhor.x1-melhor.x0>sw/4&&col(melhor.x0)<0.6)melhor.x0++;while(melhor.x1-melhor.x0>sw/4&&col(melhor.x1)<0.6)melhor.x1--}}
  let cx=0,cy=0,cw=W0,ch=H0;const k0=W0/sw;
  if(melhor&&melhor.n>lum.length*0.25){cx=Math.max(0,Math.floor((melhor.x0-1)*k0));cy=Math.max(0,Math.floor((melhor.y0-1)*k0));cw=Math.min(W0-cx,Math.ceil((melhor.x1+2)*k0)-cx);ch=Math.min(H0-cy,Math.ceil((melhor.y1+2)*k0)-cy)}
  // 2) amplia: folha com ~2400 px de largura (limite de memória do celular)
  const k=Math.max(1,Math.min(2400/cw,3400/ch,3));const W=Math.round(cw*k),H=Math.round(ch*k);
  const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(cv,cx,cy,cw,ch,0,0,W,H);
  // 3) fundo do papel: cópia reduzida, "máximo" local (apaga o texto) e borrada; o texto é dividido por ele
  const bw=Math.max(8,Math.round(W/12)),bh=Math.max(8,Math.round(H/12));const bc=document.createElement('canvas');bc.width=bw;bc.height=bh;
  const bg=bc.getContext('2d',{willReadFrequently:true});bg.drawImage(c,0,0,bw,bh);const bi=bg.getImageData(0,0,bw,bh),b=bi.data,mx=new Uint8ClampedArray(b);
  for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){const o=(y*bw+x)*4;for(let ch_=0;ch_<3;ch_++){let v=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=Math.min(bw-1,Math.max(0,x+dx)),yy=Math.min(bh-1,Math.max(0,y+dy));v=Math.max(v,b[(yy*bw+xx)*4+ch_])}mx[o+ch_]=v}}
  bi.data.set(mx);bg.putImageData(bi,0,0);
  const fc=document.createElement('canvas');fc.width=W;fc.height=H;const fg=fc.getContext('2d',{willReadFrequently:true});fg.filter='blur(3px)';fg.imageSmoothingQuality='high';fg.drawImage(bc,0,0,W,H);
  const img=g.getImageData(0,0,W,H),d=img.data,f=fg.getImageData(0,0,W,H).data;
  // 4) contraste: o que ficar acima de ~92% do fundo vira branco (marca d'água clara); o texto, mesmo fraco, escurece
  const LO=0.58,HI=0.92,lut=new Uint8ClampedArray(256);
  for(let i=0;i<256;i++){const v=Math.min(1,Math.max(0,(i/255-LO)/(HI-LO)));lut[i]=Math.round(Math.pow(v,1.3)*255)}
  for(let i=0;i<d.length;i+=4)for(let j=0;j<3;j++)d[i+j]=lut[Math.min(255,Math.round(d[i+j]/Math.max(40,f[i+j])*255))];
  g.putImageData(img,0,0);return c}
const qualidadeOCR=d=>{const pal=(d.text||'').match(/[A-Za-zÀ-ú]{4,}/g)||[];return(d.confidence||0)*Math.min(1,pal.length/25)};
async function ocrFoto(file,pal=[]){
  const foto=await abrirFoto(file);let cv=foto;
  // 1) lê a página como está (o caso comum); só testa rotações se a leitura sair ruim
  progReq('Lendo a página…');let d=await ocrDados(cv,true);
  const palavrasDoc=x=>/ESTADO\s+DE\s+MATO\s+GROSSO|POL[ÍI]CIA|REQUISI[ÇC][ÃA]O|Delegad|COMANDO|Per[íi]cia/i.test(x.text||'');
  // 1b) leitura ruim: tenta de novo com a foto "limpa" (folha recortada, ampliada, fundo e marca d'água clareados) e fica com a melhor
  const melhorar=async()=>{if(qualidadeOCR(d)<60)try{progReq('Leitura fraca: melhorando a imagem e lendo de novo…');const cv2=melhorarFoto(cv);const d2=await ocrDados(cv2,true);
    if(qualidadeOCR(d2)>qualidadeOCR(d)||(palavrasDoc(d2)&&!palavrasDoc(d))){cv=cv2;d=d2}}catch(e){console.warn(e)}};
  await melhorar();
  const emPe=palavrasDoc(d); // palavras do documento legíveis = foto em pé
  if(qualidadeOCR(d)<55&&!emPe){const peq=reduzir(cv,1400);let melhor={ang:0,q:qualidadeOCR(await ocrDados(peq))};
    for(const ang of [90,270,180]){progReq(`Foto parece girada: testando ${ang}°…`);const q=qualidadeOCR(await ocrDados(girar(peq,ang)));if(q>melhor.q)melhor={ang,q};if(melhor.q>=60)break}
    // gira a foto original: a versão "limpa" da foto deitada pode ter perdido a parte da folha que está na sombra
    if(melhor.ang){cv=girar(foto,melhor.ang);progReq('Lendo a página…');d=await ocrDados(cv,true);await melhorar()}}
  let txt=limparOCR(d.text||'');pal.push(...palavrasOCR(d));
  // 1c) requisição da PJC sem a linha da unidade: o OCR pulou o cabeçalho pequeno entre "POLÍCIA JUDICIÁRIA CIVIL" e o título; relê só essa faixa, ampliada e sem os brasões das laterais
  try{const ls=(d.blocks||[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>p.lines||[])),a=ls.find(l=>/POL[ÍI]CIA\s+JUDICI[ÁA]RIA\s+CIVIL/i.test(l.text||'')),b=a&&ls.find(l=>l.bbox.y0>a.bbox.y0&&/REQUISI[ÇC][ÃA]O\s+DE\s+PER[ÍI]CIA/i.test(l.text||''));
    if(b&&!unidadePJC(txt.split('\n'))){progReq('Relendo o cabeçalho…');const h=a.bbox.y1-a.bbox.y0,fx=recortarFaixa(cv,a.bbox.y0-h*0.3,b.bbox.y1+h*0.2);
      for(const m of [0.2,0.25]){const c=document.createElement('canvas');c.width=Math.round(fx.width*(1-2*m));c.height=fx.height;c.getContext('2d').drawImage(fx,-Math.round(fx.width*m),0); // margem cortada de cada lado
        const dc=await ocrDados(c,true),u=unidadePJC(limparOCR(dc.text||'').split('\n'));
        if(u){pal.push(...palavrasOCR(dc));txt=txt.replace(/^.*POL[ÍI]CIA\s+JUDICI[ÁA]RIA\s+CIVIL.*$/im,l=>l+'\n'+u);break}}}}catch(e){console.warn(e)}
  // 2) 2ª leitura do bloco de assinatura (ampliada, sem a tinta da assinatura/carimbo) — só quando necessária
  try{const linhas=[];(d.blocks||[]).forEach(b=>(b.paragraphs||[]).forEach(p=>(p.lines||[]).forEach(l=>linhas.push(l))));
    const cargo=linhas.filter(l=>ehCargo(l.text||'')).pop();
    const temData=/\d{1,2}\s*de\s*[a-zç]{4,9}\s*de\s*\d{4}/i.test(txt);
    const autOk=(()=>{try{const pm=ehRequisicaoPM(txt)&&parsePM(txt),a=pm?pm.autoridade:autoridadeDoFim(txt).nome;return!!(a&&pareceNome(a))&&!(pm&&!pm.docData)}catch(e){return false}})();
    if((!autOk||ehRequisicaoBO(txt))&&(cargo||temData)){ // página com assinatura e autoridade ainda não identificada (na requisição do sistema de BO a assinatura cobre o nome: relê sempre)
      let faixa;if(cargo){const h=Math.max(20,cargo.bbox.y1-cargo.bbox.y0);faixa=recortarFaixa(semTinta(cv),cargo.bbox.y0-h*5,cargo.bbox.y1+h*1.5)}
      else faixa=recortarFaixa(semTinta(cv),cv.height*0.45,cv.height);
      progReq('Relendo o bloco da assinatura…');const df=await ocrDados(faixa,true),rod=limparOCR(df.text||'');pal.push(...palavrasOCR(df));if(rod.trim())txt+='\n\n'+RODAPE+'\n'+rod}}catch(e){console.warn(e)}
  return txt}
const RODAPE='[assinatura ampliada]';
const palavrasOCR=d=>(d.blocks||[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>(p.lines||[]).flatMap(l=>(l.words||[]).map(w=>({t:w.text,c:d.confidence<70?Math.min(w.confidence,CERTEZA_OCR-1):w.confidence}))))); // folha toda mal lida: nenhuma palavra vale como certa
/* ---- Leitura com dúvida: compara o valor de cada campo com a certeza (0 a 100) que o OCR deu às palavras de onde ele saiu ----
   Texto digitado, colado ou de PDF com texto não tem dúvida. Devolve {campo: valor}; o destaque vale enquanto o campo tiver esse valor. */
const CERTEZA_OCR=80;
function duvidasReq(r,txt,pags=reqPags){
  if(!pags.some(p=>p.pal&&p.pal.length))return{};
  const lidas=new Set(),nw=x=>semAcento(x).replace(/[^a-z0-9]/g,''),W=[];
  pags.forEach(p=>{(p.pal||[]).forEach(w=>{const k=nw(w.t);if(k)W.push({k,c:w.c})});W.push({k:'|',c:0});p.txt.split(/\s+/).forEach(x=>lidas.add(nw(x)))});
  txt.split(/\s+/).forEach(x=>{const k=nw(x);if(k&&(!lidas.has(k)||pags.some(p=>!(p.pal||[]).length&&p.txt.includes(x))))W.push({k,c:100})}); // digitado pelo perito ou vindo de PDF com texto
  const seq=(toks,igual)=>{let best=-1;for(let i=0;i+toks.length<=W.length;i++){let c=100;for(let j=0;j<toks.length&&c>=0;j++)c=igual(W[i+j].k,toks[j])?Math.min(c,W[i+j].c):-1;if(c>best)best=c}return best};
  const nome=v=>seq(nw2(v),(a,b)=>a===b||(b.length>3&&a.includes(b))),nw2=v=>v.split(/\s+/).map(nw).filter(Boolean);
  const numero=v=>{const alvo=v.replace(/\D/g,'');if(!alvo||/^20\d\d$/.test(alvo))return-1;let best=-1; // só o ano: o resto do número se perdeu
    for(let i=0;i<W.length;i++){let s='',c=100;for(let j=i;j<Math.min(W.length,i+4);j++){const d=W[j].k.replace(/\D/g,'');if(!d&&j===i)break;s+=d;c=Math.min(c,d?W[j].c:100);if(s===alvo){best=Math.max(best,c);break}if(!alvo.startsWith(s))break}}
    if(best<0&&/[A-Z]{2}/.test(v)){const n=v.match(/^\d+/);if(n)W.forEach(w=>{if(w.k.match(/^\d*/)[0]===n[0])best=Math.max(best,w.c)})} // TCO da PM ("405/1ºBPM/…"): o "º" sai diferente no OCR; vale o número principal
    return best};
  const data=v=>{const[a,m,d]=v.split('-'),mes=MESES_OCR[+m-1],P=W.filter(w=>w.k!=='de');let best=Math.max(numero(d+m+a),numero(+d+m+a),numero(+d+''+ +m+a));
    for(let i=0;i+2<P.length;i++)if(parseInt(P[i].k)===+d&&P[i+1].k.startsWith(mes)&&P[i+2].k.startsWith(a))best=Math.max(best,Math.min(P[i].c,P[i+1].c,P[i+2].c));return best};
  // unidade e destino mudam de forma ao entrar no campo (abreviaturas, "Judiciária"…): vale a pior das palavras encontradas; número de batalhão tem de aparecer
  const partes=v=>nw2(v).filter(t=>t.length>3||/\d/.test(t)).reduce((p,t)=>{const num=/^\d/.test(t),c=Math.max(-1,...W.filter(w=>num?parseInt(w.k)===parseInt(t)&&w.k.length<=t.length+1:w.k.includes(t)).map(w=>w.c));return c<0&&!num?p:Math.min(p,c)},100);
  const D={},conhecido=(v,l)=>!/\d/.test(v)&&(l||[]).some(x=>semAcento(x)===semAcento(v)),por=(k,c)=>{if(c<CERTEZA_OCR)D[k]=r[k]};
  if(r.autoridade&&r._autCortada)D.autoridade=r.autoridade;
  else if(r.autoridade&&!(conhecido(r.autoridade,cfg.delegados)&&nome(r.autoridade)>=0))por('autoridade',nome(r.autoridade));
  if(r.delegaciaTipo&&!conhecido(r.delegaciaTipo,cfg.delegacias))por('delegaciaTipo',partes(r._orgaoRaw||r.delegaciaTipo));
  if(r.municipio&&!(conhecido(r.municipio,cfg.municipios)&&nome(r.municipio)>=0))por('municipio',nome(r.municipio));
  if(r.docNumero)por('docNumero',numero(r.docNumero));
  ['docData','recebData'].forEach(k=>{if(r[k])por(k,data(r[k]))});
  ['investigados','vitimas'].forEach(k=>{if(r[k])por(k,Math.min(...r[k].split(/,\s+|\s+e\s+/).filter(Boolean).map(n=>/\s/.test(n)?nome(n):-1)))}); // uma palavra só: nome cortado ou palavras grudadas
  if(r.destino)por('destino',partes(r.destino));
  const inf=(r.infos||[]).map(x=>x.numero).filter(n=>n&&(numero(n)<CERTEZA_OCR||(r._avisos||[]).some(a=>a.includes(n))));if(inf.length)D.infos=inf;
  return D}
const MESES_OCR=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
async function ocrDados(imagem,blocos){
  if(!window.Tesseract)await carregarScript(libURL('tesseract/tesseract.min.js'));
  if(!_tess)_tess=await Tesseract.createWorker('por',1,{workerPath:libURL('tesseract/worker.min.js'),corePath:libURL('tesseract/tesseract-core-simd-lstm.wasm.js'),langPath:libURL('tessdata'),
    logger:m=>{if(m.status&&m.status!=='recognizing text')progReq(`OCR: ${m.status}${m.progress?` (${Math.round(m.progress*100)}%)`:''}`)}});
  const {data}=await _tess.recognize(imagem,{},blocos?{text:true,blocks:true}:{text:true});return data}
async function ocr(imagem,pal){const d=await ocrDados(imagem,true);pal.push(...palavrasOCR(d));return limparOCR(d.text||'')}
function extrairPdf(bytes){
  if(bytes[0]===0x25&&bytes[1]===0x50&&bytes[2]===0x44&&bytes[3]===0x46)return bytes;
  const s=new TextDecoder('latin1').decode(bytes);const i=s.indexOf('%PDF-');let e=s.lastIndexOf('%%EOF');
  if(i<0||e<i)return null;e+=5;while(e<s.length&&(s[e]==='\r'||s[e]==='\n'))e++;return bytes.slice(i,e)}
async function textoDoPdf(bytes,pal=[]){
  const lib=await pdfjs();const doc=await lib.getDocument({data:bytes.slice()}).promise;const out=[];
  for(let p=1;p<=doc.numPages;p++){
    const pg=await doc.getPage(p);const tc=await pg.getTextContent();const linhas=[];
    tc.items.forEach(it=>{if(!it.str||!it.str.trim())return;if(Math.abs(it.transform[1])>Math.abs(it.transform[0]))return; // ignora texto vertical (margem)
      const y=it.transform[5],x=it.transform[4];let l=linhas.find(l=>Math.abs(l.y-y)<3);if(!l)linhas.push(l={y,its:[]});l.its.push({x,s:it.str})});
    linhas.sort((a,b)=>b.y-a.y).forEach(l=>out.push(l.its.sort((a,b)=>a.x-b.x).map(i=>i.s).join(' ').replace(/\s+/g,' ').trim()));
  }
  let txt=out.join('\n');
  if(txt.replace(/\s/g,'').length<60){ // PDF escaneado: OCR página a página
    txt='';for(let p=1;p<=doc.numPages;p++){progReq(`PDF sem texto: fazendo OCR da página ${p}/${doc.numPages}…`);
      const pg=await doc.getPage(p);const vp=pg.getViewport({scale:2.2});const cv=document.createElement('canvas');cv.width=vp.width;cv.height=vp.height;
      await pg.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise;txt+=await ocr(cv,pal)+'\n'}}
  return txt}
let reqFila=Promise.resolve();
function renderReqPags(){
  $('#reqPags').innerHTML=reqPags.map((p,i)=>`<div class="req-pag">${p.thumb?`<img src="${p.thumb}" alt="">`:'<span style="font-size:22px">📄</span>'}<span class="nm"><b>Página ${i+1}</b> · ${esc(p.nome)}${p.lendo?' · <i>lendo…</i>':''}</span>${i>0?`<button class="sm" data-pup="${i}" title="Subir">↑</button>`:''}<button class="sm danger" data-pdel="${i}" title="Remover página">✕</button></div>`).join('');
  $('#reqLimpar').style.display=reqPags.length?'':'none';$('#reqGo').textContent=reqPags.some(p=>p.lendo)?'Minimizar (preenche sozinho)':'Preencher campos'}
function juntarPaginas(){$('#reqTxt').value=reqPags.filter(p=>!p.lendo).map(p=>p.txt.trim()).filter(Boolean).join('\n\n');mostrarResumoReq()}
function lerArquivosRequisicao(files){
  files=[...(files||[])];if(!files.length)return;
  if(location.protocol==='file:'){alert('Para ler PDF ou foto, abra o app pelo atalho "Abrir Laudos.cmd".');return}
  for(const file of files){
    const pag={nome:file.name||'foto',txt:'',lendo:true,thumb:file.type.startsWith('image/')?URL.createObjectURL(file):''};reqPags.push(pag);renderReqPags();
    reqFila=reqFila.then(async()=>{const vivo=()=>reqPags.includes(pag)||reqJobs.some(j=>j.pags.includes(pag));if(!vivo())return; // desistiu desta página antes de ela ser lida
      reqLendo=pag;progReq(`Lendo página ${(reqPags.includes(pag)?reqPags:reqJobs.find(j=>j.pags.includes(pag)).pags).indexOf(pag)+1}: ${pag.nome}…`);let erro='';
      try{
        if(file.type.startsWith('image/'))pag.txt=await ocrFoto(file,pag.pal=[]);
        else{const pdf=extrairPdf(new Uint8Array(await file.arrayBuffer()));if(!pdf)throw new Error('o arquivo não contém um PDF reconhecível');pag.txt=await textoDoPdf(pdf,pag.pal=[])}
      }catch(err){erro=String(err&&err.message||err);pag.erro=true}
      pag.lendo=false;reqLendo=null;
      if(reqPags.includes(pag)){
        if(erro)$('#reqProg').innerHTML=`<span style="color:var(--warn)">Erro ao ler "${esc(pag.nome)}": ${esc(erro)}</span>`;
        else $('#reqProg').textContent=`${reqPags.length} página(s) lida(s). Se a requisição tiver mais páginas, clique em "Adicionar página". Depois confira o resumo e clique em "Preencher campos".`;
        renderReqPags();juntarPaginas()}
      mostrarPill();const j=reqJobs.find(j=>j.pags.includes(pag));if(j&&j.pags.every(p=>!p.lendo))concluirReq(j).catch(e=>{console.error(e);aviso('Erro ao preencher a requisição: '+e.message,true)})})}
}
$('#reqDrop').onclick=()=>$('#reqFile').click();
$('#reqAddPag').onclick=()=>$('#reqFile').click();
$('#reqFoto').onclick=()=>$('#reqCam').click();
$('#reqLimpar').onclick=()=>{reqPags=[];renderReqPags();$('#reqTxt').value='';mostrarResumoReq();$('#reqProg').textContent=''};
$('#reqPags').onclick=e=>{const d=e.target.closest('[data-pdel]'),u=e.target.closest('[data-pup]');
  if(d){reqPags.splice(+d.dataset.pdel,1)}else if(u){const i=+u.dataset.pup;[reqPags[i-1],reqPags[i]]=[reqPags[i],reqPags[i-1]]}else return;renderReqPags();juntarPaginas()};
$('#reqFile').onchange=e=>{const f=[...e.target.files];e.target.value='';lerArquivosRequisicao(f)};
$('#reqCam').onchange=e=>{const f=[...e.target.files];e.target.value='';lerArquivosRequisicao(f)};
$('#reqDrop').ondragover=e=>{e.preventDefault();e.currentTarget.classList.add('over')};
$('#reqDrop').ondragleave=e=>e.currentTarget.classList.remove('over');
$('#reqDrop').ondrop=e=>{e.preventDefault();e.currentTarget.classList.remove('over');lerArquivosRequisicao(e.dataTransfer.files)};
$('#reqTxt').addEventListener('input',debounce(mostrarResumoReq,400));
document.getElementById('dlgReq').addEventListener('paste',e=>{const f=[...(e.clipboardData?.files||[])].filter(f=>f.type.startsWith('image/'));if(f.length){e.preventDefault();lerArquivosRequisicao(f)}});
function dataISO(s){const m=String(s||'').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);return m?`${m[3]}-${pad2(m[2])}-${pad2(m[1])}`:''}
function horaISO(s){const m=String(s||'').match(/(\d{1,2})\s*(?:h|:)\s*(\d{2})/i);return m?`${pad2(m[1])}:${m[2]}`:''}
function parseGenerico(txt){
  const t=txt.replace(/\r/g,'').replace(/[ \t]+/g,' ');
  const r={};
  const campo=(re)=>{const m=t.match(re);return m?m[1].trim().replace(/\s*\.$/,''):''};
  const val='[:\\-–]?\\s*([^\\n]+)';
  r.autoridade=campo(new RegExp('Autoridade(?:\\s+Requisitante)?\\s*'+val,'i'));
  r.orgao=campo(new RegExp('(?:[ÓO]rg[ãa]o|Unidade)\\s*(?:Solicitante|Requisitante|de\\s+origem)\\s*'+val,'i'));
  r.docNumero=campo(/Requisi[çc][ãa]o\s*(?:de\s*)?(?:N[ºo°.]*|n[uú]mero)?\s*[:\-–]?\s*(\d{4}\.\d+\.\d+)/i)||campo(/\b(\d{4}\.15\.\d{3,})\b/);
  const dd=t.match(/Data\s*(?:da\s+requisi[çc][ãa]o|do\s+documento(?:\s+solicitante)?|de\s+emiss[ãa]o)\s*[:\-–]?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);if(dd)r.docData=dataISO(dd[1]);
  const rc=t.match(/(?:Recebi(?:mento|do)|Data\s+de\s+entrada)[^\n\d]*(\d{1,2}\/\d{1,2}\/\d{4})(?:[^\n\d]*(\d{1,2}\s*(?:h|:)\s*\d{2}))?/i);if(rc){r.recebData=dataISO(rc[1]);if(rc[2])r.recebHora=horaISO(rc[2])}
  r.bo=campo(/(?:Boletim\s+de\s+Ocorr[êe]ncia|\bB\.?\s?O\.?)\s*(?:de\s*)?(?:N[ºo°.]*)?\s*[:\-–]?\s*(\d{4}\.\d{3,})/i);
  const pr=t.match(/\b(A\.?\s?P\.?\s?F\.?\s?D\.?|ATP|I\.?\s?P\.?|Inqu[ée]rito(?:\s+Policial)?|TCO|T\.C\.O\.)\s*(?:de\s*)?(?:N[ºo°.]*)?\s*[:\-–]?\s*(\d{2,4}\.\d+\.\d{4}\.\d+|\d[\d.\/-]{5,})/i);
  if(pr){const k=pr[1].toUpperCase().replace(/[\s.]/g,'');r.procTipo=k==='APFD'?'A.P.F.D.':k==='ATP'?'ATP':k.startsWith('TCO')?'TCO':'Inquérito Policial';r.procNumero=pr[2].replace(/\.$/,'')}
  r.investigados=campo(new RegExp('(?:Nome\\(s\\)\\s+do\\(s\\)\\s+)?(?:Investigad[oa]\\(?s?\\)?|Indiciad[oa]s?|Autuad[oa]s?|Conduzid[oa]s?|Suspeit[oa]s?|Envolvid[oa]s?)\\s*'+val,'i'));
  r.vitimas=campo(new RegExp('(?:Nome\\(s\\)\\s+da\\(s\\)\\s+)?V[ií]tima\\(?s?\\)?\\s*'+val,'i'));
  r.protocolo=campo(/(?<!Preliminar\s)Protocolo\s*(?:N[ºo°.]*)?\s*[:\-–]?\s*(\d{5,6}\/\d{4})/i);
  r.protPreliminar=campo(/Protocolo\s+Preliminar\s*(?:N[ºo°.]*)?\s*[:\-–]?\s*(\d{1,6}\/\d{4})/i);
  r.numero=campo(/\b(\d{3}\.\d\.\d{2}\.\d{4}\.\d{4}\.\d{6}-A\d{2})\b/);
  const lacres=[...t.matchAll(/lacre[^\n\d]{0,20}(\d{6,10})/gi)].map(m=>m[1]);if(lacres.length)r.lacres=[...new Set(lacres)];
  Object.keys(r).forEach(k=>{if(!r[k]||(Array.isArray(r[k])&&!r[k].length))delete r[k]});
  return r;
}
const NOMES={numero:'Nº do laudo',protocolo:'Protocolo',protPreliminar:'Protocolo preliminar',autoridade:'Autoridade',autoridadeCargo:'Cargo',orgao:'Órgão',docNumero:'Requisição nº',docData:'Data da requisição',recebData:'Data do recebimento',recebHora:'Hora do recebimento',bo:'BO',procTipo:'Tipo de procedimento',procNumero:'Nº do procedimento',investigados:'Investigado(s)',vitimas:'Vítima(s)',destino:'Destino do laudo'};
function nomeProprio(s){return String(s||'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim().split(' ').map((w,i)=>i>0&&MINUSC.has(w)?w:w.charAt(0).toLocaleUpperCase('pt-BR')+w.slice(1)).join(' ')}
function orgaoDe(raw,uf){
  raw=raw.replace(/^[^A-Za-zÀ-ú0-9]+/,'').replace(/[^A-Za-zÀ-ú0-9ºª)]+$/,'').replace(/\s+/g,' ').trim();if(cfg.orgaoMap&&cfg.orgaoMap[raw])return cfg.orgaoMap[raw];
  let m;
  const cid=x=>canonico(nomeProprio(x),cfg.municipios);
  if((m=raw.match(/^DELEGACIA (?:DE POL[ÍI]CIA (?:JUDICI[ÁA]RIA )?(?:CIVIL )?)?ESPECIALIZADA\s+(.+)$/i))){ // ex.: Especializada em Repressão a Narcóticos (de Cuiabá)
    let resto=m[1],cidade='';const cm=resto.match(/^(.+)\s+(?:DE|DO|DA)\s+(.+)$/i);
    if(cm){const c=(cfg.municipios||[]).find(x=>semAcento(x)===semAcento(cm[2]));if(c){cidade=c;resto=cm[1]}}
    return`Delegacia de Polícia Judiciária Civil Especializada ${nomeProprio(resto).replace(/^(Em|De|Do|Da)\b/,w=>w.toLowerCase())}`+(cidade?` de ${cidade}/${uf}`:'')}
  if((m=raw.match(/^CENTRAL DE FLAGRANTES? (?:DE|DO|DA) (.+)$/i)))return`Delegacia de Polícia Judiciária Civil - Central de Flagrantes de ${cid(m[1])}/${uf}`;
  if((m=raw.match(/^CENTRAL DE PLANT[ÃA]O (?:DE|DO|DA) (.+)$/i)))return`Delegacia de Polícia Judiciária Civil - Central de Plantão de ${cid(m[1])}/${uf}`;
  if((m=raw.match(/^DELEGACIA REGIONAL (?:DE POL[ÍI]CIA )?(?:CIVIL )?(?:DE|DO|DA) (.+)$/i)))return`Delegacia Regional de Polícia Judiciária Civil de ${cid(m[1])}/${uf}`;
  if((m=raw.match(/^DELEGACIA MUNICIPAL (?:DE POL[ÍI]CIA )?(?:CIVIL )?(?:DE|DO|DA) (.+)$/i)))return`Delegacia Municipal de Polícia Judiciária Civil de ${cid(m[1])}/${uf}`;
  if((m=raw.match(/^([123])[ªA]? DELEGACIA (?:DE POL[ÍI]CIA )?(?:CIVIL )?(?:DE|DO|DA) (.+)$/i)))return`${m[1]}ª Delegacia de Polícia Judiciária Civil de ${cid(m[2])}/${uf}`;
  if((m=raw.match(/^DELEGACIA (?:DE POL[ÍI]CIA )?(?:CIVIL )?(?:DE|DO|DA) (.+)$/i)))return`Delegacia de Polícia Judiciária Civil de ${cid(m[1])}/${uf}`;
  return`Delegacia de Polícia Judiciária Civil - ${nomeProprio(raw)}`}
function limparOCR(txt){ // remove "sujeira" no fim das linhas (ex.: carimbo/assinatura vertical na margem)
  return txt.split('\n').map(l=>{for(let k=0;k<3;k++)l=l.replace(/\s+(?:[^\s\wÀ-ú]+|[A-Za-zÀ-ú]|[A-Za-zÀ-ú][^\s\wÀ-ú]|\d)\s*$/,'');return l.replace(/\s+—\s+/g,' ')}).join('\n')}
function limparLinhaNome(l){ // tira sujeira do OCR: símbolos, dígitos, letras soltas
  l=String(l||'').replace(/^(?:Dr[aª]?\.?|Bel[aª]?\.?|Sr[aª]?\.?)\s+/i,'').replace(/(?<=[A-Za-zÀ-ú])0(?=[A-Za-zÀ-ú])/g,'O').replace(/(?<=[A-ZÀ-Ú])1(?=[A-ZÀ-Ú])/g,'I');
  l=l.replace(/[^A-Za-zÀ-ú' .]+/g,' ').replace(/\s+/g,' ').trim();
  const w=l.split(' ').filter(x=>x.replace(/\./g,'').length>=3||MINUSC.has(x.toLowerCase())||/^[A-ZÀ-Ú]\.$/.test(x));
  while(w.length&&MINUSC.has(w[0].toLowerCase()))w.shift();while(w.length&&MINUSC.has(w[w.length-1].toLowerCase()))w.pop();
  return w.join(' ')}
function cargoBonito(l){let c=String(l||'').replace(/[^A-Za-zÀ-ú0-9ºª' .()\/-]+/g,' ').replace(/\s+/g,' ').trim();
  const n=normOCR(c);
  if(/^delegad[oa]\s*\(?a?\)?\s*de\s*policia/.test(n)){const fem=/^delegada/.test(n);const resto=n.replace(/^delegad[oa]\s*\(?a?\)?\s*de\s*policia\s*/,'');return(fem?'Delegada':'Delegado')+' de Polícia'+(/judiciaria civil/.test(resto)?' Judiciária Civil':/civil/.test(resto)?' Civil':'')}
  c=c.replace(/^[^A-Za-zÀ-ú0-9]+/,'').replace(/^(\d)\s*[º°o]?\s+/,'$1º ');c=c===c.toUpperCase()?unidadeBonita(c):c;
  const POSTO={sgt:'Sargento',cap:'Capitão',maj:'Major',ten:'Tenente',cel:'Coronel',sd:'Soldado',cb:'Cabo',subten:'Subtenente',cmt:'Comandante'};
  return c.replace(/\b(Ten\.?\s*Cel|Subten|Sgt|Cap|Maj|Ten|Cel|Sd|Cb|Cmt)\b\.?/gi,w=>/ten\.?\s*cel/i.test(w)?'Tenente-Coronel':POSTO[w.replace('.','').toLowerCase()]||w)}
function lev(a,b){const m=a.length,n=b.length;if(!m||!n)return Math.max(m,n);let p=Array.from({length:n+1},(_,j)=>j);for(let i=1;i<=m;i++){const q=[i];for(let j=1;j<=n;j++)q[j]=Math.min(p[j]+1,q[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=q}return p[n]}
function delegadoParecido(l){ // nome da lista de delegados escrito com erros pelo OCR
  const k=normOCR(l);if(k.length<6)return'';let best='',bd=1;
  for(const n of delegadosValidos()){const kn=normOCR(n);if(kn.length<6)continue;const d=lev(k,kn)/Math.max(k.length,kn.length);if(d<bd){bd=d;best=n}}
  return bd<=0.28?best:''}
const delegadosValidos=()=>(cfg.delegados||[]).filter(n=>pareceNome(n)); // ignora textos que tenham entrado na lista por engano
/* Autoridade requisitante: só aceita NOME PRÓPRIO de pessoa. Tira títulos e cargo; se sobrar texto aleatório, procura dentro dele
   a maior sequência de palavras que seja um nome; se não houver, devolve '' (o campo fica vazio para o perito preencher). */
function nomeDaAutoridade(raw){
  raw=String(raw||'').replace(/\s+/g,' ').trim();if(!raw)return'';
  const lista=delegadosValidos(),k0=semAcento(raw);
  const exato=lista.find(n=>semAcento(n)===k0||(semAcento(n).length>6&&k0.includes(semAcento(n))));if(exato)return exato;
  let t=raw.replace(new RegExp('^'+RE_CARGO_ANTES,'i'),'').split(/\s+[-–]\s+|[,;(]/)[0];
  t=limparLinhaNome(t);
  const w=t.split(' ').filter(Boolean);let melhor='';
  for(let i=0;i<w.length;i++)for(let j=w.length;j>i+1;j--){if(j-i<=melhor.split(' ').length)break;const n=pareceNome(w.slice(i,j).join(' '));if(n){melhor=n;break}}
  if(!melhor)return'';
  return delegadoParecido(melhor)||(melhor===melhor.toUpperCase()?nomeProprio(melhor):melhor)}
function autoridadeDoFim(t){ // → {nome, cargo}: primeiro o bloco de assinatura do fim; depois qualquer nome ligado a um cargo, em qualquer parte
  const L=t.split('\n').map(l=>l.trim()).filter(l=>l&&l!==RODAPE);
  const fim=L.slice(Math.max(0,L.length-45));
  for(const tentar of [()=>autoridadeEm(fim,false),()=>autoridadeEm(L,false),()=>autoridadeNoTexto(fim.join(' ')),()=>autoridadeNoTexto(L.join(' ')),()=>autoridadeEm(fim,true)]){const r=tentar();if(r.nome)return r}
  return{nome:'',cargo:''}}
// cargo escrito junto do nome na mesma frase: "Sgt PM João da Silva", "Delegado de Polícia JOÃO…", "Capitão Fulano"
const RE_CARGO_ANTES='(?:Delegad[oa](?:\\s*\\(a\\))?(?:\\s+de\\s+Pol[íi]cia(?:\\s+Judici[áa]ria)?(?:\\s+Civil)?)?|Comandante(?:\\s+d[oa]\\s+[^,;\\n]{3,40}?)?|Subcomandante|Tenente[\\s-]+Coronel|Ten\\.?\\s*Cel\\.?|Coronel|Cel\\.?|Major|Maj\\.?|Capit[ãa]o|Cap\\.?|\\d?º?\\s*Tenente|\\d?º?\\s*Ten\\.?|Subtenente|Subten\\.?|\\d?º?\\s*Sargento|\\d?º?\\s*Sgt\\.?|Cabo|Cb\\.?|Soldado|Sd\\.?|Escriv[ãa][oa]|Investigador[a]?|Agente\\s+de\\s+Pol[íi]cia)(?:\\s+(?:PM|BM|QOPM|QPPM|PJC))?\\s*[:,\\-–]?\\s+(?:o\\s+|a\\s+)?(?:Dr[aª]?\\.?\\s+|Sr[aª]?\\.?\\s+)?';
function autoridadeNoTexto(um){
  const re=new RegExp(RE_CARGO_ANTES,'gi');let m;
  while((m=re.exec(um))){const nm=new RegExp(RE_NOME_ANY,'y');nm.lastIndex=m.index+m[0].length;const n=nm.exec(um);if(!n)continue;
    let w=n[0].split(/\s+/),nome='';while(w.length>=2&&!(nome=pareceNome(limparLinhaNome(w.join(' ')))))w.pop();
    if(nome)return{nome:delegadoParecido(nome)||(nome===nome.toUpperCase()?nomeProprio(nome):nome),cargo:cargoBonito(m[0].replace(/[:,\-–]\s*$/,'').replace(/\s+(?:o|a|Dr[aª]?\.?|Sr[aª]?\.?)\s*$/i,'').trim())}}
  return{nome:'',cargo:''}}
function autoridadeEm(fim,ehFim){
  const ok=n=>n?(n===n.toUpperCase()?nomeProprio(n):n):'';
  // 1) nome da lista de delegados que apareça no fim do documento
  const fimSA=fim.map(semAcento);
  for(let i=fim.length-1;i>=0;i--){const d=delegadosValidos().find(n=>{const k=semAcento(n);return k.length>6&&fimSA[i].includes(k)});
    if(d){const c=fim.slice(i,i+3).find(ehCargo);return{nome:d,cargo:c?cargoBonito(c):''}}}
  // 2) linha de cargo com o nome logo acima (ou na mesma linha / logo abaixo)
  for(let i=fim.length-1;i>=0;i--){const l=fim[i];if(!ehCargo(l))continue;const cargo=cargoBonito(l);
    let m=l.match(/^(?:(?:CEL|TEN\s*CEL|MAJ|CAP|\d?º?\s*TEN|SUBTEN|\d?º?\s*SGT|CB|SD)\.?\s*(?:QOPM|QPPM|PM|BM)?\s+)([A-ZÀ-Ú][A-ZÀ-Ú' ]{5,})$/i);
    if(m&&pareceNome(limparLinhaNome(m[1]))){const prox=fim[i+1]&&ehCargo(fim[i+1])?cargoBonito(fim[i+1]):cargoBonito(l.slice(0,m.index+l.length-m[1].length));return{nome:ok(pareceNome(limparLinhaNome(m[1]))),cargo:prox}}
    m=l.match(/^(.{5,60}?)\s*[-–,]\s*(?:Dr[aª]?\.?\s*)?(Delegad.*|Comandante.*|Cmt.*|Capit.*|Tenente.*|Major.*|Coronel.*|Sargento.*|Escriv.*|Investigador.*|Agente.*|(?:CAP|CEL|MAJ|TEN|SGT|SUBTEN|CB|SD)\b.*)$/i);
    if(m&&pareceNome(limparLinhaNome(m[1])))return{nome:ok(pareceNome(limparLinhaNome(m[1]))),cargo:cargoBonito(m[2])};
    for(let k=i-1;k>=Math.max(0,i-3);k--){if(ehCargo(fim[k]))continue;const bruto=fim[k];const n=pareceNome(limparLinhaNome(bruto));const dp=delegadoParecido(bruto);
      if(dp)return{nome:dp,cargo};if(n)return{nome:ok(n),cargo}}
    const abaixo=fim[i+1]&&pareceNome(limparLinhaNome(fim[i+1]));if(abaixo)return{nome:ok(abaixo),cargo}}
  if(!ehFim)return{nome:'',cargo:''};
  // 3) sem cargo legível: nome em maiúsculas nas últimas linhas
  for(let i=fim.length-1;i>=Math.max(0,fim.length-12);i--){const bruto=fim[i];const dp=delegadoParecido(bruto);if(dp)return{nome:dp,cargo:''};
    const n=pareceNome(limparLinhaNome(bruto));if(n&&n===n.toUpperCase()&&n.split(' ').length>=2&&!/posse|investigad|autuad/i.test(fim[i-1]||''))return{nome:nomeProprio(n),cargo:''}}
  return{nome:'',cargo:''}}
/* Data da requisição: no fim (local e data) ou perto do cabeçalho */
const MESES_N=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const digOCR=x=>String(x).replace(/[Oo]/g,'0').replace(/[Il|]/g,'1').replace(/S/g,'5').replace(/B/g,'8');
function datasDaLinha(l){const out=[];
  const ex=/([0-9OIl]{1,2})\s*[º°ª]?\s*d\s*[eoc]\s*([A-Za-zÀ-ú0-9]{4,10})\s*d\s*[eoc]\s*([0-9OIlS]{4})/g;let m;
  while((m=ex.exec(l))){const mes=normOCR(m[2]);let mi=MESES_N.indexOf(mes);if(mi<0){let bd=9;MESES_N.forEach((x,i)=>{const d=lev(mes,x);if(d<bd){bd=d;mi=d<=2?i:mi}})}
    const dia=+digOCR(m[1]),ano=+digOCR(m[3]);if(mi>=0&&dia>=1&&dia<=31&&ano>=2000&&ano<=2100)out.push(`${ano}-${pad2(mi+1)}-${pad2(dia)}`)}
  const nu=/(?<![\d.])([0-9OIl]{1,2})\s*[\/.\-]\s*([0-9OIl]{1,2})\s*[\/.\-]\s*((?:20)?[0-9OIl]{2})(?![\d.])/g;
  while((m=nu.exec(l))){const dia=+digOCR(m[1]),mes=+digOCR(m[2]);let ano=+digOCR(m[3]);if(ano<100)ano+=2000;if(dia>=1&&dia<=31&&mes>=1&&mes<=12&&ano>=2000&&ano<=2100)out.push(`${ano}-${pad2(mes)}-${pad2(dia)}`)}
  return out}
function dataDoDoc(t){
  const L=t.split('\n').map(l=>l.trim()).filter(l=>l&&l!==RODAPE&&!/\bNascimento\s*:/i.test(l));const hoje=new Date();const lim=`${hoje.getFullYear()+1}-12-31`;
  const valida=d=>d&&d<=lim;
  // a) linha "Cidade/UF, dd de mês de aaaa" (ou "Cidade-UF") em qualquer lugar, preferindo a última
  for(let i=L.length-1;i>=0;i--){if(/[A-Za-zÀ-ú]\s*[\/\-–]\s*[A-Z]{2}\s*[,.]?\s*(?:em\s+)?\d|,\s*(?:em\s+)?[0-9OIl]{1,2}\s*[º°]?\s*d\s*[eo]\s+[a-zç]{4}/i.test(L[i])){const d=datasDaLinha(L[i]).find(valida);if(d)return d}}
  // b) rótulos "Data:", "Emitido em", "Expedido em"
  for(const l of L){if(/\b(data|emitid[oa]|expedid[oa]|gerad[oa])\b[^0-9]{0,25}[0-9OIl]/i.test(l)){const d=datasDaLinha(l).find(valida);if(d)return d}}
  // c) últimas 15 linhas, depois primeiras 20
  for(let i=L.length-1;i>=Math.max(0,L.length-15);i--){const d=datasDaLinha(L[i]).find(valida);if(d)return d}
  for(let i=0;i<Math.min(20,L.length);i++){const d=datasDaLinha(L[i]).find(valida);if(d)return d}
  return''}
/* Unidade solicitante: delegacia, batalhão, companhia… no cabeçalho */
const RE_UNIDADE=/\b(DELEGACIA|CENTRAL DE (?:FLAGRANTES?|PLANT[ÃA]O)|BATALH[ÃA]O|\d+\s*º?\s*BPM|COMPANHIA|\d+\s*ª?\s*CIA|PELOT[ÃA]O|FOR[ÇC]A T[ÁA]TICA|ROTAM|GEFRON|N[ÚU]CLEO|DIVIS[ÃA]O|GER[ÊE]NCIA)\b/i;
const SIGLAS=new Set(['pm','bpm','cia','mt','pjc','cpa','rotam','gefron','prf','pf','ms','ii','iii','iv','vi','vii','viii','ix','x']);
function unidadeBonita(raw){return nomeProprio(raw).split(' ').map(w=>SIGLAS.has(w.toLowerCase())?w.toUpperCase():w).join(' ').replace(/(\d)\s*º\s*/g,'$1º ').replace(/(\d)\s*ª\s*/g,'$1ª ')}
/* Investigados: nomes ligados a "investigado", "autuado", "em posse de"… */
const RE_INV_ROT0='(?:Investigad[oa]s?|Autuad[oa]s?|Indiciad[oa]s?|Conduzid[oa]s?|Flagranteado|Flagranteada|Suspeit[oa]s?|Acusad[oa]s?|Denunciad[oa]s?|Infrator[a]?|Adolescente|Envolvid[oa]s?|Abordad[oa]s?|Preso|Presa|Detid[oa])';
const CONECT="(?:d[aeo]s?|e|D[AEO]S?|E)(?![A-Za-zÀ-ú'])";
const RE_NOME_CAPS="[A-ZÀ-Ú][A-ZÀ-Ú']+(?:\\s+(?:"+CONECT+"|[A-ZÀ-Ú][A-ZÀ-Ú']+(?![a-zà-ú]))){1,7}";
const RE_NOME_ANY="[A-ZÀ-Ú][A-Za-zÀ-ú']+(?:\\s+(?:"+CONECT+"|[A-ZÀ-Ú][A-Za-zÀ-ú']+)){1,7}";
function nomesApos(um,prefixo,nomeRe){ // rótulo sem diferenciar maiúsculas; o nome logo depois, com iniciais maiúsculas
  const out=[],pre=new RegExp(prefixo,'gi'),nm=new RegExp(nomeRe,'y');let m;
  while((m=pre.exec(um))){nm.lastIndex=m.index+m[0].length;const n=nm.exec(um);if(n)out.push(n[0]);if(m[0]==='')pre.lastIndex++}
  return out}
function investigadosDoTexto(t,excluir){
  const achados=[];const ex=excluir.filter(Boolean).map(semAcento);
  const add=n0=>String(n0).split(/\s*[,;]\s*|\s+(?:e|E)\s+(?=[A-ZÀ-Ú])/).forEach(n=>{let w=String(n).replace(/\s+(?:e|E)$/,'').trim().split(/\s+/);n='';
    while(w.length>=2&&!(n=pareceNome(w.join(' '))))w.pop(); // corta palavras que vieram grudadas depois do nome
    if(!n)return;const k=semAcento(n);if(ex.some(e=>e&&(e.includes(k)||k.includes(e))))return;if(!achados.some(a=>semAcento(a)===k))achados.push(n===n.toUpperCase()?nomeProprio(n):n)});
  const lista=re=>`${re}(?:\\s*,\\s*${re})*`; // "A, B e C"
  const um=t.replace(/\s*\n\s*/g,' ');
  const trat='(?:(?:o|a|sr[aª]?\\.?|senhor[a]?|nacional|indiv[íi]duo|de\\s+nome)\\s+)*';
  nomesApos(um,RE_INV_ROT0+'\\s*(?:\\(?a?s?\\)?)?\\s*[:\\-–]?\\s*'+trat,lista(RE_NOME_CAPS)).forEach(add);
  nomesApos(um,'em\\s+(?:posse|poder)\\s+d[oae]s?\\s+(?:(?:sr[aª]?\\.?|senhor[a]?|nacional|investigad[oa]|autuad[oa]|suspeit[oa]|conduzid[oa]|indiv[íi]duo|adolescente|menor|de\\s+nome)\\s+)*',lista(RE_NOME_ANY)).forEach(add);
  nomesApos(um,'(?:pertencente|apreendid[oa]s?\\s+com)\\s+(?:a[oa]?\\s+|com\\s+)?'+trat,lista(RE_NOME_CAPS)).forEach(add);
  return achados}

/* ---- Leitor específico das requisições da Polícia Militar (batalhões / companhias / NPM) ----
   A PM não tem modelo único de requisição. Formatos conhecidos:
   a) cabeçalho com a unidade, "Referência: Termo Circunstanciado de Ocorrência nº …",
      "REQUISIÇÃO DE EXAME EM DROGAS DE ABUSO Nº 170/25ªCIPM…/2ºCR/2026" e assinatura "NOME - SOLDADO PM / RG PMMT …";
   b) "ESTADO DE MATO GROSSO / POLÍCIA MILITAR", "REF.: TERMO CIRCUNSTANCIADO DE OCORRÊNCIA Nº 116/SEDE/12º BPM/3º CR/2026"
      (ou "Nº 101 NPMBEN/12ºBPM/3ºCR/2026"), assinatura "NOME – 1º Sgt PM / RG nº … PMMT" ou tabela "SD PM NOME RGPM …",
      e a unidade só no rodapé ("12º BATALHÃO DE POLÍCIA MILITAR DE SORRISO" / "NPM BOA ESPERANÇA DO NORTE").
   Tudo em "posse do (a) Sr. (a) NOME, - autor do fato". O que não for encontrado com segurança fica em branco. */
const ehRequisicaoPM=t=>(/POL[ÍI]CIA\s+MILITAR\s+DO\s+ESTADO|GROSSO\s+POL[ÍI]CIA\s+MILITAR|BATALH[ÃA]O\s+DE\s+POL[ÍI]CIA\s+MILITAR|RG\s*PMMT|RGPM\b|DROGAS\s+DE\s+ABUSO\s+N|@pm\.mt\.gov|(?:^|\n)\s*NPM\s+[A-ZÀ-Ú]{3,}/i.test(t)||/(?:^|\n)(?:.{0,5}\W)?POL[ÍI]CIA\s+MILITAR\s*(?:\n|$)/i.test(t.slice(0,500)))&&!/POL[ÍI]CIA\s+JUDICI[ÁA]RIA\s+CIVIL/i.test(t.slice(0,600));
const ACENTOS_PM={policia:'Polícia',batalhao:'Batalhão',sao:'São',guimaraes:'Guimarães',varzea:'Várzea',cuiaba:'Cuiabá',independente:'Independente',companhia:'Companhia',militar:'Militar',comando:'Comando',rondonopolis:'Rondonópolis',caceres:'Cáceres',pocone:'Poconé',barao:'Barão',melgaco:'Melgaço',instrucao:'Instrução',formacao:'Formação',aperfeicoamento:'Aperfeiçoamento',pracas:'Praças',regiao:'Região',acorizal:'Acorizal',jose:'José',joao:'João',antonio:'Antônio',leverger:'Leverger',nobres:'Nobres',diamantino:'Diamantino',sinop:'Sinop',tangara:'Tangará',primavera:'Primavera',leste:'Leste',ordinario:'Ordinário',nucleo:'Núcleo',esperanca:'Esperança'};
function tituloPM(x){return nomeProprio(x).split(' ').map(w=>ACENTOS_PM[semAcento(w)]||(SIGLAS.has(w.toLowerCase())?w.toUpperCase():w)).join(' ').replace(/(\d)\s*[ºª°]\s*/g,(m,d)=>d+m.trim().slice(-1)+' ')}
// posto/graduação por extenso ou abreviado → "1º Sargento PM", "Soldado PM"…
function cargoPM(s){
  let c=String(s||'').replace(/\s+/g,' ').trim().replace(/(OFICIAL)\s+[|l1](?=\s)/i,'$1 I').toLowerCase().replace(/sub\s*-?\s*tenente/,'subtenente').replace(/^(\d)\s*[ºª°o]?\s*/,'$1º ').replace(/\bs[e6c]t\b(?=\.?\s*pm)/,'sgt'); // "1º Set PM" = Sgt lido errado
  const AB={sd:'soldado',cb:'cabo',sgt:'sargento',subten:'subtenente',ten:'tenente',cap:'capitão',maj:'major',cel:'coronel'};
  c=c.replace(/\bten\.?\s*cel\b\.?/,'tenente-coronel').replace(/\b(sd|cb|sgt|subten|ten|cap|maj|cel)\b\.?/,w=>AB[w.replace('.','')]);
  c=c.replace(/\b(qppm|qopm|pm|bm)\b/g,w=>w.toUpperCase()).replace(/\b[a-zçãâéêíóôõú-]+/g,w=>w==='capitao'?'Capitão':w.charAt(0).toUpperCase()+w.slice(1));
  if(!/\b(PM|BM|QPPM|QOPM)$/.test(c))c+=' PM';return c}
const POSTO_PM='(?:\\d\\s*[ºª°o]?\\s*)?(?:SOLDADO|CABO|SARGENTO|SUB\\s*-?\\s*TENENTE|TENENTE[\\s-]*CORONEL|TENENTE|CAPIT[ÃA]O|MAJOR|CORONEL|ASPIRANTE|ALUNO\\s+OFICIAL(?:\\s+(?:III|II|I|IV|\\||l|1)(?=\\s))?|TEN\\.?\\s*CEL|SUBTEN|SGT|S[E6C]T(?=\\.?\\s*PM)|SD|CB|CAP|TEN|MAJ|CEL)\\.?(?:\\s*(?:QPPM|QOPM|PM|BM))?';
function autoridadePM(L){
  // o OCR gruda palavras ("MagnoFelix"); sobra antes do nome = começo coberto pela assinatura: o nome pode estar cortado
  const soltar=x=>x.replace(/([a-zà-ú]{2})(?=[A-ZÀ-Ú][a-zà-ú]{2})/g,'$1 ');
  const cortado=(linha,nome)=>{const i=semAcento(linha).indexOf(semAcento(nome).split(' ')[0]);return i>0&&/[A-Za-zÀ-ú0-9=_~]/.test(linha.slice(0,i).replace(/\b(?:Dr|Sr)[aª]?\b/gi,''))};
  const comPosto=l=>{ // "NOME - SOLDADO PM", "Nome – 1º Sgt PM"
    const mm=l.match(new RegExp('^(.{5,70}?)\\s*(?:[-–—]\\s*|\\s)(?<![A-Za-zÀ-ú])('+POSTO_PM+')\\s*(?=$|[\\/,;]|RG\\b|Mat)','i'));if(!mm)return null;
    const nome=pareceNome(limparLinhaNome(soltar(mm[1]).replace(/[!|]/g,'')));if(!nome)return null;
    return{nome:delegadoParecido(nome)||(nome===nome.toUpperCase()?nomeProprio(nome):nome),cargo:cargoPM(mm[2]),cortado:cortado(soltar(mm[1]),nome)}};
  // 1) linha "NOME - POSTO"
  for(const l of L){const r=comPosto(l);if(r)return r}
  // 2) nome na linha logo acima de "RG nº 883.462 PMMT"
  for(let i=1;i<L.length;i++){if(!/^\W*RG\s*(?:PM)?\s*n?[ºo°.]*\s*[\d.]{5,}\s*(?:PM\s*MT|PMMT)/i.test(L[i]))continue;
    const nome=pareceNome(limparLinhaNome(soltar(L[i-1])));if(nome)return{nome:delegadoParecido(nome)||(nome===nome.toUpperCase()?nomeProprio(nome):nome),cargo:'',cortado:cortado(soltar(L[i-1]),nome)}}
  // 3) tabela de policiais / assinatura de próprio punho: "SD PM MOURA RGPM 888.256", "SD PM - MOURA MATRÍCULA: …" (nome de guerra)
  for(const l of L){const m=l.match(/\b((?:\d\s*[ºª°]?\s*)?(?:SD|CB|SGT|SUBTEN|TEN|CAP|MAJ|CEL))\s*\.?\s*PM\s*[-–]?\s*([A-ZÀ-Ú]{3,}(?:\s+(?:D[AEO]S?\s+)?[A-ZÀ-Ú]{3,}){0,3})(?:\s+[A-Z])?\s*(?:RG\s*PM|RGPM|MATR)/);
    if(!m)continue;const w=m[2].split(/\s+/);if(w.some(x=>NAO_NOME.has(semAcento(x))))continue;
    return{nome:delegadoParecido(m[2])||nomeProprio(m[2]),cargo:cargoPM(m[1])}}
  return{nome:'',cargo:''}}
function parsePM(t){
  const r={},av=[],L=t.split('\n').map(l=>l.trim()).filter(l=>l&&l!==RODAPE),um=L.join(' ');let m;
  const muni=x=>(cfg.municipios||[]).find(c=>semAcento(c)===semAcento(x));
  const muniQuase=x=>{const w=semAcento(x).split(/\s+/);while(w.length>1&&w[w.length-1].length<=2)w.pop();const k=w.join(' '); // "CUIAB TM" = Cuiabá com a última letra perdida e sujeira no fim
    return k.length<5?'':(cfg.municipios||[]).find(c=>lev(k,semAcento(c))<=1)||''};
  // ---- números: TCO (REF.:, título e corpo) e requisição. O OCR erra dígitos, então os números são "votados".
  const normSuf=s=>s.replace(/\s+/g,'').replace(/[*°'’]/g,'º').replace(/(\d)o(?=[A-Z])/g,'$1º').replace(/º2(?=[A-Z])/g,'º').replace(/[.,'’]+$/,'');
  // sufixos válidos: 1ºBPM/1ºCR/2026, 25ªCIPM/2ºCR/2026, SEDE/12ºBPM/3ºCR/2026, 3ºBPM/2026, RPMONCUIABA/CPE/2026, QCG/2026
  const okSuf=s=>/^[A-ZÀ-Ú]{2,12}\/\d{1,2}º[A-Z]{2,5}\/\d{1,2}º[A-Z]{2,3}\/\d{4}$/.test(s)||/^\d{1,2}[ºª][A-ZÀ-Ú]{2,}\/\d{1,2}º[A-Z]{1,4}\/\d{4}$/.test(s)||/^\d{1,2}[ºª][A-Z]{2,6}\/\d{4}$/.test(s)||/^[A-ZÀ-Ú]{3,15}\/CPE\/\d{4}$/.test(s)||/^[A-Z]{2,8}\/\d{4}$/.test(s);
  const RE_NUM='\\s*(?:N[ºo°.]*\\s*)?(\\d{1,5})\\s*\\/?\\s*((?:[A-ZÀ-Ú0-9ºª°*][A-ZÀ-Ú0-9ºª°* ]{0,48}?\\s*\\/\\s*){1,4}(?:ANO\\s*,\\s*)?\\d{4})';
  const cands=[];let primeiroRef=true;
  for(const x of um.matchAll(new RegExp('(CIRCUNSTANCIADO\\s+(?:[^\\s\\d]{1,3}\\s+)?DE\\s+OCORR[ÊE]NCIA|\\bT\\.?\\s?C\\.?\\s?O\\.?(?=\\s*N)|\\bTOCO(?=\\s*N))'+RE_NUM,'gi'))){
    const tipo=/CIRCUNST/i.test(x[1])?(primeiroRef?'ref':'corpo'):'tco';if(/CIRCUNST/i.test(x[1]))primeiroRef=false;
    cands.push({tipo,num:x[2],suf:normSuf(x[3])})}
  let tit=um.match(new RegExp('REQUISI[ÇC][ÃA]O\\s+DE\\s+EXAME(?:\\s+EM\\s+DROGAS)?(?:\\s+DE\\s+ABUSO)?\\s*N[ºo°.]*'+RE_NUM.replace('(?:N[ºo°.]*\\s*)?',''),'i'));
  if(!tit){const w=um.match(/REQUISI[ÇC][ÃA]O\s+DE\s+EXAME[^\n]{0,40}?N[ºo°.]*([\s\S]{0,90})/i); // título quebrado pelo OCR: "Nº 405 - dB 2º 405/1º2BPM/1ºCR/2026"
    const x=w&&w[1].match(/(\d{1,5})\s*\/\s*((?:[A-Z0-9ºª°*'][A-Z0-9ºª°*' ]{0,20}?\/\s*){1,3}\d{4})/i);if(x)tit=[x[0],x[1],x[2]]}
  if(tit)cands.push({tipo:'titulo',num:tit[1],suf:normSuf(tit[2])});
  const suf1=s=>s.replace(/^(\d+)º(?=C?I?CIPM|CIA|CIPM|COMPANHIA)/,'$1ª'); // companhia é feminino
  if(cands.length){
    const votos={};cands.forEach(c=>{const k=+c.num;votos[k]=(votos[k]||0)+1});
    const pri={ref:0,titulo:1,tco:2,corpo:3};const ord=[...cands].sort((a,b)=>(votos[+b.num]-votos[+a.num])||(pri[a.tipo]-pri[b.tipo]));
    const num=ord[0].num,mesmos=cands.filter(c=>+c.num===+num);
    let suf=(mesmos.find(c=>okSuf(c.suf))||mesmos.find(c=>!/ANO,/.test(c.suf))||mesmos[0]).suf;
    // sigla da unidade diferente na mesma folha (NEMBEN e NPMBEN): fica a que começa com NPM, que é Núcleo de Polícia Militar
    const sig=s=>(s.match(/^[A-ZÀ-Ú]{3,}(?=\/)/)||[''])[0],sigs=[...new Set(mesmos.map(c=>sig(c.suf)).filter(Boolean))],npmS=sigs.find(x=>x.startsWith('NPM'));
    if(npmS&&sig(suf)&&!sig(suf).startsWith('NPM')&&lev(sig(suf),npmS)<=2)suf=npmS+suf.slice(sig(suf).length);
    const tco=`${num}/${suf1(suf)}`;r.infos=[{tipo:'Termo Circunstanciado de Ocorrência',numero:tco}];r._tcoSuf=suf;
    const nums=[...new Set(cands.filter(c=>c.tipo!=='titulo').map(c=>+c.num))]; // o nº da requisição (título) é outro número: não entra na comparação
    if(nums.length>1)av.push(`a requisição traz números de TCO diferentes (${nums.join(', ')}); foi usado o ${tco} — confira`);
    if(sigs.length>1)av.push(`a sigla da unidade aparece de formas diferentes na requisição (${sigs.join(', ')}); foi usado o TCO ${tco} — confira`);
    if(!okSuf(suf))av.push(`o nº do TCO (${tco}) parece ter erro de leitura — confira`);
    if(tit){const ts=normSuf(tit[2]);r.docNumero=+tit[1]===+num?tco:`${+tit[1]}/${suf1(okSuf(ts)?ts:suf)}`}} // sufixo ilegível no título: usa o do TCO (mesma unidade)
  // ---- autor do fato: "em posse do (a) Sr. (a) NOME, - autor do fato"
  // um ou vários autores: "Sr. (a) FULANO, - autor do fato" / "Srs. FULANO, BELTRANO e CICRANO, autores do fato"
  if((m=um.match(/posse\s+d[oa]s?\s*\(?\s*a?s?\s*\)?\s*S\s*[re]\s*[aª]?s?\s*[.,]?\s*\(?\s*a?s?\s*\)?\s*[|:;\s]*([A-Za-zÀ-ú' ,]{5,300}?)\s*,\s*[-–—]?\s*(?:autor|autora|autores|portador|qualificad|adolescente|menor)/i))){
    const ns=listaNomes(m[1]);if(ns.length)r.investigados=juntar(ns.map(n=>nomeProprio(n)))}
  if(!r.investigados){const ns=nomesApos(um,'posse\\s+d[oa]s?\\s*\\(?\\s*a?\\s*\\)?\\s*S\\s*[re]\\s*[.,]?\\s*\\(?\\s*a?\\s*\\)?\\s*[|:;\\s]*',RE_NOME_ANY);
    for(const n0 of ns){let w=n0.split(/\s+/),n='';while(w.length>=2&&!(n=pareceNome(w.join(' '))))w.pop();if(n){r.investigados=nomeProprio(n);break}}}
  // ---- autoridade (quem assina)
  const a=autoridadePM(L);if(a.nome){r.autoridade=a.nome;if(a.cargo)r.autoridadeCargo=a.cargo;if(a.cortado)r._autCortada=true}
  // ---- data do documento: "Sorriso-MT, 10 de agosto de 2026" (tolerante a erros do OCR no mês)
  const lim=`${new Date().getFullYear()+1}-12-31`;
  // a leitura da folha inteira vale mais que a releitura da assinatura, que só entra se a primeira não trouxe a data
  const dataEm=X=>{for(let i=X.length-1;i>=0&&!r.docData;i--){if(!/MT\s*[,.]\s*(?:em\s+)?[0-9OIl]{1,2}\s*[º°]?\s*d/i.test(X[i]))continue;const d=datasDaLinha(X[i]).find(x=>x<=lim);if(d)r.docData=d}};
  t.split(RODAPE).forEach(p=>dataEm(p.split('\n')));
  // cidade da linha da data (reserva para o município)
  let cidData='';if((m=um.match(/([A-ZÀ-Ú][A-Za-zÀ-ú ]{2,40}?)\s*[-–\/]\s*MT\s*[,.]\s*(?:em\s+)?\d{1,2}\s*[º°]?\s*d/))){
    const w=m[1].trim().split(/\s+/);for(let k=0;k<w.length&&!cidData;k++){const c=w.slice(k).join(' ');if(muni(c))cidData=muni(c)}
    if(!cidData&&/^[A-ZÀ-Ú][a-zà-ú]{2,}(?:\s+(?:d[aeo]s?|[A-ZÀ-Ú][a-zà-ú]{2,})){0,4}$/.test(m[1].trim()))cidData=m[1].trim()}
  // ---- unidade: 1º no cabeçalho (antes do "Referência"/"REF.:"); senão no rodapé; senão pelo nº do TCO
  const iRef=L.findIndex(l=>/^\W*(?:RE+F\b|Refer[êe]ncia)|TERMO\s+CIRCUNSTANCIADO/i.test(l)),cab=L.slice(0,iRef>0?iRef:12);
  const iUni=cab.map((l,k)=>/COMPANHIA|BATALH|REGIMENTO|PELOT|ROTAM|FOR[ÇC]A\s+T[ÁA]TICA|GEFRON|CIPM|\bBPM\b|ESCOLA|DIRETORIA|ACADEMIA|CORREGEDORIA|COMANDO\s+ESPECIALIZADO/i.test(l)&&!/COMANDO\s+REGIONAL|TERMO|OCORR|REQUISI/i.test(l)?k:-1).filter(k=>k>=0).pop()??-1; // a unidade mais específica (última linha)
  if(iUni>=0){
    const maius=(l,ini)=>{const w=l.replace(/[“”"'|]/g,' ').split(/\s+/).filter(Boolean),o=[];let k=0;
      if(ini){k=w.findIndex(x=>/^\d+[ºª°2o]?$/.test(x)||/^\d+[ºª°]/.test(x));if(k<0)k=w.findIndex(x=>/^[A-ZÀ-Ú]{3,}$/.test(x));if(k<0)return''}
      else while(k<w.length&&!/^[A-ZÀ-Ú-]{2,}$|^-$/.test(w[k]))k++;
      for(;k<w.length;k++){const x=w[k];if(/^[A-ZÀ-Ú]{2,}$|^-$|^\d+[ºª°2o]?$|^\d+[ºª°]/.test(x)||(o.length&&/^(DE|DO|DA|DOS|DAS|E)$/.test(x)))o.push(x);else break}
      return o.join(' ')};
    let uni=maius(cab[iUni],true);const prox=cab[iUni+1];
    if(prox&&!/Refer[êe]ncia|COMANDO\s+REGIONAL/i.test(prox)&&(/[-–]\s*\S*$|\b(?:DE|DO|DA|DOS|DAS|E)\s*$/.test(cab[iUni])||/^\W*[a-z]?\s*[A-ZÀ-Ú]{3,}/.test(prox))){const c=maius(prox,false);if(c)uni+=' '+c}
    uni=uni.replace(/^(\d+)\s*[º°o2]?\s*(?=COMPANHIA|CIA\b)/,'$1ª ').replace(/^(\d+)\s*[ª°o2]?\s*(?=BATALH|PELOT)/,'$1º ').replace(/\s+/g,' ').trim();
    const partes=uni.split(/\s+-\s+/);let mun='';
    if(partes.length>1){const ult=partes[partes.length-1];const c=muni(ult)||muniQuase(ult);if(c){mun=c;partes.pop()}}
    const semNum=/^(?:BATALH|COMPANHIA|PELOT)/i.test(uni)&&/\d{1,2}º\s*(?:BPM|CIPM|CIA)/.test(r._tcoSuf||''); // OCR perdeu o nº da unidade: usa o do TCO
    if(uni&&!semNum){r._orgaoRaw=uni;r.delegaciaTipo=partes.map(tituloPM).join(' - ');if(mun)r.municipio=mun;else r._munFora=true}}
  if(!r.delegaciaTipo&&(/REGIMENTO\s+DE\s+POLICIAMENTO\s+MONTADO/i.test(um)||/^RPMON/.test(r._tcoSuf||''))){ // cabeçalho ilegível: rodapé ou sigla do TCO
    r._orgaoRaw=r.delegaciaTipo='Regimento de Policiamento Montado';if(cidData)r.municipio=cidData}
  if(!r.delegaciaTipo){
    let bpm='',cidBpm='',npm='';
    for(const l of L){
      if(!bpm&&(m=l.match(/(\d{1,2})\s*[º°ª*o]?\s*BATALH[ÃA]O\s+DE\s+POL[ÍI]CIA\s+MILITAR(?:\s+(?:DE|DO|DA)\s+([A-ZÀ-Ú][A-ZÀ-Ú ]{2,40}))?/i))){bpm=m[1];if(m[2]){const c=soMaiusculas(m[2]);if(muni(c))cidBpm=muni(c)}r._orgaoRaw=l}
      if(!npm&&(m=l.match(/^(?:.{0,8}\W)?(?:NPM|N[ÚU]CLEO\s+DE\s+POL[ÍI]CIA\s+MILITAR)\s+(?:D[EOA]\s+)?([A-ZÀ-Ú][A-ZÀ-Ú ]{2,40})/))){const c=soMaiusculas(m[1]).replace(/\s+(?:DE|DO|DA|DOS|DAS|E)$/,'');if(c.split(' ').every(x=>x.length>=2))npm=muni(c)||nomeProprio(c)}}
    const s=r._tcoSuf||'';
    if(!bpm&&(m=s.match(/(\d{1,2})º\s*BPM/)))bpm=m[1];
    const ehNpm=!!npm||/(?:^|\/)NPM/.test(s);
    if(bpm||ehNpm){
      r.delegaciaTipo=[bpm?`${bpm}º Batalhão de Polícia Militar`:'',ehNpm?'Núcleo de Polícia Militar':''].filter(Boolean).join(' - ');
      const mun=npm||(ehNpm?cidData:cidBpm||cidData);if(mun)r.municipio=mun}}
  if(!r.municipio&&cidData&&r.delegaciaTipo)r.municipio=cidData;
  if(r.delegaciaTipo)r.orgao=r.municipio&&!r._munFora?`${r.delegaciaTipo} de ${r.municipio}/${cfg.uf||'MT'}`:r.delegaciaTipo;
  // carimbo "RECEBIDO - DMLF 01 DEZ 2026" (quando legível)
  const MES3=['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
  if((m=um.match(/RECEBIDO[^0-9]{0,30}(\d{1,2})\s*(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\w*\.?\s*(\d{4})/i)))r.recebData=`${m[3]}-${pad2(MES3.indexOf(m[2].toUpperCase())+1)}-${pad2(m[1])}`;
  delete r._tcoSuf;delete r._munFora;if(av.length)r._avisos=av;
  return r}
/* ---- Leitor específico das requisições da Polícia Judiciária Civil (sistema, 1 a 3 páginas) ----
   Campos rotulados: "Nome:", "Autuado: … [PRESO]", "Procedimento:", "Boletim de Ocorrência:", "Vítima:";
   unidade no cabeçalho (DELEGACIA… / CENTRAL DE FLAGRANTES…) e "Cidade/MT, 1 de dezembro de 2026." */
const ehRequisicaoPJC=t=>/POL[ÍI]CIA\s+JUDICI[ÁA]RIA\s+CIVIL/i.test(t)&&/REQUISI[ÇC][ÃA]O\s+DE\s+PER[ÍI]CIA/i.test(t);
const RE_ROTULO=/^[A-Za-zÀ-ú()\/ ]{3,32}:/; // linha que começa um novo campo rotulado
function soMaiusculas(x){ // mantém as palavras em MAIÚSCULAS do início e para no primeiro "lixo" do OCR
  const w=String(x||'').replace(/[“”"|»«]/g,' ').split(/\s+/).filter(Boolean),o=[];
  for(const p of w){if(/^[A-ZÀ-Ú][A-ZÀ-Ú'.-]*$/.test(p)||(o.length&&/^(e|E|DE|DA|DO|DOS|DAS|A|EM)$/.test(p)))o.push(p);else break}
  return o.join(' ')}
/* Vários nomes num campo: "FULANO [PRESO], BELTRANO [SOLTO] e CICRANO" → ['Fulano','Beltrano','Cicrano'] (só o que parecer nome de pessoa) */
function listaNomes(x){
  const out=[];
  String(x||'').replace(/\[[^\]]*\]?/g,',').replace(/\([^)]*\)/g,' ').split(/\s*[,;]\s*|\s+(?:e|E)\s+(?=[A-ZÀ-Ú])/).forEach(p=>{
    p=p.replace(/^[^A-Za-zÀ-ú]+/,'').replace(/\s+(?:e|E)$/,'').trim();if(!p)return;
    let w=(p===p.toUpperCase()?soMaiusculas(p):p).split(/\s+/).filter(Boolean),n='';
    while(w.length>=2&&!(n=pareceNome(limparLinhaNome(w.join(' ')))))w.pop();
    if(n){n=n===n.toUpperCase()?nomeProprio(n):n;if(!out.some(o=>semAcento(o)===semAcento(n)))out.push(n)}});
  return out}
function valorRotulo(L,re,continua){ // valor de "Rótulo: valor", com linhas de continuação opcionais
  for(let i=0;i<L.length;i++){const m=L[i].match(re);if(!m)continue;let v=m[1].trim();
    if(continua)for(let k=i+1;k<L.length&&k<=i+4&&!RE_ROTULO.test(L[k]);k++){const lk=L[k].replace(/^[^A-ZÀ-Ú\[,]*/,'');const c=soMaiusculas(lk.replace(/^[\[,\s]+(?:PRES[OA]|SOLT[OA])?\]?[,\s]*/,''));if(!c&&!/^[\[,]/.test(lk))break;v+=' '+lk}
    return v}return''}
function unidadePJC(L){for(const l of L){const u=l.match(/\b((?:DELEGACIA|CENTRAL\s+DE\s+(?:FLAGRANTES?|PLANT[ÃA]O))\b.*)$/);if(u){const c=soMaiusculas(u[1]);if(c.split(' ').length>=3)return c}}return''}
// "A.A.F.A.I." (procedimento de adolescente) como o OCR costuma ler: "A.A.F.AL", "A.A.FAL.", "AAFAI"
const RE_AAFAI=/^A[\s.,]*A[\s.,]*F[\s.,]*A[\s.,]*[IL1l|](?=[\s.,]*(?:N[ºo°.]*\s*)?\d)[\s.,]*(?:N[ºo°.]*\s*)?(\d[\d.,\/-]*\d)/i;
const pontosNum=x=>x.replace(/(\d),(?=\d)/g,'$1.'); // "111,1.2026.222": o OCR troca ponto por vírgula
function parsePJC(t){
  const r={},L=t.split('\n').map(l=>l.trim()).filter(l=>l&&l!==RODAPE),um=L.join(' ');let m;
  // autuado(s): campo "Autuado:" (pode ter vários nomes e continuar na linha de baixo); reserva: "Nome:"
  let aut=valorRotulo(L,/^.{0,4}?Autuad[oa]\(?s?\)?\s*:\s*(.+)$/i,true);
  let nomes=listaNomes(aut);
  // OCR em colunas (rótulos de um lado, valores do outro): a lista de autuados é o bloco em MAIÚSCULAS que termina em [PRESO]/[SOLTO]
  let iTag=-1;
  if(!nomes.length){iTag=L.findIndex(l=>/\[\s*(PRES[OA]S?|SOLT[OA]S?)\b/i.test(l));
    if(iTag>=0){let k=iTag,bloco=[L[iTag]];while(k>0&&k>iTag-4&&/^[^a-zà-ú\d]*[A-ZÀ-Ú]{2,}[A-ZÀ-Ú ,'\[\]-]*$/.test(L[k-1])&&!RE_ROTULO.test(L[k-1])){k--;bloco.unshift(L[k])}
      nomes=listaNomes(bloco.join(' '))}}
  if(!nomes.length){ // reserva: todos os "Nome:" das seções de pessoa (exceto as de vítima)
    L.forEach((l,i)=>{const mm=l.match(/^.{0,4}?Nome\s*:\s*(.+)$/i)||l.match(/^.{0,4}?Nome[ .;]+([A-ZÀ-Ú]{3,} .+)$/);if(!mm)return;const ctx=L.slice(Math.max(0,i-3),i).join(' ');if(/V[íi]tima/i.test(ctx))return;
      listaNomes(soMaiusculas(mm[1])).forEach(n=>{if(!nomes.some(x=>semAcento(x)===semAcento(n)))nomes.push(n)})})}
  if(nomes.length)r.investigados=juntar(nomes);
  // procedimento e BO (corrige confusões comuns do OCR: I.P. → LP./1P, ponto perdido no nº do BO)
  const proc=pontosNum(valorRotulo(L,/^.{0,4}?Procedimento\s*:\s*(.+)$/i,false));
  if((m=proc.match(RE_AAFAI))){r.procTipo='A.A.F.A.I.';r.procNumero=m[1]}
  else if((m=proc.match(/^(A\.?\s?P\.?\s?F\.?\s?D\.?|ATP|[IL1l]\.?\s?P\.?|Inqu[ée]rito(?:\s+Policial)?|TCO|T\.C\.O\.?)\s*(?:N[ºo°.]*)?\s*([\d][\d.\/-]*\d)/i))){
    const k=m[1].toUpperCase().replace(/[\s.]/g,'');r.procTipo=k==='APFD'?'A.P.F.D.':k==='ATP'?'ATP':k.startsWith('TCO')?'TCO':'Inquérito Policial';r.procNumero=m[2]}
  let bo=valorRotulo(L,/^.{0,4}?Boletim\s+de\s+Ocorr[êe]ncia\s*:\s*(.+)$/i,false);
  if(bo){bo=bo.replace(/^BO\s*/i,'').replace(/^[1l]P\b/,'IP');const b=bo.match(/^((?:[A-Z]{1,4}\s+)?[\d][\d.\/-]*\d)/);bo=b?b[1]:'';
    if(/^\d{10,}$/.test(bo))bo=bo.slice(0,4)+'.'+bo.slice(4);if(bo&&!/^IP\b/i.test(bo))r.bo=bo} // "BO" que começa com IP é nº de inquérito: ignorado
  const inf=[];if(r.bo)inf.push({tipo:'Boletim de Ocorrência',numero:r.bo});if(r.procNumero)inf.push({tipo:r.procTipo,numero:r.procNumero});if(inf.length)r.infos=inf;
  // vítima (quando informada)
  let vitBr=valorRotulo(L,/^.{0,4}?V[íi]tima\(?s?\)?[ \t]*:[ \t]*(.+)$/i,true);
  // OCR em colunas: rótulo "Vítima:" sozinho → o valor é a linha em MAIÚSCULAS logo depois da lista de autuados
  if(!vitBr&&iTag>=0&&L.some(l=>/^.{0,4}?V[íi]tima\(?s?\)?\s*:\s*$/i.test(l))){const prox=L[iTag+1]||'';if(/^[A-ZÀ-Ú][A-ZÀ-Ú ,'-]{3,80}$/.test(prox)&&!RE_ROTULO.test(prox))vitBr=prox}
  const vit=soMaiusculas(vitBr);
  if(vit&&!/N[ÃA]O\s+(CONSTA|INFORMAD|DECLARAD)/.test(vit)){const vs=listaNomes(vitBr);r.vitimas=vs.length?juntar(vs):nomeProprio(vit)} // termo que não é nome (ex.: A Sociedade) entra como está
  // unidade: a primeira ocorrência legível de DELEGACIA… / CENTRAL DE FLAGRANTES… / CENTRAL DE PLANTÃO…
  let uni=unidadePJC(L);
  // cidade da data ("Cuiabá/MT, 1 de dezembro de 2026")
  let cidData='';if((m=um.match(/([A-ZÀ-Ú][A-Za-zÀ-ú ]{2,40})\s*\/\s*MT\s*,\s*\d{1,2}\s*de\s*[a-zç]+/i))){const w=m[1].trim().split(/\s+/);for(let k=0;k<w.length&&!cidData;k++){const c=w.slice(k).join(' ');if((cfg.municipios||[]).some(x=>semAcento(x)===semAcento(c)))cidData=canonico(c,cfg.municipios)}}
  if(uni){
    // tira lixo do fim procurando um município válido depois do último "DE/DO/DA"
    const w=uni.split(' ');let ok=false;
    for(let fim=w.length;fim>2&&!ok;fim--)for(let k=fim-1;k>0&&!ok;k--){if(!/^(DE|DO|DA)$/.test(w[k-1]))continue;const c=w.slice(k,fim).join(' ');
      if((cfg.municipios||[]).some(x=>semAcento(x)===semAcento(c))){uni=w.slice(0,fim).join(' ');ok=true}}
    const org=orgaoDe(uni,cfg.uf||'MT');r._orgaoRaw=uni;
    if(/\/[A-Z]{2}$/.test(org))r.orgao=org;
    else if(/ESPECIALIZADA|REPRESS|DEFESA|PROTE[ÇC][ÃA]O|HOMIC|ROUBO|FURTO|MULHER|CRIAN|IDOSO/i.test(uni)){const tipo=tituloPM(uni).replace(/\bEm\b/g,'em').replace(/\bA\b/g,'a').replace(/\bE\b/g,'e');r.orgao=cidData?`${tipo} de ${cidData}/${cfg.uf||'MT'}`:tipo}
    else r.orgao=org;
    const mm=r.orgao.match(/^(.+) de ([^\/]+)\/[A-Z]{2}$/);if(mm&&(cfg.municipios||[]).some(x=>semAcento(x)===semAcento(mm[2]))){r.delegaciaTipo=mm[1];r.municipio=mm[2]}else{r.delegaciaTipo=r.orgao;if(cidData)r.municipio=cidData}}
  return r}
/* ---- Requisição impressa pelo sistema de Boletim de Ocorrência da PJC (ex.: DRE – Repressão a Entorpecentes) ----
   Texto datilografado, marca d'água diagonal. Cabeçalho "DEL. POL. ESP. REPRESSÃO A ENTORPECENTES" e "BOLETIM DE OCORRÊNCIA - Nº: 2026.123456";
   "REQUISIÇÃO Número: 1234567890/2026/1020112/MT", "IMPRESSÃO: dd/mm/aaaa"; "Nome do(s) Investigado(s):" com o nome na linha de baixo;
   "Número Boletim de Ocorrência: …"; assinatura "NOME / Delegado(a) de Polícia Judiciária Civil"; rodapé com o endereço da unidade
   ("… - BAIRRO: … / CUIABA - MATO GROSSO") e "Documento assinado eletronicamente por …" (quem registrou o BO: NÃO é a autoridade).
   Lacres, local do fato e carimbo de recebimento são ignorados de propósito. */
const ehRequisicaoBO=t=>/REQUISI[ÇC][ÃA]O\s*N[úuü]mero\s*[:;.]?\s*[\dOIl]{6,}\s*\//i.test(t)&&/POL[ÍI]CIA\s+JUDICI[ÁA]RIA\s+CIVIL|BOLETI[MN]\s+DE\s+OCORR/i.test(t)&&!/REQUISI[ÇC][ÃA]O\s+DE\s+PER[ÍI]CIA/i.test(t);
function votarNumero(cands){ // várias leituras do mesmo número (OCR erra dígitos diferentes em cada uma): vence o dígito mais votado em cada posição
  const v=cands.map(c=>c.replace(/\s/g,'')).filter(Boolean);if(!v.length)return'';const n=v[0].length;if(v.some(c=>c.length!==n))return v.find(c=>/^\d+$/.test(c))||'';
  let out='';for(let i=0;i<n;i++){const cont=new Map();v.forEach(c=>{if(/\d/.test(c[i]))cont.set(c[i],(cont.get(c[i])||0)+1)});let best='',bn=0;cont.forEach((q,d)=>{if(q>bn){bn=q;best=d}});if(!best)return'';out+=best}
  return out}
function parseReqBO(t){
  const r={},L=t.split('\n').map(l=>l.trim()).filter(l=>l&&l!==RODAPE),um=L.join(' ');let m;
  if((m=um.match(/REQUISI[ÇC][ÃA]O\s*N[úuü]mero\s*[:;.]?\s*([\dOIl]{6,}\s*\/\s*\d{4}\s*\/\s*[\dOIl]{3,}\s*\/\s*[A-Z]{2})/i))){const x=m[1].replace(/\s+/g,'');r.docNumero=digOCR(x.slice(0,-3))+x.slice(-3)}
  r.docTipo='Requisição';
  const imp=L.find(l=>/^IMPRESS[ÃA]O\s*[:;.]/i.test(l));if(imp){const d=datasDaLinha(imp)[0];if(d)r.docData=d}
  // BO: aparece até 3 vezes (cabeçalho, corpo e rodapé); cada leitura do OCR erra um dígito diferente → votação
  const bos=[]; // ordem: rodapé (fonte comum, lida melhor), corpo, cabeçalho — no empate vence o primeiro
  for(const re of [/\bn\S{3,6}\s+do\s+boletim\s+(\d{4}\s*[.,]?\s*\S{6})/gi,/[BS8][oa]l\S{2,4}\s+d[aeo]\s+Oc\S*\s*[:;.]*\s*(\d{4}\s*[.,]?\s*\S{6})/gi,/BOLETI[MN]\s+DE\s+OCORR\S*\s*[-–]?\s*N\S{0,2}\s*[:;.]?\s*(\d{4}\s*[.,]?\s*\S{6})/gi])
    for(const x of um.matchAll(re)){const c=x[1].replace(/[\s.,]/g,'').replace(/[SOIl]/g,c=>digOCR(c));if(c.length===10&&/^\d{4}/.test(c)&&(c.match(/\d/g)||[]).length>=8)bos.push(c)}
  const anoMax=String(new Date().getFullYear()),anos=bos.map(c=>c.slice(0,4)).filter(a=>a>='2000'&&a<=anoMax); // ano do BO não pode ser futuro (OCR troca 6 por 8)
  const corpo=votarNumero(bos.map(c=>c.slice(4))),bo=(anos.length?votarNumero(anos):bos[0]?.slice(0,4)||'')+corpo;
  if(/^\d{10}$/.test(bo)){r.bo=bo.slice(0,4)+'.'+bo.slice(4);if(new Set(bos).size>1)r._avisos=['o nº do BO aparece com dígitos diferentes nas cópias da folha (leitura do OCR) — confira '+r.bo]}
  if(r.bo)r.infos=[{tipo:'Boletim de Ocorrência',numero:r.bo}];
  // investigado(s) / vítima(s): rótulo com o valor na mesma linha ou nas linhas de baixo (nomes em MAIÚSCULAS)
  const pessoas=reRot=>{const i=L.findIndex(l=>reRot.test(l));if(i<0)return[];let v=L[i].replace(/^.*?[:;]\s*/,'');
    for(let k=i+1;k<L.length&&k<=i+4;k++){const lk=L[k];if(/:/.test(lk)||RE_ROTULO.test(lk))break;const c=soMaiusculas(lk.replace(/^[^A-ZÀ-Ú]+/,''));if(!c||c.split(' ').length<2)break;v+=', '+c}
    return listaNomes(v)};
  const inv=pessoas(/Inv\S{0,2}stigad[oa]\s*\(?\s*\S?\s*\)?\s*[:;]|Indiciad[oa]\s*\(?\s*\S?\s*\)?\s*[:;]|Autuad[oa]\s*\(?\s*\S?\s*\)?\s*[:;]/i);if(inv.length)r.investigados=juntar(inv);
  const vit=pessoas(/V[íi]tima\s*\(?\s*\S?\s*\)?\s*[:;]/i);if(vit.length)r.vitimas=juntar(vit);
  // unidade: linha logo abaixo de "POLÍCIA JUDICIÁRIA CIVIL" (abreviada: "DEL. POL. ESP. REPRESSÃO A ENTORPECENTES")
  const iP=L.findIndex(l=>/POL[ÍI]CIA\s+JUDICI[ÁA]RIA\s+CIVIL/i.test(l));
  let uni=iP>=0?(L[iP+1]||''):'';{const ix=uni.search(/\b(?:DEL|DELEGACIA|CENTRAL)\b/);uni=ix>=0?uni.slice(ix).split(/[|\[\]{}]/)[0].replace(/\s[À]\s/g,' A '):''}
  if(/^(?:DEL|DELEGACIA|CENTRAL)\b/.test(uni)){
    uni=soMaiusculas(uni.replace(/\bDEL\s*[.,]\s*/,'DELEGACIA ').replace(/\bPOL\s*[.,]\s*/,'DE POLÍCIA ').replace(/\bESP\s*[.,]\s*/,'ESPECIALIZADA ').replace(/\bREG\s*[.,]\s*/,'REGIONAL ').replace(/\bMUN\s*[.,]\s*/,'MUNICIPAL ').replace(/\s+/g,' '));
    uni=uni.replace(/\s+[A-ZÀ-Ú]{1,2}$/,'').replace(/ESPECIALIZADA\s+(?!DE\b|DO\b|DA\b|EM\b)(REPRESS|DEFESA|PROTE|HOMIC|ROUBO|FURTO|CRIME|DELITO|INVESTIGA)/,'ESPECIALIZADA DE $1').trim()}
  else uni='';
  // município da unidade: endereço do rodapé ("… BAIRRO: … / CUIABA - MATO GROSSO"); o "Local:" é do fato, não da unidade
  let mun='';if((m=um.match(/BAIRRO\b.{0,60}?[\/\[|(]\s*([A-ZÀ-Ú][A-ZÀ-Ú ]{2,40}?)\s*[-–]\s*MATO\s+GROSSO/i))){const k=semAcento(m[1]);let bd=9;
    (cfg.municipios||[]).forEach(x=>{const d=lev(k,semAcento(x));if(d<bd&&d<=Math.max(1,Math.floor(k.length/6))){bd=d;mun=x}})}
  if(uni){const org=orgaoDe(uni+(mun?' DE '+mun.toUpperCase():''),cfg.uf||'MT');r._orgaoRaw=uni;r.orgao=org;
    const mm=org.match(/^(.+) de ([^\/]+)\/[A-Z]{2}$/);if(mm&&mun&&semAcento(mm[2])===semAcento(mun)){r.delegaciaTipo=mm[1];r.municipio=mun}else{r.delegaciaTipo=org;if(mun)r.municipio=mun}}
  // autoridade: linha(s) acima de "Delegado(a) de Polícia…" (a leitura ampliada sem a tinta da assinatura vem primeiro, se houver)
  const iRod=t.split('\n').map(l=>l.trim()).indexOf(RODAPE);const blocos=iRod>=0?[t.split('\n').slice(iRod+1),t.split('\n').slice(0,iRod)]:[t.split('\n')];
  for(const B of blocos){const LB=B.map(l=>l.trim()).filter(Boolean);
    for(let i=LB.length-1;i>0&&!r.autoridade;i--){if(!/^(?:\S{1,3}\s+)?D\S{1,2}l\S{1,2}gad[oa]\S*\s+de\s/i.test(LB[i]))continue; // "Delegado(a) de Polícia…" (OCR: Dolegado, Dolcgado(s)…)
      for(let k=i-1;k>=Math.max(0,i-2)&&!r.autoridade;k--){ // nome: do 1º palavrão em MAIÚSCULAS até o 1º número (o carimbo "14 DEZ 2026" fica na mesma linha)
        const w=LB[k].split(/\s+/);let ini=w.findIndex(x=>/^[A-ZÀ-Ú]{3,}$/.test(x));if(ini<0)continue;let fim=w.findIndex((x,j)=>j>ini&&/\d/.test(x));if(fim<0)fim=w.length;
        const n=nomeDaAutoridade(soMaiusculas(w.slice(ini,fim).join(' ')));if(n&&n.split(' ').length>=2){r.autoridade=n;r.autoridadeCargo=cargoBonito('Delegado(a) de Polícia Judiciária Civil')}}}} // cargo impresso é sempre este; o gênero é ajustado pelo nome
  if(!r.autoridade){const a=autoridadeDoFim(t.replace(/Documento\s+assinado\s+eletronicamente\s+por[^\n]*/gi,''));if(a.nome){r.autoridade=a.nome;if(a.cargo)r.autoridadeCargo=a.cargo}}
  return r}
/* ---- Destino do laudo indicado na requisição (ex.: "Destino do laudo: Delegacia …", "o laudo deverá ser encaminhado à …").
   Sem indicação, ou quando indica o próprio solicitante, fica o destino padrão das Configurações. */
function destinoDe(t,orgaoOrigem,uf){
  const L=t.split('\n').map(l=>l.trim()).filter(Boolean),um=L.join(' ');let v='',m;
  v=valorRotulo(L,/^.{0,4}?(?:Destino(?:\s+do\s+(?:laudo|resultado|documento))?|Destinat[áa]rio(?:\s+do\s+laudo)?|(?:Encaminhar|Remeter|Enviar)\s+(?:o\s+)?(?:laudo|resultado)(?:\s+(?:para|[àa]o?))?)\s*[:\-–]\s*(.+)$/i,true);
  if(!v&&(m=um.match(/\b(?:laudo|resultado)s?\b[^.;]{0,60}?\b(?:dever[áa]\s+ser|deve\s+ser|seja|ser)\s+(?:encaminhad|remetid|enviad|entregu)[oae]s?\s+(?:diretamente\s+)?(?:para\s+(?:a|o)\s+|[àa]\s+|ao\s+|para\s+)([^.;]{4,160})/i)))v=m[1];
  if(!v&&(m=um.match(/\blaudo\b[^.;]{0,40}?\be\s+(?:encaminhad|remetid|enviad)[oa]\s+(?:para\s+(?:a|o)\s+|[àa]o?\s+|para\s+)([^.;]{4,160})/i)))v=m[1]; // "…o respectivo Laudo definitivo e encaminhado a Corregedoria…"
  if(!v&&(m=um.match(/\b(?:encaminhar|remeter|enviar)\s+o\s+(?:respectivo\s+)?(?:laudo|resultado)\s+(?:diretamente\s+)?(?:para\s+(?:a|o)\s+|[àa]\s+|ao\s+|para\s+)([^.;]{4,160})/i)))v=m[1];
  if(!v)return'';
  const caps=v.replace(/[|_~*"“”]+/g,' ').replace(/\s+/g,' ').trim();
  if(/^(?:\d{1,2}\s*[ºª°]\s*)?[A-ZÀ-Ú]{3,}(?:\s+[A-ZÀ-Ú]{2,})/.test(caps)){ // valor em MAIÚSCULAS (PM): para no 1º "lixo" do OCR (carimbo, rabisco)
    const o=[];for(const w of caps.split(' ')){if(/^(?:\d{1,2}[ºª°]?|[A-ZÀ-Ú][A-ZÀ-Ú.'’]*[,]?|-|–|DE|DO|DA|DOS|DAS|E)$/.test(w))o.push(w);else break}
    while(o.length&&/^(?:[A-ZÀ-Ú]|-|–|DE|DO|DA|DOS|DAS|E)$/.test(o[o.length-1]))o.pop();
    v=o.join(' ').replace(/,$/,'')}
  else v=v.replace(/[|_~*"“”]+/g,' ').replace(/\s+/g,' ').split(/\s*[,;]\s*|\s+(?:no prazo|com urg[êe]ncia|at[ée]\s|para fins|a fim|para instru|para juntada|para os devidos|conforme|sob\s|referente)\b/i)[0]
    .replace(/^(?:para\s+)?(?:a|o|à|ao)\s+/i,'').replace(/[.:\-–]+$/,'').trim();
  if(v.length<4||/solicitante|requisitante|de origem|esta (?:autoridade|unidade|delegacia)|este [óo]rg[ãa]o|signat[áa]ri|subscrit/i.test(v))return'';
  if(/POLITEC|PER\S{0,2}CIA\s+OFICIAL|IDENTIFICA\S{0,3}\s+T\S{0,2}CNICA|CRIMINAL[ÍI]STICA/i.test(v))return''; // "remetido para a Perícia Oficial (POLITEC)": é o próprio destinatário da requisição, não um destino
  v=semPara(v);
  let org=/DELEGACIA|CENTRAL\s+DE/i.test(v)?orgaoDe(v.toUpperCase(),uf):v===v.toUpperCase()?tituloPM(v).replace(/\s+,/g,','):v;
  if(orgaoOrigem&&semAcento(org)===semAcento(orgaoOrigem))return''; // é o próprio solicitante: mantém o padrão
  return semPara(org)}
function parseRequisicao(txt){
  const r=parseGenerico(txt);
  const t=txt.replace(/\r/g,'').replace(/[ \t]+/g,' ');
  const um=t.replace(/\s*\n\s*/g,' ');
  let m;
  if((m=um.match(/REQUISI[ÇC][ÃA]O DE PER[ÍI]CIA\s*N[ºo°.]*\s*:?\s*(\d{4}[.,]\d+[.,]\d+)/i)))r.docNumero=pontosNum(m[1]);
  const ufm=um.match(/([A-ZÀ-Úa-zà-ú ]+)\/([A-Z]{2}),\s*\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4}/);const uf=ufm?ufm[2]:'MT';
  if(!r.docData){const dd=dataDoDoc(t);if(dd)r.docData=dd}
  // Autoridade: várias fontes, em ordem de confiança; só entra no campo o que for nome próprio de pessoa
  const autFim=autoridadeDoFim(t),cands=[];
  if(autFim.nome)cands.push([autFim.nome,autFim.cargo]);
  if((m=um.match(/assinado digitalmente por\s+([A-ZÀ-Ú][A-ZÀ-Ú' ]+?)(?=\s+A valida|\s*$|\s+Documento)/)))cands.push([m[1],'']);
  if((m=t.match(/\n\s*([A-ZÀ-Ú][A-ZÀ-Ú' ]{5,})\s*\n\s*Delegad[oa](?:\(a\))?\s+de\s+Pol[íi]cia/)))cands.push([m[1],'']);
  if(r.autoridade)cands.push([r.autoridade,'']); // texto depois de "Autoridade:" (muitas vezes vem lixo aqui)
  delete r.autoridade;
  for(const[n,c]of cands){const v=nomeDaAutoridade(n);if(v){r.autoridade=v;if(c)r.autoridadeCargo=c;break}}
  if((m=t.match(/POL[ÍI]CIA JUDICI[ÁA]RIA CIVIL\s*\n\s*([^\n]+)/i))&&RE_UNIDADE.test(m[1])){r._orgaoRaw=m[1].replace(/^[^A-Za-zÀ-ú0-9]+/,'').trim();r.orgao=orgaoDe(m[1],uf)}
  else{ // outra unidade (PM, batalhão, companhia…) nas primeiras linhas
    const cab=t.split('\n').map(l=>l.trim()).filter(Boolean).slice(0,25).find(l=>RE_UNIDADE.test(l)&&l.length<120&&!/requisi[çc][ãa]o|laudo|per[íi]cia/i.test(l));
    if(cab){r._orgaoRaw=cab;r.orgao=(cfg.orgaoMap&&cfg.orgaoMap[cab])||(/DELEGACIA|CENTRAL DE/i.test(cab)?orgaoDe(cab,uf):unidadeBonita(cab))}}
  if(r.orgao){ // separa em Delegacia/Unidade + Município quando possível
    const mm=r.orgao.match(/^(.+)\/([A-Z]{2})$/);let ok=false;
    if(mm){const ps=mm[1].split(' de ');for(let k=1;k<ps.length&&!ok;k++){const mun=ps.slice(k).join(' de ');if((cfg.municipios||[]).some(x=>semAcento(x)===semAcento(mun))){r.delegaciaTipo=ps.slice(0,k).join(' de ');r.municipio=mun;ok=true}}
      if(!ok){const k=ps.length-1;if(k>0){r.delegaciaTipo=ps.slice(0,k).join(' de ');r.municipio=ps[k];ok=true}}}
    if(!ok)r.delegaciaTipo=r.orgao}
  if(!r.municipio){ // cidade da linha "Cidade/UF, dd de mês de aaaa"
    const cm=t.match(/([A-Za-zÀ-ú' ]{3,60})\s*[\/\-–]\s*([A-Z]{2})\s*[,.]\s*(?:em\s+)?[0-9OIl]{1,2}/);
    if(cm){const k=semAcento(cm[1]);const mun=(cfg.municipios||[]).filter(x=>k.endsWith(semAcento(x))).sort((a,b)=>b.length-a.length)[0];
      if(mun){r.municipio=mun;if(r.orgao&&!/\/[A-Z]{2}$/.test(r.orgao))r.orgao+=` de ${mun}/${cm[2]}`}}}
  if((m=um.match(/Boletim de Ocorr[êe]ncia\s*:?\s*(?:BO\s*)?(?:N[ºo°.]*\s*)?(\d{4}\.\d{3,})/i)))r.bo=m[1];
  if((m=um.match(/Procedimento\s*:?\s*(A\.?\s?P\.?\s?F\.?\s?D\.?|ATP|I\.?P\.?|Inqu[ée]rito(?: Policial)?|TCO|T\.C\.O\.)\s*(?:N[ºo°.]*\s*)?([\d][\d.\/-]+\d)/i))){const k=m[1].toUpperCase().replace(/[\s.]/g,'');r.procTipo=k==='APFD'?'A.P.F.D.':k==='ATP'?'ATP':k.startsWith('TCO')?'TCO':'Inquérito Policial';r.procNumero=m[2]}
  // Linhas com rótulo (formato do Atena): "Procedimento: I.P. 209.4.2026.44113" e "Boletim de Ocorrência: …" — tolerante a erros do OCR
  const valRot=re=>{const x=t.match(re);return x?x[1].replace(/[|_~*"“”]+/g,' ').replace(/\s+/g,' ').trim().replace(/[.,;:]$/,''):''};
  const procL=valRot(/(?:^|\n)\s*Procedimento\s*[:;.]?\s*([^\n]{3,80})/i);
  if(procL&&/\d/.test(procL)){let tipo='',num=procL;
    const tp=procL.match(/^(A\.?\s?P\.?\s?F\.?\s?D\.?|ATP|[IL1l|]\s?\.?\s?P\.?|Inqu[ée]rito(?:\s+Policial)?|T\.?\s?C\.?\s?O\.?|Termo\s+Circunstanciado(?:\s+de\s+Ocorr[êe]ncia)?|Ato\s+Infracional)\s*(?:n[ºo°.]*\s*)?/i);
    if(tp){const k=tp[1].toUpperCase().replace(/[\s.]/g,'').replace(/^[L1|]P$/,'IP');tipo=k==='APFD'?'A.P.F.D.':k==='ATP'?'ATP':k.startsWith('TCO')?'TCO':k.startsWith('TERMO')?'Termo Circunstanciado de Ocorrência':k.startsWith('ATO')?'Ato Infracional':'Inquérito Policial';num=procL.slice(tp[0].length)}
    num=num.replace(/(\d)\s+(?=\d)/g,'$1.').replace(/[^\d.\/-]+$/,'').trim();
    if(/\d{3,}/.test(num)){r.procNumero=num;if(tipo)r.procTipo=tipo}}
  const boL=valRot(/(?:^|\n)\s*Boletim\s+de\s+Ocorr[êe]ncia\s*[:;.]?\s*([^\n]{3,60})/i);
  if(boL&&/\d{3,}/.test(boL)&&!/n[ãa]o\s+consta/i.test(boL))r.bo=boL.replace(/^(?:BO\s*)?(?:n[ºo°.]*\s*)?/i,'').trim();
  // Investigados: "Nome:" da seção Pessoa e "Autuado:"
  const nomes=[];const add=n=>{n=n.replace(/\[[^\]]*\]/g,'').replace(/\s+/g,' ').trim();if(n&&!nomes.some(x=>x.toLowerCase()===n.toLowerCase()))nomes.push(n)};
  [...t.matchAll(/(?:^|\n)\s*Nome\s*:\s*([^\n]+)/g)].forEach(x=>add(x[1]));
  { // "Autuado: A, B e C [PRESO]", com continuação nas linhas de baixo
    const LL=t.split('\n').map(l=>l.trim()).filter(Boolean);
    const v=valorRotulo(LL,/^.{0,4}?(?:Autuad[oa]|Investigad[oa]|Indiciad[oa]|Conduzid[oa])\(?s?\)?[ \t]*:[ \t]*(.+)$/i,true);
    const ls=listaNomes(v);if(ls.length)ls.forEach(add);else if(v)add(v)}
  if((m=t.match(/(?:^|\n)[ \t]*V[íi]tima\(?s?\)?[ \t]*:[ \t]*([^\n]+)/i))&&!/n[ãa]o consta/i.test(m[1])){const vs=listaNomes(m[1]);r.vitimas=vs.length?juntar(vs):nomeProprio(m[1])}
  else if((m=um.match(new RegExp('(?:tendo\\s+como\\s+)?[Vv][íi]tima\\(?s?\\)?\\s+(?:o\\s+|a\\s+)?(?:sr[aª]?\\.?\\s+|senhor[a]?\\s+)?('+RE_NOME_ANY+')')))&&pareceNome(m[1]))r.vitimas=nomeProprio(pareceNome(m[1]));
  else delete r.vitimas;
  // demais nomes ("investigado", "autuado", "em posse de"…) que não sejam da autoridade nem da vítima
  investigadosDoTexto(t,[r.autoridade,r.vitimas,cfg.perito,...nomes]).forEach(n=>nomes.push(n));
  let nomesOk=nomes.map(n=>pareceNome(n)||n).filter(n=>{const k=semAcento(n);return![r.autoridade,r.vitimas].filter(Boolean).some(e=>semAcento(e).includes(k)||k.includes(semAcento(e)))});
  nomesOk=nomesOk.filter((n,i)=>!nomesOk.some((o,j)=>j!==i&&semAcento(o).length>semAcento(n).length&&semAcento(o).startsWith(semAcento(n)))); // pedaço de nome cortado na quebra de linha
  if(nomesOk.length)r.investigados=juntar(nomesOk.map(n=>n===n.toUpperCase()?nomeProprio(n):n));else delete r.investigados;
  // Itens/materiais/lacres da requisição são ignorados de propósito: o laudo usa só o que o perito constatar.
  delete r.lacres;
  const inf=[];if(r.bo)inf.push({tipo:'Boletim de Ocorrência',numero:r.bo});if(r.procNumero)inf.push({tipo:r.procTipo||'A.P.F.D.',numero:r.procNumero});if(inf.length)r.infos=inf;
  if(!ehRequisicaoPM(t)&&ehRequisicaoPJC(t)){ // requisição da PJC: leitor específico para os campos rotulados
    const pj=parsePJC(t);['investigados','orgao','delegaciaTipo','municipio','_orgaoRaw','bo','procTipo','procNumero','infos'].forEach(k=>{if(pj[k])r[k]=pj[k]});
    if(pj.vitimas)r.vitimas=pj.vitimas;else delete r.vitimas; // qualquer termo informado (ex.: A Sociedade)
    if(!pj.bo)delete r.bo;
    if(pj.infos)r.infos=pj.infos;else delete r.infos;if(!pj.procNumero){delete r.procNumero;delete r.procTipo}
    if(!pj.orgao){delete r.orgao;delete r.delegaciaTipo;delete r.municipio}}
  if(!ehRequisicaoPM(t)&&ehRequisicaoBO(t)){ // requisição impressa pelo sistema de BO (ex.: DRE): só vale o que o leitor específico achar
    const bo=parseReqBO(t);['docNumero','docTipo','docData','bo','infos','investigados','vitimas','orgao','delegaciaTipo','municipio','_orgaoRaw','autoridade','autoridadeCargo','_avisos'].forEach(k=>{if(bo[k])r[k]=bo[k];else delete r[k]});
    delete r.procNumero;delete r.procTipo}
  if(ehRequisicaoPM(t)){ // requisição da PM: o leitor específico tem prioridade
    // só vale o que o leitor da PM achou; o que ele não achar fica em branco (o leitor genérico confunde, p.ex., a data do fato com a da requisição)
    const pm=parsePM(t);['docNumero','investigados','autoridade','autoridadeCargo','delegaciaTipo','municipio','orgao','_orgaoRaw','docData','recebData','infos','_avisos','_autCortada'].forEach(k=>{if(pm[k])r[k]=pm[k];else delete r[k]});
    delete r.vitimas;delete r.bo;delete r.procNumero;delete r.procTipo;r.docTipo='Requisição'}
  if(r.autoridade)r.autoridade=canonico(r.autoridade,cfg.delegados); // grafia oficial da lista de delegados
  {const d=destinoDe(t,r.orgao,uf);if(d)r.destino=d}
  Object.keys(r).forEach(k=>{if(r[k]===''||r[k]==null)delete r[k]});
  return r}
function mostrarResumoReq(){
  const txt=$('#reqTxt').value;if(!txt.trim()){$('#reqOut').textContent='';return}
  const r=parseRequisicao(txt),D=duvidasReq(r,txt),cf=' <b class="duv-r">confira</b>';const linhas=Object.keys(NOMES).filter(k=>r[k]).map(k=>`<b>${NOMES[k]}:</b> ${esc(k.endsWith('Data')?fmtData(r[k]):k==='recebHora'?r[k]:r[k])}${D[k]||(k==='orgao'&&(D.delegaciaTipo||D.municipio))||(['bo','procNumero'].includes(k)&&(D.infos||[]).includes(r[k]))?cf:''}`);
  (r.infos||[]).forEach(x=>linhas.push(`<b>${esc(x.tipo)}:</b> ${esc(x.numero)}${(D.infos||[]).includes(x.numero)?cf:''}`));if(r.delegaciaTipo&&!r.orgao)linhas.push(`<b>Unidade:</b> ${esc(r.delegaciaTipo)}`);
  $('#reqOut').innerHTML=linhas.length?`<div style="color:var(--txt)">Encontrado (somente Histórico; materiais da requisição são ignorados):<br>${linhas.join('<br>')}${r.orgao?'':'<br><b style="color:var(--warn)">Delegacia/Batalhão não encontrado — você poderá digitar no formulário.</b>'}${r.autoridade?'':'<br><b style="color:var(--warn)">Autoridade não encontrada — confira se a última página foi incluída.</b>'}${r.docData?'':'<br><b style="color:var(--warn)">Data da requisição não encontrada — você poderá digitar no formulário.</b>'}${(r._avisos||[]).map(a=>'<br><b style="color:var(--warn)">Atenção: '+esc(a)+'.</b>').join('')}</div>`:'<b style="color:var(--warn)">Nenhum campo reconhecido.</b>'}
/* Passa os dados lidos para o laudo. "antes" (só na leitura em segundo plano): campos do laudo quando a janela foi minimizada;
   o que mudou desde então foi digitado pelo perito e fica como está. */
function preencherReq(txt,pags,antes){
  const r=parseRequisicao(txt),ok=[],mantidos=[],trocados=[],cheio=v=>!!String(v||'').trim(),R={r,ok,mantidos,trocados,semNum:false,avisos:r._avisos||[],faltam:[]};
  if(antes){
    if(![...Object.keys(NOMES),'delegaciaTipo','municipio'].some(k=>r[k])&&!(r.infos||[]).length)return R; // nada reconhecido: não mexe no laudo
    const digitou=k=>cheio(caso[k])&&caso[k]!==antes[k],dif=k=>cheio(r[k])&&semAcento(r[k])!==semAcento(caso[k]),manter=ks=>ks.forEach(k=>{if(digitou(k)&&dif(k))mantidos.push([k,r[k]]);delete r[k]});
    if(digitou('autoridade'))manter(['autoridade','autoridadeCargo']);
    if(REQ_UNID.some(digitou)){ // unidade digitada: completa só o que falta e monta o órgão de novo, se ele não foi escrito à mão
      const monta=(d,m)=>d?d+(m?` de ${canonico(m,cfg.municipios)}/${cfg.uf||'MT'}`:''):'',auto=!cheio(caso.orgao)||caso.orgao===monta(caso.delegaciaTipo,caso.municipio);
      manter(['delegaciaTipo','municipio'].filter(digitou));if(auto)r.orgao=monta(r.delegaciaTipo||caso.delegaciaTipo,r.municipio||caso.municipio);else manter(['orgao']);if(auto)caso.orgao=r.orgao;delete r._orgaoRaw}
    if(caso.docSemNum&&!antes.docSemNum)delete r.docNumero;
    Object.keys(NOMES).filter(digitou).forEach(k=>manter([k]));
    const padrao=novoCaso();[...Object.keys(NOMES),'delegaciaTipo','municipio'].forEach(k=>{if(cheio(caso[k])&&caso[k]!==padrao[k]&&dif(k)&&!['bo','procTipo','procNumero'].includes(k)&&!(k==='orgao'&&(dif('delegaciaTipo')||dif('municipio'))))trocados.push([k,caso[k]])})}
  Object.keys(NOMES).forEach(k=>{if(r[k]&&!['bo','procTipo','procNumero'].includes(k)){caso[k]=r[k];ok.push(NOMES[k])}});
  if(r.delegaciaTipo)caso.delegaciaTipo=r.delegaciaTipo;if(r.municipio)caso.municipio=canonico(r.municipio,cfg.municipios);
  const duv=duvidasReq(r,txt,pags); // antes de as listas aprenderem os nomes novos
  {const D=caso.duvReq||{};Object.keys(NOME_DUV).forEach(k=>{if(r[k])delete D[k]});const ant=(D.infos||[]).filter(n=>!(r.infos||[]).some(x=>x.numero===n)).concat(duv.infos||[]);Object.assign(D,duv);if(ant.length)D.infos=ant;else delete D.infos;if(duv.municipio)D.municipio=caso.municipio;if(Object.keys(D).length)caso.duvReq=D;else delete caso.duvReq}
  if(r.infos){const atuais=infosDe(caso).filter(x=>(x.tipo||'').trim()||(x.numero||'').trim());
    r.infos.forEach(n=>{if(!atuais.some(a=>(a.numero||'').trim()===n.numero))atuais.push(n)});caso.infos=atuais;ok.push('Informações complementares')}
  if(r._orgaoRaw)caso._orgaoRaw=r._orgaoRaw;
  if(r.docNumero)caso.docSemNum=false;
  else if(txt.trim()&&!String(caso.docNumero||'').trim()){if(!antes||!antes.docSemNum&&!caso.docSemNum)R.semNum=true;caso.docSemNum=true;ok.push('Requisição sem número')}
  if(r.autoridade&&!r.autoridadeCargo){const cg=(cfg.cargoAut||{})[r.autoridade];if(cg){caso.autoridadeCargo=cg}}
  if(caso.autoridadeCargo&&caso.autoridade)caso.autoridadeCargo=ajustarCargo(caso.autoridadeCargo,caso.autoridade); // Delegado/Delegada/Delegado(a) pelo nome
  const novaAut=r.autoridade?aprenderAutoridade(r.autoridade,r.autoridadeCargo||caso.autoridadeCargo,true):false;
  if(novaAut)ok.push(`nova autoridade adicionada à lista (${r.autoridade})`);
  const [novaUni,novoMun]=aprenderUnidade(r.delegaciaTipo||null,r.municipio||null,true);
  if(novaUni)ok.push(`nova delegacia/unidade adicionada à lista (${r.delegaciaTipo})`);if(novoMun)ok.push(`novo município adicionado à lista (${r.municipio})`);
  // Regra do perito: nada sobre os materiais (quantidade, substância, lacre) vem da requisição.
  if(ok.length&&!antes){histTodos=false;histAt=''} // leitura feita: mostra o resumo (em segundo plano, a linha que o perito abriu continua aberta)
  if(!r.orgao&&!(antes&&cheio(caso.orgao)))R.faltam.push(['delegaciaTipo','Delegacia/Batalhão']);if(!r.autoridade&&!(antes&&cheio(caso.autoridade)))R.faltam.push(['autoridade','Autoridade']);if(!r.docData&&!(antes&&cheio(caso.docData)))R.faltam.push(['docData','Data da requisição']);
  return R}
// campos já preenchidos que a requisição vai trocar por outro valor: [nome, valor no laudo, valor lido]
function trocasReq(r){const pad=novoCaso(),q={...r},mostra=(k,v)=>k.endsWith('Data')?fmtData(v):String(v);
  if(q.municipio)q.municipio=canonico(q.municipio,cfg.municipios);if(q.autoridadeCargo)q.autoridadeCargo=ajustarCargo(q.autoridadeCargo,q.autoridade||caso.autoridade);
  const L=Object.keys(NOMES).filter(k=>!['bo','procTipo','procNumero'].includes(k)).map(k=>[k,NOMES[k]]);
  if(!q.orgao)L.push(['delegaciaTipo','Delegacia/Batalhão'],['municipio','Município']);
  return L.filter(([k])=>q[k]&&String(caso[k]||'').trim()&&caso[k]!==pad[k]&&semAcento(caso[k])!==semAcento(q[k])).map(([k,n])=>[n,mostra(k,caso[k]),mostra(k,q[k])])}
function piscarReq(r){[...Object.keys(NOMES),'delegaciaTipo','municipio'].forEach(k=>{if(r[k]){const el=$(`[data-k="${k}"]`);if(el){el.classList.add('filled');setTimeout(()=>el.classList.remove('filled'),3000)}}});}
$('#reqGo').onclick=()=>{
  if(reqPags.some(p=>p.lendo)){minimizarReq();return}
  if(!reqAntes){const T=trocasReq(parseRequisicao($('#reqTxt').value)); // na leitura em segundo plano, o que o perito digitou já é mantido
    if(T.length&&!confirmarPerda(`A requisição vai trocar o que já está no laudo:\n\n${T.map(([n,de,para])=>`• ${n}: ${de} → ${para}`).join('\n')}\n\nOK: trocar pelos dados da requisição.\nCancelar: não preencher nada.`))return}
  const antes=reqAntes,R=preencherReq($('#reqTxt').value,reqPags,antes),{r,ok,faltam}=R;renderForm();
  if(alterado()===false){$('#dlgReq').close();return}
  if(antes)resultadoReq(caso,R,[],true);$('#dlgReq').close();
  setStatus((ok.length?'Requisição importada: '+ok.join(', ')+'.':'Nenhum campo reconhecido na requisição.')+(faltam.length?` Não encontrado(s): ${faltam.map(f=>f[1]).join(', ')} — preencha no campo destacado em amarelo.`:''));
  piscarReq(r);
  faltam.forEach(([k])=>{const el=$(`[data-k="${k}"]`);if(el)el.classList.add('falta')});
  if(faltam.length){const el=$(`[data-k="${faltam[0][0]}"]`);if(el){histAbrir(el);el.scrollIntoView({block:'center'});el.focus()}}
};
