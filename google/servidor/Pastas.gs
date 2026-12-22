/* Laudos de entorpecentes: ACESSO DO PERITO ÀS PRÓPRIAS PASTAS (só leitura).
 *
 * Cada perito autorizado no app lê, no Drive funcional, as pastas dele que já existem no Drive "Laudos":
 * documentos/<e-mail> (Word/PDF gerado) e fotos/<e-mail>. Nada é copiado. As outras pastas (laudos, versoes, lixeira,
 * config) e a planilha não são compartilhadas. As fotos ganham nome legível, com o número do laudo.
 *
 * Quem faz o trabalho é um gatilho a cada 10 minutos ("atualizarPastas"), separado do envio feito pelo app: se algo
 * falhar aqui, os laudos continuam subindo normalmente, e a próxima rodada tenta de novo.
 *
 * Usa o serviço avançado "Drive API" (v3): no editor, Serviços → + → Drive API. Passo a passo em google/LEIA.md.
 */
// Quem lê as próprias pastas: [] = ninguém; e-mails = só eles (teste); ['*'] = todos os autorizados.
const PASTAS_PARA = [];
const PASTAS_TEMPO = 4 * 60000; // o Google corta a execução em 6 minutos: o resto fica para a próxima rodada
const PASTAS_DO_PERITO = ['documentos', 'fotos'];
const COLS_NOMES = ['dono', 'id', 'marca'];

/* ================= Rode pelo editor ================= */
// Uma vez: deixa compartilhar uma pasta com quem não participa do Drive, e o Leitor baixar; ninguém de fora da organização.
function abrirDriveLaudos() {
  const d = Drive.Drives.update({ restrictions: { domainUsersOnly: true, driveMembersOnly: false, copyRequiresWriterPermission: false } }, PASTA_RAIZ_ID, { fields: 'restrictions' });
  Logger.log(JSON.stringify(d.restrictions));
  conferirAcessos();
}
// Mostra quem tem acesso ao Drive, às pastas de cima e às pastas de cada perito.
function conferirAcessos() {
  const ver = function (nome, id) {
    const r = Drive.Permissions.list(id, { supportsAllDrives: true, pageSize: 100, fields: 'permissions(type,role,emailAddress,domain)' });
    Logger.log(nome + ': ' + r.permissions.map(function (p) { return (p.emailAddress || p.domain || p.type) + '=' + p.role; }).join(', '));
  };
  ver('Drive', PASTA_RAIZ_ID);
  ['laudos', 'versoes', 'lixeira', 'config', 'fotos', 'documentos'].forEach(function (n) { ver(n, pasta_(n).getId()); });
  contasComAcesso_().forEach(function (e) { PASTAS_DO_PERITO.forEach(function (n) { ver(n + '/' + e, pastaDoDono_(n, e).getId()); }); });
}
// Confere, sem mudar nada, se o servidor acha todas as fotos citadas nos laudos de cada perito.
function conferirFotos() {
  const donos = {};
  linhasIndice_().forEach(function (l) { if (!l.excluido && l.arquivoId) (donos[l.dono] = donos[l.dono] || []).push(l); });
  Object.keys(donos).forEach(function (dono) {
    const hs = {};
    donos[dono].forEach(function (l) { fotosDoLaudo_(lerCaso_(l)).forEach(function (f) { hs[f.hash] = l.id; }); });
    const lista = Object.keys(hs), tem = acharFotos_(dono, lista), falta = lista.filter(function (h) { return !tem[h]; });
    let amostra = '';
    if (lista.length && tem[lista[0]]) amostra = hashDe_(fotoLer_({ email: dono }, { hash: lista[0] }).dados) === lista[0] ? ', amostra íntegra' : ', AMOSTRA DIFERENTE';
    Logger.log(dono + ': ' + lista.length + ' fotos, faltam ' + falta.length + amostra);
  });
}
// Uma vez: a atualização automática. Rodar de novo não duplica o gatilho.
function instalarPastas() {
  desinstalarPastas();
  ScriptApp.newTrigger('atualizarPastas').timeBased().everyMinutes(10).create();
  Logger.log('Atualização das pastas instalada (a cada 10 minutos).');
}
function desinstalarPastas() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'atualizarPastas') ScriptApp.deleteTrigger(t); });
}

/* ================= Rodada ================= */
function atualizarPastas() {
  const trava = LockService.getUserLock(); // não é a trava do envio (getScriptLock): o app não espera por esta rodada
  if (!trava.tryLock(1000)) return;
  try {
    const fim = Date.now() + PASTAS_TEMPO, indice = linhasIndice_(), donos = {};
    indice.forEach(function (l) { donos[l.dono] = true; });
    contasComAcesso_().forEach(function (e) { donos[e] = donos[e] || false; });
    const cada = function (f) {
      Object.keys(donos).forEach(function (dono) {
        if (Date.now() > fim) return;
        try { f(dono); }
        catch (e) { Logger.log(dono + ': ' + e); registrar_('pastas dos peritos', 'pastas', '', dono, 'erro: ' + (e && e.message || e), ''); }
      });
    };
    cada(function (dono) { acertarAcesso_(dono, donos[dono]); }); // acesso primeiro: retirar não pode esperar os nomes das fotos
    const nomes = linhasNomes_();
    cada(function (dono) { if (temPasta_(dono)) nomearFotos_(dono, indice, nomes, fim); });
  } finally { trava.releaseLock(); }
}

