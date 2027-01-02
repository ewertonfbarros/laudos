/* Laudos de entorpecentes: SERVIDOR no Google institucional (etapa 1 da versão online).
 *
 * Guarda os laudos no Drive compartilhado da instituição e confere quem pede:
 *  - cada perito lê e grava só os seus laudos;
 *  - o gestor lê os laudos de todos, mas não altera os de outro perito;
 *  - só contas do DOMINIO entram, e só as autorizadas (aba "autorizados" da planilha, mantida pelo gestor no app;
 *    quem não está na lista pode "Pedir acesso", e o gestor aprova ou recusa). Gestores e PERITOS entram sempre.
 * Quem grava é sempre este script. Cada perito só lê, no Drive, as próprias pastas de Word/PDF e de fotos (Pastas.gs).
 * A versão substituída vai para "versoes" e o laudo excluído vai para "lixeira". Passados DIAS_LIXEIRA dias da exclusão,
 * a limpeza diária (gatilhos instalados por "instalarLimpeza") manda o arquivo, as versões antigas e as fotos só dele para a
 * lixeira do Google, que os guarda por mais 30 dias antes de apagar de vez. A mesma limpeza deixa em "versoes" só a última
 * cópia de cada dia de cada laudo.
 *
 * Passo a passo em google/LEIA.md (seção "Etapa 1").
 */
const PASTA_RAIZ_ID = 'COLE_AQUI_O_ID_DA_PASTA';      // pasta do Drive compartilhado (trecho do endereço depois de /folders/)
const ORIGEM = 'https://ewertonfbarros.github.io';     // única página que pode conversar com o servidor
const DOMINIO = 'politec.mt.gov.br';
const GESTORES = ['COLE_AQUI_O_EMAIL_DO_GESTOR'];     // e-mails funcionais dos gestores, entre aspas e separados por vírgula (só no editor do servidor, nunca aqui)
const PERITOS = [];                                    // autorizados fixos (além dos da aba "autorizados", que o gestor mantém pelo app)
const LIMITE_LAUDO = 20 * 1024 * 1024;                 // 20 MB por laudo (as fotos ainda vão dentro do laudo até a etapa 4)
const DIAS_LIXEIRA = 180;                              // dias que o laudo excluído fica na pasta "lixeira" antes da lixeira do Google

/* ================= Configuração (rode uma vez pelo editor: escolha "configurar" e clique em Executar) ================= */
function configurar() {
  const raiz = DriveApp.getFolderById(PASTA_RAIZ_ID), P = PropertiesService.getScriptProperties();
  ['laudos', 'versoes', 'lixeira', 'config', 'fotos', 'documentos'].forEach(function (n) { P.setProperty('pasta:' + n, subpasta_(raiz, n).getId()); });
  if (!P.getProperty('planilha')) {
    const ss = SpreadsheetApp.create('Laudos - índice e registro');
    DriveApp.getFileById(ss.getId()).moveTo(raiz);
    const ind = ss.getSheets()[0]; ind.setName('indice'); ind.appendRow(COLS_INDICE);
    ss.insertSheet('registro').appendRow(['quando', 'conta', 'ação', 'laudo', 'dono', 'resultado', 'aparelho']);
    P.setProperty('planilha', ss.getId());
  }
  Logger.log('Pronto. Pasta: ' + raiz.getName() + ' · planilha: ' + P.getProperty('planilha') + ' · dono: ' + Session.getEffectiveUser().getEmail());
}

