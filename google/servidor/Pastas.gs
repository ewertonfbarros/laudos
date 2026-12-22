/* Laudos de entorpecentes: PASTAS DOS PERITOS (só leitura).
 *
 * Um segundo Drive compartilhado, "Laudos dos peritos", tem uma pasta por perito, compartilhada só com ele, como Leitor.
 * Dentro dela, uma pasta por laudo, com o Word/PDF já gerado e as fotos com nomes legíveis. O Drive "Laudos" (o do
 * servidor) continua fechado: daqui saem cópias, nada é alterado lá, a não ser a aba "pastas" da planilha.
 *
 * Quem faz o trabalho é um gatilho a cada 10 minutos ("atualizarPastas"), separado do envio feito pelo app: se algo
 * falhar aqui, os laudos continuam subindo normalmente, e a próxima rodada tenta de novo.
 *
 * Usa o serviço avançado "Drive API" (v3): no editor, Serviços → + → Drive API. Passo a passo em google/LEIA.md.
 */
const NOME_DRIVE_PERITOS = 'Laudos dos peritos';
// Quem tem pasta: [] = ninguém; e-mails = só eles (teste); ['*'] = todos os autorizados.
const PASTAS_PARA = [];
const PASTAS_TEMPO = 4 * 60000;     // o Google corta a execução em 6 minutos: o resto fica para a próxima rodada
const PASTA_OUTROS = 'Outros arquivos';
const TIPO_PASTA = 'application/vnd.google-apps.folder';
const COLS_PASTAS = ['dono', 'id', 'pastaId', 'marca'];

/* ================= Rode pelo editor ================= */
// Uma vez: cria o segundo Drive. Só pessoas da organização, e o Leitor pode baixar os arquivos.
function criarDrivePeritos() {
  const P = PropertiesService.getScriptProperties();
  if (P.getProperty('drivePeritos')) { Logger.log('Já existe: ' + P.getProperty('drivePeritos')); return; }
  const d = Drive.Drives.create({ name: NOME_DRIVE_PERITOS }, Utilities.getUuid());
  P.setProperty('drivePeritos', d.id);
  Drive.Drives.update({ restrictions: { domainUsersOnly: true, driveMembersOnly: false, copyRequiresWriterPermission: false } }, d.id);
  Logger.log('Drive criado: ' + d.id);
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
    contasComPasta_().forEach(function (e) { donos[e] = donos[e] || false; });
    Object.keys(donos).forEach(function (dono) {
      if (Date.now() > fim) return;
      try {
        const pasta = acertarAcesso_(dono, donos[dono]);
        if (pasta) atualizarPerito_(dono, pasta, indice.filter(function (l) { return l.dono === dono; }), fim);
      } catch (e) { Logger.log(dono + ': ' + e); registrar_('pastas dos peritos', 'pastas', '', dono, 'erro: ' + (e && e.message || e), ''); }
    });
  } finally { trava.releaseLock(); }
}

/* ================= Acesso: a pasta é compartilhada só com quem está autorizado no app ================= */
function temPasta_(email) {
  if (PASTAS_PARA.indexOf('*') < 0 && PASTAS_PARA.map(minusc_).indexOf(email) < 0) return false;
  if (email.split('@')[1] !== DOMINIO) return false;
  return GESTORES.concat(PERITOS).map(minusc_).indexOf(email) >= 0 || acessoDe_(email).situacao === 'autorizado';
}
function contasComPasta_() { // contas que já têm pasta criada (para retirar o acesso de quem saiu)
  return Object.keys(PropertiesService.getScriptProperties().getProperties())
    .filter(function (k) { return k.indexOf('pastaPerito:') === 0; }).map(function (k) { return k.slice(12); });
}
// Devolve o id da pasta do perito, ou null se ele não deve ter pasta agora. Quem perde o acesso ao app perde a pasta,
// que continua no Drive, visível só para quem administra.
function acertarAcesso_(email, temLaudo) {
  const P = PropertiesService.getScriptProperties(), chave = 'pastaPerito:' + email;
  const s = JSON.parse(P.getProperty(chave) || 'null'), pode = temPasta_(email);
  if (!s && (!pode || !temLaudo)) return null;
  const st = s || { id: '', acesso: '' };
  if (!st.id) { st.id = criarPasta_(email, idDrivePeritos_()); P.setProperty(chave, JSON.stringify(st)); }
  if (pode && !st.acesso) {
    if (email === minusc_(Session.getEffectiveUser().getEmail())) st.acesso = 'dono'; // já administra o Drive inteiro
    else st.acesso = Drive.Permissions.create({ role: 'reader', type: 'user', emailAddress: email }, st.id,
      { supportsAllDrives: true, sendNotificationEmail: false, fields: 'id' }).id;
    P.setProperty(chave, JSON.stringify(st));
    registrar_('pastas dos peritos', 'pastaAcesso', '', email, 'leitura liberada', '');
  } else if (!pode && st.acesso) {
    if (st.acesso !== 'dono') {
      try { Drive.Permissions.remove(st.id, st.acesso, { supportsAllDrives: true }); }
      catch (e) { if (!naoExiste_(e)) throw e; }
    }
    st.acesso = ''; P.setProperty(chave, JSON.stringify(st));
    registrar_('pastas dos peritos', 'pastaAcesso', '', email, 'leitura retirada', '');
  }
  return pode ? st.id : null;
}

