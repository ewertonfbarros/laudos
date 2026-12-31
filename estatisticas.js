'use strict';
/* ================= Estatísticas =================
   Calcula os números direto dos laudos salvos no aparelho (IndexedDB), na hora em que o painel é aberto.
   Nada é gravado à parte: cada laudo novo ou editado já entra nas estatísticas. As fotos nunca são lidas
   para a exportação, então o CSV fica leve.
   Depende do script principal (index.html): DB, indice, cfg, $, esc, parseNum, SUB_EXAME, textosExames, baixar. */

const EST = { linhas: [], laudos: [] }; // laudos deste aparelho; os da equipe ficam no painel do gestor (nuvem.js), que usa estLinhasDoCaso, estResumo e estCSV

/* Data de referência do laudo: recebimento do material; sem ela, a data de criação no app. */
function estDataRef(c) {
  if (c.recebData && /^\d{4}-\d{2}-\d{2}$/.test(c.recebData)) return c.recebData;
  const d = new Date(c.criadoEm || c.atualizadoEm || 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* Prazo do laudo: dias corridos do recebimento ao encerramento (mesmo dia = 0).
   Sem uma das datas, ou com o encerramento antes do recebimento, fica fora da conta (NaN). */
function estPrazo(c) {
  const d = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : NaN; };
  const n = d(c.encData) - d(c.recebData);
  return n >= 0 ? n : NaN;
}

/* Técnicas a partir do texto dos exames (vale também para exames criados pelo perito nas Configurações). */
const EST_TECNICAS = [
  ['GC-MS', /cromatografia gasosa|gc-?ms|cg-?em/i], // não pega a CCD (cromatografia em camada delgada)
  ['LC-MS/MS', /lc-?ms|cromatografia l[ií]quida/i],
  ['HPLC', /\bhplc\b|clae/i],
  ['FTIR', /infravermelho|ftir/i],
  ['Colorimétrico', /colorim[ée]tric/i],
  ['CCD', /camada delgada|\bccd\b/i],
  ['Teste de chama', /teste de chama/i],
  ['Nitrato de prata', /nitrato de prata/i],
  ['Solubilidade', /solubilidade/i],
];
function estTecnicas(m, comp, semPad) { // semPad: sem os exames adicionais do laudo padrão (base do complementar)
  let textos;
  if (m.exame === 'livre' && String(m.exameLivre || '').trim()) textos = [m.exameLivre];
  else {
    textos = textosExames(m, comp); // solventes: solubilidade e FTIR
  }
  (m.exAdic || []).forEach(x => textos.push(typeof x === 'string' ? x : JSON.stringify(x)));
  // exames adicionais marcados por alíquota (CCD, GC-MS, LC-MS/MS), só nos exames complementares
  if (comp && typeof EX_ADIC !== 'undefined') (m.aliq || []).forEach(al => EX_ADIC.forEach(x => { if (al && al.ex && al.ex[x.id]) textos.push(x.texto); }));
  // laudo padrão: CCD, GC-MS e LC-MS/MS marcados no material valem para todas as alíquotas
  if (!comp && !semPad && typeof EX_ADIC !== 'undefined' && !m.semExame && m.tipo !== 'objeto' && m.exPad) EX_ADIC.forEach(x => { if (m.exPad[x.id]) textos.push(x.texto); });
  const t = textos.join(' ');
  return EST_TECNICAS.filter(([, re]) => re.test(t)).map(([n]) => n);
}

/* Exames realizados = alíquotas × técnicas (cada técnica conta como um exame; o colorimétrico conta 1, mesmo com vários reagentes).
   Modo padrão: alíquotas pela amostragem hipergeométrica (ou o nº informado); complementar: um por tubo.
   CCD, GC-MS e LC-MS/MS marcados por alíquota (complementar) contam só nas alíquotas marcadas; no padrão, marcados no material, contam em todas. Sem exame = 0. */
/* Alíquotas retiradas para exame: modo padrão pela amostragem hipergeométrica (ou o nº informado no material;
   planta in natura também, sobre os espécimes); complementar: um por tubo recebido; sem exame = 0. */
function estNumAliq(m, comp) {
  if (!comp && m.semExame) return 0;
  return comp ? Math.max(1, (m.aliq || []).length) : nAliqDe(m);
}
function estNumExames(m, comp) {
  const nAl = estNumAliq(m, comp);
  if (!nAl) return 0;
  const base = estTecnicas(m, false, comp); // técnicas de todas as alíquotas (no padrão, inclui CCD/GC-MS do material)
  let n = nAl * Math.max(1, base.length);
  if (comp && typeof EX_ADIC !== 'undefined') (m.aliq || []).forEach(al => {
    const t = EX_ADIC.filter(x => al && al.ex && al.ex[x.id]).map(x => x.texto).join(' ');
    n += EST_TECNICAS.filter(([nm, re]) => re.test(t) && !base.includes(nm)).length;
  });
  return n;
}

/* Perito do laudo: o gravado no próprio laudo; laudos antigos sem essa informação usam o das Configurações. */
const estPerito = c => String(c.perito || '').trim() || (c._dono ? String(c._dono).split('@')[0] : String(cfg.perito || '').trim());
const estMatricula = c => String(c.perito || '').trim() ? String(c.matricula || '').trim() : c._dono ? '' : String(cfg.matricula || '').trim();

/* Substâncias do laudo: as das Configurações + as que vieram de outro aparelho (gravadas no laudo).
   Um resultado de substância desconhecida aparece com o próprio identificador, em vez de sumir. */
function estSubsDoCaso(c) {
  const base = cfg.subs || [], ids = new Set(base.map(s => s.id)), extra = [];
  const info = c.subsInfo || {};
  (c.materiais || []).forEach(m => Object.keys(m.res || {}).forEach(id => {
    if (ids.has(id)) return; ids.add(id);
    const i = info[id] || {};
    extra.push({ id, rotulo: i.rotulo || id, controlada: !!i.controlada, solvente: !!i.solvente });
  }));
  return extra.length ? base.concat(extra) : base;
}

/* Uma linha por material examinado.
   No painel da equipe, c é só o resumo do laudo: campo novo usado aqui precisa entrar também em RESUMO_* (google/servidor/Codigo.gs). */
function estLinhasDoCaso(c) {
  const comp = c.modo === 'complementar';
  // NBOMe / outra droga sintética: cada nome específico conta como substância própria (ex.: "25I-NBOMe")
  const xs = typeof expandirSint === 'function' ? expandirSint(c) : null;
  if (xs) c = xs.c;
  const subs = xs ? estSubsDoCaso(c).filter(s => !s.id.includes(':')).flatMap(s => s.id === 'nbome' || s.id === 'sint' ? xs.novas.filter(x => x.id.startsWith(s.id + ':')).concat([s]) : [s]) : estSubsDoCaso(c);
  const perito = estPerito(c), matricula = estMatricula(c);
  const out = [];
  (c.materiais || []).forEach((m, i) => {
    if (m.tipo === 'objeto') return; // objeto sem exame
    const liq = m.tipo === 'liquido' && m.medida !== 'massa'; // líquido pesado entra como massa
    const prelim = s => !!s.controlada && !s.solvente && !comp && !!(m.prelim && m.prelim[s.id]);
    // resultados divergentes entre alíquotas (exames complementares): positivo se deu positivo em alguma alíquota
    const divA = comp && !!m.divAliq && (m.aliq || []).length > 1;
    const vals = s => { const v = m.res && m.res[s.id]; if (!v) return []; return divA ? m.aliq.map(a => (a.res && a.res[s.id]) || v) : [v]; };
    const pos = subs.filter(s => vals(s).includes('P') && !prelim(s));
    const neg = subs.filter(s => vals(s).length && !vals(s).includes('P') && !prelim(s));
    const porAliq = divA ? subs.filter(s => vals(s).length).map(s => {
      const vs = vals(s), rot = k => letra(i) + (k + 1), parte = v => vs.map((x, k) => x === v ? rot(k) : '').filter(Boolean).join(', ');
      return `${s.rotulo}: ` + [['P', 'positivo'], ['N', 'negativo']].filter(([v]) => vs.includes(v)).map(([v, n]) => `${parte(v)} ${n}`).join('; ');
    }).join(' | ') : '';
    const pre = subs.filter(s => m.res && (m.res[s.id] === 'P' || m.res[s.id] === 'N') && prelim(s));
    let v;
    if (comp) v = (m.aliq || []).map(a => parseNum(a.massa)).filter(x => !isNaN(x)).reduce((a, b) => a + b, 0) || NaN;
    else v = parseNum(m.massa);
    let massaG = NaN, volML = NaN;
    if (!isNaN(v)) {
      if (liq) volML = m.unid === 'L' ? v * 1000 : v;
      else massaG = m.unid === 'kg' ? v * 1000 : v;
    }
    out.push({
      laudoId: c.id, perito, matricula, numero: c.numero || '', protocolo: c.protocolo || '', data: estDataRef(c), prazo: estPrazo(c),
      municipio: c.municipio || '', modo: comp ? 'Complementar' : 'Padrão',
      material: letra(i),
      tipo: m.tipo === 'vegetal' && m.vegTipo === 'mescl' ? 'Mesclado' : ({ solido: 'Sólido', vegetal: 'Vegetal', comprimido: 'Comprimido/cápsula', microselo: 'Microselo / papel impregnado', liquido: 'Líquido', resqobj: 'Resquício em objeto', planta: 'Planta in natura' })[m.tipo] || m.tipo || '', porcoes: m.tipo === 'planta' && !comp ? 0 : Math.max(1, parseInt(m.qtd) || 1),
      plantas: m.tipo === 'planta' && !comp ? Math.max(1, parseInt(m.qtd) || 1) : 0, // planta in natura: contada em espécimes (sem massa)
      aliquotas: estNumAliq(m, comp), // alíquotas retiradas para exame
      exames: estNumExames(m, comp), // alíquotas × técnicas
      semExame: !comp && !!m.semExame, // encaminhado ao complementar sem exame no plantão
      massaG, volML, tipoMassa: liq ? 'Volume' : (m.tipoMassa || ''),
      positivos: pos.map(s => s.rotulo), negativos: neg.map(s => s.rotulo), preliminares: pre.map(s => s.rotulo), porAliq,
      controladaPos: pos.filter(s => s.controlada).map(s => s.rotulo),
      livre: m.exame === 'livre' ? String(m.exameLivre || '').trim() : '',
      tecnicas: estTecnicas(m, comp),
    });
  });
  return out;
}

async function estCarregar() {
  const linhas = [], laudos = [];
  for (const x of indice) {
    const c = await DB.get('caso:' + x.id);
    if (!c) continue;
    laudos.push({ id: c.id, perito: estPerito(c), data: estDataRef(c), prazo: estPrazo(c), modo: c.modo === 'complementar' ? 'Complementar' : 'Padrão', municipio: c.municipio || '' });
    linhas.push(...estLinhasDoCaso(c));
  }
  EST.linhas = linhas; EST.laudos = laudos;
}

/* ---------- Formatação ---------- */
const estN = (v, d = 0) => (isNaN(v) ? 0 : v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const estMassa = g => g >= 1000 ? estN(g / 1000, 3) + ' kg' : estN(g, 2) + ' g';
const estPct = (a, b) => b ? estN(100 * a / b, 1) + '%' : '–';
const estMes = ym => { const [y, m] = ym.split('-'); return `${MESES[+m - 1].slice(0, 3)}/${y.slice(2)}`; };
function estBarra(v, max) { const w = max ? Math.max(2, Math.round(100 * v / max)) : 0; return `<span class="est-bar"><i style="width:${w}%"></i></span>`; }

const estDias = v => `${estN(v, Number.isInteger(v) ? 0 : 1)} ${v >= 2 ? 'dias' : 'dia'}`;
const estMedia = a => a.length ? Math.round(10 * a.reduce((x, y) => x + y, 0) / a.length) / 10 : NaN;
// prazo do recebimento ao encerramento: média, mediana e maior (este aparelho e painel da equipe)
function estPrazoHTML(p, total) {
  const kpi = (v, t) => `<div class="est-kpi"><b>${v}</b><span>${t}</span></div>`, fora = total - p.n;
  if (!p.n) return '<p class="hint">Nenhum laudo com as datas de recebimento e de encerramento.</p>';
  return `<div class="est-kpis">${kpi(estDias(p.media), 'prazo médio')}${kpi(p.metade ? 'até ' + estDias(p.metade) : 'mesmo dia', 'em metade dos laudos')}${kpi(p.maior ? estDias(p.maior) : 'mesmo dia', 'maior prazo')}</div>
    <p class="hint">Dias corridos, em ${estN(p.n)} laudo(s).${fora ? ` ${estN(fora)} fora da conta, sem as duas datas ou com o encerramento antes do recebimento.` : ''}</p>`;
}

/* ---------- Período ---------- */
function estHoje() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function estPreset(p) {
  const h = estHoje(), [y, m] = h.split('-');
  if (p === 'mes') return [`${y}-${m}-01`, h];
  if (p === 'ano') return [`${y}-01-01`, h];
  if (p === '12m') { const d = new Date(); d.setFullYear(d.getFullYear() - 1); d.setDate(d.getDate() + 1); return [estDataRef({ criadoEm: d.getTime() }), h]; }
  return ['', ''];
}

/* ---------- Cálculo (este aparelho e painel da equipe) ----------
   L: linhas (uma por material) já filtradas; laudos: laudos já filtrados; todas: linhas sem o filtro de data, para
   reconhecer substâncias novas; de: início do período ('' = sem início). */
function estResumo(L, laudos, todas, de) {
  const comControl = L.filter(r => r.controladaPos.length);
  const massaControl = comControl.reduce((a, r) => a + (isNaN(r.massaG) ? 0 : r.massaG), 0);
  const porcoes = L.reduce((a, r) => a + r.porcoes, 0);
  const plantas = L.reduce((a, r) => a + (r.plantas || 0), 0);
  const aliquotas = L.reduce((a, r) => a + (r.aliquotas || 0), 0);
  const exames = L.reduce((a, r) => a + (r.exames || 0), 0); // alíquotas × técnicas
  const volTotal = L.reduce((a, r) => a + (isNaN(r.volML) ? 0 : r.volML), 0);

  // Por substância (positivos definitivos)
  const porSub = new Map();
  L.forEach(r => r.positivos.forEach(s => {
    const o = porSub.get(s) || { mat: 0, porc: 0, aliq: 0, massa: 0, vol: 0, laudos: new Set() };
    o.mat++; o.porc += r.porcoes; o.aliq += r.aliquotas || 0; o.laudos.add(r.laudoId);
    if (!isNaN(r.massaG)) o.massa += r.massaG;
    if (!isNaN(r.volML)) o.vol += r.volML;
    porSub.set(s, o);
  }));
  const subsOrd = [...porSub.entries()].sort((a, b) => b[1].massa - a[1].massa || b[1].mat - a[1].mat);
  const maxMassa = Math.max(0, ...subsOrd.map(([, o]) => o.massa));
  const controladas = new Set(L.flatMap(r => r.controladaPos));

  // Por mês
  const meses = new Map();
  laudos.forEach(l => { const k = l.data.slice(0, 7); const o = meses.get(k) || { laudos: 0, mat: 0, massa: 0, prazos: [] }; o.laudos++; if (l.prazo >= 0) o.prazos.push(l.prazo); meses.set(k, o); });
  L.forEach(r => { const o = meses.get(r.data.slice(0, 7)); if (!o) return; o.mat++; if (r.controladaPos.length && !isNaN(r.massaG)) o.massa += r.massaG; });
  const mesesOrd = [...meses.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1);
  const maxMesL = Math.max(0, ...mesesOrd.map(([, o]) => o.laudos));

  // Prazo do recebimento ao encerramento
  const pz = laudos.map(l => l.prazo).filter(v => v >= 0).sort((a, b) => a - b);
  const prazo = { n: pz.length, media: estMedia(pz), metade: pz[Math.ceil(pz.length / 2) - 1], maior: pz[pz.length - 1] };

  // Técnicas
  const tec = new Map();
  L.forEach(r => r.tecnicas.forEach(t => tec.set(t, (tec.get(t) || 0) + 1)));
  const tecOrd = [...tec.entries()].sort((a, b) => b[1] - a[1]);

  // Municípios
  const mun = new Map();
  laudos.forEach(l => { const k = l.municipio || '(não informado)'; mun.set(k, (mun.get(k) || 0) + 1); });
  const munOrd = [...mun.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

  // Peritos (só aparece quando há laudos de mais de um perito neste aparelho)
  const per = new Map();
  laudos.forEach(l => { const k = l.perito || '(não informado)'; const o = per.get(k) || { laudos: 0, mat: 0, exames: 0, massa: 0 }; o.laudos++; per.set(k, o); });
  L.forEach(r => { const o = per.get(r.perito || '(não informado)'); if (!o) return; o.mat++; o.exames += r.exames || 0; if (r.controladaPos.length && !isNaN(r.massaG)) o.massa += r.massaG; });
  const perOrd = [...per.entries()].sort((a, b) => b[1].laudos - a[1].laudos);

  // Substâncias novas ou incomuns: primeira ocorrência no período, ou até 2 ocorrências nos 12 meses anteriores
  const ini = de || (L.length ? L.map(r => r.data).sort()[0] : '');
  const d12 = ini ? (() => { const [y, m, d] = ini.split('-'); return `${+y - 1}-${m}-${d}`; })() : '';
  const novas = [];
  const temBase = !!de && todas.some(r => r.data < de);
  if (temBase) porSub.forEach((o, s) => {
    const antes = todas.filter(r => r.data < ini && r.positivos.includes(s));
    const antes12 = antes.filter(r => r.data >= d12);
    if (!antes.length) novas.push([s, 'primeira ocorrência registrada', o.mat]);
    else if (antes12.length <= 2) novas.push([s, `${antes12.length} ocorrência(s) nos 12 meses anteriores`, o.mat]);
  });
  const livres = [...new Set(L.filter(r => r.livre).map(r => r.livre))];
  const prelims = L.filter(r => r.preliminares.length).length;
  return { comControl, massaControl, porcoes, plantas, aliquotas, exames, volTotal, subsOrd, maxMassa, controladas, mesesOrd, maxMesL,
    tecOrd, munOrd, perOrd, novas, temBase, livres, prelims, prazo };
}

/* ---------- Desenho (este aparelho) ---------- */
function estRender() {
  const de = $('#estDe').value, ate = $('#estAte').value, inclComp = $('#estComp').checked;
  const noPer = d => (!de || d >= de) && (!ate || d <= ate);
  const L = EST.linhas.filter(r => noPer(r.data) && (inclComp || r.modo === 'Padrão'));
  const laudos = EST.laudos.filter(l => noPer(l.data) && (inclComp || l.modo === 'Padrão'));
  const box = $('#estBody');
  if (!EST.laudos.length) { box.innerHTML = '<p class="hint">Ainda não há laudos salvos neste aparelho.</p>'; return; }
  if (!laudos.length) {
    const nComp = inclComp ? 0 : EST.laudos.filter(l => noPer(l.data) && l.modo !== 'Padrão').length;
    box.innerHTML = `<p class="hint">Nenhum laudo${nComp ? ' padrão' : ''} no período escolhido.${nComp ? ` Há ${estN(nComp)} complementar(es): marque “Incluir laudos complementares”.` : ''}</p>`; return;
  }

  const { comControl, massaControl, porcoes, plantas, aliquotas, exames, volTotal, subsOrd, maxMassa, controladas, mesesOrd, maxMesL,
    tecOrd, munOrd, perOrd, novas, temBase, livres, prelims, prazo } = estResumo(L, laudos, EST.linhas, de);

  const kpi = (v, t) => `<div class="est-kpi"><b>${v}</b><span>${t}</span></div>`;
  // laudos que existem mas ficaram fora da conta (complementares desmarcados ou fora do período): avisa para não parecer que faltam
  const compFora = inclComp ? 0 : EST.laudos.filter(l => noPer(l.data) && l.modo !== 'Padrão').length;
  const foraPer = EST.laudos.filter(l => !noPer(l.data)).length;
  const fora = [compFora ? `${estN(compFora)} complementar(es) não ${compFora === 1 ? 'entrou' : 'entraram'} (marque “Incluir laudos complementares”)` : '',
    foraPer ? `${estN(foraPer)} fora do período escolhido` : ''].filter(Boolean);
  box.innerHTML = `
  <p class="hint" style="margin:4px 0 8px">${estN(EST.laudos.length)} laudo(s) neste aparelho${fora.length ? `: ${fora.join('; ')}` : ''}.</p>
  <div class="est-kpis">
    ${kpi(estN(laudos.length), 'laudos')}
    ${kpi(estN(L.length), 'materiais examinados')}
    ${kpi(estN(porcoes), 'porções')}
    ${kpi(estN(aliquotas), 'alíquotas retiradas para exame')}
    ${kpi(estN(exames), 'exames realizados')}
    ${kpi(estMassa(massaControl), 'massa com substância controlada')}
    ${kpi(estPct(comControl.length, L.length), 'materiais positivos p/ controlada')}
    ${plantas ? kpi(estN(plantas), 'plantas in natura (espécimes)') : ''}
    ${volTotal ? kpi(estN(volTotal, 0) + ' mL', 'líquidos (volume)') : ''}
  </div>

  <h4>Prazo do recebimento ao encerramento</h4>
  ${estPrazoHTML(prazo, laudos.length)}

  <h4>Substâncias identificadas (resultado definitivo)</h4>
  ${subsOrd.length ? `<table class="est-t"><thead><tr><th>Substância</th><th>Laudos</th><th>Materiais</th><th>Porções</th><th>Alíquotas</th><th>Massa</th><th></th></tr></thead><tbody>
    ${subsOrd.map(([s, o]) => `<tr><td>${esc(s)}${controladas.has(s) ? '' : ' <small class="hint">(não controlada)</small>'}</td><td>${estN(o.laudos.size)}</td><td>${estN(o.mat)}</td><td>${estN(o.porc)}</td><td>${estN(o.aliq)}</td><td>${o.massa ? estMassa(o.massa) : o.vol ? estN(o.vol) + ' mL' : '–'}</td><td>${estBarra(o.massa, maxMassa)}</td></tr>`).join('')}
  </tbody></table>
  <p class="hint">Um material com mais de uma substância conta em cada uma delas (ex.: cocaína com ácido bórico). A massa soma massas brutas e líquidas como foram lançadas.</p>`
  : '<p class="hint">Nenhum resultado positivo no período.</p>'}

  ${novas.length || livres.length || prelims || !temBase ? `<h4>Atenção: substâncias novas ou incomuns</h4>${temBase ? '' : '<p class="hint">Para detectar substâncias novas, escolha um período com laudos anteriores a ele (ex.: "Este mês").</p>'}<ul class="est-ul">
    ${novas.map(([s, why, n]) => `<li><b>${esc(s)}</b>: ${esc(why)} (${n} material(is) no período)</li>`).join('')}
    ${livres.map(t => `<li>Exame em texto livre: <i>${esc(t.length > 120 ? t.slice(0, 120) + '…' : t)}</i></li>`).join('')}
    ${prelims ? `<li>${prelims} material(is) com resultado preliminar, aguardando exame complementar</li>` : ''}
  </ul>` : ''}

  ${perOrd.length > 1 ? `<h4>Por perito</h4>
  <table class="est-t"><thead><tr><th>Perito</th><th>Laudos</th><th>Materiais</th><th>Massa controlada</th></tr></thead><tbody>
    ${perOrd.map(([p, o]) => `<tr><td>${esc(p)}</td><td>${estN(o.laudos)}</td><td>${estN(o.mat)}</td><td>${estMassa(o.massa)}</td></tr>`).join('')}
  </tbody></table>` : ''}

  <h4>Por mês</h4>
  <table class="est-t est-mes"><thead><tr><th>Mês</th><th>Laudos</th><th>Materiais</th><th>Massa controlada</th><th>Prazo médio</th><th></th></tr></thead><tbody>
    ${mesesOrd.map(([k, o]) => `<tr><td>${estMes(k)}</td><td>${estN(o.laudos)}</td><td>${estN(o.mat)}</td><td>${estMassa(o.massa)}</td><td>${o.prazos.length ? estDias(estMedia(o.prazos)) : '–'}</td><td>${estBarra(o.laudos, maxMesL)}</td></tr>`).join('')}
  </tbody></table>

  <div class="est-2">
    <div><h4>Técnicas utilizadas</h4>
      ${tecOrd.length ? `<table class="est-t"><thead><tr><th>Técnica</th><th>Materiais</th></tr></thead><tbody>${tecOrd.map(([t, n]) => `<tr><td>${esc(t)}</td><td>${estN(n)}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">Sem dados.</p>'}
    </div>
    <div><h4>Municípios (top 10)</h4>
      <table class="est-t"><thead><tr><th>Município</th><th>Laudos</th></tr></thead><tbody>${munOrd.map(([m, n]) => `<tr><td>${esc(m)}</td><td>${estN(n)}</td></tr>`).join('')}</tbody></table>
    </div>
  </div>`;
}

/* ---------- Exportação (CSV para Excel, sem fotos) ---------- */
function estCSVAparelho() {
  const de = $('#estDe').value, ate = $('#estAte').value, inclComp = $('#estComp').checked;
  estCSV(EST.linhas.filter(r => (!de || r.data >= de) && (!ate || r.data <= ate) && (inclComp || r.modo === 'Padrão')), de, ate);
}
function estCSV(L, de, ate) {
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?[\d.,]+$/.test(s)) s = "'" + s; // texto que o Excel leria como fórmula
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const num = (v, d) => isNaN(v) ? '' : v.toFixed(d).replace('.', ',');
  const perito = String(cfg.perito || '').trim();
  const cab = ['Perito', 'Matrícula', 'Data', 'Nº laudo', 'Protocolo', 'Município', 'Modo', 'Material', 'Tipo', 'Porções', 'Plantas (espécimes)', 'Alíquotas', 'Exames realizados', 'Massa (g)', 'Tipo de massa', 'Volume (mL)', 'Positivo', 'Negativo', 'Preliminar', 'Resultados por alíquota', 'Sem exame (complementar)', 'Técnicas', 'Exame (texto livre)', 'Prazo do laudo (dias)'];
  const rows = L.map(r => [r.perito, r.matricula, r.data.split('-').reverse().join('/'), r.numero, r.protocolo, r.municipio, r.modo, r.material, r.tipo, r.porcoes, r.plantas || '', r.aliquotas, r.exames,
    num(r.massaG, 3), r.tipoMassa, num(r.volML, 1), r.positivos.join(' + '), r.negativos.join(' + '), r.preliminares.join(' + '), r.porAliq || '', r.semExame ? 'Sim' : '', r.tecnicas.join(' + '), r.livre, num(r.prazo, 0)]);
  const csv = '﻿' + [cab, ...rows].map(l => l.map(q).join(';')).join('\r\n');
  // Nome do perito no arquivo (sem acentos/símbolos) para identificar cada CSV ao juntar vários;
  // com laudos de vários peritos, o arquivo é marcado como consolidado.
  const nomes = new Set(L.map(r => r.perito).filter(Boolean));
  const slug = nomes.size > 1 ? 'consolidado' : ([...nomes][0] || perito).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  baixar(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `estatisticas-laudos-${slug ? slug + '-' : ''}${de || 'inicio'}-a-${ate || estHoje()}.csv`);
}

/* ---------- Abertura ---------- */
async function abrirEstatisticas() {
  const dlg = $('#dlgEst');
  if (!$('#estDe').value && !$('#estAte').value) { const [a, b] = estPreset('ano'); $('#estDe').value = a; $('#estAte').value = b; }
  $('#estBody').innerHTML = '<p class="hint">Calculando…</p>';
  dlg.showModal();
  try { await estCarregar(); estRender(); }
  catch (e) { $('#estBody').innerHTML = `<p class="hint">Não foi possível calcular: ${esc(e.message)}</p>`; }
}
$('#bEst').onclick = () => abrirEstatisticas();
$('#estDe').onchange = $('#estAte').onchange = $('#estComp').onchange = estRender;
document.querySelectorAll('[data-est-p]').forEach(b => b.onclick = () => { const [a, c] = estPreset(b.dataset.estP); $('#estDe').value = a; $('#estAte').value = c; estRender(); });
$('#estCsv').onclick = estCSVAparelho;