/* ================= Página-ponte (o app abre este endereço numa moldura oculta ou numa janela) ================= */
function doGet(e) {
  // A implantação pública (só para doPost, com chave) não entrega a ponte: sem conta do domínio, nada além deste aviso.
  if (!Session.getActiveUser().getEmail()) return ContentService.createTextOutput('Servidor do app de laudos. Entre com o e-mail funcional pelo app.');
  const p = (e && e.parameter) || {};
  const t = HtmlService.createTemplateFromFile('Ponte');
  t.modo = p.modo === 'moldura' ? 'moldura' : 'janela';
  t.origem = ORIGEM;
  return t.evaluate().setTitle('Laudos: conexão com o Google')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* Única porta de entrada, chamada pela ponte (google.script.run.api). */
function api(acao, dados) {
  let u = null;
  try {
    u = usuario_();
    const f = ACOES_[acao];
    if (!f) throw new Error('ação desconhecida: ' + acao);
    if (!u.autorizado && LIVRES_.indexOf(acao) < 0) throw new Error('Acesso não autorizado: peça acesso ao gestor pelo app (Configurações → Conta institucional).');
    return { ok: true, r: f(u, dados || {}) };
  } catch (e) {
    const msg = String(e && e.message || e);
    try { registrar_(u ? u.email : '?', acao, dados && dados.id, dados && dados.dono, 'erro: ' + msg, dados && dados.aparelho); } catch (e2) {}
    return { ok: false, erro: msg };
  }
}

const ACOES_ = {
  quem: function (u) { return { email: u.email, gestor: u.gestor, autorizado: u.autorizado, situacao: u.situacao, pedidoEm: u.pedidoEm, dono: Session.getEffectiveUser().getEmail() }; },
  pedirAcesso: pedirAcesso_,
  acessosListar: acessosListar_,
  acessoDecidir: acessoDecidir_,
  listar: listar_,
  ler: ler_,
  resumos: resumos_,
  leituras: leituras_,
  salvar: salvar_,
  excluir: excluir_,
  catalogoLer: catalogoLer_,
  catalogoSalvar: catalogoSalvar_,
  pessoalLer: pessoalLer_,
  pessoalSalvar: pessoalSalvar_,
  fotosFaltando: fotosFaltando_,
  fotoSalvar: fotoSalvar_,
  fotoLer: fotoLer_,
  documentoSalvar: documentoSalvar_,
  parteSalvar: parteSalvar_,
  pulso: pulso_,
  aparelhosListar: aparelhosListar_,
  chaveRegistrar: chaveRegistrar_,
  chavesListar: chavesListar_,
  chaveCancelar: chaveCancelar_
};
const LIVRES_ = ['quem', 'pedirAcesso']; // o que uma conta do domínio ainda não autorizada pode fazer

/* ================= Quem está pedindo ================= */
function usuario_() {
  const email = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  if (!email) throw new Error('O Google não informou a conta. Entre com o e-mail funcional.');
  const gestor = GESTORES.map(minusc_).indexOf(email) >= 0;
  if (!gestor && !/@/.test(email)) throw new Error('conta inválida');
  if (!gestor && email.split('@')[1] !== DOMINIO) throw new Error('Só contas @' + DOMINIO + ' podem usar o app online.');
  if (gestor || PERITOS.map(minusc_).indexOf(email) >= 0) return { email: email, gestor: gestor, autorizado: true, situacao: 'autorizado' };
  const a = acessoDe_(email);
  return { email: email, gestor: false, autorizado: a.situacao === 'autorizado', situacao: a.situacao, pedidoEm: a.pedidoEm };
}

/* ================= Lista de autorizados (aba "autorizados"): situação = autorizado | pedido | recusado | removido ================= */
const COLS_AUTORIZADOS = ['email', 'nome', 'situacao', 'pedidoEm', 'decididoEm', 'decididoPor'];
function abaAutorizados_() {
  const ss = planilha_();
  let a = ss.getSheetByName('autorizados');
  if (!a) { a = ss.insertSheet('autorizados'); a.appendRow(COLS_AUTORIZADOS); }
  return a;
}
function linhasAutorizados_() {
  const v = abaAutorizados_().getDataRange().getValues(), out = [];
  for (let i = 1; i < v.length; i++) {
    const r = v[i]; if (!r[0]) continue;
    out.push({ linha: i + 1, email: minusc_(r[0]), nome: String(r[1] || ''), situacao: String(r[2] || ''), pedidoEm: Number(r[3]) || 0, decididoEm: Number(r[4]) || 0, decididoPor: String(r[5] || '') });
  }
  return out;
}
// consultado em toda chamada: guarda 2 minutos no cache (limpo quando o gestor decide)
function acessoDe_(email) {
  const c = CacheService.getScriptCache(), k = 'acesso:' + email, v = c.get(k);
  if (v) return JSON.parse(v);
  const l = linhasAutorizados_().filter(function (x) { return x.email === email; })[0];
  const r = { situacao: l ? l.situacao : '', pedidoEm: l ? l.pedidoEm : 0 };
  c.put(k, JSON.stringify(r), 120);
  return r;
}
function gravarAcesso_(email, campos) {
  const a = abaAutorizados_(), l = linhasAutorizados_().filter(function (x) { return x.email === email; })[0];
  const o = Object.assign({ email: email, nome: '', situacao: '', pedidoEm: 0, decididoEm: 0, decididoPor: '' }, l || {}, campos);
  const vals = [o.email, o.nome, o.situacao, o.pedidoEm, o.decididoEm, o.decididoPor].map(celula_);
  if (l) a.getRange(l.linha, 1, 1, vals.length).setValues([vals]); else a.appendRow(vals);
  CacheService.getScriptCache().remove('acesso:' + email);
  return o;
}
function pedirAcesso_(u, d) {
  if (u.autorizado) return { situacao: 'autorizado' };
  return comTrava_(function () {
    const o = gravarAcesso_(u.email, { situacao: 'pedido', pedidoEm: Date.now(), nome: String(d.nome || '').slice(0, 120) });
    registrar_(u.email, 'pedirAcesso', '', u.email, 'pedido', d.aparelho);
    return { situacao: o.situacao, pedidoEm: o.pedidoEm };
  });
}
function acessosListar_(u) {
  if (!u.gestor) throw new Error('Só o gestor vê a lista de acesso.');
  const fixos = GESTORES.map(minusc_).map(function (e) { return { email: e, situacao: 'autorizado', fixo: 'gestor' }; })
    .concat(PERITOS.map(minusc_).map(function (e) { return { email: e, situacao: 'autorizado', fixo: 'perito' }; }));
  const lista = linhasAutorizados_().filter(function (x) { return !fixos.some(function (f) { return f.email === x.email; }); })
    .map(function (x) { return { email: x.email, nome: x.nome, situacao: x.situacao, pedidoEm: x.pedidoEm, decididoEm: x.decididoEm, decididoPor: x.decididoPor }; });
  return { lista: fixos.concat(lista) };
}
function acessoDecidir_(u, d) {
  if (!u.gestor) throw new Error('Só o gestor libera ou retira o acesso.');
  const email = minusc_(d.email), sit = String(d.situacao || '');
  if (!/^[a-z0-9._%+-]+@/.test(email) || email.split('@')[1] !== DOMINIO) throw new Error('Use um e-mail @' + DOMINIO + '.');
  if (['autorizado', 'recusado', 'removido'].indexOf(sit) < 0) throw new Error('situação inválida');
  if (GESTORES.map(minusc_).concat(PERITOS.map(minusc_)).indexOf(email) >= 0) throw new Error('Esta conta está fixa no servidor (GESTORES/PERITOS) e só muda pelo editor.');
  return comTrava_(function () {
    gravarAcesso_(email, { situacao: sit, decididoEm: Date.now(), decididoPor: u.email });
    registrar_(u.email, 'acessoDecidir', '', email, sit, d.aparelho);
    return { email: email, situacao: sit };
  });
}

/* ================= Laudos ================= */
// Índice (aba "indice" da planilha): uma linha por laudo. "gravadoEm" é a hora do servidor (para a sincronização).
const COLS_INDICE = ['dono', 'id', 'arquivoId', 'atualizadoEm', 'excluido', 'gravadoEm', 'aparelho', 'resumo'];

/* Laudos alterados desde "desde" (hora do servidor devolvida na listagem anterior).
   Gestor com {todos:true} recebe os de todos os peritos. */
function listar_(u, d) {
  const desde = Number(d.desde) || 0, todos = !!d.todos && u.gestor;
  const itens = linhasIndice_().filter(function (l) { return (todos || l.dono === u.email) && l.gravadoEm > desde; })
    .map(function (l) { return { dono: l.dono, id: l.id, atualizadoEm: l.atualizadoEm, excluido: l.excluido, resumo: l.resumo }; });
  return { itens: itens, agora: Date.now(), resumoV: RESUMO_V }; // resumoV: o app pede os resumos (ação "resumos") em vez dos laudos
}

function ler_(u, d) {
  const id = idValido_(d.id), dono = d.dono ? minusc_(d.dono) : u.email;
  if (dono !== u.email && !u.gestor) throw new Error('Sem permissão para ver laudos de outro perito.');
  const l = acharLinha_(dono, id);
  if (!l) return { existe: false };
  if (l.excluido) return { existe: true, excluido: true, atualizadoEm: l.atualizadoEm };
  const caso = JSON.parse(DriveApp.getFileById(l.arquivoId).getBlob().getDataAsString());
  if (dono !== u.email) registrar_(u.email, 'ler', id, dono, 'cópia baixada para o painel', d.aparelho);
  return { existe: true, excluido: false, atualizadoEm: l.atualizadoEm, caso: caso };
}

/* ================= Resumo de cada laudo para o painel da equipe (aba "resumos") =================
   O painel (lista, filtros, estatísticas e CSV) usa só estes campos; o laudo completo é baixado ao tocar em "Ver".
   São cópias dos campos do laudo, sem nenhuma conta: quem calcula é o app (estatisticas.js), com as mesmas regras de sempre.
   Se o app passar a usar outro campo no painel, inclua o campo aqui e aumente RESUMO_V: os resumos são refeitos sozinhos. */
const RESUMO_V = 1;
const RESUMO_CASO = ['id', 'modo', 'numero', 'protocolo', 'perito', 'matricula', 'municipio', 'criadoEm', 'atualizadoEm', 'recebData', 'encData', 'subsInfo',
  'protPreliminar', 'investigados', 'vitimas', 'autoridade', 'orgao', 'docNumero', 'docData', 'lacreDevolucao', 'lacreEncComp', 'protComp']; // a 2ª linha é da busca (textoBusca)
const RESUMO_MATERIAL = ['tipo', 'medida', 'vegTipo', 'qtd', 'nAliq', 'massa', 'unid', 'tipoMassa', 'semExame', 'exame', 'exameLivre', 'exAdic', 'exPad', 'res', 'prelim', 'divAliq',
  'nbome', 'nbomeOutro', 'sintNome', 'sintLista', 'sintArt', 'lacre', 'fitaLacre'];
const RESUMO_ALIQUOTA = ['massa', 'res', 'ex'];
const TEMPO_RESUMOS = 40000; // o app espera a resposta por 2 min; o que não couber vai no próximo pedido
function campos_(o, ks) {
  if (!o || typeof o !== 'object') return o;
  const r = {}; ks.forEach(function (k) { if (o[k] !== undefined) r[k] = o[k]; }); return r;
}
function resumoEquipe_(caso) {
  const r = campos_(caso, RESUMO_CASO);
  r.infos = (caso.infos || []).map(function (i) { return campos_(i, ['numero']); });
  r.materiais = (caso.materiais || []).map(function (m) {
    const x = campos_(m, RESUMO_MATERIAL);
    if (m && m.aliq) x.aliq = m.aliq.map(function (a) { return campos_(a, RESUMO_ALIQUOTA); });
    return x;
  });
  return r;
}
function textoResumoEquipe_(caso) { return JSON.stringify(resumoEquipe_(caso)); }
function marcaResumo_(atualizadoEm) { return RESUMO_V + '|' + atualizadoEm; }
function abaResumos_() {
  const ss = planilha_();
  let a = ss.getSheetByName('resumos');
  if (!a) { a = ss.insertSheet('resumos'); a.getRange('A:D').setNumberFormat('@'); a.appendRow(['dono', 'id', 'marca', 'resumo']); }
  return a;
}
// novos = [{dono, id, marca, texto}]; chamar com a trava
function gravarResumos_(novos) {
  if (!novos.length) return;
  const aba = abaResumos_(), n = aba.getLastRow(), linha = {}, incluir = [];
  aba.getRange(1, 1, n, 2).getValues().forEach(function (r, i) { linha[r[0] + '|' + r[1]] = i + 1; });
  novos.forEach(function (x) {
    if (x.texto.length > 49000) x = { dono: x.dono, id: x.id, marca: '', texto: '' }; // não cabe na célula: é refeito a cada pedido
    const vals = [x.dono, x.id, x.marca, x.texto], l = linha[x.dono + '|' + x.id];
    if (l) aba.getRange(l, 1, 1, 4).setValues([vals]); else if (x.marca) incluir.push(vals);
  });
  if (!incluir.length) return;
  const falta = n + incluir.length - aba.getMaxRows();
  if (falta > 0) aba.insertRowsAfter(aba.getMaxRows(), falta);
  aba.getRange(n + 1, 1, incluir.length, 4).setNumberFormat('@').setValues(incluir);
}
/* Resumos dos laudos pedidos ("dono|id"). O que ainda não tem resumo em dia (laudo antigo ou enviado por servidor anterior) é
   lido do Drive aqui e fica guardado para a próxima vez. Devolve o que deu tempo; o app pede de novo o resto. */
function lerResumos_(pedidos, tempo) {
  const inicio = Date.now(), indice = {}, guardados = {}, out = [], novos = [];
  linhasIndice_().forEach(function (l) { indice[l.dono + '|' + l.id] = l; });
  abaResumos_().getDataRange().getValues().forEach(function (r) { guardados[r[0] + '|' + r[1]] = r; });
  pedidos.forEach(function (k) {
    const l = Object.prototype.hasOwnProperty.call(indice, k) ? indice[k] : null, g = guardados[k];
    if (!l || l.excluido) { out.push({ k: k, existe: false }); return; }
    const marca = marcaResumo_(l.atualizadoEm);
    if (g && String(g[2]) === marca && g[3]) try { out.push({ k: k, atualizadoEm: l.atualizadoEm, caso: JSON.parse(g[3]) }); return; } catch (e) {} // célula estragada: refaz
    if (Date.now() - inicio > tempo) return;
    try {
      const caso = resumoEquipe_(JSON.parse(DriveApp.getFileById(l.arquivoId).getBlob().getDataAsString()));
      novos.push({ dono: l.dono, id: l.id, marca: marca, texto: JSON.stringify(caso) });
      out.push({ k: k, atualizadoEm: l.atualizadoEm, caso: caso });
    } catch (e) { out.push({ k: k, erro: String(e && e.message || e).slice(0, 150) }); }
  });
  if (novos.length) try { comTrava_(function () { gravarResumos_(novos); }); } catch (e) { Logger.log('resumos: ' + e); } // ocupado: ficam para o próximo pedido
  return { itens: out, gerados: novos.length };
}
function resumos_(u, d) {
  if (!u.gestor) throw new Error('Só o gestor vê os laudos da equipe.');
  const pedidos = (Array.isArray(d.itens) ? d.itens : []).slice(0, 200).map(function (x) { return minusc_(x && x.dono) + '|' + idValido_(x && x.id); });
  const r = lerResumos_(pedidos, TEMPO_RESUMOS);
  registrar_(u.email, 'resumos', '', '', r.itens.filter(function (x) { return x.caso; }).length + ' resumo(s) enviados ao painel', d.aparelho);
  return { v: RESUMO_V, itens: r.itens };
}
/* Rode uma vez pelo editor ao publicar esta versão: gera os resumos dos laudos que já estão no Drive, para a primeira abertura
   do painel ser rápida. Se passar de 5 min, rode de novo: continua de onde parou. */
function gerarResumos() {
  const ks = linhasIndice_().filter(function (l) { return !l.excluido; }).map(function (l) { return l.dono + '|' + l.id; });
  const r = lerResumos_(ks, 5 * 60000 - 30000), erros = r.itens.filter(function (x) { return x.erro; });
  Logger.log('Resumos: ' + r.itens.filter(function (x) { return x.caso; }).length + ' de ' + ks.length + ' laudos prontos (' + r.gerados + ' feitos agora)' + (r.itens.length < ks.length ? '. Rode de novo para continuar.' : '.'));
  erros.forEach(function (x) { Logger.log(x.k + ': ' + x.erro); });
}

/* Laudos de outros peritos abertos no painel da equipe. O app guarda a hora de cada abertura e avisa logo ou quando a
   conexão voltar; a coluna "quando" é a hora em que o aviso chegou, e a da abertura vai no resultado. */
function leituras_(u, d) {
  const itens = (Array.isArray(d.itens) ? d.itens : []).slice(0, 50), donos = {};
  linhasIndice_().forEach(function (l) { donos[l.dono + '|' + l.id] = true; });
  itens.forEach(function (x) {
    const id = String(x && x.id || ''), dono = minusc_(x && x.dono), em = Number(x && x.em);
    if (dono === u.email || !donos[dono + '|' + id] || !(em > 0 && em < 8e15)) return;
    registrar_(u.email, 'abrir', id, dono, 'aberto no painel em ' + Utilities.formatDate(new Date(em), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'), d.aparelho);
  });
  return { recebidas: itens.length };
}

// No laudo, cada imagem é a referência "@foto:<hash>" ou a própria imagem em base64; qualquer outra coisa é recusada.
function conferirImagens_(o, nivel) {
  if (!o || typeof o !== 'object') return;
  if (nivel > 20) throw new Error('laudo inválido');
  Object.keys(o).forEach(function (k) {
    const v = o[k];
    if (k === 'src' && v && !(typeof v === 'string' && (/^@foto:[0-9a-f]{40}$/.test(v) || (/^data:image\/[a-z0-9.+-]+;base64,/i.test(v) && !/[^A-Za-z0-9+\/=]/.test(v.slice(v.indexOf(',') + 1)))))) throw new Error('laudo inválido: imagem não reconhecida');
    if (v && typeof v === 'object') conferirImagens_(v, nivel + 1);
  });
}

/* Grava o laudo do próprio perito. Vale o mais novo (atualizadoEm); a versão que perde fica em "versoes".
   d.bases: versões do Drive que o aparelho já conhecia. Se a gravada aqui é outra, o laudo mudou nos dois lugares: nada é
   trocado, a que chegou fica guardada em "versoes" e o app pergunta ao perito qual vale (resposta "conflito").
   Sem d.bases (app antigo ou versão desconhecida), vale só a data. */
function salvar_(u, d) {
  const id = idValido_(d.id), caso = d.caso;
  if (!caso || typeof caso !== 'object' || caso.id !== id) throw new Error('laudo inválido');
  conferirImagens_(caso, 0);
  const atualizadoEm = Number(d.atualizadoEm || caso.atualizadoEm) || 0;
  const json = JSON.stringify(caso);
  if (json.length > LIMITE_LAUDO) throw new Error('Laudo grande demais para enviar (' + Math.round(json.length / 1048576) + ' MB). Reduza as fotos.');
  return comTrava_(function () {
    const l = acharLinha_(u.email, id), agora = Date.now(), nome = id + '.json';
    if (l && !l.excluido && l.atualizadoEm !== atualizadoEm && Array.isArray(d.bases) && d.bases.length && d.bases.map(Number).indexOf(l.atualizadoEm) < 0 && !mesmoConteudo_(l.arquivoId, caso)) {
      pastaDoDono_('versoes', u.email).createFile(id + '-' + atualizadoEm + '-recebida.json', json, 'application/json');
      registrar_(u.email, 'salvar', id, u.email, 'alterado em dois aparelhos', d.aparelho);
      return { vencedor: 'conflito', atualizadoEm: l.atualizadoEm, aparelho: l.aparelho || '' };
    }
    if (l && l.atualizadoEm > atualizadoEm) { // o servidor já tem uma versão mais nova: guarda a que chegou e mantém a atual
      pastaDoDono_('versoes', u.email).createFile(id + '-' + atualizadoEm + '-recebida.json', json, 'application/json');
      registrar_(u.email, 'salvar', id, u.email, 'servidor mais novo', d.aparelho);
      return { vencedor: 'servidor', atualizadoEm: l.atualizadoEm };
    }
    if (l && l.atualizadoEm === atualizadoEm && !l.excluido) return { vencedor: 'igual', atualizadoEm: atualizadoEm };
    let arquivoId;
    if (l && l.arquivoId) {
      const arq = DriveApp.getFileById(l.arquivoId);
      if (l.excluido) arq.moveTo(pastaDoDono_('laudos', u.email)); // laudo excluído editado depois em outro aparelho: volta
      else arq.makeCopy(id + '-' + l.atualizadoEm + '.json', pastaDoDono_('versoes', u.email));
      arq.setContent(json); arquivoId = l.arquivoId;
    } else {
      arquivoId = pastaDoDono_('laudos', u.email).createFile(nome, json, 'application/json').getId();
    }
    gravarLinha_(l, { dono: u.email, id: id, arquivoId: arquivoId, atualizadoEm: atualizadoEm, excluido: false, gravadoEm: agora,
      aparelho: String(d.aparelho || '').slice(0, 80), resumo: d.resumo || null });
    try { gravarResumos_([{ dono: u.email, id: id, marca: marcaResumo_(atualizadoEm), texto: textoResumoEquipe_(caso) }]); } catch (e) {} // não impede o envio: o painel refaz o que faltar
    registrar_(u.email, 'salvar', id, u.email, 'gravado', d.aparelho);
    return { vencedor: 'aparelho', atualizadoEm: atualizadoEm };
  });
}

// O laudo gravado é igual ao que chegou, fora a data? (regravações automáticas não são alteração do perito)
function mesmoConteudo_(arquivoId, caso) {
  const texto = function (c) { return JSON.stringify(Object.assign({}, c, { atualizadoEm: 0 })); };
  try { return texto(JSON.parse(DriveApp.getFileById(arquivoId).getBlob().getDataAsString())) === texto(caso); } catch (e) { return false; }
}

/* Exclusão: o arquivo vai para a lixeira do Drive compartilhado (não é apagado) e o índice marca "excluido",
   para os outros aparelhos do perito também tirarem o laudo da lista. */
function excluir_(u, d) {
  const id = idValido_(d.id), quando = Number(d.atualizadoEm) || Date.now();
  return comTrava_(function () {
    const l = acharLinha_(u.email, id);
    if (l && l.atualizadoEm > quando && !l.excluido) {
      registrar_(u.email, 'excluir', id, u.email, 'servidor mais novo', d.aparelho);
      return { vencedor: 'servidor', atualizadoEm: l.atualizadoEm };
    }
    if (l && l.excluido) return { vencedor: 'igual', atualizadoEm: l.atualizadoEm };
    if (l && l.arquivoId) DriveApp.getFileById(l.arquivoId).moveTo(pastaDoDono_('lixeira', u.email));
    gravarLinha_(l, { dono: u.email, id: id, arquivoId: l ? l.arquivoId : '', atualizadoEm: quando, excluido: true,
      gravadoEm: Date.now(), aparelho: String(d.aparelho || '').slice(0, 80), resumo: l ? l.resumo : null });
    try { gravarResumos_([{ dono: u.email, id: id, marca: '', texto: '' }]); } catch (e) {}
    registrar_(u.email, 'excluir', id, u.email, 'enviado à lixeira', d.aparelho);
    return { vencedor: 'aparelho', atualizadoEm: quando };
  });
}

/* ================= Limpeza da lixeira =================
   Rode "instalarLimpeza" uma vez pelo editor: cria os gatilhos que rodam "limparLixeira" de madrugada, uma vez
   por hora (cada rodada para em 5 min; com uma só por noite, as cópias antigas entravam mais depressa do que saíam).
   Laudo excluído há mais de DIAS_LIXEIRA dias (conta a partir da exclusão, coluna "gravadoEm" do índice) vai para a
   lixeira do Google (setTrashed), que ainda o guarda por 30 dias. Vão junto as versões antigas dele e as fotos que nenhum
   outro laudo do perito usa. Word e PDF ficam como estão. A linha do índice continua marcada "excluido" (os aparelhos
   seguem sabendo que ele foi excluído), só perde o arquivoId. Se o perito voltar a salvar esse laudo, o servidor cria um
   arquivo novo, e o app envia de novo as fotos. */
const HORAS_LIMPEZA = [0, 1, 2, 3, 4, 5];
function instalarLimpeza() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'limparLixeira') ScriptApp.deleteTrigger(t); });
  // perto do minuto 30 (o Google varia 15 min para mais ou para menos): uma rodada nunca encosta na outra
  HORAS_LIMPEZA.forEach(function (h) { ScriptApp.newTrigger('limparLixeira').timeBased().everyDays(1).atHour(h).nearMinute(30).inTimezone(FUSO).create(); });
  Logger.log('Limpeza instalada: ' + HORAS_LIMPEZA.length + ' rodadas por noite, da meia-noite às 6 h. Laudo excluído há mais de ' + DIAS_LIXEIRA + ' dias vai para a lixeira do Google.');
}
function limparLixeira() {
  const inicio = Date.now(), limite = inicio - DIAS_LIXEIRA * 86400000;
  // O Google corta a execução em 6 min: o que não der tempo fica para a próxima rodada.
  const erros = atualizarUsoFotos_(inicio + 150000); // antes da trava: o app não espera por esta leitura
  let enviados = 0, falhas = 0;
  comTrava_(function () {
    const indice = linhasIndice_(), uso = linhasUso_(), espera = {};
    indice.forEach(function (l) {
      if (!l.excluido || !l.arquivoId || !l.gravadoEm || l.gravadoEm > limite) return;
      if (Date.now() - inicio > 4 * 60000) return;
      if (!usoEmDia_(l.dono, indice, uso)) { espera[l.dono] = true; return; } // sem saber quais fotos os outros laudos usam, nada sai
      try {
        const r = apagarLigados_(l, indice, uso);
        lixeiraGoogle_(l.arquivoId); // por último: se algo falhar antes, a próxima rodada recomeça por este laudo
        gravarLinha_(l, Object.assign({}, l, { arquivoId: '' }));
        l.arquivoId = '';
        registrar_('limpeza automática', 'lixeira', l.id, l.dono, 'lixeira do Google (excluído há mais de ' + DIAS_LIXEIRA + ' dias), com ' + r.fotos + ' foto(s) e ' + r.versoes + ' versão(ões) antiga(s)', '');
        enviados++;
      } catch (e) { falhas++; Logger.log(l.id + ': ' + e); } // erro de acesso: tenta de novo amanhã
    });
    Object.keys(espera).forEach(function (dono) {
      registrar_('limpeza automática', 'lixeira', '', dono, 'adiada: falta conferir as fotos dos outros laudos' + (erros[dono] ? ' (' + erros[dono] + ')' : ''), '');
    });
  });
  Logger.log('Limpeza: ' + enviados + ' laudo(s) enviados à lixeira do Google' + (falhas ? ', ' + falhas + ' falha(s)' : '') + '.');
  reduzirVersoes_(inicio + 5 * 60000); // fora da trava: só mexe em cópias de dias que já passaram
}

