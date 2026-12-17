/* Laudos de entorpecentes: TESTE de viabilidade da versão online (etapa 0).
 * Não guarda laudos. Só confere se o login institucional funciona a partir do app
 * e grava/lê um arquivo de teste na pasta do Drive compartilhado.
 *
 * Passo a passo em google/LEIA.md. Antes de implantar, cole abaixo o ID da pasta de teste
 * (o trecho do endereço da pasta depois de /folders/).
 */
const PASTA_ID = 'COLE_AQUI_O_ID_DA_PASTA';
// Única página que pode conversar com este script.
const ORIGEM = 'https://ewertonfbarros.github.io';

/* Rode esta função uma vez pelo editor (botão Executar) para autorizar o acesso ao Drive. */
function autorizar() {
  const p = DriveApp.getFolderById(PASTA_ID);
  Logger.log('Pasta encontrada: ' + p.getName() + ' · conta: ' + Session.getEffectiveUser().getEmail());
}

/* ---- ações do teste ---- */
function quem_() {
  const email = Session.getActiveUser().getEmail();
  return { email: email || '(vazio: o Google não informou o e-mail)', dono: Session.getEffectiveUser().getEmail() };
}
function nomeArquivo_() {
  return 'teste-' + (Session.getActiveUser().getEmail() || 'anonimo').replace(/[^a-z0-9.@_-]/gi, '_') + '.json';
}
function gravar_(texto) {
  texto = String(texto || '').slice(0, 2000);
  const pasta = DriveApp.getFolderById(PASTA_ID), nome = nomeArquivo_();
  const conteudo = JSON.stringify({ texto: texto, em: new Date().toISOString(), por: Session.getActiveUser().getEmail() });
  const it = pasta.getFilesByName(nome);
  if (it.hasNext()) it.next().setContent(conteudo); else pasta.createFile(nome, conteudo, 'application/json');
  return { gravado: nome };
}
function ler_() {
  const it = DriveApp.getFolderById(PASTA_ID).getFilesByName(nomeArquivo_());
  if (!it.hasNext()) return { lido: null };
  return { lido: JSON.parse(it.next().getBlob().getDataAsString()) };
}
function executar_(acao, dados) {
  try {
    if (acao === 'quem') return { ok: true, r: quem_() };
    if (acao === 'gravar') return { ok: true, r: gravar_(dados) };
    if (acao === 'ler') return { ok: true, r: ler_() };
    return { ok: false, erro: 'ação desconhecida' };
  } catch (e) {
    return { ok: false, erro: String(e && e.message || e) };
  }
}
/* chamada pela página (google.script.run) nos modos janela e moldura */
function api(acao, dados) { return executar_(acao, dados); }

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.modo === 'jsonp') { // modo "script": resposta em JavaScript
    const cb = /^[A-Za-z_$][\w$]{0,40}$/.test(p.callback || '') ? p.callback : 'retorno';
    const r = executar_(p.acao, p.dados);
    return ContentService.createTextOutput(cb + '(' + JSON.stringify(r) + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  const t = HtmlService.createTemplateFromFile('Ponte');
  t.modo = p.modo === 'moldura' ? 'moldura' : 'janela';
  t.origem = ORIGEM;
  return t.evaluate().setTitle('Laudos: conexão com o Google')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