/* ================= Conteúdo ================= */
function atualizarPerito_(dono, pastaPerito, linhas, fim) {
  const docs = listarPasta_(pastaDoDono_('documentos', dono).getId()), feitas = linhasPastas_(dono), usados = {};
  const doLaudo = {}; // Word/PDF não guardam o laudo de origem: a ligação é pelo nome do arquivo (nomeArquivo, no app)
  linhas.forEach(function (l) {
    if (l.excluido) return;
    const base = nomeLaudo_(l.resumo);
    doLaudo[l.id] = base ? docs.filter(function (d) { return d.name.replace(/\.[^.]+$/, '').toLowerCase() === base.toLowerCase(); }) : [];
    doLaudo[l.id].forEach(function (d) { usados[d.id] = true; });
  });
  linhas.forEach(function (l) {
    if (Date.now() > fim) return;
    const f = feitas[l.id];
    if (l.excluido) {
      if (f && f.pastaId) { paraLixeira_(f.pastaId); gravarPasta_(f, dono, l.id, '', 'excluido'); }
      return;
    }
    const ds = doLaudo[l.id], marca = [l.atualizadoEm].concat(ds.map(function (d) { return d.id; }).sort()).join('|');
    if (f && f.pastaId && f.marca === marca) return;
    const caso = JSON.parse(DriveApp.getFileById(l.arquivoId).getBlob().getDataAsString());
    const nome = nomeLaudo_(l.resumo) || 'Sem número (' + l.id.slice(-5) + ')';
    let id = f && f.pastaId;
    if (id) id = renomearPasta_(id, nome);
    if (!id) { id = criarPasta_(nome, pastaPerito); gravarPasta_(f, dono, l.id, id, ''); }
    const completo = igualar_(id, desejados_(dono, caso, ds), fim);
    if (completo) gravarPasta_(linhasPastas_(dono)[l.id], dono, l.id, id, marca); // incompleto: a próxima rodada continua
  });
  if (Date.now() > fim) return;
  // Word/PDF que não casa com nenhum laudo (o número mudou depois de gerar, ou o arquivo reúne vários): não some da vista do perito
  const soltos = docs.filter(function (d) { return !usados[d.id]; }), o = feitas['_outros'];
  const marca = soltos.map(function (d) { return d.id; }).sort().join('|');
  if (o ? o.marca === marca : !soltos.length) return;
  const id = (o && o.pastaId) || criarPasta_(PASTA_OUTROS, pastaPerito);
  if (!o) gravarPasta_(null, dono, '_outros', id, '-');
  if (igualar_(id, soltos.map(function (d) { return { nome: d.name, origem: d.id, copiar: d.id }; }), fim)) gravarPasta_(linhasPastas_(dono)._outros, dono, '_outros', id, marca);
}
// Mesmo nome que o app dá ao Word/PDF (função nomeArquivo do index.html). '' quando o laudo não tem número nem protocolo.
function nomeLaudo_(r) {
  const n = String(r && r.numero || '').trim(), p = String(r && r.protocolo || '').trim();
  return (n || (p ? 'Protocolo ' + p : '')).replace(/[\\/:*?"<>|]/g, '-');
}
// O que a pasta do laudo deve ter: Word/PDF e as fotos, na ordem lacre, embalagem, materiais.
function desejados_(dono, caso, docs) {
  const out = docs.map(function (d) { return { nome: d.name, origem: d.id, copiar: d.id }; }), fotos = [];
  (caso.fotosLacre || []).forEach(function (f) { fotos.push([f, f.verso ? 'lacre, verso' : 'lacre']); });
  (caso.fotosEmb2 || []).forEach(function (f) { fotos.push([f, 'embalagem']); });
  (caso.materiais || []).forEach(function (m) { (m.fotos || []).forEach(function (f) { fotos.push([f, 'material']); }); });
  let n = 0;
  fotos.forEach(function (x) {
    const src = String(x[0] && x[0].src || ''), ref = /^@foto:([0-9a-f]{40})$/.exec(src), m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/.exec(src);
    if (!ref && !m) return;
    n++;
    out.push({ nome: 'Foto ' + n + ' (' + x[1] + ')', origem: (ref ? ref[1] : hashDe_(src)) + '#' + n, foto: ref ? ref[1] : '', dados: m, dono: dono });
  });
  return out;
}
// Deixa a pasta igual à lista: copia o que falta, renomeia o que mudou de nome e manda para a lixeira o que sobrou.
// Devolve false se o tempo acabou ou se alguma foto ainda não chegou ao servidor.
function igualar_(pastaId, itens, fim) {
  const la = {}; let completo = true;
  listarPasta_(pastaId).forEach(function (a) { la[(a.properties || {}).origem || a.id] = a; });
  for (let i = 0; i < itens.length; i++) {
    const it = itens[i], a = la[it.origem];
    if (a) { delete la[it.origem]; if (semExt_(a.name) !== semExt_(it.nome)) Drive.Files.update({ name: it.nome + extFoto_(a.mimeType, it) }, a.id, null, { supportsAllDrives: true }); continue; }
    if (Date.now() > fim) return false;
    const meta = { parents: [pastaId], properties: { origem: it.origem } };
    let de = it.copiar;
    if (it.foto) {
      const o = arquivoNaPasta_(pastaDoDono_('fotos', it.dono), it.foto);
      if (!o) { completo = false; continue; }
      de = o.getId(); meta.name = it.nome + extFoto_(o.getMimeType(), it);
    } else if (it.dados) {
      meta.name = it.nome + extFoto_(it.dados[1], it);
      Drive.Files.create(meta, Utilities.newBlob(Utilities.base64Decode(it.dados[2]), it.dados[1], meta.name), { supportsAllDrives: true });
      continue;
    } else meta.name = it.nome;
    Drive.Files.copy(meta, de, { supportsAllDrives: true });
  }
  Object.keys(la).forEach(function (k) { paraLixeira_(la[k].id); });
  return completo;
}
function semExt_(n) { return String(n).replace(/\.(jpe?g|png|webp|gif|docx|pdf|zip)$/i, ''); }
function extFoto_(mime, it) { return it.copiar ? '' : { 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[mime] || '.jpg'; }

/* ================= Apoio ================= */
function idDrivePeritos_() {
  const id = PropertiesService.getScriptProperties().getProperty('drivePeritos');
  if (!id) throw new Error('Rode a função "criarDrivePeritos" no editor.');
  return id;
}
function criarPasta_(nome, pai) {
  return Drive.Files.create({ name: nome, mimeType: TIPO_PASTA, parents: [pai] }, null, { supportsAllDrives: true, fields: 'id' }).id;
}
function renomearPasta_(id, nome) { // devolve '' se a pasta foi apagada à mão (será criada de novo)
  try {
    const a = Drive.Files.get(id, { supportsAllDrives: true, fields: 'name,trashed' });
    if (a.trashed) return '';
    if (a.name !== nome) Drive.Files.update({ name: nome }, id, null, { supportsAllDrives: true });
    return id;
  } catch (e) { if (naoExiste_(e)) return ''; throw e; }
}
function paraLixeira_(id) {
  try { Drive.Files.update({ trashed: true }, id, null, { supportsAllDrives: true }); } catch (e) { if (!naoExiste_(e)) throw e; }
}
function naoExiste_(e) { return /not found|não encontrad/i.test(String(e && e.message || e)); }
function listarPasta_(id) {
  let out = [], pagina;
  do {
    const r = Drive.Files.list({ q: "'" + id + "' in parents and trashed = false", pageSize: 1000, pageToken: pagina, supportsAllDrives: true,
      includeItemsFromAllDrives: true, fields: 'nextPageToken,files(id,name,mimeType,properties)' });
    out = out.concat(r.files || []); pagina = r.nextPageToken;
  } while (pagina);
  return out;
}
// Aba "pastas": que pasta é de cada laudo e em que versão ela está. Só esta rotina escreve aqui.
function abaPastas_() {
  const ss = planilha_();
  let a = ss.getSheetByName('pastas');
  if (!a) { a = ss.insertSheet('pastas'); a.getRange('A:D').setNumberFormat('@'); a.appendRow(COLS_PASTAS); }
  return a;
}
function linhasPastas_(dono) {
  const v = abaPastas_().getDataRange().getValues(), out = {};
  for (let i = 1; i < v.length; i++) if (String(v[i][0]) === dono) out[String(v[i][1])] = { linha: i + 1, pastaId: String(v[i][2] || ''), marca: String(v[i][3] || '') };
  return out;
}
function gravarPasta_(l, dono, id, pastaId, marca) {
  const a = abaPastas_(), vals = [dono, id, pastaId, marca];
  if (l) a.getRange(l.linha, 1, 1, vals.length).setValues([vals]); else a.appendRow(vals);
}