/* Cópias antigas: cada envio guarda em "versoes" o laudo como estava antes. Durante o dia ficam todas; à noite, dos dias que
   já passaram, fica só a última cópia de cada dia de cada laudo, e as outras vão para a lixeira do Google (30 dias).
   Não entram: as "-recebida" (alteração que não valeu e não está em outro lugar) e o Word/PDF substituído.
   As fotos citadas na cópia que sai são antes somadas na aba "usoFotos", para a limpeza do laudo excluído ainda achá-las. */
const FUSO = 'America/Cuiaba';
function diaDe_(ms) { return Utilities.formatDate(new Date(ms), FUSO, 'yyyy-MM-dd'); }
function copiasSobrando_(arquivos, hoje) {
  const ultima = {}, out = {};
  arquivos.map(function (f) {
    const m = /^(.+)-(\d+)\.json$/.exec(f.name);
    return m && { fileId: f.id, id: m[1], quando: Number(m[2]), dia: diaDe_(Number(m[2])) };
  }).filter(function (c) { return c && c.dia < hoje; })
    .sort(function (a, b) { return b.quando - a.quando; }) // da mais nova para a mais antiga: a primeira de cada dia fica
    .forEach(function (c) {
      const k = c.id + '|' + c.dia;
      if (!ultima[k]) { ultima[k] = true; return; }
      (out[c.id] = out[c.id] || []).push(c.fileId);
    });
  return out; // { id do laudo: [arquivos que saem] }
}
function reduzirVersoes_(fim) {
  const hoje = diaDe_(Date.now()), uso = linhasUso_(), donos = {};
  linhasIndice_().forEach(function (l) { donos[l.dono] = true; });
  Object.keys(donos).forEach(function (dono) {
    if (Date.now() > fim) return; // o resto fica para a próxima rodada
    let n = 0, erro = '';
    try {
      const sobra = copiasSobrando_(listarVersoes_(dono, ''), hoje);
      Object.keys(sobra).forEach(function (id) {
        for (let i = 0; i < sobra[id].length && Date.now() < fim; i += 20) {
          const lote = sobra[id].slice(i, i + 20), fotos = [];
          const saem = lote.filter(function (f) { if (Date.now() > fim) return false; fotosDoArquivo_(f).forEach(function (h) { fotos.push(h); }); return true; });
          somarUso_(dono, id, fotos, uso);
          saem.forEach(function (f) { lixeiraGoogle_(f); n++; });
        }
      });
    } catch (e) { erro = String(e && e.message || e).slice(0, 100); Logger.log(dono + ': ' + e); } // tenta de novo amanhã
    if (n || erro) registrar_('limpeza automática', 'versoes', '', dono, n + ' cópia(s) antiga(s) para a lixeira do Google (fica a última de cada dia)' + (erro ? '; erro: ' + erro : ''), '');
  });
}
function naoExiste_(e) { return /not found|não encontrad|no item|nenhum item/i.test(String(e)); }
function lixeiraGoogle_(id) {
  try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { if (!naoExiste_(e)) throw e; }
}
// Versões antigas e fotos do laudo excluído. A foto só sai se nenhum outro laudo do perito, ativo ou na lixeira, a usa ou já usou.
function apagarLigados_(l, indice, uso) {
  const minhas = {}, deOutros = {}, versoes = versoesDoLaudo_(l);
  usoDe_(l, uso).fotos.forEach(function (h) { minhas[h] = true; });
  versoes.forEach(function (f) { fotosDoArquivo_(f.id).forEach(function (h) { minhas[h] = true; }); });
  indice.forEach(function (o) {
    if (o.dono === l.dono && o.id !== l.id && o.arquivoId) usoDe_(o, uso).fotos.forEach(function (h) { deOutros[h] = true; });
  });
  const tem = acharFotos_(l.dono, Object.keys(minhas).filter(function (h) { return !deOutros[h]; })), fotos = Object.keys(tem);
  fotos.forEach(function (h) { if (minhas[h] && !deOutros[h]) lixeiraGoogle_(tem[h].id); });
  versoes.forEach(function (f) { lixeiraGoogle_(f.id); });
  return { fotos: fotos.length, versoes: versoes.length };
}
// Em versoes/<perito>: "<id>-<data>.json" e "<id>-<data>-recebida.json". O Word/PDF substituído tem outro nome e não entra.
function versoesDoLaudo_(l) {
  return listarVersoes_(l.dono, " and name contains '" + idValido_(l.id) + "'").filter(function (f) {
    return f.name.indexOf(l.id + '-') === 0 && /^\d+(-recebida)?\.json$/.test(f.name.slice(l.id.length + 1));
  });
}
function listarVersoes_(dono, filtro) {
  const out = [], pasta = pastaDoDono_('versoes', dono).getId(); let pagina;
  do {
    const r = Drive.Files.list({ q: "'" + pasta + "' in parents and trashed = false" + filtro,
      pageSize: 1000, pageToken: pagina, supportsAllDrives: true, includeItemsFromAllDrives: true, fields: 'nextPageToken,files(id,name)' });
    (r.files || []).forEach(function (f) { out.push(f); });
    pagina = r.nextPageToken;
  } while (pagina);
  return out;
}
function fotosDoArquivo_(id) {
  let txt;
  try { txt = DriveApp.getFileById(id).getBlob().getDataAsString(); } catch (e) { if (naoExiste_(e)) return []; throw e; }
  return (txt.match(/@foto:[0-9a-f]{40}/g) || []).map(function (x) { return x.slice(6); });
}
/* Aba "usoFotos": as fotos que cada laudo usa ou já usou (soma, para proteger também as versões antigas dele). Só a limpeza
   escreve aqui. A cada noite lê só os laudos que mudaram. Devolve os erros por perito. */
