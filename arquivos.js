/* Arquivos do laudo: ZIP, Word (.docx) e PDF, e a entrega deles (salvar ou compartilhar).
   Usa o laudo montado por montarLaudo() e as funções do index.html, que carrega este arquivo logo depois do próprio código.
   Faz parte do conjunto PAGINA do sw.js. */

/* ================= ZIP (sem compressão) ================= */
const CRC_T=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(u){let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=CRC_T[(c^u[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
function zip(files,mime){const enc=new TextEncoder(),parts=[],cen=[];let off=0;
  for(const f of files){const nm=enc.encode(f.name),d=f.data,crc=crc32(d),sz=d.length;
    const lh=new DataView(new ArrayBuffer(30));lh.setUint32(0,0x04034b50,true);lh.setUint16(4,20,true);lh.setUint16(6,0x0800,true);lh.setUint16(12,0x21,true);lh.setUint32(14,crc,true);lh.setUint32(18,sz,true);lh.setUint32(22,sz,true);lh.setUint16(26,nm.length,true);
    parts.push(new Uint8Array(lh.buffer),nm,d);
    const ch=new DataView(new ArrayBuffer(46));ch.setUint32(0,0x02014b50,true);ch.setUint16(4,20,true);ch.setUint16(6,20,true);ch.setUint16(8,0x0800,true);ch.setUint16(14,0x21,true);ch.setUint32(16,crc,true);ch.setUint32(20,sz,true);ch.setUint32(24,sz,true);ch.setUint16(28,nm.length,true);ch.setUint32(42,off,true);
    cen.push(new Uint8Array(ch.buffer),nm);off+=30+nm.length+sz}
  const cs=cen.reduce((a,c)=>a+c.length,0),end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,cs,true);end.setUint32(16,off,true);
  return new Blob([...parts,...cen,new Uint8Array(end.buffer)],{type:mime})}
function dataURLBytes(u){const b=atob(u.split(',')[1]);const a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a}

/* ================= DOCX ================= */
const NS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
function xrpr(r,o){let p='';if(o.font)p+=`<w:rFonts w:ascii="${o.font}" w:hAnsi="${o.font}" w:cs="${o.font}"/>`;if(r.b||o.b)p+='<w:b/><w:bCs/>';if(r.i)p+='<w:i/><w:iCs/>';if(o.color)p+=`<w:color w:val="${o.color}"/>`;if(o.sz)p+=`<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>`;if(r.u)p+='<w:u w:val="single"/>';return p?`<w:rPr>${p}</w:rPr>`:''}
function xr(r,o={}){const rp=xrpr(r,o);
  if(r.tab)return`<w:r>${rp}<w:tab/></w:r>`;
  if(r.field)return`<w:r>${rp}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${rp}<w:instrText xml:space="preserve"> ${r.field} </w:instrText></w:r><w:r>${rp}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${rp}<w:t>1</w:t></w:r><w:r>${rp}<w:fldChar w:fldCharType="end"/></w:r>`;
  if(r.raw)return r.raw;
  return`<w:r>${rp}<w:t xml:space="preserve">${xe(r.text)}</w:t></w:r>`}
function xp(runs,o={}){
  const ind={first:'<w:ind w:firstLine="709"/>',mat:'<w:ind w:left="425"/>',hang:'<w:ind w:left="720" w:hanging="360"/>'}[o.ind]||'';
  const al=o.align==='center'?'center':o.align==='left'?'left':o.align==='right'?'right':'both';
  const ppr=`<w:pPr>${o.keepNext?'<w:keepNext/>':''}${o.keepLines?'<w:keepLines/>':''}${o.pageBreak?'<w:pageBreakBefore/>':''}${o.pBdr||''}${o.shd||''}${o.tabs||''}<w:spacing w:before="${o.before||0}" w:after="${o.after||0}" w:line="${o.line||360}" w:lineRule="auto"/>${ind}<w:jc w:val="${al}"/></w:pPr>`;
  return`<w:p>${ppr}${runs.map(r=>xr(r,o)).join('')}</w:p>`}
let drawId=1;
function xdrawing(rid,cx,cy,name,borda=true){const id=drawId++;return`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${name}${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${borda?'<a:ln w="6350"><a:solidFill><a:srgbClr val="999999"/></a:solidFill></a:ln>':''}</pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`}
function fit(w,h,maxW,maxH){const k=Math.min(maxW/w,maxH/h);return[Math.round(w*k),Math.round(h*k)]}

async function gerarDocx(acao='salvar'){
  if(bloqueioAutor()||bloqueioMassa())return;
  atualizarPreviewAgora();const d=ultimoDoc,c=caso,eds=contarEdicoes([c.id]);
  if(d.warnings.length&&!confirm(`Há ${d.warnings.length} pendência(s):\n\n• ${d.warnings.join('\n• ')}\n\nGerar o Word mesmo assim?`))return;
  const nome=nomeArquivo('docx');setStatus('Gerando Word…');const blob=await docxBlob(d);
  if(await entregar(blob,nome,acao)){await concluirLaudo(nome,c,eds);copiaNoDrive(blob,nome)}
}
/* Foto do Word com 400 pontos por polegada no tamanho em que sai no laudo (Ewerton achou 300 pouco nítido): o arquivo fica menor.
   A foto do laudo não muda. Se ela já for pequena, se não diminuir ou se der erro, vai a original. */
async function fotoLeve(src,cm){
  try{const im=new Image();im.src=src;await im.decode();const w=Math.round(cm/2.54*400);if(im.naturalWidth<=w)return src;
    const cv=document.createElement('canvas');cv.width=w;cv.height=Math.round(w*im.naturalHeight/im.naturalWidth);const g=cv.getContext('2d');
    g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.imageSmoothingQuality='high';g.drawImage(im,0,0,cv.width,cv.height);
    const o=cv.toDataURL('image/jpeg',0.85);return o.startsWith('data:image/jpeg')&&o.length<src.length?o:src}catch(e){return src}}
async function docxBlob(d){ // monta o .docx de um laudo já montado (montarLaudo)
  const leves=new Map();for(const b of d.blocks)if(b.t==='img')for(const x of layoutFig(b).flat())leves.set(x.f,await fotoLeve(x.f.src,x.w)); // uma por vez: menos memória no celular
  drawId=1;const enc=new TextEncoder(),files=[],add=(n,s)=>files.push({name:n,data:typeof s==='string'?enc.encode(s):s});
  const docRels=[],media=[];let rn=10;
  const color=cfg.cor.replace('#','').toUpperCase();
  // Corpo
  const body=d.blocks.map(b=>{
    switch(b.t){
      case 'p':return xp(b.runs,b.simples?{...b,line:240,after:b.ref?240:120}:b.junto?{...b,keepNext:true,keepLines:true}:b);
      case 'h':return xp([...(b.n?[Bd(b.n+'  ')]:[]),{text:b.title,b:true,u:true}],{keepNext:true,before:240,pageBreak:b.pageBreak,align:b.n?'left':'center'});
      case 'gap':return xp([],{keepNext:b.junto});
      case 'caption':return xp(b.runs,{sz:18,line:240,keepNext:true,align:'left',before:80});
      case 'nota':return xp(b.runs,{sz:18,line:240,align:'both',before:60,after:b.ultima?240:0});
      case 'table':{const tw=b.cols.reduce((a,c)=>a+c,0);
        const row=(cells,hdr,fim)=>`<w:tr><w:trPr><w:cantSplit/>${hdr?'<w:tblHeader/>':''}</w:trPr>${cells.map((runs,j)=>`<w:tc><w:tcPr><w:tcW w:w="${b.cols[j]}" w:type="dxa"/>${hdr?'<w:tcBorders><w:bottom w:val="single" w:sz="8" w:space="0" w:color="000000"/></w:tcBorders>':''}<w:vAlign w:val="center"/></w:tcPr>${xp(runs,{align:!hdr&&b.align&&b.align[j]||'center',line:240,sz:22,keepNext:hdr||fim})}</w:tc>`).join('')}</w:tr>`;
        return`<w:tbl><w:tblPr><w:tblW w:w="${tw}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="8" w:space="0" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${b.cols.map(w=>`<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${row(b.header.map(h=>[T(h)]),true)}${b.rows.map((r,k)=>row(r,false,k===b.rows.length-1)).join('')}</w:tbl>${b.nota?'':xp([],{line:240})}`}
      case 'img':{const foto=x=>{const src=leves.get(x.f)||x.f.src,ext=src.startsWith('data:image/png')?'png':'jpeg';const name=`media/foto${media.length+1}.${ext}`;media.push({name:'word/'+name,data:dataURLBytes(src)});const rid='rId'+(rn++);docRels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${name}"/>`);
          return{raw:xdrawing(rid,Math.round(x.w*360000),Math.round(x.h*360000),'Foto')}};
        // fotos da mesma figura lado a lado: na mesma linha, separadas por dois espaços largos
        return xp([T(b.caption)],{align:'center',line:240,sz:20,before:120,keepNext:true})+layoutFig(b).map((lin,k)=>xp(lin.flatMap((x,j)=>j?[{text:'\u2003\u2003'},foto(x)]:[foto(x)]),{align:'center',line:240,before:k?60:120,keepNext:true})).join('')+xp([T(FONTE)],{align:'center',line:240,sz:20,after:240})} // 12 pt após a fonte
      case 'sig':{const cell=(inner,bd)=>`<w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="3700" w:type="dxa"/>${bd?'<w:tcBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/></w:tcBorders>':''}</w:tcPr>${inner}</w:tc></w:tr>`;
        return xp([],{keepNext:true})+`<w:tbl><w:tblPr><w:tblW w:w="3700" w:type="dxa"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="3700"/></w:tblGrid>${cell(xp([It('Assinado Digitalmente')],{align:'center',line:240,keepNext:true}),true)}${cell(xp([Bd(b.nome)],{align:'center',line:240,keepNext:true})+xp([T(b.cargo)],{align:'center',line:240,keepNext:true})+xp([T('Matrícula '+b.mat)],{align:'center',line:240}))}</w:tbl>`}
    }return''}).join('');
  const sect=`<w:sectPr><w:headerReference w:type="default" r:id="rId3"/><w:footerReference w:type="default" r:id="rId4"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="2552" w:right="1134" w:bottom="1814" w:left="1134" w:header="425" w:footer="425" w:gutter="0"/></w:sectPr>`;
  add('word/document.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`);
  // Cabeçalho
  const hrels=[];let logoCell=xp([],{line:240});
  if(cfg.logo){media.push({name:'word/media/logo.png',data:dataURLBytes(cfg.logo)});hrels.push('<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>');
    const[cw,ch]=fit(cfg.logoW||100,cfg.logoH||100,2.3*360000,2.8*360000);logoCell=xp([{raw:xdrawing('rIdLogo',cw,ch,'Logo',false)}],{align:'left',line:240})}
  // nº do laudo (esquerda) e protocolo (direita) em todas as páginas, abaixo da linha azul, com fio fino embaixo
  // faixa azul (no lugar da linha azul) com o nº do laudo (esquerda) e o protocolo (direita), em todas as páginas
  const ho={font:'Segoe UI',sz:20,color:'FFFFFF'},hid=xp([],{line:60})+`<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="113" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="113" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="9638"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="9638" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${color}"/></w:tcPr><w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="9412"/></w:tabs><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr>${[{text:'LAUDO PERICIAL Nº '},{text:d.numero||'________',b:true},{tab:true},{text:'PROTOCOLO Nº '},{text:d.protocolo||'________',b:true}].map(r=>xr(r,ho)).join('')}</w:p></w:tc></w:tr></w:tbl>`+xp([],{line:120,after:160});
  const hp=(txt,al)=>txt.split('\n').map(l=>xp([Bd(l)],{align:al,line:240,font:'Segoe UI',color,sz:20})).join('');
  add('word/header1.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="113" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="1560"/><w:gridCol w:w="5408"/><w:gridCol w:w="2670"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="1560" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${logoCell}</w:tc><w:tc><w:tcPr><w:tcW w:w="5408" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${hp(cfg.orgLinhas,'left')}</w:tc><w:tc><w:tcPr><w:tcW w:w="2670" w:type="dxa"/><w:tcBorders><w:left w:val="single" w:sz="24" w:space="0" w:color="${color}"/></w:tcBorders><w:vAlign w:val="center"/></w:tcPr>${hp(cfg.endLinhas,'right')}</w:tc></w:tr></w:tbl>${hid}</w:hdr>`);
  // Rodapé
  const fo={font:'Segoe UI',color:'FFFFFF',sz:18,line:240};const rod=linhasRodape();
  add('word/footer1.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:tbl><w:tblPr><w:tblW w:w="10466" w:type="dxa"/><w:tblInd w:w="-414" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="57" w:type="dxa"/><w:left w:w="142" w:type="dxa"/><w:bottom w:w="57" w:type="dxa"/><w:right w:w="142" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="10466"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="10466" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${color}"/></w:tcPr>${xp([{tab:true},T(rod[0]||''),{tab:true},T('Página '),{field:'PAGE',b:true},T(' de '),{field:'NUMPAGES',b:true}],{...fo,align:'left',tabs:'<w:tabs><w:tab w:val="center" w:pos="5091"/><w:tab w:val="right" w:pos="10182"/></w:tabs>'})}${rod.slice(1).map(l=>xp([T(l)],{...fo,align:'center'})).join('')}</w:tc></w:tr></w:tbl>${xp([],{line:240,sz:4})}</w:ftr>`);
  add('word/styles.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="pt-BR" w:eastAsia="pt-BR" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="360" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`);
  add('word/settings.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:defaultTabStop w:val="709"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`);
  const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  add('word/_rels/document.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/settings" Target="settings.xml"/><Relationship Id="rId3" Type="${R}/header" Target="header1.xml"/><Relationship Id="rId4" Type="${R}/footer" Target="footer1.xml"/>${docRels.join('')}</Relationships>`);
  if(hrels.length)add('word/_rels/header1.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hrels.join('')}</Relationships>`);
  add('_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`);
  const W='application/vnd.openxmlformats-officedocument.wordprocessingml';
  files.unshift({name:'[Content_Types].xml',data:enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="${W}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${W}.styles+xml"/><Override PartName="/word/settings.xml" ContentType="${W}.settings+xml"/><Override PartName="/word/header1.xml" ContentType="${W}.header+xml"/><Override PartName="/word/footer1.xml" ContentType="${W}.footer+xml"/></Types>`)});
  media.forEach(m=>files.push(m));
  return zip(files,'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}
// nome do arquivo = só o nº do laudo; sem nº ainda: "Protocolo 12345-2026"
const nomeArquivo=ext=>{const n=String(caso.numero||'').trim(),p=String(caso.protocolo||'').trim();return`${(n||(p?'Protocolo '+p:'sem numero')).replace(/[\\/:*?"<>|]/g,'-')}.${ext}`};
$('#bDocx').onclick=()=>gerarDocx().catch(e=>alert('Erro ao gerar o Word: '+e.message));

/* ================= PDF (impressão do navegador) ================= */
function imprimir(){
  atualizarPreviewAgora();const d=ultimoDoc;
  const chunks=[[]];d.blocks.forEach(b=>{if(b.pageBreak)chunks.push([]);chunks[chunks.length-1].push(b)});
  const pr=$('#print-root');pr.style.setProperty('--hc',cfg.cor);
  pr.innerHTML=`<table class="pt"><thead><tr><td>${headerHTML()}</td></tr></thead><tfoot><tr><td><div class="foot-space"></div></td></tr></tfoot><tbody>${chunks.map((c,i)=>`<tr class="${i?'pbrow':''}"><td><div class="doc">${c.map(b=>b.t==='h'?blockHTML({...b,pageBreak:false}):blockHTML(b)).join('')}</div></td></tr>`).join('')}</tbody></table><div class="pfoot">${footerHTML()}</div>`;
  const css=s=>'"'+String(s).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
  $('#pageStyle').textContent=`@page{size:A4;margin:8mm 20mm 10mm 20mm;@bottom-right{content:"Página " counter(page) " de " counter(pages);font:8pt Arial;color:#333;vertical-align:top;padding-top:1mm}}`;
  const t=document.title;document.title=nomeArquivo('pdf').replace(/\.pdf$/,'');
  setTimeout(()=>{window.print();document.title=t},50);
}
$('#bPdf').onclick=()=>gerarPdf('salvar').catch(e=>alert('Erro ao gerar o PDF: '+e.message));

/* ---- Salvar no aparelho ou compartilhar (WhatsApp, e-mail, Drive…) ---- */
async function entregar(blob,nome,acao){
  if(acao==='compartilhar'){
    const file=new File([blob],nome,{type:blob.type});
    if(navigator.canShare&&navigator.canShare({files:[file]})){
      try{await navigator.share({files:[file],title:nome});setStatus('Laudo compartilhado.');return true}
      catch(e){if(e.name==='AbortError'){setStatus('Compartilhamento cancelado.');return false}
        if(e.name==='NotAllowedError')return botaoCompartilhar(file);}}
    const r=await salvarArquivos([file]);if(r==='escolhida'||r==='downloads')avisoSemCompartilhar(nome,null,r);return!!r}
  return!!await salvarArquivos([new File([blob],nome,{type:blob.type})])}
/* Depois de gerar o Word/PDF: grava o laudo e continua nele, para gerar o outro formato sem precisar reabrir (laudo novo: botão "Novo laudo") */
async function concluirLaudo(nome,c,eds){
  if(!caso||caso.id!==c.id){if(!c._vazio)await marcarGerado([c.id],eds);return} // outro laudo foi aberto antes de o compartilhamento terminar
  if(!caso._vazio){caso.geradoEm=Date.now();caso.alteradoAposGerar=eds[c.id]!==(edicoes[c.id]||0);renderAvisoGerado()}
  window.limparReq?.(); // a requisição lida não passa para o próximo laudo
  const ok=await gravarCaso();renderAvisoGerado();
  if(ok||caso._vazio)setStatus(`"${nome}" gerado. O laudo continua aberto.`)} // se a gravação falhou, fica à vista o "Erro ao salvar"
function avisoSemCompartilhar(nome,aoPdf,onde='downloads'){ // o Chrome só compartilha PDF, imagens, áudio, vídeo e texto; Word (.docx) não
  const nomes=Array.isArray(nome)?nome:[nome],varios=nomes.length>1;
  const pasta=onde==='escolhida'?'na pasta que você escolheu':'pasta <b>Downloads</b>';
  let d=$('#dlgShare');if(!d){d=document.createElement('dialog');d.id='dlgShare';document.body.appendChild(d)}
  const word=nomes.some(x=>/\.docx$/i.test(x));
  d.innerHTML=`<div class="dlg-h"><h3>Compartilhar</h3><button class="ghost" data-close>✕</button></div><div class="dlg-b"><p style="margin-top:0">${word?'O navegador não permite que aplicativos web compartilhem arquivos <b>Word</b> diretamente (só PDF, imagens e textos).':'Este navegador não permite compartilhar arquivos diretamente.'}</p>
    <p>${varios?`Os arquivos <b>${nomes.map(esc).join(', ')}</b> foram <b>salvos no aparelho</b>. Para enviá-los, abra o app <b>Arquivos</b> (${pasta}), toque e segure os arquivos e escolha <b>Compartilhar</b>.`:`O arquivo <b>${esc(nomes[0])}</b> foi <b>salvo no aparelho</b>. Para enviá-lo, abra o app <b>Arquivos</b> (${pasta}), toque e segure o arquivo e escolha <b>Compartilhar</b>.`}${word?` Ou, no WhatsApp, use 📎 → Documento e escolha ${varios?'os arquivos':'o arquivo'}.`:''}</p>
    ${word&&navigator.canShare?`<p>Se preferir, compartilhe ${varios?'os laudos':'o laudo'} em <b>PDF</b>, que abre direto as opções de compartilhamento.</p>`:''}</div>
    <div class="dlg-f"><button data-close>OK</button>${word&&navigator.canShare?'<button class="pri" id="shPdf">📤 Compartilhar PDF</button>':''}</div>`;
  d.showModal();const bp=d.querySelector('#shPdf');if(bp)bp.onclick=()=>{d.close();(aoPdf||(()=>gerarPdf('compartilhar').catch(e=>alert('Erro ao gerar o PDF: '+e.message))))()}}
let descartarBotao=null; // responde pelo botão anterior, trocado por outro sem ter sido tocado
function botaoCompartilhar(file){ // quando a geração demora, o navegador exige um novo toque para compartilhar; devolve (Promise) true só depois de compartilhar
  if(descartarBotao)descartarBotao();
  const files=Array.isArray(file)?file:[file];
  let b=$('#shareNow');if(!b){b=document.createElement('button');b.id='shareNow';b.className='pri';b.style.cssText='position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:99;padding:12px 20px;box-shadow:0 2px 10px #0004';document.body.appendChild(b)}
  const tit=files.length>1?`${files.length} laudos`:files[0].name;
  b.textContent=`📤 Toque para compartilhar ${files.length>1?tit:'"'+tit+'"'}`;setStatus('Falta um toque no botão para compartilhar.');
  return new Promise(res=>{descartarBotao=()=>res(false);
    b.onclick=async()=>{b.remove();descartarBotao=null;try{await navigator.share({files,title:tit});setStatus(files.length>1?`${files.length} laudos compartilhados.`:'Laudo compartilhado.');res(true)}
      catch(e){setStatus(e.name==='AbortError'?'Compartilhamento cancelado.':'Não foi possível compartilhar. Tente de novo.');res(false)}}})}

/* ================= PDF (gerado no próprio app) ================= */
const PDF_W={"Helvetica":[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,556,222,556,333,1000,556,556,333,1000,667,333,1000,556,611,556,556,222,222,333,333,350,556,1000,333,1000,500,333,944,556,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],"Helvetica-Bold":[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,611,278,556,500,1000,556,556,333,1000,667,333,1000,611,611,611,611,278,278,500,500,350,556,1000,333,1000,556,333,944,611,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]};
const CP1252=(()=>{const m=new Map();const dec=new TextDecoder('windows-1252');for(let c=32;c<256;c++){const ch=dec.decode(new Uint8Array([c]));if(!m.has(ch))m.set(ch,c)}return m})();
const pdfCode=ch=>CP1252.get(ch)??(ch==='\u00a0'?32:63);
// Índices (H₃BO₃, 10⁻⁴…): a fonte do PDF não tem esses caracteres; saem como o algarismo comum, menor e deslocado
const PDF_IND=new Map([...'₀₁₂₃₄₅₆₇₈₉'].map((c,i)=>[c,[String(i),1]]).concat([...'⁰⁴⁵⁶⁷⁸⁹'].map((c,i)=>[c,['0456789'[i],-1]]),[['₋',['-',1]],['₊',['+',1]],['⁻',['-',-1]],['⁺',['+',-1]]])),PDF_IND_K=0.65;
const PDF_IGUAL={'\u03bc':'\u00b5','\u2212':'\u2013','\u2010':'-','\u2011':'-','\u2009':' ','\u202f':' '}; // mesmo sinal com outro código (mi, menos, hífen, espaço fino)
const pdfNorm=t=>String(t??'').normalize('NFC').replace(/[\u03bc\u2212\u2010\u2011\u2009\u202f]/g,c=>PDF_IGUAL[c]);
function pdfTrechos(txt){const out=[];for(const ch of pdfNorm(txt)){const x=PDF_IND.get(ch),d=x?x[1]:0,c=x?x[0]:ch,u=out[out.length-1];if(u&&u.d===d)u.t+=c;else out.push({t:c,d})}return out} // d: 0 normal, 1 abaixo da linha, -1 acima
// Caracteres do laudo que não existem na fonte do PDF (sairiam como "?")
function pdfSemFonte(d){const f=new Set(),ver=t=>{for(const ch of pdfNorm(t))if(!PDF_IND.has(ch)&&pdfCode(ch)===63&&ch!=='?'&&!/\s/.test(ch))f.add(ch)},runs=rs=>(rs||[]).forEach(r=>ver(r.text));
  d.blocks.forEach(b=>{runs(b.runs);(b.header||[]).forEach(ver);(b.rows||[]).forEach(r=>r.forEach(runs));if(b.t==='h')ver(b.title);if(b.caption)ver(b.caption);if(b.t==='sig')[b.nome,b.cargo,b.mat].forEach(ver)});
  [d.numero,d.protocolo,cfg.orgLinhas,cfg.endLinhas,...linhasRodape()].forEach(ver);return[...f]}
const avisoSemFonte=d=>{const f=pdfSemFonte(d);return f.length?[`O PDF não consegue mostrar ${f.length>1?'estes caracteres':'este caractere'}: ${f.join(' ')} (sairia "?" no lugar). Troque no texto ou gere o Word.`]:[]};
function pdfLarg(txt,neg,sz){const t=PDF_W[neg?'Helvetica-Bold':'Helvetica'];let w=0;for(const x of pdfTrechos(txt))for(const ch of x.t)w+=(t[pdfCode(ch)-32]||556)*(x.d?PDF_IND_K:1);return w*sz/1000}
/* Cabeçalho e rodapé: fonte do fonte-pdf.js, com as larguras e a altura de linha da Segoe UI do Word. Se um texto tiver caractere que ela não tem, sai em Helvetica. */
const CAB_LH=1.33,CAB_SUBIDA=1.079; // altura da linha e distância do topo dela até a base das letras (Segoe UI)
const cabTem=t=>typeof PDF_FONTE_CAB!=='undefined'&&pdfTrechos(t).every(x=>[...x.t].every(ch=>PDF_FONTE_CAB.normal.w[pdfCode(ch)-32]));
function cabLarg(txt,neg,sz){if(!cabTem(txt))return pdfLarg(txt,neg,sz);const t=PDF_FONTE_CAB[neg?'negrito':'normal'].w;let w=0;for(const x of pdfTrechos(txt))for(const ch of x.t)w+=t[pdfCode(ch)-32]*(x.d?PDF_IND_K:1);return w*sz/1000}
// quebra as linhas do cabeçalho na largura da coluna, como o Word
function cabLinhas(txt,larg,sz){const L=[];String(txt||'').split('\n').forEach(l=>{let cur='';l.split(/\s+/).filter(Boolean).forEach(w=>{const t=cur?cur+' '+w:w;if(cur&&cabLarg(t,true,sz)>larg){L.push(cur);cur=w}else cur=t});L.push(cur)});return L}
function pdfStr(txt){let o='(';for(const ch of txt){const c=pdfCode(ch);o+=c===40||c===41||c===92?'\\'+String.fromCharCode(c):c<128?String.fromCharCode(c):'\\'+c.toString(8).padStart(3,'0')}return o+')'}
function hexRGB(h){const n=parseInt(String(h||'#3b6fd4').replace('#',''),16);return[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255].map(v=>v.toFixed(3)).join(' ')}
function jpegInfo(b){let i=2;while(i<b.length){if(b[i]!==0xFF){i++;continue}const m=b[i+1];const len=b[i+2]<<8|b[i+3];if(m>=0xC0&&m<=0xCF&&m!==0xC4&&m!==0xC8&&m!==0xCC)return{h:b[i+5]<<8|b[i+6],w:b[i+7]<<8|b[i+8],comp:b[i+9]};i+=2+len}return null}
async function paraJpeg(src){ // logo PNG (com transparência) → JPEG em fundo branco
  if(src.startsWith('data:image/jpeg')){const by=dataURLBytes(src);const inf=jpegInfo(by);if(inf)return{bytes:by,...inf}}
  const img=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(new Error('imagem inválida'));im.src=src});
  const cv=document.createElement('canvas');cv.width=img.naturalWidth;cv.height=img.naturalHeight;const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.drawImage(img,0,0);
  const by=dataURLBytes(cv.toDataURL('image/jpeg',0.92));return{bytes:by,...jpegInfo(by)}}

async function montarPdf(d){
  const PW=595.28,PH=841.89,ML=56.69,MR=56.69,CW=PW-ML-MR,MM=2.8346;
  const cor=hexRGB(cfg.cor);const imgs=[];const imgId=new Map();
  async function img(src){if(!imgId.has(src)){imgs.push(await paraJpeg(src));imgId.set(src,imgs.length-1)}return imgId.get(src)}
  // cabeçalho
  // mesmas medidas da tabela do cabeçalho do Word (header1.xml): colunas de 1560, 5408 e 2670 twips, com 113 de margem à direita
  const TW=1/20,hsz=10,hlh=hsz*CAB_LH,mD=113*TW,orgX=ML+1560*TW,barX=orgX+5408*TW,endX=barX+2670*TW-mD;
  const orgL=cabLinhas(cfg.orgLinhas,5408*TW-mD,hsz),endL=String(cfg.endLinhas||'').trim()?cabLinhas(cfg.endLinhas,2670*TW-mD,hsz):[];
  let logo=null;if(cfg.logo){const k=await img(cfg.logo);const im=imgs[k];const f=Math.min(23*MM/im.w,28*MM/im.h);logo={k,w:im.w*f,h:im.h*f}}
  const hH=Math.max(logo?logo.h:0,orgL.length*hlh,endL.length*hlh);const topo=425*TW;const idSz=10,idH=idSz*CAB_LH+4,idTop=topo+hH+6.9,idY=idTop+2+idSz*CAB_SUBIDA;const corpoTopo=idTop+idH+11.2; // faixa azul com o nº do laudo/protocolo
  const ft=linhasRodape(),ftSz=9,ftLh=ftSz*CAB_LH,ftH=Math.max(2,ft.length)*ftLh+114*TW,ftW=184.6*MM,ftX=(PW-ftW)/2,ftY=PH-425*TW-13.8-ftH;const corpoFim=ftY-6.8;
  const pages=[];let ops=null,y=0;
  const novaPagina=()=>{ops=[];pages.push(ops);y=corpoTopo};
  const txt=(x,yy,t,neg,it,sz,rgb,cab)=>{const f=cab&&cabTem(t)?(neg?'F6':'F5'):neg?(it?'F4':'F2'):(it?'F3':'F1'),larg=cab?cabLarg:pdfLarg;
    for(const p of pdfTrechos(t)){const s=p.d?sz*PDF_IND_K:sz,y1=yy+(p.d>0?sz*0.14:p.d<0?-sz*0.34:0);ops.push(`BT ${rgb?rgb+' rg ':''}/${f} ${+s.toFixed(2)} Tf ${x.toFixed(2)} ${(PH-y1).toFixed(2)} Td ${pdfStr(p.t)} Tj ET${rgb?' 0 0 0 rg':''}`);x+=larg(p.t,neg,s)}};
  const linha=(x1,y1,x2,y2,w,rgb)=>ops.push(`q ${rgb?rgb+' RG ':''}${w} w ${x1.toFixed(2)} ${(PH-y1).toFixed(2)} m ${x2.toFixed(2)} ${(PH-y2).toFixed(2)} l S Q`);
  const cabe=h=>{if(y+h>corpoFim)novaPagina()};
  // quebra runs em linhas de palavras
  function linhasDe(runs,sz,larg,ind1){
    const pal=[];runs.forEach(r=>{String(r.text||'').split(/(\s+)/).forEach(p=>{if(p==='')return;if(/^\s+$/.test(p)){if(pal.length)pal[pal.length-1].esp=true;return}
      const ult=pal[pal.length-1];if(ult&&!ult.esp)ult.partes.push({t:p,r});else pal.push({partes:[{t:p,r}],esp:false})})});
    const largP=w=>w.partes.reduce((a,p)=>a+pdfLarg(p.t,p.r.b,sz),0);
    for(let k=0;k<pal.length;k++){const w=pal[k];w.w=largP(w); // palavra maior que a linha (endereço de site): continua na linha de baixo
      if(w.w<=larg||w.partes.length>1&&w.partes.some(p=>p.r!==w.partes[0].r))continue;
      const t=w.partes.map(p=>p.t).join(''),r=w.partes[0].r;let n=1;while(n<t.length&&pdfLarg(t.slice(0,n+1),r.b,sz)<=larg)n++;
      const b=Math.max(t.lastIndexOf('/',n-1)+1,t.lastIndexOf('%',n));if(b>n/2)n=b; // de preferência depois de "/" ou antes de "%"
      if(n>=t.length)continue;
      w.partes=[{t:t.slice(0,n),r}];w.w=largP(w);w.quebra=true;pal.splice(k+1,0,{partes:[{t:t.slice(n),r}],esp:w.esp});w.esp=false}
    const L=[];let cur=[],cw=0,lim=larg-ind1;const esp=pdfLarg(' ',false,sz);
    pal.forEach(w=>{const add=(cur.length?esp:0)+w.w;if(cur.length&&cw+add>lim){L.push({ws:cur,w:cw,lim});cur=[];cw=0;lim=larg}cw+=(cur.length?esp:0)+w.w;cur.push(w);if(w.quebra){L.push({ws:cur,w:cw,lim,ult:true});cur=[];cw=0;lim=larg}});
    if(cur.length||!L.length)L.push({ws:cur,w:cw,lim,ult:true});L[L.length-1].ult=true;return L}
  function escreverLinha(l,x0,yy,sz,align){
    const esp=pdfLarg(' ',false,sz);let gap=esp,x=x0;
    if(align==='center')x=x0+(l.lim-l.w)/2;else if(align==='right')x=x0+l.lim-l.w;else if(align==='justify'&&!l.ult&&l.ws.length>1)gap=esp+(l.lim-l.w)/(l.ws.length-1);
    l.ws.forEach((w,wi)=>{w.partes.forEach(p=>{const pw=pdfLarg(p.t,p.r.b,sz);txt(x,yy,p.t,p.r.b,p.r.i,sz);if(p.r.u)linha(x,yy+1.6,x+pw,yy+1.6,0.6);x+=pw});
      const prox=l.ws[wi+1];if(prox&&w.partes[w.partes.length-1].r.u&&prox.partes[0].r.u)linha(x,yy+1.6,x+gap,yy+1.6,0.6);x+=gap})}
  function paragrafo(runs,o){
    const sz=o.sz||12,lh=sz*(o.lh||1.5);let x0=ML,larg=CW,ind1=0;
    if(o.ind==='first')ind1=12.5*MM;else if(o.ind==='mat'){x0+=7.5*MM;larg-=7.5*MM}else if(o.ind==='hang'){x0+=12.7*MM;larg-=12.7*MM;ind1=-6.3*MM}
    const L=linhasDe(runs,sz,larg,ind1);if(o.before)y+=o.before;
    if(o.keep)cabe(L.length*lh+(o.keepExtra||0));
    L.forEach((l,i)=>{cabe(lh);escreverLinha(l,x0+(i===0?ind1:0),y+sz*0.8+(lh-sz)/2,sz,o.align||'justify');y+=lh});if(o.after)y+=o.after}
  // altura do cabeçalho e da 1ª linha da tabela (com a fonte, se for a única), que ficam na mesma página do nome dela
  const iniTab=t=>t?.t==='table'?Math.max(40,[t.header.map(h=>[T(h)]),t.rows[0]].reduce((a,l)=>a+Math.max(...l.map((c,j)=>linhasDe(c,11,t.cols[j]/20-8,0).length))*12.65+4,t.rows.length===1?15:0)):40;
  novaPagina();
  for(let bi=0;bi<d.blocks.length;bi++){const b=d.blocks[bi];
    if(b.pageBreak&&y>corpoTopo+1)novaPagina();
    switch(b.t){
      case 'p':paragrafo(b.runs,{ind:b.ind,align:b.align||'justify',...(b.simples?{lh:1.15,after:b.ref?12:6}:b.junto?{keep:true,keepExtra:18+24+4*12*1.2}:{})});break;
      case 'h':y+=12;paragrafo([...(b.n?[Bd(b.n+'  ')]:[]),{text:b.title,b:true,u:true}],{align:b.n?'left':'center',keep:true,keepExtra:d.blocks[bi+1]?.t==='caption'?17+iniTab(d.blocks[bi+2]):36});break; // título, nome da tabela e 1ª linha dela na mesma página
      case 'gap':cabe(18);y+=18;break;
      case 'caption':paragrafo(b.runs,{sz:9,lh:1.2,before:4,align:'left',keep:true,keepExtra:iniTab(d.blocks[bi+1])});break;
      case 'nota':paragrafo(b.runs,{sz:9,lh:1.2,before:2,align:'justify'});if(b.ultima)y+=8;break;
      case 'table':{const sz=11,lh=sz*1.15,cols=b.cols.map(c=>c/20),tw=cols.reduce((a,c)=>a+c,0),x0=ML+(CW-tw)/2;
        const celulas=row=>row.map((runs,j)=>linhasDe(runs,sz,cols[j]-8,0));
        const altura=cs=>Math.max(...cs.map(c=>c.length))*lh+4;
        const desenharLinha=(cs,top,bottom)=>{const h=altura(cs);cabe(h);let x=x0;if(top)linha(x0,y,x0+tw,y,1.2);
          cs.forEach((ls,j)=>{let yy=y+2+(h-4-ls.length*lh)/2;ls.forEach(l=>{escreverLinha(l,x+4,yy+sz*0.8+(lh-sz)/2,sz,cs.hdr||!b.align?'center':b.align[j]||'center');yy+=lh});x+=cols[j]});y+=h;linha(x0,y,x0+tw,y,bottom)};
        const hdr=celulas(b.header.map(h=>[T(h)]));hdr.hdr=true;cabe(altura(hdr)+lh*2);desenharLinha(hdr,true,1.2);
        b.rows.forEach((r,k)=>{const cs=celulas(r);if(y+altura(cs)+(k===b.rows.length-1?15:0)>corpoFim){novaPagina();desenharLinha(hdr,true,1.2)}desenharLinha(cs,false,k===b.rows.length-1?1.2:0.6)});y+=2;break}
      case 'img':{const CM=10*MM,lins=layoutFig(b),hs=lins.map(l=>l[0].h*CM),G=FIG_GAP*CM,hT=hs.reduce((a,h)=>a+h,0)+(lins.length-1)*0.3*CM; // fotos da figura lado a lado
        const capL=linhasDe([T(b.caption)],10,CW,0),capo=ls=>ls.forEach(l=>{escreverLinha(l,ML,y+8,10,'center');y+=12});cabe(6+capL.length*12+2+hT+4+12);y+=6;capo(capL);y+=2; // título, fotos e fonte na mesma página
        for(const[li,lin] of lins.entries()){const h=hs[li],lw=lin.reduce((a,x)=>a+x.w*CM,0)+G*(lin.length-1);let x=ML+(CW-lw)/2;
          for(const fo of lin){const k=await img(fo.f.src),w=fo.w*CM;
            ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(PH-y-h).toFixed(2)} cm /Im${k} Do Q`);ops.push(`q 0.6 0.6 0.6 RG 0.75 w ${x.toFixed(2)} ${(PH-y-h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S Q`);x+=w+G}
          y+=h+(li<lins.length-1?0.3*CM:0)}
        y+=4;capo(linhasDe([T(FONTE)],10,CW,0));y+=12;break} // 12 pt após a fonte
      case 'sig':{const sz=12,lh=sz*1.2;cabe(24+lh*4);y+=24;const l1='Assinado Digitalmente',w1=pdfLarg(l1,false,sz)+36;
        txt(ML+(CW-pdfLarg(l1,false,sz))/2,y+sz*0.85,l1,false,true,sz);linha(ML+(CW-w1)/2,y+lh,ML+(CW+w1)/2,y+lh,0.75);y+=lh;
        [[b.nome,true],[b.cargo,false],['Matrícula '+b.mat,false]].forEach(([t,n])=>{t=String(t||'');txt(ML+(CW-pdfLarg(t,n,sz))/2,y+sz*0.85,t,n,false,sz);y+=lh});break}
    }}
  // cabeçalho e rodapé em todas as páginas
  const N=pages.length;
  pages.forEach((o,pi)=>{ops=o;
    const hy=topo;if(logo)ops.push(`q ${logo.w.toFixed(2)} 0 0 ${logo.h.toFixed(2)} ${ML.toFixed(2)} ${(PH-hy-(hH+logo.h)/2).toFixed(2)} cm /Im${logo.k} Do Q`);
    const baseL=(L,i)=>hy+(hH-L.length*hlh)/2+i*hlh+hsz*CAB_SUBIDA;
    orgL.forEach((l,i)=>txt(orgX,baseL(orgL,i),l,true,false,hsz,cor,true));
    if(endL.length){endL.forEach((l,i)=>txt(endX-cabLarg(l,true,hsz),baseL(endL,i),l,true,false,hsz,cor,true));linha(barX,hy,barX,hy+hH,3,cor)}
    {const n=d.numero||'________',pr=d.protocolo||'________',a='LAUDO PERICIAL Nº ',b='PROTOCOLO Nº ',W='1 1 1',x0=ML+mD;
      ops.push(`q ${cor} rg ${ML.toFixed(2)} ${(PH-idTop-idH).toFixed(2)} ${CW.toFixed(2)} ${idH.toFixed(2)} re f Q`);
      txt(x0,idY,a,false,false,idSz,W,true);txt(x0+cabLarg(a,false,idSz),idY,n,true,false,idSz,W,true);
      const wb=cabLarg(pr,true,idSz),xb=ML+CW-mD-wb;txt(xb-cabLarg(b,false,idSz),idY,b,false,false,idSz,W,true);txt(xb,idY,pr,true,false,idSz,W,true)}
    ops.push(`q ${cor} rg ${ftX.toFixed(2)} ${(PH-ftY-ftH).toFixed(2)} ${ftW.toFixed(2)} ${ftH.toFixed(2)} re f Q`);
    const ftBase=i=>ftY+(ftH-Math.max(2,ft.length)*ftLh)/2+i*ftLh+ftSz*CAB_SUBIDA;
    ft.forEach((l,i)=>{let s2=ftSz;const lim=i?ftW-14.2:ftW-130;while(cabLarg(l,false,s2)>lim&&s2>5)s2-=0.25;txt((PW-cabLarg(l,false,s2))/2,ftBase(i),l,false,false,s2,'1 1 1',true)});
    let px=ftX+ftW-7.1;[[String(N),true],[' de ',false],[String(pi+1),true],['Página ',false]].forEach(([t,n])=>{px-=cabLarg(t,n,ftSz);txt(px,ftBase(0),t,n,false,ftSz,'1 1 1',true)})}); // números em negrito, como no Word
  // montagem binária
  const enc=s=>{const a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i)&255;return a};
  const partes=[],offs=[];let pos=0;const put=x=>{const a=typeof x==='string'?enc(x):x;partes.push(a);pos+=a.length};
  const objs=[];const obj=()=>{objs.push(null);return objs.length};
  const cat=obj(),pgs=obj(),fontes=['Helvetica','Helvetica-Bold','Helvetica-Oblique','Helvetica-BoldOblique'].map(()=>obj());
  const usaCab=typeof PDF_FONTE_CAB!=='undefined',fCab=usaCab?['normal','negrito'].map(k=>({...PDF_FONTE_CAB[k],o:[obj(),obj(),obj()]})):[]; // fonte, descrição e arquivo
  const imObj=imgs.map(()=>obj());const pObj=pages.map(()=>[obj(),obj()]);
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const escreve=(n,corpo,stream)=>{offs[n]=pos;put(`${n} 0 obj\n`);put(corpo);if(stream){put('\nstream\n');put(stream);put('\nendstream')}put('\nendobj\n')};
  escreve(cat,`<< /Type /Catalog /Pages ${pgs} 0 R >>`);
  escreve(pgs,`<< /Type /Pages /Count ${pages.length} /Kids [${pObj.map(p=>p[0]+' 0 R').join(' ')}] >>`);
  ['Helvetica','Helvetica-Bold','Helvetica-Oblique','Helvetica-BoldOblique'].forEach((f,i)=>escreve(fontes[i],`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`));
  fCab.forEach((f,i)=>{const by=dataURLBytes('data:font/ttf;base64,'+f.z),[a,ds,ar]=f.o;
    escreve(a,`<< /Type /Font /Subtype /TrueType /BaseFont /${f.nome} /FirstChar 32 /LastChar 255 /Widths [${f.w.join(' ')}] /FontDescriptor ${ds} 0 R /Encoding /WinAnsiEncoding >>`);
    escreve(ds,`<< /Type /FontDescriptor /FontName /${f.nome} /Flags 32 /FontBBox [${f.bbox.join(' ')}] /ItalicAngle 0 /Ascent 990 /Descent -210 /CapHeight 700 /StemV ${i?150:85} /FontFile2 ${ar} 0 R >>`);
    escreve(ar,`<< /Filter /FlateDecode /Length ${by.length} /Length1 ${f.n} >>`,by)});
  imgs.forEach((im,i)=>escreve(imObj[i],`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /${im.comp===1?'DeviceGray':im.comp===4?'DeviceCMYK':'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode${im.comp===4?' /Decode [1 0 1 0 1 0 1 0]':''} /Length ${im.bytes.length} >>`,im.bytes));
  const res=`<< /Font << /F1 ${fontes[0]} 0 R /F2 ${fontes[1]} 0 R /F3 ${fontes[2]} 0 R /F4 ${fontes[3]} 0 R${fCab.map((f,i)=>` /F${5+i} ${f.o[0]} 0 R`).join('')} >> /XObject << ${imObj.map((n,i)=>`/Im${i} ${n} 0 R`).join(' ')} >> >>`;
  pages.forEach((o,i)=>{const st=enc(o.join('\n'));escreve(pObj[i][0],`<< /Type /Page /Parent ${pgs} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources ${res} /Contents ${pObj[i][1]} 0 R >>`);escreve(pObj[i][1],`<< /Length ${st.length} >>`,st)});
  const xref=pos;put(`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`);for(let n=1;n<=objs.length;n++)put(String(offs[n]).padStart(10,'0')+' 00000 n \n');
  put(`trailer\n<< /Size ${objs.length+1} /Root ${cat} 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(partes,{type:'application/pdf'})}
async function gerarPdf(acao='salvar'){
  if(bloqueioAutor()||bloqueioMassa())return;
  atualizarPreviewAgora();const d=ultimoDoc,c=caso,eds=contarEdicoes([c.id]);
  const W=[...d.warnings,...avisoSemFonte(d)];
  if(W.length&&!confirm(`Há ${W.length} pendência(s):\n\n• ${W.join('\n• ')}\n\nGerar o PDF mesmo assim?`))return;
  setStatus('Gerando PDF…');const blob=await montarPdf(d);const nome=nomeArquivo('pdf');if(await entregar(blob,nome,acao)){await concluirLaudo(nome,c,eds);copiaNoDrive(blob,nome)}}