/* ================= Acesso: só o próprio perito, como Leitor, enquanto estiver autorizado no app ================= */
function temPasta_(email) {
  if (PASTAS_PARA.indexOf('*') < 0 && PASTAS_PARA.map(minusc_).indexOf(email) < 0) return false;
  if (email.split('@')[1] !== DOMINIO) return false;
  return GESTORES.concat(PERITOS).map(minusc_).indexOf(email) >= 0 || acessoDe_(email).situacao === 'autorizado';
}
function contasComAcesso_() { // contas que já receberam acesso (para retirar o de quem saiu)
  return Object.keys(PropertiesService.getScriptProperties().getProperties())
    .filter(function (k) { return k.indexOf('acessoPastas:') === 0; }).map(function (k) { return k.slice(13); });
}
function acertarAcesso_(email, temLaudo) {
  const P = PropertiesService.getScriptProperties(), chave = 'acessoPastas:' + email, pode = temPasta_(email);
  if (email === minusc_(Session.getEffectiveUser().getEmail())) return; // já administra o Drive inteiro
  const st = JSON.parse(P.getProperty(chave) || '{}'), antes = JSON.stringify(st);
  PASTAS_DO_PERITO.forEach(function (tipo) {
    if (pode && temLaudo && !st[tipo]) {
      st[tipo] = Drive.Permissions.create({ role: 'reader', type: 'user', emailAddress: email }, pastaDoDono_(tipo, email).getId(),
        { supportsAllDrives: true, sendNotificationEmail: false, fields: 'id' }).id;
      P.setProperty(chave, JSON.stringify(st));
    } else if (!pode && st[tipo]) {
      try { Drive.Permissions.remove(pastaDoDono_(tipo, email).getId(), st[tipo], { supportsAllDrives: true }); }
      catch (e) { if (!/not found|não encontrad/i.test(String(e && e.message || e))) throw e; }
      delete st[tipo]; P.setProperty(chave, JSON.stringify(st));
    }
  });
  if (!Object.keys(st).length) P.deleteProperty(chave);
  if (JSON.stringify(st) !== antes) registrar_('pastas dos peritos', 'pastaAcesso', '', email, pode ? 'leitura liberada' : 'leitura retirada', '');
}

/* ================= Nomes das fotos =================
   "<número do laudo> - Foto 01 (lacre).jpg". O hash passa para a propriedade "hash" na mesma gravação: o servidor
   publicado precisa ter acharFotos_ (Codigo.gs) ANTES da primeira rodada, senão não acha mais as fotos renomeadas. */
function nomearFotos_(dono, indice, nomes, fim) {
  indice.forEach(function (l) {
    if (l.dono !== dono || l.excluido || !l.arquivoId || Date.now() > fim) return;
    const f = nomes[dono + '|' + l.id], marca = String(l.atualizadoEm);
    if (f && f.marca === marca) return;
    const fotos = fotosDoLaudo_(lerCaso_(l)), base = nomeLaudo_(l.resumo) || 'Sem número';
    const tem = acharFotos_(dono, fotos.map(function (x) { return x.hash; }));
    let completo = true;
    fotos.forEach(function (x) {
      const a = tem[x.hash];
      if (!a) { completo = false; return; } // ainda não chegou: a próxima rodada tenta de novo
      const nome = base + ' - Foto ' + ('0' + x.n).slice(-2) + ' (' + x.tipo + ')' + ({ 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[a.mimeType] || '.jpg');
      if (a.name !== nome) Drive.Files.update({ name: nome, properties: { hash: x.hash } }, a.id, null, { supportsAllDrives: true });
    });
    if (completo) gravarNome_(f, dono, l.id, marca);
  });
}
// Fotos do laudo na ordem lacre, embalagem, materiais. Foto repetida no laudo fica com o primeiro nome.
function fotosDoLaudo_(caso) {
  const todas = [], vistas = {}, out = [];
  (caso.fotosLacre || []).forEach(function (f) { todas.push([f, f.verso ? 'lacre, verso' : 'lacre']); });
  (caso.fotosEmb2 || []).forEach(function (f) { todas.push([f, 'embalagem']); });
  (caso.materiais || []).forEach(function (m) { (m.fotos || []).forEach(function (f) { todas.push([f, 'material']); }); });
  todas.forEach(function (x) {
    const m = /^@foto:([0-9a-f]{40})$/.exec(String(x[0] && x[0].src || ''));
    if (m && !vistas[m[1]]) { vistas[m[1]] = true; out.push({ hash: m[1], tipo: x[1], n: out.length + 1 }); }
  });
  return out;
}
function lerCaso_(l) { return JSON.parse(DriveApp.getFileById(l.arquivoId).getBlob().getDataAsString()); }
// Mesmo nome que o app dá ao Word/PDF (função nomeArquivo do index.html). '' quando o laudo não tem número nem protocolo.
function nomeLaudo_(r) {
  const n = String(r && r.numero || '').trim(), p = String(r && r.protocolo || '').trim();
  return (n || (p ? 'Protocolo ' + p : '')).replace(/[\\/:*?"<>|]/g, '-');
}
// Aba "nomesFotos": em que versão do laudo as fotos foram nomeadas. Só esta rotina escreve aqui.
function abaNomes_() {
  const ss = planilha_();
  let a = ss.getSheetByName('nomesFotos');
  if (!a) { a = ss.insertSheet('nomesFotos'); a.getRange('A:C').setNumberFormat('@'); a.appendRow(COLS_NOMES); }
  return a;
}
function linhasNomes_() {
  const v = abaNomes_().getDataRange().getValues(), out = {};
  for (let i = 1; i < v.length; i++) out[v[i][0] + '|' + v[i][1]] = { linha: i + 1, marca: String(v[i][2] || '') };
  return out;
}
function gravarNome_(f, dono, id, marca) {
  const a = abaNomes_(), vals = [dono, id, marca];
  if (f) a.getRange(f.linha, 1, 1, vals.length).setValues([vals]); else a.appendRow(vals);
}