function abaUso_() {
  const ss = planilha_();
  let a = ss.getSheetByName('usoFotos');
  if (!a) { a = ss.insertSheet('usoFotos'); a.getRange('A:D').setNumberFormat('@'); a.appendRow(['dono', 'id', 'marca', 'fotos']); }
  return a;
}
function linhasUso_() {
  const v = abaUso_().getDataRange().getValues(), out = {};
  for (let i = 1; i < v.length; i++) out[v[i][0] + '|' + v[i][1]] = { linha: i + 1, marca: String(v[i][2]), fotos: String(v[i][3] || '').split(' ').filter(Boolean) };
  return out;
}
function usoDe_(l, uso) { return uso[l.dono + '|' + l.id] || { marca: '', fotos: [] }; }
function somarUso_(dono, id, fotos, uso) {
  const k = dono + '|' + id, u = uso[k] || { marca: '', fotos: [] }, soma = u.fotos.slice();
  fotos.forEach(function (h) { if (soma.indexOf(h) < 0) soma.push(h); });
  if (soma.length === u.fotos.length) return;
  const aba = abaUso_(), vals = [dono, id, u.marca, soma.join(' ')];
  if (vals[3].length > 45000) throw new Error('laudo com fotos demais');
  if (u.linha) aba.getRange(u.linha, 1, 1, vals.length).setValues([vals]); else { aba.appendRow(vals); u.linha = aba.getLastRow(); }
  u.fotos = soma; uso[k] = u;
}
function marcaUso_(l) { return l.arquivoId + ' ' + l.atualizadoEm; }
function usoEmDia_(dono, indice, uso) {
  return indice.every(function (l) { return l.dono !== dono || !l.arquivoId || usoDe_(l, uso).marca === marcaUso_(l); });
}
function atualizarUsoFotos_(fim) {
  const aba = abaUso_(), uso = linhasUso_(), erros = {};
  linhasIndice_().forEach(function (l) {
    const u = usoDe_(l, uso), marca = marcaUso_(l);
    if (!l.arquivoId || u.marca === marca || Date.now() > fim) return;
    try {
      const fotos = u.fotos.slice();
      fotosDoArquivo_(l.arquivoId).forEach(function (h) { if (fotos.indexOf(h) < 0) fotos.push(h); });
      const vals = [l.dono, l.id, marca, fotos.join(' ')];
      if (vals[3].length > 45000) throw new Error('laudo com fotos demais');
      if (u.linha) aba.getRange(u.linha, 1, 1, vals.length).setValues([vals]); else aba.appendRow(vals);
    } catch (e) { erros[l.dono] = l.id + ': ' + String(e && e.message || e).slice(0, 100); Logger.log(l.id + ': ' + e); }
  });
  return erros;
}

/* ================= Fotos (etapa 4) =================
   As fotos vão como arquivos separados em fotos/<perito>. No laudo guardado no Drive, a foto vira só a referência
   "@foto:<hash>" (impressão digital do conteúdo). Foto igual não é enviada duas vezes.
   O arquivo chega com o hash no nome; depois Pastas.gs troca o nome por um legível e guarda o hash na propriedade "hash".
   Por isso a busca é sempre por acharFotos_, que aceita os dois casos. */
const LIMITE_FOTO = 15 * 1024 * 1024;
function hashValido_(h) {
  h = String(h || '');
  if (!/^[0-9a-f]{40}$/.test(h)) throw new Error('referência de foto inválida');
  return h;
}
function hashDe_(texto) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('').slice(0, 40);
}
// Devolve { hash: {id, name, mimeType} } das fotos que já estão na pasta do perito. Usa o serviço avançado Drive API (v3).
function acharFotos_(dono, hs) {
  const pasta = pastaDoDono_('fotos', dono).getId(), out = {};
  for (let i = 0; i < hs.length; i += 20) {
    const cond = hs.slice(i, i + 20).map(function (h) { return "name = '" + h + "' or properties has { key='hash' and value='" + h + "' }"; }).join(' or ');
    let pagina;
    do {
      const r = Drive.Files.list({ q: "'" + pasta + "' in parents and trashed = false and (" + cond + ')', pageSize: 1000, pageToken: pagina,
        supportsAllDrives: true, includeItemsFromAllDrives: true, fields: 'nextPageToken,files(id,name,mimeType,properties)' });
      (r.files || []).forEach(function (f) { out[(f.properties || {}).hash || f.name] = f; });
      pagina = r.nextPageToken;
    } while (pagina);
  }
  return out;
}
function fotosFaltando_(u, d) {
  const hs = (Array.isArray(d.hashes) ? d.hashes : []).slice(0, 500).map(hashValido_), tem = acharFotos_(u.email, hs);
  return { faltando: hs.filter(function (h) { return !tem[h]; }) };
}
function fotoSalvar_(u, d) {
  const h = hashValido_(d.hash), dados = d.partes ? juntarPartes_(u, d.partes) : String(d.dados || '');
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+\/=]+)$/.exec(dados);
  if (!m) throw new Error('foto inválida');
  if (dados.length > LIMITE_FOTO) throw new Error('foto grande demais');
  if (hashDe_(dados) !== h) throw new Error('a foto chegou incompleta; tente de novo');
  if (!acharFotos_(u.email, [h])[h]) pastaDoDono_('fotos', u.email).createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], h));
  return { gravada: h };
}
function fotoLer_(u, d) {
  const h = hashValido_(d.hash), dono = d.dono ? minusc_(d.dono) : u.email;
  if (dono !== u.email && !u.gestor) throw new Error('Sem permissão para ver fotos de outro perito.');
  const f = acharFotos_(dono, [h])[h];
  if (!f) return { dados: null };
  const b = DriveApp.getFileById(f.id).getBlob();
  return { dados: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
}

/* ================= Word/PDF gerado (etapa 5) =================
   Cópia do arquivo entregue fica em documentos/<perito>. Mesmo nome: a versão anterior vai para versoes/<perito>. */
const LIMITE_DOC = 30 * 1024 * 1024;
function documentoSalvar_(u, d) {
  const nome = String(d.nome || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 150);
  if (!nome || !/\.(docx|pdf|zip)$/i.test(nome)) throw new Error('nome de arquivo inválido');
  const b64 = d.partes ? juntarPartes_(u, d.partes) : String(d.dados || '');
  if (!/^[A-Za-z0-9+\/=]+$/.test(b64)) throw new Error('arquivo inválido');
  if (b64.length > LIMITE_DOC) throw new Error('arquivo grande demais');
  const mime = /\.pdf$/i.test(nome) ? 'application/pdf' : /\.zip$/i.test(nome) ? 'application/zip'
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return comTrava_(function () {
    const pasta = pastaDoDono_('documentos', u.email), ant = arquivoNaPasta_(pasta, nome);
    if (ant) { ant.setName(new Date().toISOString().replace(/[:.]/g, '-') + ' ' + nome); ant.moveTo(pastaDoDono_('versoes', u.email)); }
    pasta.createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime, nome));
    registrar_(u.email, 'documentoSalvar', nome, u.email, 'gravado', d.aparelho);
    return { gravado: nome };
  });
}

/* ================= Envio em partes (fotos e Word/PDF grandes) =================
   Com conexão instável (ex.: iPhone com a janela do Google em segundo plano), um envio grande cai no meio.
   O app manda o conteúdo em partes de até 256 KB (ação parteSalvar, que pode ser repetida sem problema) e depois
   chama fotoSalvar/documentoSalvar com { partes: { chave, n } } no lugar de "dados". As partes ficam 6 horas no cache
   (cada valor do cache aceita até 100 KB, por isso cada parte é guardada em pedaços menores). */
const PARTE_MAX = 300 * 1024, PARTES_MAX = 200, PEDACO_CACHE = 90000, PARTE_TTL = 21600;
function chaveParte_(u, chave, i) { return 'parte:' + u.email + ':' + hashValido_(chave) + ':' + i; }
function parteSalvar_(u, d) {
  const n = Number(d.n), i = Number(d.i), dados = String(d.dados || '');
  if (!(n >= 1 && n <= PARTES_MAX && i >= 0 && i < n && Math.floor(i) === i)) throw new Error('parte inválida');
  if (!dados || dados.length > PARTE_MAX) throw new Error('parte grande demais');
  const k = chaveParte_(u, d.chave, i), vals = {}, qtd = Math.ceil(dados.length / PEDACO_CACHE);
  for (let j = 0; j < qtd; j++) vals[k + ':' + j] = dados.slice(j * PEDACO_CACHE, (j + 1) * PEDACO_CACHE);
  vals[k] = String(qtd);
  CacheService.getScriptCache().putAll(vals, PARTE_TTL);
  return { i: i };
}
function juntarPartes_(u, p) {
  const n = Number(p && p.n), c = CacheService.getScriptCache(), out = [];
  if (!(n >= 1 && n <= PARTES_MAX)) throw new Error('partes inválidas');
  for (let i = 0; i < n; i++) {
    const k = chaveParte_(u, p.chave, i), qtd = Number(c.get(k));
    if (!qtd) throw new Error('parte ' + (i + 1) + ' de ' + n + ' não chegou; tente de novo');
    const ks = []; for (let j = 0; j < qtd; j++) ks.push(k + ':' + j);
    const v = c.getAll(ks);
    for (let j = 0; j < qtd; j++) { if (v[ks[j]] == null) throw new Error('parte ' + (i + 1) + ' de ' + n + ' incompleta; tente de novo'); out.push(v[ks[j]]); }
  }
  return out.join('');
}

/* ================= Catálogo único da equipe (só o gestor altera) ================= */
function catalogoLer_(u, d) {
  const a = arquivoConfig_('catalogo.json');
  if (!a) return { versao: 0 };
  const c = JSON.parse(a.getBlob().getDataAsString());
  if (Number(d.versao) && Number(d.versao) === c.versao) return { versao: c.versao, igual: true }; // aparelho já tem esta versão
  return c;
}
function catalogoSalvar_(u, d) {
  if (!u.gestor) throw new Error('Só o gestor altera o catálogo da equipe.');
  if (!d.dados || typeof d.dados !== 'object') throw new Error('catálogo inválido');
  return comTrava_(function () {
    const a = arquivoConfig_('catalogo.json');
    const atual = a ? JSON.parse(a.getBlob().getDataAsString()) : { versao: 0 };
    const novo = { versao: (atual.versao || 0) + 1, atualizadoEm: Date.now(), por: u.email, dados: d.dados };
    if (a) { a.makeCopy('catalogo-v' + atual.versao + '.json', pastaDoDono_('versoes', '_catalogo')); a.setContent(JSON.stringify(novo)); }
    else pasta_('config').createFile('catalogo.json', JSON.stringify(novo), 'application/json');
    registrar_(u.email, 'catalogoSalvar', 'v' + novo.versao, '', 'gravado', d.aparelho);
    return { versao: novo.versao };
  });
}

/* ================= Situação dos aparelhos (painel do gestor) =================
   Cada aparelho com a conta ligada informa de tempos em tempos: quantos laudos/arquivos aguardam envio,
   o último envio e o último erro. Fica na aba "aparelhos" da planilha (uma linha por aparelho). */
const COLS_APARELHOS = ['conta', 'aparelhoId', 'aparelho', 'ultimoContato', 'pendentes', 'docsPendentes', 'ultimoEnvio', 'erro'];
function abaAparelhos_() {
  const ss = planilha_();
  let a = ss.getSheetByName('aparelhos');
  if (!a) { a = ss.insertSheet('aparelhos'); a.appendRow(COLS_APARELHOS); }
  return a;
}
function pulso_(u, d) {
  const id = String(d.aparelhoId || '');
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) throw new Error('aparelho inválido');
  return comTrava_(function () {
    const a = abaAparelhos_(), v = a.getDataRange().getValues();
    const vals = [u.email, id, String(d.aparelho || '').slice(0, 80), Date.now(), Number(d.pendentes) || 0, Number(d.docsPendentes) || 0,
      Number(d.ultimoEnvio) || 0, String(d.erro || '').slice(0, 300)].map(celula_);
    for (let i = 1; i < v.length; i++) if (String(v[i][0]) === u.email && String(v[i][1]) === id) { a.getRange(i + 1, 1, 1, vals.length).setValues([vals]); return {}; }
    a.appendRow(vals); return {};
  });
}
function aparelhosListar_(u) {
  if (!u.gestor) throw new Error('Só o gestor vê a situação dos aparelhos.');
  const v = abaAparelhos_().getDataRange().getValues(), out = [];
  for (let i = 1; i < v.length; i++) {
    const r = v[i]; if (!r[0]) continue;
    out.push({ conta: String(r[0]), aparelhoId: String(r[1]), aparelho: String(r[2]), ultimoContato: Number(r[3]) || 0, pendentes: Number(r[4]) || 0,
      docsPendentes: Number(r[5]) || 0, ultimoEnvio: Number(r[6]) || 0, erro: String(r[7] || '') });
  }
  return { aparelhos: out, agora: Date.now() };
}

/* ================= Chave por aparelho (iPhone): só ENVIA, sem login do Google =================
   O iPhone não mantém a conexão com o Google. O perito entra uma vez; nessa hora o app registra a chave que ele mesmo
   sorteou (aqui fica só a impressão digital dela, na aba "chaves"). Depois o app envia por doPost, numa segunda
   implantação deste projeto com acesso "Qualquer pessoa".
   A chave só faz o que está em ACOES_CHAVE_: não lista, não lê e não exclui laudos. Deixa de valer quando é cancelada
   (painel do gestor, ou ao desligar a conta no aparelho) ou quando a conta perde o acesso ao app. */
const ACOES_CHAVE_ = ['salvar', 'fotosFaltando', 'fotoSalvar', 'documentoSalvar', 'parteSalvar', 'pulso', 'chaveEncerrar'];
const LIMITE_POST = 32 * 1024 * 1024;
const COLS_CHAVES = ['conta', 'aparelhoId', 'aparelho', 'hash', 'situacao', 'criadaEm', 'canceladaEm', 'canceladaPor'];
function doPost(e) {
  let r;
  try {
    const txt = (e && e.postData && e.postData.contents) || '';
    if (!txt || txt.length > LIMITE_POST) throw new Error('pedido inválido');
    let p; try { p = JSON.parse(txt); } catch (x) { throw new Error('pedido inválido'); }
    r = apiChave_(p || {});
  } catch (x) { r = { ok: false, erro: String(x && x.message || x) }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}
function apiChave_(p) {
  const k = chaveAtiva_(p.chave);
  if (!k) return { ok: false, chaveInvalida: true, erro: 'A chave de envio deste aparelho não vale mais.' }; // sem registro na planilha: qualquer um pode chamar
  const acao = String(p.acao || ''), d = p.dados && typeof p.dados === 'object' ? p.dados : {};
  try {
    if (ACOES_CHAVE_.indexOf(acao) < 0) throw new Error('A chave do aparelho só envia laudos.');
    const fixo = GESTORES.concat(PERITOS).map(minusc_).indexOf(k.conta) >= 0;
    if (!fixo && acessoDe_(k.conta).situacao !== 'autorizado') throw new Error('Acesso não autorizado: peça acesso ao gestor pelo app (Configurações → Conta institucional).');
    const u = { email: k.conta, gestor: false, autorizado: true };
    if (acao === 'chaveEncerrar') return { ok: true, r: encerrarChave_(k.conta, k.aparelhoId, k.conta) };
    if (acao === 'pulso') d.aparelhoId = k.aparelhoId;
    else d.aparelho = k.aparelho + ' (chave)'; // no registro dá para ver o que entrou pela chave
    return { ok: true, r: ACOES_[acao](u, d) };
  } catch (x) {
    const msg = String(x && x.message || x);
    try { registrar_(k.conta, acao, d.id, k.conta, 'erro: ' + msg, k.aparelho + ' (chave)'); } catch (x2) {}
    return { ok: false, erro: msg };
  }
}
function hashChave_(chave) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, chave, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function abaChaves_() {
  const ss = planilha_();
  let a = ss.getSheetByName('chaves');
  if (!a) { a = ss.insertSheet('chaves'); a.appendRow(COLS_CHAVES); }
  return a;
}
function linhasChaves_() {
  const v = abaChaves_().getDataRange().getValues(), out = [];
  for (let i = 1; i < v.length; i++) {
    const r = v[i]; if (!r[0]) continue;
    out.push({ linha: i + 1, conta: minusc_(r[0]), aparelhoId: String(r[1]), aparelho: String(r[2] || ''), hash: String(r[3] || ''),
      situacao: String(r[4] || ''), criadaEm: Number(r[5]) || 0, canceladaEm: Number(r[6]) || 0, canceladaPor: String(r[7] || '') });
  }
  return out;
}
// A lista de chaves ativas fica 2 minutos no cache (limpo ao registrar ou cancelar): chamada com chave errada não lê a planilha toda vez.
function chaveAtiva_(chave) {
  if (!/^[0-9a-f]{64}$/.test(String(chave || ''))) return null;
  const c = CacheService.getScriptCache(), v = c.get('chaves');
  let ativas = v ? JSON.parse(v) : null;
  if (!ativas) {
    ativas = {};
    linhasChaves_().forEach(function (l) { if (l.situacao === 'ativa' && l.hash) ativas[l.hash] = { conta: l.conta, aparelhoId: l.aparelhoId, aparelho: l.aparelho }; });
    try { c.put('chaves', JSON.stringify(ativas), 120); } catch (x) {} // lista grande demais para o cache: lê da planilha
  }
  const h = hashChave_(chave);
  return Object.prototype.hasOwnProperty.call(ativas, h) ? ativas[h] : null;
}
function idAparelho_(v) {
  v = String(v || '');
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(v)) throw new Error('aparelho inválido');
  return v;
}
// Só pela ponte (login do Google). Uma chave por aparelho: registrar de novo substitui a anterior.
function chaveRegistrar_(u, d) {
  const id = idAparelho_(d.aparelhoId), h = String(d.hash || '');
  if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('chave inválida');
  return comTrava_(function () {
    const ls = linhasChaves_(), l = ls.filter(function (x) { return x.conta === u.email && x.aparelhoId === id; })[0];
    if (ls.some(function (x) { return x.hash === h && x !== l; })) throw new Error('chave inválida');
    const vals = [u.email, id, String(d.aparelho || '').slice(0, 80), h, 'ativa', Date.now(), '', ''].map(celula_), a = abaChaves_();
    if (l) a.getRange(l.linha, 1, 1, vals.length).setValues([vals]); else a.appendRow(vals);
    CacheService.getScriptCache().remove('chaves');
    registrar_(u.email, 'chaveRegistrar', '', u.email, 'aparelho autorizado a enviar', d.aparelho);
    return { registrada: true };
  });
}
function encerrarChave_(conta, aparelhoId, por) {
  return comTrava_(function () {
    const l = linhasChaves_().filter(function (x) { return x.conta === conta && x.aparelhoId === aparelhoId && x.situacao === 'ativa'; })[0];
    if (!l) return { cancelada: false };
    abaChaves_().getRange(l.linha, 5, 1, 4).setValues([['cancelada', l.criadaEm, Date.now(), por]]);
    CacheService.getScriptCache().remove('chaves');
    registrar_(por, 'chaveCancelar', '', conta, 'chave cancelada', l.aparelho);
    return { cancelada: true };
  });
}
function chaveCancelar_(u, d) {
  const conta = d.conta ? minusc_(d.conta) : u.email;
  if (conta !== u.email && !u.gestor) throw new Error('Só o gestor cancela a chave de outro perito.');
  return encerrarChave_(conta, idAparelho_(d.aparelhoId), u.email);
}
function chavesListar_(u) {
  if (!u.gestor) throw new Error('Só o gestor vê as chaves dos aparelhos.');
  return { chaves: linhasChaves_().filter(function (l) { return l.situacao === 'ativa'; })
    .map(function (l) { return { conta: l.conta, aparelhoId: l.aparelhoId, aparelho: l.aparelho, criadaEm: l.criadaEm }; }) };
}

/* ================= Dados pessoais do perito (nome, cargo, matrícula, órgão) ================= */
function pessoalLer_(u) {
  const a = arquivoNaPasta_(pastaDoDono_('config', 'pessoal'), u.email + '.json');
  return a ? JSON.parse(a.getBlob().getDataAsString()) : null;
}
function pessoalSalvar_(u, d) {
  if (!d.dados || typeof d.dados !== 'object') throw new Error('dados inválidos');
  const txt = JSON.stringify({ atualizadoEm: Date.now(), dados: d.dados });
  if (txt.length > 200000) throw new Error('dados pessoais grandes demais');
  return comTrava_(function () {
    const pasta = pastaDoDono_('config', 'pessoal'), a = arquivoNaPasta_(pasta, u.email + '.json');
    if (a) a.setContent(txt); else pasta.createFile(u.email + '.json', txt, 'application/json');
    registrar_(u.email, 'pessoalSalvar', '', u.email, 'gravado', d.aparelho);
    return { gravado: true };
  });
}

/* ================= Apoio ================= */
function minusc_(s) { return String(s || '').trim().toLowerCase(); }
function idValido_(id) {
  id = String(id || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('id de laudo inválido');
  return id;
}
function comTrava_(f) {
  const t = LockService.getScriptLock();
  if (!t.tryLock(30000)) throw new Error('Servidor ocupado. Tente de novo em instantes.');
  try { return f(); } finally { t.releaseLock(); }
}
function subpasta_(pai, nome) {
  const it = pai.getFoldersByName(nome);
  return it.hasNext() ? it.next() : pai.createFolder(nome);
}
function pasta_(nome) {
  const P = PropertiesService.getScriptProperties(), id = P.getProperty('pasta:' + nome);
  if (id) return DriveApp.getFolderById(id);
  if (!P.getProperty('planilha')) throw new Error('Servidor não configurado: rode a função "configurar" no editor.');
  const p = subpasta_(DriveApp.getFolderById(PASTA_RAIZ_ID), nome); // pasta nova de uma versão mais recente do servidor
  P.setProperty('pasta:' + nome, p.getId());
  return p;
}
// Subpasta por perito (laudos/<email>, versoes/<email>, lixeira/<email>); guarda o id para não procurar de novo.
function pastaDoDono_(tipo, dono) {
  const P = PropertiesService.getScriptProperties(), chave = 'pasta:' + tipo + ':' + dono, id = P.getProperty(chave);
  if (id) return DriveApp.getFolderById(id);
  const p = subpasta_(pasta_(tipo), dono);
  P.setProperty(chave, p.getId());
  return p;
}
function arquivoNaPasta_(pasta, nome) {
  const it = pasta.getFilesByName(nome);
  return it.hasNext() ? it.next() : null;
}
function arquivoConfig_(nome) { return arquivoNaPasta_(pasta_('config'), nome); }
function planilha_() {
  const id = PropertiesService.getScriptProperties().getProperty('planilha');
  if (!id) throw new Error('Servidor não configurado: rode a função "configurar" no editor.');
  return SpreadsheetApp.openById(id);
}
function abaIndice_() { return planilha_().getSheetByName('indice'); }
function linhasIndice_() {
  const v = abaIndice_().getDataRange().getValues(), out = [];
  for (let i = 1; i < v.length; i++) {
    const r = v[i]; if (!r[1]) continue;
    let resumo = null; try { resumo = r[7] ? JSON.parse(r[7]) : null; } catch (e) {}
    out.push({ linha: i + 1, dono: String(r[0]), id: String(r[1]), arquivoId: String(r[2] || ''), atualizadoEm: Number(r[3]) || 0,
      excluido: r[4] === true || r[4] === 'TRUE', gravadoEm: Number(r[5]) || 0, aparelho: String(r[6] || ''), resumo: resumo });
  }
  return out;
}
function acharLinha_(dono, id) {
  return linhasIndice_().filter(function (l) { return l.dono === dono && l.id === id; })[0] || null;
}
// Texto vindo do app vai para a planilha sempre como texto (o apóstrofo inicial não aparece na célula).
function celula_(v) { return typeof v === 'string' && /^[=+\-@\t\r\n']/.test(v) ? "'" + v : v; }
function gravarLinha_(l, o) {
  const vals = [o.dono, o.id, o.arquivoId, o.atualizadoEm, o.excluido, o.gravadoEm, o.aparelho, textoResumo_(o.resumo)].map(celula_);
  const aba = abaIndice_();
  if (l) aba.getRange(l.linha, 1, 1, vals.length).setValues([vals]); else aba.appendRow(vals);
}
// Uma célula da planilha cabe 50 mil caracteres: se o resumo passar disso, vai sem o texto de busca.
function textoResumo_(r) {
  if (!r) return '';
  let t = JSON.stringify(r);
  if (t.length > 45000) t = JSON.stringify(Object.assign({}, r, { busca: '' }));
  return t.length > 45000 ? '' : t;
}
function registrar_(email, acao, id, dono, resultado, aparelho) {
  planilha_().getSheetByName('registro').appendRow([new Date(), email || '', String(acao || '').slice(0, 40), id || '', dono || '', resultado || '', String(aparelho || '').slice(0, 80)].map(celula_));
}
