'use strict';
/* ================= Conta institucional (Google do Estado) — etapa 2 da versão online =================
   Envia ao Drive compartilhado da instituição uma cópia dos laudos salvos neste aparelho.
   - Começa DESLIGADA. O perito liga em Configurações → "Conta institucional".
   - O aparelho continua sendo a cópia principal: nada é apagado aqui por causa do envio, e o app funciona sem internet.
   - Sincronização nos dois sentidos (etapa 3): envia o que mudou aqui e traz o que o mesmo perito mudou em outro
     aparelho. Vale a versão mais nova; a que perde fica guardada no Drive (pasta versoes).
   - Laudo excluído em outro aparelho sai da lista daqui também; a cópia fica na lixeira do Drive.
   - Fotos (etapa 4): vão como arquivos separados (Drive: fotos/<perito>); no laudo do Drive ficam como "@foto:<hash>".
     O aparelho guarda o laudo com as fotos dentro, como sempre, para abrir e gerar o Word sem internet.
   - Dados pessoais (etapa 7): nome, cargo, matrícula, tratamento, cabeçalho, rodapé, cor e brasão ficam no Drive;
     num aparelho novo, ao ligar a conta, o app já fica configurado. Usa também: cfg, salvarCfg, renderMarca.
   - Catálogo da equipe (etapa 6): o gestor publica substâncias, protocolos, textos fixos e listas; o app de cada perito
     PERGUNTA antes de aplicar uma versão nova. Ficam de fora dados pessoais, cabeçalho/rodapé, modelos rápidos e
     preferências. Itens que só o perito tem continuam; as listas são somadas. Usa também: atualizarCatalogo.
   - Painel do gestor (etapa 8): laudos de todos os peritos, só leitura, com filtro por perito e período, e as
     estatísticas da equipe. Do Drive vem só um resumo de cada laudo (chaves 'equipe:...': os campos que a lista, a busca e as
     estatísticas usam; ver resumoEquipe_ no servidor), e a cada abertura só o que mudou. O laudo completo é baixado ao tocar em
     "Ver" e fica no aparelho (chaves 'equipeVer:...', sem as fotos) para abrir de novo sem internet. Usa também: montarLaudo, blockHTML, abrirEstatisticas.
   - Word/PDF gerado (etapa 5): uma cópia vai para documentos/<perito> no Drive (mesmo nome: a anterior vai para versoes).
   - A conversa com o Google passa pela "ponte" do servidor (google/servidor), aberta numa moldura oculta;
     se o navegador bloquear a moldura, o perito toca em "Entrar pela janela do Google".
   Usa do app: DB, indice, caso, entradaIndice, setStatus, esc, renderLista, renderForm, atualizarPreviewAgora, ordemLaudos, novoCaso. */
window.Nuvem = (() => {
  const URL_SERVIDOR = 'https://script.google.com/a/macros/politec.mt.gov.br/s/AKfycbx_uOvTEe7XbdrlaPexZd6GIX_KmksvoULcCvnbPFqBMJF3lzyFd5Z3_VbeEchV37hrhg/exec';
  // Segunda implantação do mesmo servidor, com acesso "Qualquer pessoa": recebe envios com a chave do aparelho (iPhone).
  // Vazio = recurso desligado (o app funciona como antes).
  const URL_ENVIO = 'https://script.google.com/macros/s/AKfycbzi4BJuOcgT6T6sk_RJPh6ZgYGLas6_R4Cxulgpgv4img4avyAgebieWn94Pte0j-j8/exec';
  const ORIGENS = /^https:\/\/([a-z0-9-]+\.)*(google\.com|googleusercontent\.com)$/;
  const ESPERA_MOLDURA = 20000, ESPERA_JANELA = 180000, ESPERA_RESPOSTA = 120000;
  // estado guardado no aparelho (chave 'nuvem'): ligado, conta, pendências de envio e exclusão
  const EST0 = { ligado: false, email: '', gestor: false, pend: {}, exc: {}, rest: {}, leituras: [], ultimoEnvio: 0, precisaLogin: false, cursor: 0, faltaReceber: 0, chave: '', chaveOk: false };
  let est = JSON.parse(JSON.stringify(EST0));
  let lido = false; // estado do aparelho já lido: até lá o lembrete de backup não aparece (evitava piscar ao abrir o app)
  const INTERVALO = 2 * 60000;   // com o app aberto e visível, sincronização completa a cada 2 minutos
  const RAPIDO = 15000, EM_USO = 10 * 60000; // em uso (toque, mouse ou teclado nos últimos 10 minutos): procura laudos novos a cada 15 segundos
  let ultimaCompleta = 0, ultimaProcura = 0, ultimoUso = Date.now();
  ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'].forEach(t => addEventListener(t, () => { ultimoUso = Date.now(); }, { capture: true, passive: true }));
  let ultimaDigitacao = 0;       // não troca o laudo aberto enquanto o perito digita
  addEventListener('input', e => { if (e.target.closest && e.target.closest('#form')) ultimaDigitacao = Date.now(); }, true);
  let con = null;          // conexão aberta: {fonte, origem, el (iframe) ou janela, aberta}
  let abrindo = null;      // promessa da conexão em andamento
  let enviando = false, timer = null, ultimoErro = '';
  const respostas = {}; let nPedido = 0;

  const pronto = () => typeof DB !== 'undefined' && DB.db;
  const salvarEst = () => DB.set('nuvem', est).catch(() => {});
  const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  // laudo com duas versões à espera da escolha do perito não conta: não há o que enviar até ele escolher
  const idsPend = () => Object.keys(est.pend).filter(id => !confEst()[id] || confEst()[id].escolha);
  const qtdPend = () => idsPend().length + Object.keys(est.exc).length;
  // o que dá para enviar agora: só com a chave do aparelho, as exclusões esperam o login
  const qtdEnviar = () => idsPend().filter(id => !semLogin() || (confEst()[id] || {}).escolha !== 'outra').length + (semLogin() ? 0 : Object.keys(est.exc).length) + docsNaFila;
  function aparelho() {
    const u = navigator.userAgent;
    const so = /iPhone|iPad/.test(u) ? 'iPhone/iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'outro';
    const nav = /Edg\//.test(u) ? 'Edge' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Safari/.test(u) ? 'Safari' : '';
    return (so + ' ' + nav).trim();
  }

  /* ---------- conexão com a ponte ---------- */
  // A página do servidor roda dentro de molduras do Google: a resposta só vale se vier de dentro da janela ou da moldura que o app abriu.
  function daNossaPagina(fonte, el, modo) {
    const alvo = el && (modo === 'janela' ? el : el.contentWindow);
    try { for (let w = fonte, k = 0; alvo && w && k < 8; k++) { if (w === alvo) return true; if (w.parent === w) return false; w = w.parent; } } catch (e) {}
    return false;
  }
  addEventListener('message', ev => {
    if (!ORIGENS.test(ev.origin) || !ev.data || typeof ev.data !== 'object') return;
    const d = ev.data;
    if (d.tipo === 'pronto' && abrindo && abrindo.esperando && abrindo.modo === d.modo && daNossaPagina(ev.source, abrindo.el, d.modo)) {
      abrindo.esperando = false; abrindo.ok({ fonte: ev.source, origem: ev.origin, modo: d.modo, el: abrindo.el, versao: Number(d.versao) || 0 });
    } else if (d.tipo === 'resposta' && con && ev.source === con.fonte && respostas[d.id]) {
      const r = respostas[d.id]; delete respostas[d.id]; clearTimeout(r.t); r.ok(d.r);
    } else if ((d.tipo === 'loteItem' || d.tipo === 'loteFeito') && con && ev.source === con.fonte) {
      loteResposta(d); // envio feito pela janela do Google (iPhone)
    } else if (d.tipo === 'chaveOk' && con && ev.source === con.fonte) {
      loteAtivo = 0; est.chaveOk = true; salvarEst(); atualizarBotao(); atualizarCfg();
      setStatus('Este aparelho já envia os laudos sem novo login.'); agendar(500);
    }
  });
  function fechar() {
    if (con) { try { con.modo === 'janela' ? con.el.close() : con.el.remove(); } catch (e) {} }
    con = null;
  }
  const TROCOU = 'a janela do Google foi aberta no lugar';
  // modo 'moldura' (automático) ou 'janela' (precisa ser chamado direto do toque do perito)
  function conectar(modo) {
    if (con && (con.modo === 'moldura' || !con.el.closed)) return Promise.resolve(con);
    if (abrindo) {
      // O perito tocou no botão com a tentativa automática em andamento (ou depois de fechar a janela sem entrar):
      // ela é cancelada, e a janela abre neste toque. Com a janela ainda aberta, traz a mesma para a frente.
      if (modo !== 'janela' || (abrindo.modo === 'janela' && abrindo.el && !abrindo.el.closed)) { if (modo === 'janela') try { abrindo.el.focus(); } catch (e) {} return abrindo.p; }
      abrindo.cancelar();
    }
    fechar();
    if (modo === 'janela' && IOS) molduraFalhou = true; // no iPhone segue só pela janela, como depois de uma tentativa automática que falhou
    const a = { modo, esperando: true };
    a.p = new Promise((ok, falha) => {
      a.cancelar = () => { clearTimeout(a.t); a.esperando = false; abrindo = null; if (modo === 'moldura' && a.el) a.el.remove(); falha(new Error(TROCOU)); };
      a.ok = c => { clearTimeout(a.t); abrindo = null; con = c; ok(c); };
      a.t = setTimeout(() => { abrindo = null; try { modo === 'janela' ? a.el && a.el.close() : a.el && a.el.remove(); } catch (e) {}
        falha(new Error(modo === 'janela' ? 'o login não foi concluído' : 'o navegador não deixou conectar automaticamente')); }, modo === 'janela' ? ESPERA_JANELA : ESPERA_MOLDURA);
      if (modo === 'janela') {
        a.el = open(URL_SERVIDOR + '?modo=janela', 'laudosGoogle', 'width=480,height=640');
        if (!a.el) { clearTimeout(a.t); abrindo = null; falha(new Error('o navegador bloqueou a janela do Google (permita pop-ups deste site)')); }
      } else {
        a.el = document.createElement('iframe');
        a.el.title = 'Conexão com o Google'; a.el.setAttribute('aria-hidden', 'true');
        a.el.style.cssText = 'position:absolute;left:-9999px;top:0;width:1px;height:1px;border:0';
        a.el.src = URL_SERVIDOR + '?modo=moldura';
        document.body.appendChild(a.el);
      }
    });
    abrindo = a; a.p.catch(() => {});
    return a.p;
  }
  // iPhone/iPad: depois da 1ª falha nesta abertura do app, não tenta mais a moldura; o perito toca em "Entrar no Google"
  // e a janela fica aberta enquanto o app está aberto.
  // Computador e Android: a moldura também falha quando o login do Google venceu no navegador ou o Google demorou. O app tenta
  // de novo ao voltar para a tela (ex.: depois de abrir o Drive, que renova o login) e a cada sincronização completa.
  let molduraFalhou = false;
  let outraTentativa = false;
  // app instalado pelo ícone da tela inicial (iPhone): a janela do Google abre por cima do app
  const instalado = navigator.standalone === true || !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  const janelaAberta = () => !!(con && con.modo === 'janela' && !con.el.closed);

  /* ---------- chave do aparelho (iPhone): envia sem login ----------
     No iPhone a conexão com o Google não fica aberta. O app sorteia uma chave e, quando o perito entra pela janela do Google,
     o servidor a registra (só a impressão digital). Depois disso os envios (ACOES_CHAVE) vão direto, com a chave.
     A chave não lê nem exclui: receber laudos de outro aparelho e enviar exclusões continuam pedindo o login. */
  const ACOES_CHAVE = ['salvar', 'fotosFaltando', 'fotoSalvar', 'documentoSalvar', 'parteSalvar', 'pulso'];
  const temCon = () => !!con && (con.modo === 'moldura' || !con.el.closed);
  const comChave = () => !!(URL_ENVIO && est.chave && est.chaveOk && !(con && con.modo === 'moldura'));
  const semLogin = () => comChave() && !temCon(); // só a chave: dá para enviar, não para receber nem excluir
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  async function dadosRegistro(versao) { // o que a janela do Google precisa para registrar a chave (null: não se aplica)
    if (!URL_ENVIO || !IOS || versao < 12 || est.chaveOk) return null;
    if (!est.aparelhoId) est.aparelhoId = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    if (!est.chave) est.chave = hex(crypto.getRandomValues(new Uint8Array(32)));
    await salvarEst();
    return { aparelhoId: est.aparelhoId, aparelho: aparelho(), hash: hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(est.chave))) };
  }
  const ABA_PARADA = 'o app está aberto em outra aba';
  async function chamarChave(acao, dados) {
    if (!pronto()) throw new Error(ABA_PARADA);
    const ab = new AbortController(), t = setTimeout(() => ab.abort(), ESPERA_RESPOSTA);
    let r;
    try {
      // text/plain e sem cookies: o Google só aceita assim um pedido vindo de outro site
      const resp = await fetch(URL_ENVIO, { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ chave: est.chave, acao, dados }), signal: ab.signal });
      r = await resp.json();
    } catch (e) { throw new Error('NetworkError: o Google não respondeu ao envio'); }
    finally { clearTimeout(t); }
    if (r && r.ok) return r.r;
    if (r && r.chaveInvalida) { // cancelada pelo gestor (ou não chegou a ser registrada): volta a pedir o login
      est.chave = ''; est.chaveOk = false; est.precisaLogin = true; await salvarEst();
      throw new Error('Entre com a janela do Google');
    }
    throw new Error((r && r.erro) || 'erro no servidor');
  }
  async function encerrarChave() { // ao desligar a conta ou apagar o aparelho; sem internet, o gestor pode cancelar no painel
    if (URL_ENVIO && est.chave && est.chaveOk) await chamarChave('chaveEncerrar', {}).catch(() => {});
  }

  const JANELA_FECHADA = 'a janela do Google foi fechada';
  async function chamar(acao, dados) {
    if (!pronto()) throw new Error(ABA_PARADA); // outra aba assumiu: esta não envia nem recebe mais
    if (comChave() && ACOES_CHAVE.includes(acao)) return chamarChave(acao, dados);
    if (molduraFalhou && !temCon()) { if (!outraTentativa) throw new Error('Entre com a janela do Google'); outraTentativa = false; }
    const c = await conectar('moldura').then(c => { if (c.modo === 'moldura') molduraFalhou = false; return c; }, e => { if (/não deixou conectar/.test(e.message)) molduraFalhou = true; throw e; });
    if (c.modo === 'janela' && c.el.closed) { con = null; throw new Error(JANELA_FECHADA); }
    const r = await new Promise((ok, falha) => {
      const id = ++nPedido;
      const vigia = c.modo === 'janela' && setInterval(() => { if (c.el.closed && respostas[id]) { clearTimeout(respostas[id].t); clearInterval(vigia); delete respostas[id]; falha(new Error(JANELA_FECHADA)); } }, 1000); // fechada no meio do pedido: não espera os 2 minutos
      respostas[id] = { ok: r => { clearInterval(vigia); ok(r); }, t: setTimeout(() => { clearInterval(vigia); delete respostas[id]; if (c.modo !== 'janela') fechar(); falha(new Error('o Google não respondeu')); }, ESPERA_RESPOSTA) }; // a janela de login continua aberta: a próxima tentativa automática usa a mesma, sem o perito precisar entrar de novo
      c.fonte.postMessage({ tipo: 'pedido', id, acao, dados }, c.origem);
    });
    if (!r || !r.ok) throw new Error((r && r.erro) || 'erro no servidor');
    return r.r;
  }
  // Conexão que caiu no meio (comum no iPhone, com a janela do Google em segundo plano): tenta de novo mais 2 vezes.
  const ehErroRede = e => /NetworkError|HTTP 0|Failed to fetch|não respondeu|network|conex/i.test(String(e && e.message || e));
  const ehErroLogin = e => /Acesso não autorizado|não deixou conectar|bloqueou|login|conta|Entre com|janela do Google foi (fechada|aberta)/.test(String(e && e.message || e));
  async function chamarR(acao, dados) {
    for (let t = 0; ; t++) {
      try { return await chamar(acao, dados); }
      catch (e) { if (t >= 2 || !ehErroRede(e)) throw e; await new Promise(ok => setTimeout(ok, t ? 8000 : 3000)); }
    }
  }
  // Fotos e Word/PDF grandes vão em partes de até 256 KB (cada parte com nova tentativa); o servidor junta as partes.
  // Servidor antigo (sem a ação parteSalvar): manda inteiro, como antes.
  const PEDACO = 256 * 1024, INTEIRO_CHAVE = 3 * 1024 * 1024; // com a chave o envio é direto: até 3 MB vai de uma vez
  let semPartes = false;
  async function enviarGrande(acao, base, campo, conteudo, chave) {
    if (conteudo.length > (comChave() ? INTEIRO_CHAVE : PEDACO) && !semPartes) {
      const n = Math.ceil(conteudo.length / PEDACO);
      try {
        for (let i = 0; i < n; i++) await chamarR('parteSalvar', { chave, i, n, dados: conteudo.slice(i * PEDACO, (i + 1) * PEDACO) });
        return await chamarR(acao, Object.assign({}, base, { partes: { chave, n } }));
      } catch (e) { if (!/ação desconhecida/.test(e.message)) throw e; semPartes = true; }
    }
    return chamarR(acao, Object.assign({}, base, { [campo]: conteudo }));
  }
  // Mensagem de erro em português claro para o perito
  function textoErro(m) {
    m = String(m || '');
    if (/NetworkError|HTTP 0|Failed to fetch|network/i.test(m)) return 'a conexão com o Google caiu no meio do envio';
    return m;
  }

  /* ---------- fotos (etapa 4): vão como arquivos separados; no laudo enviado viram "@foto:<hash>" ---------- */
  const REF = '@foto:';
  async function hash(txt) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
  }
  // percorre o laudo e troca cada "src" de imagem; f(valor) devolve o novo valor (ou undefined para manter)
  async function trocarSrc(o, f) {
    if (Array.isArray(o)) { for (const x of o) await trocarSrc(x, f); return; }
    if (!o || typeof o !== 'object') return;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (k === 'src' && typeof v === 'string') { const n = await f(v); if (n !== undefined) o[k] = n; }
      else if (v && typeof v === 'object') await trocarSrc(v, f);
    }
  }
  async function semFotos(c) { // cópia do laudo para o Drive + fotos a enviar
    const copia = JSON.parse(JSON.stringify(c)), fotos = {};
    let faltam = 0; // fotos que este aparelho não tem: seguem como referência, para não se perderem
    await trocarSrc(copia, async v => { if (v.startsWith(REF)) faltam++; if (!v.startsWith('data:image/')) return; const h = await hash(v); fotos[h] = v; return REF + h; });
    return { copia, fotos, faltam };
  }
  // Até 3 pedidos ao mesmo tempo. Se algum falhar, não começa outros, espera os que já saíram e devolve o erro.
  async function emParalelo(lista, f) {
    const fila = [...lista]; let erro = null;
    await Promise.all([0, 1, 2].map(async () => { while (fila.length && !erro) try { await f(fila.shift()); } catch (e) { erro = erro || e; } }));
    if (erro) throw erro;
  }
  async function enviarFotos(fotos) {
    const hs = Object.keys(fotos); if (!hs.length) return;
    const r = await chamarR('fotosFaltando', { hashes: hs });
    await emParalelo(r.faltando || [], h => enviarGrande('fotoSalvar', { hash: h }, 'dados', fotos[h], h));
  }
  async function comFotos(c, local, dono) { // laudo recebido: põe as fotos de volta (reaproveita as que já estão no aparelho)
    const daqui = {}, usadas = {}, faltam = new Set(); // usadas: vieram deste aparelho; faltam: o Drive não achou (a referência continua no laudo)
    if (local) await trocarSrc(JSON.parse(JSON.stringify(local)), async v => { if (v.startsWith('data:image/')) daqui[await hash(v)] = v; });
    const baixar = new Set(), vindas = {};
    await trocarSrc(c, async v => { if (v.startsWith(REF) && !daqui[v.slice(REF.length)]) baixar.add(v.slice(REF.length)); });
    await emParalelo(baixar, async h => { const r = await chamar('fotoLer', { hash: h, dono }); if (r && r.dados) vindas[h] = r.dados; else faltam.add(h); });
    await trocarSrc(c, async v => {
      if (!v.startsWith(REF)) return;
      const h = v.slice(REF.length);
      if (daqui[h]) return (usadas[h] = daqui[h]);
      return vindas[h];
    });
    return { usadas, faltam: [...faltam].sort() };
  }
  /* Foto que o Drive não achou (est.fotosFalta: laudos com foto faltando).
     - este aparelho busca de novo nas sincronizações seguintes;
     - uma vez por laudo, regrava o laudo no Drive (1 ms mais novo) para os outros aparelhos o receberem de novo:
       o que ainda tiver a foto a envia outra vez (ver receber). est.fotosPed guarda o que já foi pedido. */
  const faltaEst = () => est.fotosFalta || (est.fotosFalta = {});
  const pedEst = () => est.fotosPed || (est.fotosPed = {});
  let fotosVisto = 0;
  async function buscarFotosFaltando() {
    if (Date.now() - fotosVisto < 10 * 60000) return;
    fotosVisto = Date.now();
    for (const id of Object.keys(faltaEst())) {
      const c = await DB.get('caso:' + id), refs = new Set(), achadas = {};
      if (c) await trocarSrc(c, async v => { if (v.startsWith(REF)) refs.add(v.slice(REF.length)); });
      for (const h of refs) { const r = await chamar('fotoLer', { hash: h }); if (r && r.dados) achadas[h] = r.dados; }
      if (Object.keys(achadas).length) {
        const aberto = typeof caso !== 'undefined' && caso && caso.id === id;
        if (aberto && Date.now() - ultimaDigitacao < 15000) { fotosVisto = 0; continue; } // perito digitando: na próxima
        const atual = aberto ? caso : await DB.get('caso:' + id); if (!atual) continue;
        await trocarSrc(atual, async v => v.startsWith(REF) ? achadas[v.slice(REF.length)] : undefined);
        await DB.set('caso:' + id, atual); // mesma data: o laudo não mudou, só a foto chegou
        if (aberto) { renderForm(); atualizarPreviewAgora(); }
      }
      if (Object.keys(achadas).length === refs.size) { delete faltaEst()[id]; delete pedEst()[id]; await salvarEst(); }
    }
  }

  /* ---------- Word/PDF gerado (etapa 5): cópia em documentos/<perito>; sem internet, espera na fila do aparelho ---------- */
  const paraBase64 = blob => new Promise((ok, falha) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = () => falha(fr.error); fr.readAsDataURL(blob); });
  let docsNaFila = 0; // Word/PDF ainda não enviados (para a mensagem de situação)
  const contarDocs = async () => { docsNaFila = ((await DB.get('nuvemDocs').catch(() => null)) || []).length; };
  const idDoc = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  async function documento(blob, nome) {
    if (!est.ligado || !blob || !nome) return;
    const fila = (await DB.get('nuvemDocs').catch(() => null)) || [];
    fila.push({ id: idDoc(), nome, blob }); await DB.set('nuvemDocs', fila).catch(() => {}); docsNaFila = fila.length;
    agendar(1000);
  }
  // Um arquivo que falha não segura os outros: segue para o próximo e tenta o que falhou na próxima rodada.
  async function enviarDocumentos() {
    let n = 0, erro = null;
    let fila = (await DB.get('nuvemDocs')) || [];
    if (fila.some(d => !d.id)) { fila.forEach(d => { if (!d.id) d.id = idDoc(); }); await DB.set('nuvemDocs', fila); }
    for (const d of fila) {
      try {
        const b64 = await paraBase64(d.blob);
        await enviarGrande('documentoSalvar', { nome: d.nome, aparelho: aparelho() }, 'dados', b64, await hash(b64));
      } catch (e) { if (ehErroLogin(e)) throw e; erro = erro || e; continue; }
      const f2 = (await DB.get('nuvemDocs')) || []; const f3 = f2.filter(x => x.id !== d.id); await DB.set('nuvemDocs', f3); docsNaFila = f3.length; n++;
    }
    if (erro) { erro.enviados = n; throw erro; }
    return n;
  }

  /* ---------- dados pessoais (etapa 7): nome, cargo, matrícula, tratamento e cabeçalho/rodapé do perito ---------- */
  const PESSOAIS = ['perito', 'cargo', 'matricula', 'peritoGenero', 'orgLinhas', 'endLinhas', 'missaoTitulo', 'missaoTexto', 'cor', 'logo', 'logoW', 'logoH'];
  const meusDados = () => Object.fromEntries(PESSOAIS.map(k => [k, cfgGravada()[k] ?? '']));
  let pessoalVisto = 0;
  async function aplicarPessoais(d) {
    await mudarCfg(() => PESSOAIS.forEach(k => { if (k in d) cfg[k] = d[k]; }));
    if (typeof renderMarca === 'function') renderMarca();
    if (typeof atualizarPreviewAgora === 'function') atualizarPreviewAgora();
  }
  async function enviarPessoais() {
    if (!String(cfgGravada().perito || '').trim()) return;
    await chamar('pessoalSalvar', { dados: meusDados(), aparelho: aparelho() });
    est.pessoalEm = Date.now(); await salvarEst();
  }
  // ao ligar: combina os dados deste aparelho com os do Drive
  async function pessoaisAoLigar() {
    const r = await chamar('pessoalLer');
    const local = meusDados(), temLocal = !!String(local.perito).trim();
    if (!r || !r.dados) { if (temLocal) await enviarPessoais(); return; }
    est.pessoalEm = r.atualizadoEm; await salvarEst();
    if (JSON.stringify(r.dados) === JSON.stringify(local)) return;
    if (!temLocal || confirm(`Os seus dados no Drive da instituição (nome, cargo, matrícula, cabeçalho) estão diferentes dos deste aparelho.\n\nOK: usar os do Drive (${r.dados.perito || 'sem nome'}).\nCancelar: manter os deste aparelho e atualizar o Drive.`))
      await aplicarPessoais(r.dados);
    else await enviarPessoais();
  }
  // nas sincronizações: se o perito mudou os dados em outro aparelho, aplica aqui (no máximo a cada 30 minutos)
  async function receberPessoais() {
    if (Date.now() - pessoalVisto < 30 * 60000) return;
    pessoalVisto = Date.now();
    const r = await chamar('pessoalLer');
    if (r && r.dados && r.atualizadoEm > (est.pessoalEm || 0)) { est.pessoalEm = r.atualizadoEm; await salvarEst(); await aplicarPessoais(r.dados); }
  }
  /* ---------- catálogo da equipe (etapa 6) ---------- */
  const CAT_TEXTOS = ['diretoriaIntro', 'diretoriaGuarda', 'balanca', 'espectrometro', 'lacreSigla', 'lacreSiglaComp', 'natureza', 'destino', 'uf'];
  const CAT_LISTAS = ['delegacias', 'municipios', 'balancas', 'espectrometros', 'siglasLacre', 'delegados'];
  const CAT_ITENS = ['subs', 'exames']; // por id
  const meuCatalogo = () => {
    const d = { catalogoV: cfg.catalogoV || 1, cargoAut: JSON.parse(JSON.stringify(cfg.cargoAut || {})) };
    [...CAT_TEXTOS, ...CAT_LISTAS, ...CAT_ITENS].forEach(k => { if (k in cfg) d[k] = JSON.parse(JSON.stringify(cfg[k])); });
    return d;
  };
  const soma = (a, b) => { const v = [...(a || [])]; (b || []).forEach(x => { if (!v.includes(x)) v.push(x); }); return v; };
  function juntarCatalogo(d) {
    CAT_TEXTOS.forEach(k => { if (k in d) cfg[k] = d[k]; });
    CAT_LISTAS.forEach(k => { if (Array.isArray(d[k])) cfg[k] = soma(d[k], cfg[k]); });
    CAT_ITENS.forEach(k => {
      if (!Array.isArray(d[k])) return;
      const daqui = (cfg[k] || []).filter(x => !d[k].some(y => y.id === x.id)); // só o perito tem: continua
      cfg[k] = [...JSON.parse(JSON.stringify(d[k])), ...daqui];
    });
    if (d.cargoAut) cfg.cargoAut = Object.assign({}, d.cargoAut, cfg.cargoAut || {});
    if (typeof atualizarCatalogo === 'function') cfg = atualizarCatalogo(cfg, d.catalogoV || 1); // catálogo de versão mais antiga do app: acrescenta o que é novo
  }
  async function aplicarCatalogo(d) {
    await mudarCfg(() => juntarCatalogo(d));
    if (typeof atualizarPreviewAgora === 'function') atualizarPreviewAgora();
  }
  let catVisto = 0, catNovo = null; // catNovo: versão da equipe ainda não aplicada (fica disponível em Configurações)
  async function receberCatalogo(forcar) {
    if (!forcar && Date.now() - catVisto < 30 * 60000) return;
    catVisto = Date.now();
    const r = await chamar('catalogoLer', { versao: est.catVersao || 0 });
    if (!r || !r.versao || r.igual || !r.dados) return;
    est.catInfo = { versao: r.versao, atualizadoEm: r.atualizadoEm, por: r.por }; await salvarEst();
    if (r.versao <= (est.catVersao || 0)) return;
    if (r.por === est.email) { est.catVersao = r.versao; await salvarEst(); return; } // publicado deste mesmo perito/gestor
    catNovo = r;
    if (r.versao <= (est.catRecusada || 0)) return; // já recusada: não pergunta de novo (continua em Configurações)
    if (!forcar && (Date.now() - ultimaDigitacao < 15000 || document.hidden || document.getElementById('dlgCfg')?.open)) { catVisto = 0; return; }
    const aberta = document.getElementById('dlgCfg')?.open;
    if (await perguntarCatalogo() && aberta && typeof abrirCfg === 'function') abrirCfg(); // mostra o catálogo novo na tela aberta
    return;
  }
  async function perguntarCatalogo() {
    const r = catNovo; if (!r) return false;
    const quando = r.atualizadoEm ? new Date(r.atualizadoEm).toLocaleDateString('pt-BR') : '';
    const ok = confirm(`O gestor publicou o catálogo da equipe, versão ${r.versao}${quando ? ` (${quando})` : ''}: substâncias, protocolos de exame, textos fixos e listas.\n\nAplicar neste aparelho?\n\nOK: aplicar. Os seus dados (nome, cargo, matrícula), o cabeçalho, o rodapé e os modelos rápidos não mudam. Itens que só você cadastrou continuam e as listas são somadas.\nCancelar: manter o catálogo deste aparelho. Dá para aplicar depois em Configurações → Conta institucional.`);
    if (ok) { await aplicarCatalogo(r.dados); est.catVersao = r.versao; catNovo = null; setStatus(`Catálogo da equipe (versão ${r.versao}) aplicado.`); }
    else est.catRecusada = r.versao;
    await salvarEst(); atualizarCfg();
    return ok;
  }
  async function publicarCatalogo() {
    if (!est.gestor) throw new Error('só o gestor publica o catálogo da equipe');
    const r = await chamar('catalogoSalvar', { dados: meuCatalogo(), aparelho: aparelho() });
    est.catVersao = r.versao; est.catInfo = { versao: r.versao, atualizadoEm: Date.now(), por: est.email }; catNovo = null;
    await salvarEst(); return r.versao;
  }

  function configSalva() { if (est.ligado) { est.pessoalPend = true; salvarEst(); agendar(2000); } }

  /* ---------- envio ---------- */
  const faltaTxt = () => `Ainda falta(m) ${est.faltaReceber} laudo(s) para receber: toque em "${comChave() ? 'Receber do Drive' : 'Entrar no Google'}" para continuar de onde parou.`;
  function situacao() {
    if (!est.ligado) return '';
    const n = qtdEnviar();
    if (est.semAcesso) return `Drive da instituição: acesso não autorizado para ${est.email}. Peça acesso em Configurações → Conta institucional.${n ? ` ${n} laudo(s) aguardando envio.` : ''}`;
    if (est.precisaLogin && !comChave()) return `Drive da instituição: toque em "Entrar no Google" para enviar e receber os laudos.${n ? ` ${n} laudo(s) aguardando envio.` : ''}${est.faltaReceber ? ` ${faltaTxt()}` : ''}`;
    if (n) return `Drive da instituição: ${n} item(ns) aguardando envio${docsNaFila ? ` (${docsNaFila} arquivo(s) Word/PDF)` : ''}${navigator.onLine ? (ultimoErro ? ` (último erro: ${textoErro(ultimoErro)}; o app tenta de novo a cada 2 minutos)` : '') : ' (sem internet)'}.`;
    const exc = semLogin() ? Object.keys(est.exc).length : 0;
    return (est.ultimoEnvio ? `Laudos no aparelho e no Drive da instituição (último envio às ${hora(est.ultimoEnvio)}).` : 'Laudos no aparelho e no Drive da instituição.')
      + (est.faltaReceber ? ` ${faltaTxt()}` : '')
      + (exc ? ` ${exc} exclusão(ões) vai(vão) para o Drive quando você tocar em "Receber do Drive".` : '');
  }
  /* Laudos deste perito gravados quando o nome dele estava vazio nas Configurações (ou só no outro aparelho):
     recebem o nome e a matrícula de agora e vão de novo para o Drive, para o painel do gestor e as estatísticas
     mostrarem o nome e não o e-mail. Só preenche o que estiver vazio; uma vez por nome a cada abertura do app. */
  let carimbadoCom = null;
  async function carimbarAntigos() {
    const nome = (typeof cfg === 'object' && String(cfg.perito || '').trim()) || '';
    if (!nome || carimbadoCom === nome) return;
    for (const x of indice) {
      const c = await DB.get('caso:' + x.id);
      if (!c || String(c.perito || '').trim()) continue;
      c.perito = nome; c.matricula = String(cfg.matricula || '').trim();
      c.atualizadoEm = (c.atualizadoEm || Date.now()) + 1; // +1 ms: vai ao Drive como versão nova sem mudar a ordem da lista
      await DB.set('caso:' + c.id, c);
      if (typeof caso === 'object' && caso && caso.id === c.id) { caso.perito = c.perito; caso.matricula = c.matricula; caso.atualizadoEm = c.atualizadoEm; }
      const i = indice.findIndex(y => y.id === c.id); if (i >= 0 && typeof entradaIndice === 'function') indice[i] = entradaIndice(c);
      est.pend[c.id] = Date.now(); // desde quando aguarda envio
    }
    await DB.set('indice', indice); await salvarEst();
    carimbadoCom = nome;
  }
  /* Uma vez por abertura do app: confere com o Drive se algum laudo deste aparelho ficou fora da fila de envio
     (não está no Drive, ou o daqui é mais novo) e põe na fila; o envio segue automático. Laudo excluído em outro
     aparelho ou mais novo no Drive fica com o recebimento, como antes. */
  let conferido = false;
  async function conferirDrive() {
    const noDrive = {};
    for (const it of (await chamar('listar', { desde: 0 })).itens || []) noDrive[it.id] = it;
    let n = 0;
    for (const x of indice) {
      if (x.id in est.pend || x.id in est.exc || deOutro(x)) continue;
      const s = noDrive[x.id];
      if (s && (s.excluido || (x.atualizadoEm || 0) <= (s.atualizadoEm || 0))) continue;
      delete baseEst()[x.id]; // não se sabe qual versão do Drive este aparelho conhecia
      est.pend[x.id] = Date.now(); n++;
    }
    if (n) { await salvarEst(); setStatus(`Drive da instituição: ${n} laudo(s) deste aparelho ainda não estavam no Drive. Enviando…`); if (typeof renderLista === 'function') renderLista(); }
  }
  function agendar(ms) { clearTimeout(timer); if (est.ligado) timer = setTimeout(() => enviar(document.hidden), ms); } // app em segundo plano: só envia, não recebe
  async function enviar(soEnvio) {
    if (!est.ligado || enviando || !pronto()) return;
    if (loteAtivo && Date.now() - loteAtivo < 30 * 60000 && janelaAberta()) return; // a janela do Google está enviando o lote
    if (soEnvio && !qtdEnviar() && !est.pessoalPend) return;
    if (!navigator.onLine) { if (qtdEnviar()) setStatus(situacao()); return; }
    if (!soEnvio) { ultimaCompleta = ultimaProcura = Date.now(); outraTentativa = !IOS; }
    enviando = true; let n = 0, recebidos = 0, falhou = null, seguidas = 0, duasVersoes = false; const conflitos = [];
    try {
      if (!soEnvio) await carimbarAntigos();
      if (!soEnvio && !conferido && !semLogin()) { await conferirDrive(); conferido = true; }
      // Um laudo que falha (ex.: conexão caiu no envio das fotos) não segura os outros: segue e tenta de novo depois.
      for (const id of idsPend()) {
        const quando = est.pend[id];
        if (restEst()[id] === 2 && semLogin()) continue; // restaurado e excluído no Drive: espera o login
        try {
          let c = await DB.get('caso:' + id);
          if (deOutro(c)) { delete est.pend[id]; delete restEst()[id]; await salvarEst(); continue; }
          const cf = confEst()[id];
          if (c && cf && cf.escolha === 'outra') {
            if (semLogin()) continue; // receber pede o login
            if (await usarOutra(c, cf)) { n++; recebidos++; await salvarEst(); continue; }
          }
          if (c && cf && cf.escolha === 'esta') c = await regravar(id, cf.atualizadoEm) || c;
          if (c) {
            const { copia, fotos, faltam } = await semFotos(c);
            if (faltam) faltaEst()[id] = 1;
            await enviarFotos(fotos);
            const mandar = () => chamarR('salvar', { id, caso: Object.assign(copia, { atualizadoEm: c.atualizadoEm }), atualizadoEm: c.atualizadoEm || 0, resumo: entradaIndice(c), bases: basesDe(id), aparelho: aparelho() });
            tentativa(id, c.atualizadoEm); await salvarEst();
            let rs = await mandar();
            if (rs && rs.vencedor === 'conflito') { confEst()[id] = { atualizadoEm: rs.atualizadoEm, aparelho: rs.aparelho, meu: c.atualizadoEm }; duasVersoes = true; await salvarEst(); continue; }
            if (rs && rs.vencedor === 'servidor' && restEst()[id]) {
              if (semLogin()) { est.rest[id] = 2; await salvarEst(); continue; }
              const s = await chamarR('ler', { id });
              if (s && s.excluido) { const n2 = await regravar(id, s.atualizadoEm); if (n2) { c = n2; rs = await mandar(); } }
              else est.cursor = 0; // há versão mais nova no Drive: recebe já nesta rodada, mesmo que seja antiga
            }
            delete restEst()[id];
            if (rs && rs.vencedor !== 'servidor') sincronizado(id, c.atualizadoEm);
            if (rs && rs.vencedor === 'servidor') conflitos.push(typeof rotuloLaudo === 'function' ? rotuloLaudo(c) : (c.protocolo || c.numero || id)); // outro aparelho gravou uma versão mais nova
          }
        } catch (e) {
          if (ehErroLogin(e)) throw e;
          falhou = falhou || e;
          if (ehErroRede(e) && ++seguidas >= 3) break; // conexão caiu em 3 laudos seguidos: para (tenta de novo daqui a 2 minutos)
          continue;
        }
        seguidas = 0;
        if (est.pend[id] === quando) delete est.pend[id]; // alterado de novo durante o envio: fica para a próxima
        n++; await salvarEst();
      }
      if (!semLogin()) for (const id of Object.keys(est.exc)) {
        await chamar('excluir', { id, atualizadoEm: est.exc[id], aparelho: aparelho() });
        delete est.exc[id]; n++; await salvarEst();
      }
      try { n += await enviarDocumentos(); } catch (e) { if (ehErroLogin(e)) throw e; n += e.enviados || 0; falhou = falhou || e; }
      if (falhou) { perguntarVersoes(); throw falhou; }
      if (semLogin()) est.precisaLogin = true; // enviado com a chave; receber só com o login (botão "Receber do Drive")
      else {
        if (est.pessoalPend) { await enviarPessoais(); est.pessoalPend = false; await salvarEst(); }
        if (!soEnvio) recebidos = await receber(); // os laudos primeiro: é o que o perito está esperando ver
        if (!soEnvio) await receberPessoais();
        if (!soEnvio) await receberCatalogo();
        if (!soEnvio) await buscarFotosFaltando();
        await enviarLeituras().catch(() => {}); // não deu: fica guardado para o próximo envio
        if (!soEnvio) await conferirGestor().catch(() => {}); // não deu: pergunta de novo no próximo envio
        if (!soEnvio && est.gestor) await contarPedidos();
        est.precisaLogin = false;
      }
      est.semAcesso = false; ultimoErro = '';
      if (n || recebidos) { est.ultimoEnvio = Date.now(); await salvarEst(); }
      if (n && !recebidos && typeof renderLista === 'function') renderLista(); // atualiza "☁ Na nuvem" na lista
      if (conflitos.length) avisarConflito(conflitos);
      if (duasVersoes && typeof renderLista === 'function') renderLista(); // selo "Duas versões" na lista
      perguntarVersoes();
      if (n || recebidos) setStatus(situacao() + (recebidos ? ` ${recebidos} laudo(s) atualizado(s) de outro aparelho.` : ''));
    } catch (e) {
      if (e.message === TROCOU) return; // o perito abriu a janela do Google: o envio continua por ela
      ultimoErro = e.message;
      if (n) est.ultimoEnvio = Date.now(); // parte foi enviada antes do erro
      if (/Acesso não autorizado/.test(e.message)) { est.semAcesso = true; await deixarDeSerGestor(); } // o gestor ainda não liberou (ou retirou) o acesso desta conta
      else if (e.message === JANELA_FECHADA || /não deixou conectar|bloqueou|login|conta|Entre com/.test(e.message)) est.precisaLogin = true; // o botão do topo volta na hora
      await salvarEst();
      if (typeof renderLista === 'function') renderLista();
      setStatus(situacao());
      agendar(e.message === JANELA_FECHADA && semLogin() && qtdEnviar() ? 1000 : 120000); // tenta de novo em 2 minutos (com a chave do aparelho, segue já)
    } finally {
      await pulsar().catch(() => {});
      enviando = false;
      if (con && con.modo === 'janela' && !qtdPend() && !docsNaFila && !molduraFalhou) fechar(); // a janela de login só fica aberta enquanto precisa
      atualizarCfg(); atualizarBotao();
      if (typeof renderLembreteBackup === 'function') renderLembreteBackup(); // laudo há mais de 1 hora sem ir para o Drive
      if (qtdEnviar() && !ultimoErro) agendar(document.hidden ? 0 : 3000);
    }
  }
  /* Entre uma sincronização completa e outra, com o app em uso: um só pedido ao Drive, para o laudo alterado em outro
     aparelho aparecer logo aqui. Só com a conexão já aberta; erro aqui fica para a sincronização completa. */
  async function procurar() {
    if (!est.ligado || enviando || document.hidden || !pronto() || !navigator.onLine || IOS || !temCon() || ultimoErro || est.precisaLogin || est.semAcesso) return;
    ultimaProcura = Date.now(); enviando = true;
    try {
      const n = await receber(60000);
      if (n) { est.ultimoEnvio = Date.now(); await salvarEst(); setStatus(`${situacao()} ${n} laudo(s) atualizado(s) de outro aparelho.`); }
    } catch (e) {}
    finally { enviando = false; if (qtdEnviar()) agendar(document.hidden ? 0 : 1000); } // alteração feita aqui durante a procura
  }

  // o mesmo laudo foi alterado em dois aparelhos: vale o mais novo; a versão deste aparelho fica guardada no Drive (versoes)
  function avisarConflito(lista) {
    setTimeout(() => alert(`Atenção: ${lista.length === 1 ? 'este laudo foi alterado' : 'estes laudos foram alterados'} em outro aparelho depois da alteração feita aqui:\n\n• ${lista.join('\n• ')}\n\nFicou valendo a versão mais nova (a do outro aparelho), que já está neste aparelho. A versão que estava aqui não se perdeu: foi guardada no Drive da instituição (Laudos › versoes › seu e-mail). Confira o laudo.`), 300);
  }

  /* ---------- mesmo laudo alterado em dois aparelhos: o perito escolhe qual versão vale ----------
     est.base: última versão de cada laudo que este aparelho enviou ao Drive ou recebeu dele; est.tent: versões que ele tentou
     enviar (a resposta pode ter se perdido). Vão junto com o laudo (bases): se a versão do Drive não for nenhuma delas, outro
     aparelho a gravou, e o servidor responde "conflito" sem trocar nada.
     est.conf[id] = {atualizadoEm, aparelho: da versão do Drive; meu: data da versão enviada; escolha: 'esta' | 'outra'}.
     A versão não escolhida fica guardada no Drive (versoes). */
  const confEst = () => est.conf || (est.conf = {});
  const baseEst = () => est.base || (est.base = {});
  const tentEst = () => est.tent || (est.tent = {});
  function basesDe(id) {
    const cf = confEst()[id];
    if (cf && cf.escolha === 'esta') return [cf.atualizadoEm, ...(tentEst()[id] || [])];
    if (restEst()[id] || !baseEst()[id]) return undefined; // restaurado de backup, ou versão conhecida ignorada: vale a data
    return [baseEst()[id], ...(tentEst()[id] || [])];
  }
  function tentativa(id, t) { const l = tentEst()[id] || (tentEst()[id] = []); if (!l.includes(t)) l.push(t); if (l.length > 10) l.shift(); }
  function sincronizado(id, t) { baseEst()[id] = t; delete tentEst()[id]; delete confEst()[id]; }
  function esquecer(id) { delete baseEst()[id]; delete tentEst()[id]; delete confEst()[id]; }
  // troca o laudo deste aparelho pelo do Drive; false: o do Drive não existe mais (segue o envio normal do daqui)
  async function usarOutra(c, cf) {
    const id = c.id;
    if (c.atualizadoEm !== cf.meu) { // alterado depois do aviso: guarda também esta versão no Drive antes de trocar
      const { copia, fotos } = await semFotos(c); await enviarFotos(fotos);
      const rs = await chamarR('salvar', { id, caso: Object.assign(copia, { atualizadoEm: c.atualizadoEm }), atualizadoEm: c.atualizadoEm || 0, resumo: entradaIndice(c), bases: basesDe(id), aparelho: aparelho() });
      if (!rs || rs.vencedor !== 'conflito') { if (rs && rs.vencedor === 'servidor') throw new Error('não foi possível guardar a versão deste aparelho'); return false; }
      cf.meu = c.atualizadoEm; await salvarEst();
    }
    const l = await chamar('ler', { id });
    if (!l || !l.existe || l.excluido || !l.caso) { esquecer(id); return false; }
    const f = await comFotos(l.caso, c);
    await DB.set('caso:' + id, l.caso);
    if (f.faltam.length) faltaEst()[id] = 1;
    const i = indice.findIndex(x => x.id === id), e = entradaIndice(l.caso); if (i >= 0) indice[i] = e; else indice.unshift(e);
    await DB.set('indice', indice);
    sincronizado(id, l.caso.atualizadoEm); delete est.pend[id];
    if (typeof caso === 'object' && caso && caso.id === id) { caso = l.caso; renderForm(); atualizarPreviewAgora(); }
    if (typeof renderLista === 'function') renderLista();
    return true;
  }
  const perguntados = new Set(); // a pergunta aparece sozinha uma vez por laudo a cada abertura do app; depois, pelo aviso na lista
  function perguntarVersoes() {
    if (document.querySelector('dialog[open]')) return;
    const id = Object.keys(confEst()).find(k => !confEst()[k].escolha && est.pend[k] !== undefined && !perguntados.has(k + confEst()[k].atualizadoEm));
    if (id) perguntarVersao(id);
  }
  function perguntarVersao(id) {
    const cf = confEst()[id], x = indice.find(y => y.id === id); if (!cf || !x) return;
    perguntados.add(id + cf.atualizadoEm);
    const quando = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(', ', ' às ');
    let d = document.getElementById('dlgVersoes');
    if (!d) { d = document.createElement('dialog'); d.id = 'dlgVersoes'; document.body.appendChild(d); }
    const outro = cf.aparelho ? esc(cf.aparelho.replace(/ \(chave\)$/, '')) : 'outro aparelho';
    d.innerHTML = `<div class="dlg-h"><h3>Laudo alterado em dois aparelhos</h3></div>
      <div class="dlg-b"><p style="margin:0 0 10px"><b>${esc(rotuloLaudo(x))}</b></p>
      <p style="margin:0 0 6px">Neste aparelho: ${quando(x.atualizadoEm)}</p><p style="margin:0 0 10px">No outro (${outro}): ${quando(cf.atualizadoEm)}</p>
      <p style="margin:0 0 12px">Qual versão deve valer? A outra não se perde: fica guardada no Drive da instituição.</p>
      <div style="display:grid;gap:8px"><button class="pri" data-v="esta">Usar a deste aparelho</button><button data-v="outra">Usar a do outro aparelho</button><button class="ghost" data-v="">Decidir depois</button></div></div>`;
    d.onclick = async e => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      d.close(); if (!b.dataset.v || !confEst()[id]) { setTimeout(perguntarVersoes, 300); return; }
      const login = b.dataset.v === 'outra' && semLogin();
      if (typeof caso === 'object' && caso && caso.id === id && typeof gravarPendente === 'function') gravarPendente();
      confEst()[id].escolha = b.dataset.v; est.pend[id] = est.pend[id] || Date.now(); const s = salvarEst();
      if (login) { entrarPelaJanela(); return; } // iPhone: receber pede o login (a janela precisa abrir direto do toque)
      await s; renderLista(); agendar(300); setTimeout(perguntarVersoes, 400);
    };
    d.showModal();
  }
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('[data-versoes]'); if (a) { e.stopPropagation(); e.preventDefault(); perguntarVersao(a.dataset.versoes); } }, true);

  /* Situação deste aparelho para o painel do gestor: a cada 30 min, ou logo que mudar o que aguarda envio ou o erro */
  let ultimoPulso = { t: 0, chave: '' };
  async function pulsar() {
    if (!est.ligado || (est.precisaLogin && !comChave()) || est.semAcesso || !navigator.onLine) return;
    if (!est.aparelhoId) { est.aparelhoId = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); await salvarEst(); }
    const docs = ((await DB.get('nuvemDocs').catch(() => null)) || []).length;
    const d = { aparelhoId: est.aparelhoId, aparelho: aparelho(), pendentes: qtdPend(), docsPendentes: docs, ultimoEnvio: est.ultimoEnvio || 0, erro: ultimoErro };
    const chave = [d.pendentes, d.docsPendentes, d.erro].join('|');
    if (chave === ultimoPulso.chave && Date.now() - ultimoPulso.t < 30 * 60000) return;
    ultimoPulso = { t: Date.now(), chave }; // mesmo se falhar: tenta de novo só daqui a 30 min ou quando mudar
    await chamar('pulso', d);
  }

  /* Gestor: quantos pedidos de acesso ao app aguardam (no máximo a cada 30 min) */
  let pedidosVistoEm = 0;
  async function contarPedidos(forcar) {
    if (!forcar && Date.now() - pedidosVistoEm < 30 * 60000) return;
    pedidosVistoEm = Date.now();
    let r; try { r = await chamar('acessosListar'); } catch (e) { return; } // servidor de versão anterior
    const n = (r.lista || []).filter(x => x.situacao === 'pedido').length, antes = est.pedidosAcesso || 0;
    est.pedidosAcesso = n; await salvarEst();
    if (n > antes) setTimeout(() => setStatus(`${n} pedido(s) de acesso ao app aguardando: Configurações → Conta institucional → Laudos da equipe → Acessos e aparelhos.`), 2500);
    return r;
  }

  /* A listagem pede o que mudou desde a última vez com 15 min de folga: o servidor marca a hora antes de terminar de gravar
     (fotos e cópias no Drive levam segundos), então um laudo gravado durante a listagem anterior podia ficar de fora para sempre.
     O que vier repetido é ignorado (mesma versão já guardada aqui). A procura rápida usa 1 minuto: a completa, a cada
     2 minutos, continua com os 15. */
  const desdeCom = (c, folga) => Math.max(0, (Number(c) || 0) - (folga || 15 * 60000));

  /* Traz o que mudou no Drive desde a última vez (laudos do próprio perito, salvos em outro aparelho). */
  async function receber(folga) {
    const r = await chamar('listar', { desde: desdeCom(est.cursor, folga) });
    let n = 0, mudouLista = false, mudouAberto = false, adiar = false, erro = null;
    // A lista é gravada a cada laudo recebido: no iPhone a janela do Google (ou o app) pode ser fechada no meio, e o que já chegou fica salvo.
    const naLista = async c => { const e = entradaIndice(c), i = indice.findIndex(x => x.id === c.id); if (i >= 0) indice[i] = e; else indice.unshift(e); await DB.set('indice', indice); mudouLista = true; };
    const itens = r.itens || [], baixar = [];
    try {
      for (const it of itens) {
        if (est.pend[it.id] || est.exc[it.id]) continue; // há mudança daqui ainda não enviada: ela é que vai ao servidor primeiro
        const local = await DB.get('caso:' + it.id);
        const tLocal = local ? (local.atualizadoEm || 0) : -1;
        const aberto = typeof caso !== 'undefined' && caso && caso.id === it.id;
        if (aberto && Date.now() - ultimaDigitacao < 15000) { adiar = true; continue; } // perito digitando: este laudo fica para a próxima rodada
        if (aberto && (caso.atualizadoEm || 0) > it.atualizadoEm) continue;
        if (it.excluido) {
          if (!local || tLocal > it.atualizadoEm) continue;
          if (restEst()[it.id]) { est.pend[it.id] = Date.now(); adiar = true; continue; } // restaurado de backup: volta ao Drive no próximo envio
          await DB.del('caso:' + it.id); esquecer(it.id);
          indice = indice.filter(x => x.id !== it.id); await DB.set('indice', indice); mudouLista = true; n++;
          if (aberto) mudouAberto = 'excluido';
          continue;
        }
        if (tLocal === it.atualizadoEm) sincronizado(it.id, tLocal);
        if (tLocal >= it.atualizadoEm) { if (!indice.some(x => x.id === it.id)) { await naLista(local); n++; } continue; } // já está no aparelho, mas tinha ficado fora da lista
        baixar.push(it);
      }
      // o que falta fica anotado: se a janela for fechada no meio, o app avisa quantos faltam e continua do ponto em que parou
      est.faltaReceber = baixar.length; await salvarEst();
      for (const it of baixar) {
        if (baixar.length > 1) setStatus(`Recebendo do Drive: laudo ${baixar.length - est.faltaReceber + 1} de ${baixar.length}. Deixe a janela do Google aberta.`);
        const l = await chamar('ler', { id: it.id });
        if (l && l.existe && !l.excluido && l.caso) {
          const local = await DB.get('caso:' + it.id);
          const f = await comFotos(l.caso, local);
          await enviarFotos(f.usadas); // o Drive pode ter perdido uma foto que este aparelho ainda tem
          const aberto = typeof caso !== 'undefined' && caso && caso.id === it.id;
          if (est.pend[it.id] || est.exc[it.id] || (aberto && Date.now() - ultimaDigitacao < 15000)) adiar = true; // mexeram neste laudo enquanto ele baixava
          else {
            const pedir = f.faltam.length && pedEst()[it.id] !== f.faltam.join();
            if (f.faltam.length) faltaEst()[it.id] = 1;
            if (pedir) { pedEst()[it.id] = f.faltam.join(); l.caso.atualizadoEm = it.atualizadoEm + 1; }
            await DB.set('caso:' + it.id, l.caso); await naLista(l.caso); n++; sincronizado(it.id, it.atualizadoEm);
            if (pedir) est.pend[it.id] = Date.now();
            if (aberto) mudouAberto = l.caso;
            renderLista();
          }
        }
        est.faltaReceber--; await salvarEst();
      }
    } catch (e) { erro = e; }
    if (!erro) { if (!adiar) { est.cursor = r.agora || est.cursor; await salvarEst(); } else agendar(20000); }
    if (mudouAberto === 'excluido') {
      if (indice.length) await abrirCaso(ordemLaudos()[0].id); else { caso = novoCaso(); caso._vazio = true; renderForm(); atualizarPreviewAgora(); }
    } else if (mudouAberto) { caso = mudouAberto; renderForm(); atualizarPreviewAgora(); }
    if (mudouLista) renderLista();
    if (erro) throw erro;
    return n;
  }

  /* ---------- ganchos chamados pelo app ---------- */
  // situação do laudo na lista: '' (conta desligada), 'pend' (aguardando envio), 'versoes' (falta escolher a versão) ou 'ok' (já no Drive)
  function statusLaudo(id) { if (!est.ligado || (est.pend[id] === undefined && deOutro(indice.find(x => x.id === id)))) return ''; const cf = confEst()[id]; if (cf && est.pend[id] !== undefined && (!cf.escolha || (cf.escolha === 'outra' && semLogin()))) return 'versoes'; return est.pend[id] !== undefined ? 'pend' : 'ok'; }
  const deOutro = x => !!x && typeof deOutroPerito === 'function' && deOutroPerito(x); // laudo de outro perito (backup): não vai para a pasta deste
  const pendDesde = id => est.pend[id] || 0; // quando o laudo passou a aguardar envio
  /* Laudo restaurado de um backup. Se ele tinha sido excluído, a exclusão no Drive é mais nova que o laudo do backup e
     venceria: ao enviar (ou receber), o app confere e, se for esse o caso, regrava o laudo com a data de agora, para ele
     voltar ao Drive e aos outros aparelhos. Se no Drive houver uma versão mais nova, não excluída, ela continua valendo.
     est.rest: 1 = conferir; 2 = excluído no Drive, esperando o login (a chave do iPhone só envia). */
  const restEst = () => est.rest || (est.rest = {});
  function restaurado(c) {
    if (!c || !c.id || deOutro(c)) return;
    restEst()[c.id] = 1; salvarEst(); salvo(c); // guardado também com a conta desligada: vale quando ela for ligada
  }
  // regrava o laudo com a data de agora, para a versão deste aparelho valer no Drive
  async function regravar(id, noDriveEm) {
    const c = await DB.get('caso:' + id); if (!c) return null;
    c.atualizadoEm = Math.max(Date.now(), (noDriveEm || 0) + 1);
    await DB.set('caso:' + id, c);
    if (typeof caso === 'object' && caso && caso.id === id) caso.atualizadoEm = c.atualizadoEm;
    const i = indice.findIndex(x => x.id === id), e = entradaIndice(c); if (i >= 0) indice[i] = e; else indice.unshift(e);
    await DB.set('indice', indice);
    return c;
  }
  function salvo(c) { // laudo gravado neste aparelho
    if (!est.ligado || !c || !c.id || deOutro(c)) return;
    est.pend[c.id] = Date.now(); delete est.exc[c.id]; // desde quando aguarda envio (lembrete de backup)
    salvarEst(); agendar(document.hidden ? 0 : 3000);
  }
  function excluidos(ids) {
    ids.forEach(id => { delete restEst()[id]; });
    if (!est.ligado) { salvarEst(); return; }
    const agora = Date.now();
    ids.forEach(id => { delete est.pend[id]; esquecer(id); est.exc[id] = agora; });
    salvarEst(); agendar(3000);
  }

  /* ---------- ligar / desligar (Configurações) ---------- */
  async function ligar(modo) {
    const quem = await (async () => { await conectar(modo); return chamar('quem'); })();
    if (quem.autorizado === false) return { semAcesso: quem }; // conta do domínio ainda não liberada pelo gestor: nada é ligado
    // Laudos que já estão no Drive (mesma versão ou mais nova, enviados antes de desligar ou de outro aparelho) não são enviados de novo:
    // só fica "aguardando envio" o que falta no Drive ou foi alterado aqui depois do último envio.
    const noDrive = {};
    for (const it of (await chamar('listar', { desde: 0 })).itens || []) noDrive[it.id] = it;
    const faltam = indice.filter(x => { if (deOutro(x)) return false; const s = noDrive[x.id]; return !s || s.excluido || (x.atualizadoEm || 0) > (s.atualizadoEm || 0); });
    const n = faltam.length, ja = indice.length - n;
    // sem perguntar (decisão de 19/12): o que falta no Drive é enviado automaticamente
    est = Object.assign(est, { ligado: true, email: quem.email, gestor: !!quem.gestor, precisaLogin: false, semAcesso: false, cursor: 0 });
    est.base = {}; est.tent = {}; est.conf = {};
    indice.forEach(x => { const s = noDrive[x.id]; if (s && !s.excluido && s.atualizadoEm === x.atualizadoEm) baseEst()[x.id] = x.atualizadoEm; });
    semAcessoInfo = null;
    if (modo === 'janela' && con) { // iPhone: já deixa o aparelho autorizado a enviar sem novo login
      const reg = await dadosRegistro(con.versao);
      if (reg) { try { await chamar('chaveRegistrar', reg); est.chaveOk = true; } catch (e) {} } // não deu: tenta no próximo "Entrar no Google"
    }
    faltam.forEach(x => { if (!(x.id in est.pend)) est.pend[x.id] = Date.now(); }); // desde quando aguarda envio (lembrete de backup)
    await salvarEst();
    if (typeof renderLista === 'function') renderLista(); // selos "☁" e lembrete de backup já com o que está no Drive
    setStatus(`Conta institucional ligada (${quem.email}). ` + (n ? `Enviando ${n === 1 ? 'o laudo' : `os ${n} laudos`} que ainda não ${n === 1 ? 'está' : 'estão'} no Drive${ja ? ` (${ja} já ${ja === 1 ? 'estava' : 'estavam'} lá)` : ''}…` : ja ? `${ja === 1 ? 'O laudo deste aparelho já estava' : `Os ${ja} laudos deste aparelho já estavam`} no Drive: nada a enviar.` : ''));
    try { await pessoaisAoLigar(); pessoalVisto = Date.now(); } catch (e) {}
    try { await receberCatalogo(true); } catch (e) {}
    enviar();
    return quem;
  }
  async function desligar() {
    if (!confirm('Desligar a conta institucional neste aparelho?\n\nOs laudos continuam no aparelho e as cópias já enviadas continuam no Drive. Os próximos laudos salvos não serão mais enviados.')) return false;
    clearTimeout(timer); await enviarLeituras().catch(() => {}); await encerrarChave(); fechar();
    await apagarEquipe().catch(() => {}); // cópias da equipe saem do aparelho
    est = Object.assign(JSON.parse(JSON.stringify(EST0)), { aparelhoId: est.aparelhoId, rest: restEst() }); atualizarBotao(); // mesmo aparelho continua com o mesmo código no painel
    await salvarEst(); setStatus('Dados salvos apenas neste aparelho.');
    return true;
  }


  /* ---------- painel do gestor (etapa 8): laudos da equipe, só leitura ---------- */
  const EQ0 = { cursor: 0, itens: {}, abertos: {} }; // itens['dono|id'] = {dono, id, atualizadoEm, excluido, r}, r = versão do resumo (sem r: laudo completo, de servidor anterior aos resumos); abertos['dono|id'] = quando o gestor abriu o laudo neste aparelho
  let eq = null;
  async function eqCarregar() { if (!eq) eq = Object.assign(JSON.parse(JSON.stringify(EQ0)), (await DB.get('equipeIdx').catch(() => null)) || {}); return eq; }
  async function apagarEquipe() { // cópias dos laudos dos outros peritos guardadas para o painel; os laudos deste aparelho não mudam
    if (!eq && !(await DB.get('equipeIdx').catch(() => null))) return;
    await eqCarregar(); const itens = Object.keys(eq.itens); eq = null; eqCasos = [];
    for (const k of itens) { await DB.del('equipeVer:' + k); await DB.del('equipe:' + k); } // se falhar no meio, o índice fica e a limpeza é refeita na próxima vez
    await DB.del('equipeIdx');
  }
  /* A conta continua sendo de gestor? Pergunta ao servidor na primeira conexão e depois a cada 30 min. */
  let gestorVistoEm = 0;
  async function conferirGestor(forcar) {
    if (!forcar && Date.now() - gestorVistoEm < 30 * 60000) return;
    const q = await chamar('quem');
    if (!q || typeof q.gestor !== 'boolean' || String(q.email || '').toLowerCase() !== est.email.toLowerCase()) return; // sem resposta clara, nada muda
    gestorVistoEm = Date.now();
    if (!q.gestor) return deixarDeSerGestor();
    if (!est.gestor) { est.gestor = true; await salvarEst(); atualizarCfg(); }
  }
  async function deixarDeSerGestor() {
    const era = est.gestor;
    if (era) { est.gestor = false; est.pedidosAcesso = 0; await salvarEst(); }
    eqVendo = null;
    if (dlgEq) { if (dlgEq.open) dlgEq.close(); dlgEq.querySelector('#eqBody').innerHTML = ''; avisoCarga(''); }
    eqAparelhos = eqAcessos = eqChaves = null;
    await apagarEquipe().catch(() => {});
    if (era) { atualizarCfg(); setTimeout(() => setStatus('Esta conta não é mais de gestor: as cópias dos laudos da equipe foram apagadas deste aparelho. Os seus laudos continuam aqui.'), 2500); }
  }
  const POR_VEZ = 100; // resumos por pedido
  // traz do Drive o que mudou desde a última vez (um resumo por laudo); chegou(k, laudo) avisa a cada um (sem laudo: foi excluído)
  async function atualizarEquipe(progresso, chegou) {
    if (est.ligado && est.gestor) await conferirGestor(true);
    if (!est.ligado || !est.gestor) throw new Error('só o gestor vê os laudos da equipe');
    await eqCarregar();
    if (eq.v !== 2) { eq.cursor = 0; eq.v = 2; } // uma vez: lista tudo de novo para trazer laudos que a listagem por partes deixou passar
    let r = await chamar('listar', { desde: desdeCom(eq.cursor), todos: true });
    const V = r.resumoV || 0, semResumo = a => !!V && !a.excluido && a.r !== V; // V = 0: servidor anterior aos resumos (baixa cada laudo, como antes)
    if (Object.values(eq.itens).some(semResumo)) r = await chamar('listar', { desde: 0, todos: true }); // cópia completa antiga ou resumo de outra versão: troca pelo resumo atual
    const mudou = (r.itens || []).filter(it => { const k = it.dono + '|' + it.id, a = eq.itens[k]; return !a || a.atualizadoEm !== it.atualizadoEm || !!a.excluido !== !!it.excluido || semResumo(a); });
    let n = 0;
    for (const it of V ? mudou.filter(it => it.excluido) : mudou) {
      const k = it.dono + '|' + it.id;
      if (progresso && !V) progresso(`Baixando laudos da equipe: ${++n} de ${mudou.length}…`);
      if (it.excluido) { await DB.del('equipeVer:' + k); await DB.del('equipe:' + k); eq.itens[k] = { dono: it.dono, id: it.id, atualizadoEm: it.atualizadoEm, excluido: true }; chegou(k); continue; }
      const l = await chamar('ler', { id: it.id, dono: it.dono, aparelho: aparelho() });
      if (!est.gestor || !eq) throw new Error('só o gestor vê os laudos da equipe'); // deixou de ser gestor durante a busca
      if (!l || !l.existe || l.excluido || !l.caso) continue;
      l.caso._dono = it.dono;
      await DB.set('equipe:' + k, l.caso);
      eq.itens[k] = { dono: it.dono, id: it.id, atualizadoEm: it.atualizadoEm };
      await DB.set('equipeIdx', eq); // guarda a cada laudo: se cair a conexão, continua de onde parou
      chegou(k, l.caso);
    }
    if (V) await receberResumos(mudou.filter(it => !it.excluido), V, progresso, chegou);
    eq.cursor = r.agora || eq.cursor; await DB.set('equipeIdx', eq);
    return mudou.length;
  }
  async function receberResumos(itens, V, progresso, chegou) {
    const total = itens.length, falhas = []; let falta = itens, parado = 0;
    while (falta.length) {
      if (progresso) progresso(`Baixando os dados dos laudos da equipe: ${total - falta.length} de ${total}…`);
      const r = await chamar('resumos', { itens: falta.slice(0, POR_VEZ).map(it => ({ dono: it.dono, id: it.id })), aparelho: aparelho() });
      if (!est.gestor || !eq) throw new Error('só o gestor vê os laudos da equipe'); // deixou de ser gestor durante a busca
      const veio = {}, gravar = {}, novos = [], mudados = [];
      for (const x of r.itens || []) {
        veio[x.k] = true;
        if (x.erro) falhas.push(x.k);
        if (!x.caso) continue; // excluído neste meio-tempo: sai na próxima busca
        const it = itens.find(i => i.dono + '|' + i.id === x.k), a = eq.itens[x.k]; if (!it) continue;
        x.caso._dono = it.dono;
        if (!a || a.atualizadoEm !== x.atualizadoEm) mudados.push(x.k);
        eq.itens[x.k] = { dono: it.dono, id: it.id, atualizadoEm: x.atualizadoEm, r: V };
        gravar['equipe:' + x.k] = x.caso; novos.push(x);
      }
      for (const k of mudados) await DB.del('equipeVer:' + k); // o laudo completo guardado ficou velho
      await DB.setVarios(Object.assign(gravar, { equipeIdx: eq })); // guarda a cada pedido: se cair a conexão, continua de onde parou
      novos.forEach(x => chegou(x.k, x.caso));
      const resta = falta.filter(it => !veio[it.dono + '|' + it.id]);
      parado = resta.length === falta.length ? parado + 1 : 0;
      if (parado > 2) throw new Error('o servidor não devolveu os laudos');
      falta = resta;
    }
    if (falhas.length) throw Object.assign(new Error(`${falhas.length} laudo(s) não puderam ser lidos no Drive e podem estar faltando ou desatualizados`), { parcial: true }); // o cursor não avança: tenta de novo na próxima busca
  }
  // Laudo completo para "Ver": o já guardado neste aparelho ou, se não houver, o do Drive
  async function laudoCompleto(k) {
    const a = eq && eq.itens[k];
    if (!a || !a.r) return DB.get('equipe:' + k); // cópia completa, de servidor anterior aos resumos
    const g = await DB.get('equipeVer:' + k); if (g) return g;
    const l = await chamar('ler', { id: a.id, dono: a.dono, aparelho: aparelho() });
    if (!est.gestor || !eq) throw new Error('só o gestor vê os laudos da equipe');
    if (!l || !l.existe || l.excluido || !l.caso) throw new Error('este laudo foi excluído pelo perito');
    l.caso._dono = a.dono;
    await DB.set('equipeVer:' + k, l.caso).catch(() => {});
    return l.caso;
  }
  async function casosEquipe() {
    await eqCarregar();
    const out = [];
    for (const k of Object.keys(eq.itens)) { if (eq.itens[k].excluido) continue; const c = await DB.get('equipe:' + k); if (c) out.push(c); }
    return out;
  }
  const nomePerito = c => String(c.perito || '').trim() || String(c._dono || '').split('@')[0];
  let dlgEq = null, eqCasos = [], eqAparelhos = null, eqAcessos = null, eqChaves = null;
  // avisos sobre cada aparelho: envios presos, erro no envio, muitos dias sem contato
  function avisosAparelho(a, agora) {
    const dias = t => Math.floor((agora - t) / 86400000), falta = a.pendentes + a.docsPendentes, out = [];
    if (falta && a.erro) out.push(`erro no envio: ${a.erro}`);
    if (falta && agora - a.ultimoContato > 86400000) out.push(`${falta} item(ns) sem enviar; sem contato há ${dias(a.ultimoContato)} dia(s)`);
    else if (falta && a.ultimoEnvio && agora - a.ultimoEnvio > 86400000) out.push(`${falta} item(ns) presos: último envio há ${dias(a.ultimoEnvio)} dia(s)`);
    if (!falta && agora - a.ultimoContato > 7 * 86400000) out.push(`sem contato há ${dias(a.ultimoContato)} dias`);
    return out;
  }
  // aparelhos com os avisos de cada um (sem as conexões antigas), os que precisam de atenção primeiro
  function situacaoAparelhos() {
    if (!eqAparelhos) return [];
    const agora = eqAparelhos.agora || Date.now(), lista = eqAparelhos.aparelhos || [];
    // linha antiga do mesmo aparelho: o perito desligou e ligou a conta (antes isso criava um código novo de aparelho) e o
    // aparelho do mesmo tipo já enviou com sucesso depois do último contato da linha antiga; os números dela não valem mais: não aparece
    const substituido = a => lista.some(b => b !== a && b.conta === a.conta && b.aparelho === a.aparelho && b.ultimoContato > a.ultimoContato && (b.ultimoEnvio || 0) > a.ultimoContato);
    return lista.filter(a => !substituido(a)).map(a => ({ a, av: avisosAparelho(a, agora) }))
      .sort((x, y) => y.av.length - x.av.length || y.a.ultimoContato - x.a.ultimoContato);
  }
  function htmlAparelhos(nomes) {
    if (!eqAparelhos) return '';
    const linhas = situacaoAparelhos();
    if (!linhas.length) return '<p class="hint" style="margin:6px 0">Aparelhos: nenhum aparelho informou a situação ainda.</p>';
    const nAv = linhas.filter(x => x.av.length).length;
    const quando = t => t ? new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–';
    return `<details data-s="ap" ${nAv ? 'open' : ''} style="margin:4px 0 8px"><summary style="cursor:pointer;font-weight:600;${nAv ? 'color:var(--warn)' : ''}">${nAv ? `⚠ ${nAv} aparelho(s) precisam de atenção` : '✓ Aparelhos em dia'} (${linhas.length} aparelho(s))</summary>
      <div style="overflow:auto"><table class="est-t" style="width:100%;margin-top:6px"><thead><tr><th>Perito</th><th>Aparelho</th><th>Último contato</th><th>Aguardando envio</th><th>Situação</th></tr></thead><tbody>
      ${linhas.map(({ a, av }) => `<tr><td>${esc(nomes[a.conta] || a.conta.split('@')[0])}</td><td>${esc(a.aparelho)}</td><td>${quando(a.ultimoContato)}</td><td>${a.pendentes + a.docsPendentes}</td><td style="text-align:left;${av.length ? 'color:var(--warn)' : 'color:var(--ok)'}">${av.length ? '⚠ ' + esc(av.join('; ')) : '✓ em dia'}</td></tr>`).join('')}
      </tbody></table></div></details>`;
  }
  // chaves de envio (iPhone): quem envia sem login, com o botão para cancelar (celular perdido ou trocado)
  function htmlChaves(nomes) {
    const lista = (eqChaves && eqChaves.chaves) || []; if (!lista.length) return '';
    return `<details data-s="ch" style="margin:4px 0 8px"><summary style="cursor:pointer;font-weight:600">Aparelhos que enviam sem login (${lista.length})</summary>
      <p class="hint" style="margin:6px 0">Estes iPhones enviam laudos com uma chave própria, que não permite ler laudos. Celular perdido ou trocado: cancele a chave. Para impedir também um novo login, use "Remover" em Acesso ao app.</p>
      <div style="overflow:auto"><table class="est-t" style="width:100%"><thead><tr><th>Perito</th><th>Aparelho</th><th>Desde</th><th></th></tr></thead><tbody>
      ${lista.map(k => `<tr><td>${esc(nomes[k.conta] || k.conta.split('@')[0])}</td><td>${esc(k.aparelho)}</td><td>${k.criadaEm ? new Date(k.criadaEm).toLocaleDateString('pt-BR') : '–'}</td><td><button class="sm danger" data-ch="${esc(k.aparelhoId)}" data-conta="${esc(k.conta)}">Cancelar chave</button></td></tr>`).join('')}
      </tbody></table></div></details>`;
  }
  async function cancelarChave(b) {
    const { conta, ch } = b.dataset;
    if (!confirm(`Cancelar a chave de envio deste aparelho de ${conta}?\n\nO aparelho para de enviar sozinho. Para voltar a enviar, o perito precisa entrar no Google de novo.`)) return;
    b.disabled = true;
    try {
      await chamar('chaveCancelar', { conta, aparelhoId: ch });
      eqChaves = await chamar('chavesListar'); renderEquipe('Chave cancelada.');
    } catch (e) { b.disabled = false; renderEquipe('Não foi possível cancelar a chave: ' + e.message + '.'); }
  }
  // acesso ao app: pedidos (Aprovar/Recusar), autorizados (Remover) e incluir um e-mail
  function htmlAcessos(nomes) {
    if (!eqAcessos) return '';
    const lista = eqAcessos.lista || [], data = t => t ? new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    const nome = x => nomes[x.email] || x.nome || '';
    const ped = lista.filter(x => x.situacao === 'pedido'), aut = lista.filter(x => x.situacao === 'autorizado'), outros = lista.filter(x => x.situacao === 'recusado' || x.situacao === 'removido');
    const bt = (a, x, t, cls) => `<button class="sm ${cls || ''}" data-ac="${a}" data-email="${esc(x.email)}">${t}</button>`;
    return `<details data-s="ac" ${ped.length ? 'open' : ''} style="margin:4px 0 8px"><summary style="cursor:pointer;font-weight:600;${ped.length ? 'color:var(--warn)' : ''}">${ped.length ? `⚠ ${ped.length} pedido(s) de acesso ao app` : 'Acesso ao app'} (${aut.length} autorizado(s))</summary>
      <p class="hint" style="margin:6px 0">Só entram no app online as contas desta lista. Quem não está nela vê "Acesso não autorizado" e pode pedir acesso, que aparece aqui.</p>
      ${ped.length ? `<table class="est-t" style="width:100%;margin-bottom:8px"><thead><tr><th>Pedido de</th><th>E-mail</th><th>Quando</th><th></th></tr></thead><tbody>
        ${ped.map(x => `<tr><td>${esc(nome(x)) || '–'}</td><td>${esc(x.email)}</td><td>${data(x.pedidoEm)}</td><td>${bt('autorizado', x, 'Aprovar', 'pri')} ${bt('recusado', x, 'Recusar', 'danger')}</td></tr>`).join('')}</tbody></table>` : ''}
      <div style="overflow:auto"><table class="est-t" style="width:100%"><thead><tr><th>Autorizado</th><th>E-mail</th><th></th></tr></thead><tbody>
        ${aut.map(x => `<tr><td>${esc(nome(x)) || '–'}</td><td>${esc(x.email)}</td><td>${x.fixo ? `<span class="hint">${x.fixo === 'gestor' ? 'gestor' : 'fixo'}</span>` : bt('removido', x, 'Remover', 'danger')}</td></tr>`).join('')}
        ${outros.map(x => `<tr><td>${esc(nome(x)) || '–'}</td><td style="color:var(--mut)">${esc(x.email)} (${x.situacao})</td><td>${bt('autorizado', x, 'Autorizar')}</td></tr>`).join('')}
      </tbody></table></div>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center"><input id="acNovo" type="email" placeholder="nome@politec.mt.gov.br" style="flex:1 1 220px"><button class="sm pri" data-ac="incluir">Incluir</button><span class="hint" id="acSt"></span></div>
    </details>`;
  }
  async function decidirAcesso(b) {
    const box = dlgEq.querySelector('#eqBody'), st = t => { const s = box.querySelector('#acSt'); if (s) s.textContent = t; };
    let email = b.dataset.email, sit = b.dataset.ac;
    if (sit === 'incluir') {
      email = (box.querySelector('#acNovo').value || '').trim().toLowerCase(); sit = 'autorizado';
      if (!/^[a-z0-9._%+-]+@politec\.mt\.gov\.br$/.test(email)) { st('Digite um e-mail @politec.mt.gov.br.'); return; }
    }
    if (sit === 'removido' && !confirm(`Remover o acesso de ${email} ao app online?\n\nOs laudos dessa conta continuam no Drive. Os aparelhos dela param de enviar e receber até o acesso ser liberado de novo.`)) return;
    if (sit === 'recusado' && !confirm(`Recusar o pedido de acesso de ${email}?`)) return;
    b.disabled = true; st('Gravando…');
    try {
      await chamar('acessoDecidir', { email, situacao: sit, aparelho: aparelho() });
      eqAcessos = await contarPedidos(true) || eqAcessos; atualizarCfg();
      renderEquipe(`${email}: ${sit === 'autorizado' ? 'acesso liberado' : sit === 'recusado' ? 'pedido recusado' : 'acesso removido'}.`);
    } catch (e) { st('Não foi possível: ' + e.message + '.'); b.disabled = false; }
  }
  function criarDialogo() {
    dlgEq = document.createElement('dialog'); dlgEq.id = 'dlgEquipe';
    dlgEq.innerHTML = `<div class="dlg-h"><h3>Laudos da equipe</h3><button class="ghost" data-close>✕</button></div>
      <div id="eqCarga" role="status" hidden></div>
      <div class="dlg-b" id="eqBody"></div>
      <div class="dlg-f"><button id="eqVoltar" class="pri" style="margin-right:auto" hidden>‹ Voltar</button><button id="eqCsv" title="Planilha com uma linha por material, com os filtros escolhidos, sem fotos" style="margin-right:auto" hidden>Exportar planilha (CSV)</button><button id="eqAtual">Atualizar</button><button data-close>Fechar</button></div>`;
    document.body.appendChild(dlgEq);
    dlgEq.querySelector('#eqAtual').onclick = () => abrirEquipe(true);
    dlgEq.addEventListener('pointerdown', () => { eqToque = Date.now(); });
    dlgEq.querySelector('#eqBody').addEventListener('focusout', () => { if (eqFiltroVelho) setTimeout(atualizarFiltros); });
    dlgEq.querySelector('#eqCsv').onclick = () => { const { L } = eqParaEstat(); estCSV(L, eqFiltro.de, eqFiltro.ate); };
  }
  /* Três abas: Laudos, Estatísticas (com os mesmos filtros) e Acessos e aparelhos. Ao mudar um filtro só o resultado é
     redesenhado, para o campo em uso não perder o foco. */
  const EQF0 = { perito: '', de: '', ate: '', busca: '', base: 'real', modo: '', res: '', sub: '', mun: '' };
  const EQ_PAGINA = 100; // laudos mostrados por vez na lista
  let eqFiltro = Object.assign({}, EQF0), eqAba = 'laudos', eqComp = false, eqLimite = EQ_PAGINA, eqMais = null, eqDados = null;
  const ehData = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
  // data de cada laudo: realização = encerramento do laudo; recebimento = chegada do material; sem a data, a criação no app
  function dataEquipe(c, base) {
    const d = base === 'receb' ? c.recebData : c.encData;
    return ehData(d) ? { data: d, criacao: false } : { data: estDataRef({ criadoEm: c.criadoEm || c.atualizadoEm }), criacao: true };
  }
  function nomesEquipe() {
    // nome de cada perito: o do laudo mais recente que tem nome (laudos antigos podem estar sem nome); sem nenhum, o e-mail
    const nomes = {}, quandoNome = {};
    eqCasos.forEach(c => {
      const n = String(c.perito || '').trim(), t = c.atualizadoEm || 0;
      if (n && (!quandoNome[c._dono] || t > quandoNome[c._dono])) { nomes[c._dono] = n; quandoNome[c._dono] = t; }
      else if (!nomes[c._dono]) nomes[c._dono] = nomePerito(c);
    });
    return nomes;
  }
  // cada laudo com o que os filtros usam (calculado uma vez por laudo; refeito só se o laudo ou o nome do perito mudar)
  const eqPronto = new WeakMap();
  function dadosEquipe(nomes) {
    if (!eqDados || eqMudou) eqDados = eqCasos.map(c => {
      const k = c._dono + '|' + c.id, perito = nomes[c._dono], ja = eqPronto.get(c);
      if (ja && ja.perito === perito) return ja;
      const x = { c, k, perito, mun: String(c.municipio || '').trim(), modo: c.modo === 'complementar' ? 'Complementar' : 'Padrão',
        real: dataEquipe(c, 'real'), receb: dataEquipe(c, 'receb'), busca: normBusca(textoBusca(c) + ' | ' + [c.municipio, perito, c._dono].join(' | ')),
        linhas: estLinhasDoCaso(c).map(r => Object.assign(r, { laudoId: k, perito })) };
      eqPronto.set(c, x); return x;
    });
    eqMudou = false;
    return eqDados;
  }
  // substância e resultado valem por material: as estatísticas contam só os materiais que atendem
  const RESULTADOS = {
    pos: ['Com substância controlada', r => r.controladaPos.length > 0],
    neg: ['Sem substância controlada', r => !r.controladaPos.length && !r.preliminares.length && !r.semExame],
    pre: ['Com resultado preliminar', r => r.preliminares.length > 0],
    sem: ['Sem exame no plantão', r => r.semExame],
  };
  const materialPassa = r => (!eqFiltro.sub || r.positivos.includes(eqFiltro.sub) || r.preliminares.includes(eqFiltro.sub)) && (!eqFiltro.res || RESULTADOS[eqFiltro.res][1](r));
  const noPeriodo = d => (!eqFiltro.de || d >= eqFiltro.de) && (!eqFiltro.ate || d <= eqFiltro.ate);
  function filtrarEquipe(semData) {
    const f = eqFiltro, q = normBusca(f.busca).trim();
    return (eqDados || []).filter(x => (!f.perito || x.c._dono === f.perito) && (!f.modo || x.modo === f.modo) && (!f.mun || x.mun === f.mun)
      && (semData || noPeriodo(x[f.base].data)) && (!(f.sub || f.res) || x.linhas.some(materialPassa)) && (!q || casaBusca({ busca: x.busca }, q)));
  }
  // laudos e materiais das estatísticas: complementares só entram se marcados (como nas estatísticas do aparelho) ou se forem o tipo escolhido
  function eqParaEstat() {
    const entra = x => eqComp || eqFiltro.modo || x.modo === 'Padrão', base = eqFiltro.base;
    const linhas = xs => xs.flatMap(x => x.linhas.filter(materialPassa).map(r => Object.assign({}, r, { data: x[base].data })));
    const todos = filtrarEquipe(), xs = todos.filter(entra);
    return { L: linhas(xs), todas: linhas(filtrarEquipe(true).filter(entra)), fora: todos.length - xs.length,
      laudos: xs.map(x => ({ id: x.k, perito: x.perito, data: x[base].data, prazo: estPrazo(x.c), modo: x.modo, municipio: x.mun })) };
  }
  const EQ_PERIODOS = [['tudo', 'Tudo'], ['mes', 'Este mês'], ['mesant', 'Mês passado'], ['ano', 'Este ano'], ['12m', '12 meses']];
  function periodoEquipe(p) {
    if (p !== 'mesant') return estPreset(p);
    const d = new Date(), ini = new Date(d.getFullYear(), d.getMonth() - 1, 1), fim = new Date(d.getFullYear(), d.getMonth(), 0);
    return [estDataRef({ criadoEm: ini.getTime() }), estDataRef({ criadoEm: fim.getTime() })];
  }
  function htmlFiltros(nomes) {
    const f = eqFiltro, D = eqDados, op = (v, t, atual) => `<option value="${esc(v)}"${v === atual ? ' selected' : ''}>${esc(t)}</option>`;
    const contar = fn => { const m = new Map(); D.forEach(x => new Set(fn(x)).forEach(v => { if (v) m.set(v, (m.get(v) || 0) + 1); })); return m; };
    const lista = (m, atual, rot) => { if (atual && !m.has(atual)) m.set(atual, 0); return [...m.entries()].map(([v, n]) => [v, rot ? rot(v) : v, n]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')).map(([v, t, n]) => op(v, `${t} (${n})`, atual)).join(''); };
    const donos = contar(x => [x.c._dono]);
    if (eqMais === null) eqMais = innerWidth > 860; // no computador há espaço: já aberto
    return `<div class="eq-filtros">
      <div class="eq-linha">
        <div class="eq-c"><label for="eqPerito">Perito</label><select id="eqPerito" data-f="perito">${op('', `Todos (${donos.size})`, f.perito)}${lista(donos, f.perito, v => nomes[v] || v)}</select></div>
        <div class="eq-d"><label for="eqDe">De</label><input type="date" id="eqDe" data-f="de" value="${esc(f.de)}"></div>
        <div class="eq-d"><label for="eqAte">Até</label><input type="date" id="eqAte" data-f="ate" value="${esc(f.ate)}"></div>
        <div class="eq-per">${EQ_PERIODOS.map(([p, t]) => `<button class="sm" data-per="${p}">${t}</button>`).join('')}</div>
      </div>
      <input id="eqBusca" data-f="busca" type="search" aria-label="Buscar" placeholder="Buscar nº do laudo, protocolo, nome, lacre…" value="${esc(f.busca)}">
      <details id="eqMais" ${eqMais ? 'open' : ''}><summary>Mais filtros<span id="eqMaisN"></span></summary>
        <div class="eq-linha">
          <div class="eq-c"><label for="eqBase">Data usada</label><select id="eqBase" data-f="base">${op('real', 'Realização do laudo', f.base)}${op('receb', 'Recebimento do material', f.base)}</select></div>
          <div class="eq-c"><label for="eqModo">Tipo de laudo</label><select id="eqModo" data-f="modo">${op('', 'Todos', f.modo)}${op('Padrão', 'Padrão', f.modo)}${op('Complementar', 'Complementares', f.modo)}</select></div>
          <div class="eq-c"><label for="eqSub">Substância</label><select id="eqSub" data-f="sub">${op('', 'Todas', f.sub)}${lista(contar(x => x.linhas.flatMap(r => r.positivos.concat(r.preliminares))), f.sub)}</select></div>
          <div class="eq-c"><label for="eqResul">Resultado</label><select id="eqResul" data-f="res">${op('', 'Todos', f.res)}${Object.keys(RESULTADOS).map(k => op(k, RESULTADOS[k][0], f.res)).join('')}</select></div>
          <div class="eq-c"><label for="eqMun">Município</label><select id="eqMun" data-f="mun">${op('', 'Todos', f.mun)}${lista(contar(x => [x.mun]), f.mun)}</select></div>
        </div>
      </details>
    </div>`;
  }
  // nº de avisos da aba "Acessos e aparelhos": pedidos de acesso + aparelhos com problema
  function avisosGestor() {
    const ped = ((eqAcessos && eqAcessos.lista) || []).filter(x => x.situacao === 'pedido').length;
    return ped + situacaoAparelhos().filter(x => x.av.length).length;
  }
  const rotuloAcessos = () => { const av = avisosGestor(); return `Acessos e aparelhos${av ? ` <b title="${av} aviso(s)">⚠ ${av}</b>` : ''}`; };
  const htmlAbaAcessos = nomes => htmlAcessos(nomes) + htmlAparelhos(nomes) + htmlChaves(nomes) || `<p class="hint">${eqAbrindo && navigator.onLine ? 'Procurando os acessos e aparelhos no Drive…' : 'Sem conexão com o Drive: os acessos e aparelhos aparecem quando houver internet.'}</p>`;
  function renderEquipe(msg) {
    const box = dlgEq.querySelector('#eqBody'), nomes = nomesEquipe(); dadosEquipe(nomes);
    eqVendo = null; eqFiltroVelho = false; if (!eqAbrindo) avisoCarga('');
    const aba = (id, t) => `<button role="tab" aria-selected="${eqAba === id}" data-aba="${id}">${t}</button>`;
    box.innerHTML = `<div class="eq-abas" role="tablist">${aba('laudos', 'Laudos')}${aba('estat', 'Estatísticas')}${aba('acessos', rotuloAcessos())}</div>
      ${msg ? `<p class="hint" style="margin:0 0 8px">${esc(msg)}</p>` : ''}
      ${eqAba === 'acessos' ? `<div id="eqAcs">${htmlAbaAcessos(nomes)}</div>` : htmlFiltros(nomes) + '<div id="eqRes"></div>'}`;
    dlgEq.querySelector('#eqVoltar').hidden = true; dlgEq.querySelector('#eqCsv').hidden = eqAba !== 'estat';
    box.onclick = e => {
      const alvo = s => e.target.closest(s); let b;
      if ((b = alvo('[data-ac]'))) return decidirAcesso(b);
      if ((b = alvo('[data-ch]'))) return cancelarChave(b);
      if ((b = alvo('[data-aba]'))) { eqAba = b.dataset.aba; renderEquipe(); return; }
      if ((b = alvo('[data-per]'))) { [eqFiltro.de, eqFiltro.ate] = periodoEquipe(b.dataset.per); box.querySelector('#eqDe').value = eqFiltro.de; box.querySelector('#eqAte').value = eqFiltro.ate; return mudouFiltro(); }
      if (alvo('#eqLimpar')) { eqFiltro = Object.assign({}, EQF0); eqLimite = EQ_PAGINA; renderEquipe(); return; }
      if (alvo('#eqMaisLaudos')) { eqLimite += EQ_PAGINA; return renderResultado(); }
      if ((b = alvo('[data-eq-ver]'))) verLaudo(b.dataset.eqVer);
    };
    box.onchange = e => {
      if (e.target.id === 'eqComp') { eqComp = e.target.checked; return renderResultado(); }
      const f = e.target.dataset.f; if (f && f !== 'busca') { eqFiltro[f] = e.target.value; mudouFiltro(); }
    };
    box.oninput = e => { if (e.target.id !== 'eqBusca') return; clearTimeout(box._t); box._t = setTimeout(() => { eqFiltro.busca = e.target.value; if (box.querySelector('#eqRes')) mudouFiltro(); }, 250); };
    const mais = box.querySelector('#eqMais'); if (mais) mais.ontoggle = () => { eqMais = mais.open; };
    box.onkeydown = e => { if (e.target.id === 'acNovo' && e.key === 'Enter') box.querySelector('[data-ac="incluir"]').click(); };
    if (eqAba !== 'acessos') renderResultado();
  }
  /* ---------- painel em uso durante o carregamento: os laudos que chegam entram sem tirar o gestor do lugar ---------- */
  let eqVendo = null, eqMudou = false, eqFiltroVelho = false, eqToque = 0, eqPainelT = 0; // eqVendo: laudo aberto na janela; eqMudou: chegou laudo que ainda não está na tela
  function avisoCarga(html) { const a = dlgEq && dlgEq.querySelector('#eqCarga'); if (a) { a.innerHTML = html; a.hidden = !html; } }
  function laudoChegou(k, caso) {
    const i = eqCasos.findIndex(c => c._dono + '|' + c.id === k);
    if (i >= 0) eqCasos.splice(i, 1);
    if (caso) eqCasos.push(caso);
    eqMudou = true;
    if (!eqPainelT) eqPainelT = setTimeout(() => atualizarPainel(), 3000); // vários laudos de uma vez, para a tela não ficar piscando
  }
  const linhaEquipe = k => [...dlgEq.querySelectorAll('[data-eq-ver]')].find(l => l.dataset.eqVer === k);
  function voltarLinha(k, topo) { // deixa a linha do laudo na mesma altura da tela
    while (!linhaEquipe(k) && eqLimite < filtrarEquipe().length) { eqLimite += EQ_PAGINA; renderResultado(); }
    const l = linhaEquipe(k); if (l) dlgEq.scrollTop += l.getBoundingClientRect().top - topo;
    return !!l;
  }
  function atualizarFiltros() {
    const box = dlgEq.querySelector('#eqBody'); if (!box.querySelector('.eq-filtros') || !eqDados) return;
    const t = document.createElement('template'); t.innerHTML = htmlFiltros(nomesEquipe()); eqFiltroVelho = false;
    t.content.querySelectorAll('select').forEach(n => { const s = box.querySelector('#' + n.id); if (s === document.activeElement) eqFiltroVelho = true; else s.innerHTML = n.innerHTML; }); // a lista em uso só muda depois
  }
  function atualizarPainel(acessos) {
    if (!dlgEq || !est.gestor || eqVendo) { clearTimeout(eqPainelT); eqPainelT = 0; return; } // com um laudo aberto: ao voltar, a lista já vem atualizada
    const box = dlgEq.querySelector('#eqBody'), abaAc = box.querySelector('[data-aba="acessos"]');
    if (!acessos) {
      clearTimeout(eqPainelT); eqPainelT = 0;
      if (Date.now() - eqToque < 1000) { eqPainelT = setTimeout(() => atualizarPainel(), 1000); return; } // não troca a lista debaixo do dedo
    }
    if (!abaAc) return;
    abaAc.innerHTML = rotuloAcessos();
    if (eqAba === 'acessos') {
      const cx = box.querySelector('#eqAcs'), novo = cx.querySelector('#acNovo');
      if (!acessos || (novo && (novo.value || novo === document.activeElement)) || cx.querySelector('button:disabled')) return; // o gestor está incluindo ou decidindo um acesso
      const abertos = {}; cx.querySelectorAll('details').forEach(d => { abertos[d.dataset.s] = d.open; });
      cx.innerHTML = htmlAbaAcessos(nomesEquipe());
      cx.querySelectorAll('details').forEach(d => { if (abertos[d.dataset.s]) d.open = true; });
      return;
    }
    if (acessos) return;
    dadosEquipe(nomesEquipe());
    const rol = dlgEq.scrollTop, cab = dlgEq.querySelector('.dlg-h').getBoundingClientRect().bottom;
    const l = rol > 0 && [...box.querySelectorAll('[data-eq-ver]')].find(x => x.getBoundingClientRect().bottom > cab), k = l && l.dataset.eqVer, topo = l && l.getBoundingClientRect().top;
    atualizarFiltros(); renderResultado();
    if (!k || !voltarLinha(k, topo)) dlgEq.scrollTop = rol;
  }
  function mudouFiltro() { eqLimite = EQ_PAGINA; renderResultado(); }
  function renderResultado() {
    const box = dlgEq.querySelector('#eqBody'), res = box.querySelector('#eqRes'), f = eqFiltro;
    box.querySelectorAll('[data-per]').forEach(b => { const [a, c] = periodoEquipe(b.dataset.per); b.classList.toggle('on', a === f.de && c === f.ate); });
    const n = ['modo', 'sub', 'res', 'mun'].filter(k => f[k]).length + (f.base !== EQF0.base);
    box.querySelector('#eqMaisN').textContent = n ? ` (${n} em uso)` : '';
    const xs = filtrarEquipe(), filtrado = Object.keys(EQF0).some(k => f[k] !== EQF0[k]);
    const topo = `<div class="eq-topo"><span><b>${estN(xs.length)} laudo${xs.length === 1 ? '' : 's'}</b>${filtrado ? ` de ${estN(eqDados.length)}` : ''} · ${estN(new Set(xs.map(x => x.c._dono)).size)} perito(s)</span>${filtrado ? '<button class="sm" id="eqLimpar">Limpar filtros</button>' : ''}</div>`;
    if (!xs.length) {
      res.innerHTML = topo + `<p class="hint">${!eqDados.length ? eqAbrindo ? 'Os laudos aparecem aqui conforme chegam do Drive.' : 'Ainda não há laudos da equipe neste aparelho. Toque em Atualizar.' : f.de && f.ate && f.de > f.ate ? 'A data inicial está depois da data final.' : 'Nenhum laudo com esses filtros.'}</p>`; return;
    }
    try { res.innerHTML = topo + (eqAba === 'estat' ? htmlEstatEquipe() : htmlListaEquipe(xs)); }
    catch (e) { res.innerHTML = topo + `<p class="hint">Não foi possível mostrar: ${esc(e.message)}. Feche e abra o app de novo.</p>`; } // app aberto no meio de uma atualização
  }
  const dataCurta = d => d.split('-').reverse().join('/');
  // resultado do laudo em poucas palavras
  function resultadoCurto(x) {
    const un = k => [...new Set(x.linhas.flatMap(r => r[k]))], pos = un('positivos'), pre = un('preliminares').filter(s => !pos.includes(s));
    const t = pos.map(s => `<span class="eq-sub">${esc(s)}</span>`).concat(pre.map(s => `<span class="eq-sub pre">${esc(s)} (preliminar)</span>`));
    if (t.length) return t.join(' ');
    if (!x.linhas.length) return '<span class="hint">–</span>';
    return `<span class="hint">${x.linhas.every(r => r.semExame) ? 'Sem exame no plantão' : x.linhas.some(r => r.negativos.length) ? 'Negativo' : '–'}</span>`;
  }
  function htmlListaEquipe(xs) {
    const base = eqFiltro.base;
    xs.sort((a, b) => a[base].data < b[base].data ? 1 : a[base].data > b[base].data ? -1 : (b.c.atualizadoEm || 0) - (a.c.atualizadoEm || 0));
    const mes = x => x[base].data.slice(0, 7), nMes = new Map(); xs.forEach(x => nMes.set(mes(x), (nMes.get(mes(x)) || 0) + 1));
    let atual = '';
    // laudos já abertos neste aparelho e, entre todos (mesmo fora do filtro), o último
    const abertos = (eq && eq.abertos) || {}, ultimo = Object.keys(abertos).reduce((a, k) => a && abertos[a] >= abertos[k] ? a : k, '');
    const quando = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const linhas = xs.slice(0, eqLimite).map(x => {
      const { c } = x, m = mes(x), [ano, nm] = m.split('-');
      const cab = m !== atual ? `<tr class="eq-mes"><th colspan="6">${esc(MESES[+nm - 1])} de ${esc(ano)} <span>${nMes.get(m)} laudo${nMes.get(m) === 1 ? '' : 's'}</span></th></tr>` : ''; atual = m;
      const num = String(c.numero || '').trim(), prot = String(c.protocolo || '').trim();
      const em = abertos[x.k], ult = !!em && x.k === ultimo;
      return `${cab}<tr data-eq-ver="${esc(x.k)}"${em ? ` class="aberto${ult ? ' ultimo' : ''}"` : ''}><td class="eq-data">${esc(dataCurta(x[base].data))}${x[base].criacao ? `<small title="Sem data de ${base === 'real' ? 'encerramento' : 'recebimento'} no laudo: mostra a data de criação">criação</small>` : ''}</td>
        <td class="eq-num"><b>${num ? 'Laudo ' + esc(num) : '(sem número)'}</b><small>${prot ? 'Protocolo ' + esc(prot) : 'sem protocolo'}${x.modo === 'Complementar' ? ' · Complementar' : ''}</small>${em ? `<small class="eq-aberto">${ult ? '<b>Último aberto</b>' : '✓ Aberto'} · ${esc(quando(em))}</small>` : ''}</td>
        <td class="eq-quem">${esc(x.perito)}</td><td class="eq-mun">${esc(x.mun)}</td><td class="eq-resul">${resultadoCurto(x)}</td><td class="eq-ver"><button class="sm">Ver</button></td></tr>`;
    }).join('');
    return `<table class="eq-lista"><thead><tr><th>${base === 'real' ? 'Realização' : 'Recebimento'}</th><th>Laudo</th><th>Perito</th><th>Município</th><th>Resultado</th><th></th></tr></thead><tbody>${linhas}</tbody></table>
      ${xs.length > eqLimite ? `<p style="text-align:center"><button id="eqMaisLaudos">Mostrar mais (${estN(xs.length - eqLimite)} restantes)</button></p>` : ''}
      <p class="hint">Somente leitura: cada laudo só pode ser alterado pelo perito autor.</p>`;
  }
  // meses seguidos, com zero nos que não têm laudo
  function mesesSeguidos(ord) {
    const m = new Map(ord), out = []; if (!ord.length) return out;
    let [a, b] = ord[0][0].split('-').map(Number); const fim = ord[ord.length - 1][0];
    for (let k = ord[0][0]; k <= fim && out.length < 600; b === 12 ? (a++, b = 1) : b++, k = `${a}-${String(b).padStart(2, '0')}`) out.push([k, m.get(k) || { laudos: 0, mat: 0, massa: 0 }]);
    return out;
  }
  function htmlEstatEquipe() {
    const { L, laudos, todas, fora } = eqParaEstat();
    const comp = eqFiltro.modo ? '' : `<label class="chk"><input type="checkbox" id="eqComp" ${eqComp ? 'checked' : ''}> Incluir laudos complementares${fora ? ` <span class="hint">(${estN(fora)} fora da conta)</span>` : ''}</label>`;
    if (!laudos.length) return comp + '<p class="hint">Só há laudos complementares com esses filtros.</p>';
    const R = estResumo(L, laudos, todas, eqFiltro.de);
    const kpi = (v, t) => `<div class="est-kpi"><b>${v}</b><span>${t}</span></div>`, det = (v, t) => `<span><b>${v}</b> ${t}</span>`;
    // barras horizontais: nome, barra e valor na mesma linha
    const barras = (itens, tit, f = estN) => { const max = Math.max(1, ...itens.map(i => i[1])); return `<div class="eq-barras">${itens.map(([t, v, extra]) => `<div title="${esc(t)}: ${f(v)} ${tit}"><span>${esc(t)}</span><i><u style="width:${v ? Math.max(1, 100 * v / max) : 0}%"></u></i><b>${f(v)}</b>${extra ? `<small>${extra}</small>` : ''}</div>`).join('')}</div>`; };
    const meses = mesesSeguidos(R.mesesOrd), mesesPz = R.mesesOrd.filter(([, o]) => o.prazos.length).slice(-12).map(([k, o]) => [estMes(k), estMedia(o.prazos)]); // prazo médio dos 12 últimos meses
    return `${comp}
      <div class="est-kpis eq-kpis">${kpi(estN(laudos.length), 'laudos')}${kpi(estN(L.length), 'materiais examinados')}${kpi(estMassa(R.massaControl), 'massa com substância controlada')}${kpi(estPct(R.comControl.length, L.length), 'materiais positivos p/ controlada')}</div>
      <div class="eq-det">${det(estN(R.exames), 'exames realizados')}${det(estN(R.aliquotas), 'alíquotas retiradas')}${det(estN(R.porcoes), 'porções')}${R.plantas ? det(estN(R.plantas), 'plantas in natura') : ''}${R.volTotal ? det(estN(R.volTotal) + ' mL', 'de líquidos') : ''}</div>
      <section><h4>Laudos por mês</h4><div class="eq-meses">${meses.map(([k, o]) => `<div title="${estMes(k)}: ${estN(o.laudos)} laudo(s), ${estN(o.mat)} material(is), ${estMassa(o.massa)} controlada"><b>${o.laudos ? estN(o.laudos) : ''}</b><i style="height:${o.laudos ? Math.max(2, Math.round(110 * o.laudos / R.maxMesL)) : 0}px"></i><span>${estMes(k)}</span></div>`).join('')}</div></section>
      <section><h4>Prazo do recebimento ao encerramento</h4>${estPrazoHTML(R.prazo, laudos.length)}${mesesPz.length > 1 ? '<p class="hint">Prazo médio por mês, em dias:</p>' + barras(mesesPz, 'dia(s) em média', v => estN(v, 1)) : ''}</section>
      ${R.perOrd.length > 1 ? `<section><h4>Laudos por perito</h4>${barras(R.perOrd.map(([p, o]) => [p, o.laudos, `${estN(o.mat)} materiais · ${estN(o.exames)} exames · ${estMassa(o.massa)} controlada`]), 'laudo(s)')}</section>` : ''}
      <section><h4>Substâncias identificadas (resultado definitivo)</h4>${R.subsOrd.length ? `<div style="overflow:auto"><table class="est-t eq-subs"><thead><tr><th>Substância</th><th>Laudos</th><th>Materiais</th><th>Porções</th><th>Alíquotas</th><th>Massa</th></tr></thead><tbody>
        ${R.subsOrd.map(([s, o]) => `<tr><td>${esc(s)}${R.controladas.has(s) ? '' : ' <small class="hint">(não controlada)</small>'}</td><td>${estN(o.laudos.size)}</td><td>${estN(o.mat)}</td><td>${estN(o.porc)}</td><td>${estN(o.aliq)}</td><td>${o.massa ? estMassa(o.massa) : o.vol ? estN(o.vol) + ' mL' : '–'}</td></tr>`).join('')}
        </tbody></table></div><p class="hint">Um material com mais de uma substância conta em cada uma delas. A massa soma massas brutas e líquidas como foram lançadas.</p>` : '<p class="hint">Nenhum resultado positivo definitivo.</p>'}</section>
      ${R.novas.length || R.livres.length || R.prelims ? `<section><h4>Atenção</h4><ul class="est-ul">
        ${R.novas.map(([s, pq, n]) => `<li><b>${esc(s)}</b>: ${esc(pq)} (${n} material(is) no período)</li>`).join('')}
        ${R.livres.map(t => `<li>Exame em texto livre: <i>${esc(t.length > 120 ? t.slice(0, 120) + '…' : t)}</i></li>`).join('')}
        ${R.prelims ? `<li>${estN(R.prelims)} material(is) com resultado preliminar, aguardando exame complementar</li>` : ''}</ul></section>` : ''}
      <div class="est-2"><section><h4>Municípios (10 com mais laudos)</h4>${barras(R.munOrd, 'laudo(s)')}</section>
      <section><h4>Técnicas (materiais examinados)</h4>${R.tecOrd.length ? barras(R.tecOrd, 'material(is)') : '<p class="hint">Sem dados.</p>'}</section></div>`;
  }
  /* Abertura de laudo de outro perito: fica anotada no registro do servidor (na hora ou quando a conexão voltar). */
  async function anotarLeitura(c) {
    if (!c._dono || c._dono === est.email) return;
    est.leituras = (est.leituras || []).concat({ id: c.id, dono: c._dono, em: Date.now() }).slice(-1000);
    await salvarEst(); enviarLeituras().catch(() => {});
  }
  let enviandoLeituras = false;
  async function enviarLeituras() {
    if (enviandoLeituras || !est.ligado || !navigator.onLine || semLogin()) return;
    enviandoLeituras = true;
    try {
      while ((est.leituras || []).length) {
        const lote = est.leituras.slice(0, 20);
        await chamar('leituras', { itens: lote, aparelho: aparelho() });
        est.leituras = est.leituras.filter(x => !lote.includes(x)); await salvarEst();
      }
    } finally { enviandoLeituras = false; }
  }
  async function verLaudo(k) {
    const box = dlgEq.querySelector('#eqBody');
    const rolagem = dlgEq.scrollTop, linha = linhaEquipe(k), topo = linha && linha.getBoundingClientRect().top; // para voltar ao mesmo ponto da lista
    const vez = eqVendo = {}; // se a janela for reaberta na lista enquanto as fotos chegam, o laudo não toma o lugar dela
    const voltar = dlgEq.querySelector('#eqVoltar'); // no rodapé fixo: à mão em qualquer ponto do laudo
    dlgEq.querySelector('#eqCsv').hidden = true; voltar.hidden = false;
    const voltarLista = () => { renderEquipe(); dlgEq.scrollTop = rolagem; if (topo != null) voltarLinha(k, topo); };
    voltar.onclick = voltarLista;
    box.innerHTML = '<p class="hint">Carregando o laudo e as fotos…</p>'; dlgEq.scrollTop = 0;
    let c0; try { c0 = await laudoCompleto(k); } catch (e) {
      if (eqVendo !== vez) return;
      const m = String(e.message || e), login = ehErroLogin(e) && !/só o gestor/.test(m);
      box.innerHTML = `<p class="hint">${!navigator.onLine ? 'Sem internet: só abrem os laudos que você já tinha visto neste aparelho.' : login ? 'Para abrir este laudo, entre no Google pelo botão do topo do app e toque em “Ver” de novo.' : ehErroRede(e) ? 'A conexão com o Google caiu. Volte e toque em “Ver” de novo.' : 'Não foi possível abrir o laudo: ' + esc(m) + '.'}</p>`;
      return;
    }
    if (!c0) { if (eqVendo === vez) voltarLista(); return; }
    if (eqVendo !== vez) return;
    anotarLeitura(c0);
    if (eq) { eq.abertos[k] = Date.now(); DB.set('equipeIdx', eq).catch(() => {}); } // marca na lista: já aberto e último aberto
    const c = JSON.parse(JSON.stringify(c0));
    try { await comFotos(c, null, c._dono); } catch (e) {} // sem internet: mostra sem as fotos
    if (eqVendo !== vez) return;
    // monta o texto com o nome e a matrícula do perito autor (o catálogo e o cabeçalho são os deste aparelho)
    const guard = { perito: cfg.perito, matricula: cfg.matricula, caso }; // o texto (padrão ou complementar) segue o laudo "atual"
    let html = '';
    try { caso = c; cfg.perito = c.perito || ''; cfg.matricula = c.matricula || ''; html = montarLaudo(c).blocks.map(b => blockHTML(b)).join(''); }
    catch (e) { html = `<p class="hint">Não foi possível montar o laudo: ${esc(e.message)}</p>`; }
    finally { caso = guard.caso; cfg.perito = guard.perito; cfg.matricula = guard.matricula; }
    const ident = [String(c.numero || '').trim() && 'Laudo ' + c.numero, String(c.protocolo || '').trim() && 'Protocolo ' + c.protocolo].filter(Boolean).join(' · ') || '(sem número)';
    box.innerHTML = `<div class="eq-doc-h"><span><b>${esc(ident)}</b><br><span class="hint">${esc(nomePerito(c))} · somente leitura. O documento oficial é o Word/PDF gerado pelo perito (Drive: documentos).</span></span></div>
      <div class="doc eq-doc" style="--hc:${esc(cfg.cor)}">${html}</div>`;
    dlgEq.scrollTop = 0;
  }
  let eqAbrindo = false; // a busca segue com a janela fechada; ao reabrir, a janela mostra a mesma busca em vez de começar outra
  async function abrirEquipe(atualizar) {
    if (!dlgEq) criarDialogo();
    if (!dlgEq.open) dlgEq.showModal();
    if (eqAbrindo) { if (eqVendo) renderEquipe(); return; }
    eqAbrindo = true; dlgEq.querySelector('#eqAtual').disabled = true;
    try { await carregarEquipe(atualizar); }
    finally { eqAbrindo = false; dlgEq.querySelector('#eqAtual').disabled = false; atualizarPainel(); atualizarPainel(true); }
  }
  // O painel abre na hora com os laudos que já estão no aparelho; o que falta chega do Drive com ele em uso
  async function carregarEquipe(atualizar) {
    if (!eqCasos.length) { avisoCarga(''); dlgEq.querySelector('#eqBody').innerHTML = '<p class="hint">Abrindo…</p>'; eqCasos = await casosEquipe(); eqMudou = true; }
    await eqCarregar();
    const buscar = atualizar || !eqCasos.length || Date.now() - (eq.vistoEm || 0) > 5 * 60000;
    avisoCarga(buscar ? '<b>Procurando laudos novos no Drive…</b>' : '');
    renderEquipe();
    const acessos = carregarAcessos(buscar); // ao mesmo tempo que os laudos: a aba não espera o fim
    if (buscar) {
      let msg;
      try {
        const n = await atualizarEquipe(t => avisoCarga(`<b>${esc(t)}</b><br>Pode usar o painel ou fechar esta janela. As listas e as estatísticas ficam completas no fim. <b>Não feche o app${janelaAberta() ? ' nem a janela do Google' : ''}</b>: se fechar, o carregamento para e continua de onde parou na próxima vez.`), laudoChegou);
        eq.vistoEm = Date.now(); await DB.set('equipeIdx', eq);
        msg = n ? `${n} laudo(s) atualizado(s).` : 'Tudo em dia.';
      } catch (e) { if (!est.gestor) return; msg = e.parcial ? e.message + '.' : 'Sem conexão com o Drive (' + e.message + '); mostrando a última cópia deste aparelho.'; }
      avisoCarga(esc(msg));
    }
    await acessos;
  }
  async function carregarAcessos(aparelhos) {
    const pedir = acao => chamar(acao).catch(() => null); // servidor de versão anterior ou sem conexão: sem a seção
    const [a, c, l] = await Promise.all([aparelhos ? pedir('aparelhosListar') : eqAparelhos, navigator.onLine ? pedir('chavesListar') : eqChaves, navigator.onLine ? contarPedidos(true) : eqAcessos]);
    if (!est.gestor) return;
    eqAparelhos = a; eqChaves = c; eqAcessos = l || null;
    atualizarPainel(true);
  }

  /* ---------- botão "Entrar no Google" na barra do topo (aparece só quando precisa de um toque para entrar) ---------- */
  let elBotao = null;
  function atualizarBotao() {
    const mostrar = est.ligado && est.precisaLogin;
    if (mostrar) prepararSePreciso(); // iPhone: deixa o lote pronto antes do toque
    if (!elBotao && mostrar) {
      const cfgBtn = document.getElementById('bCfg'); if (!cfgBtn) return;
      elBotao = document.createElement('button');
      elBotao.type = 'button'; elBotao.className = 'pri'; elBotao.hidden = true;
      elBotao.onclick = entrarPelaJanela;
      cfgBtn.before(elBotao);
    }
    if (elBotao) { // com a chave o envio não depende do login: o botão só serve para receber
      const k = comChave(); elBotao.className = k ? '' : 'pri'; elBotao.textContent = (k ? 'Receber do Drive' : 'Entrar no Google') + (est.faltaReceber ? ` (faltam ${est.faltaReceber})` : '');
      elBotao.title = k ? 'Os laudos deste aparelho já são enviados sozinhos. Entre no Google para trazer laudos salvos em outro aparelho' : 'Entrar na conta institucional para enviar e receber os laudos do Drive da instituição';
    }
    if (elBotao && elBotao.hidden !== !mostrar) { elBotao.hidden = !mostrar; if (typeof medirTopo === 'function') requestAnimationFrame(medirTopo); }
  }
  async function entrarPelaJanela() { // precisa ser chamado direto do toque do perito
    fechar();
    const p = conectar('janela');
    setStatus('Entre na janela do Google que abriu…');
    try {
      const c = await p; est.precisaLogin = false; await salvarEst(); atualizarBotao();
      if (await entregarAJanela(c)) return; // iPhone: a janela autoriza o aparelho ou envia
      setStatus('Conectado. Enviando…'); await enviar();
    }
    catch (e) { if (e.message !== TROCOU) setStatus('Não foi possível entrar: ' + e.message + '.'); }
  }

  /* ---------- iPhone: a janela do Google faz o envio (versão 9 da ponte) ----------
     No iPhone a janela do Google fica por cima do app e o iPhone congela o app que está embaixo: o envio feito pelo app
     para no meio. Por isso, quando a moldura não funciona, o app deixa pronto (antes do toque) um "lote" com tudo o que
     aguarda envio e, ao conectar, entrega o lote inteiro à janela, que envia um por um enquanto está na tela, mostra o
     andamento e avisa no fim. O resultado de cada item volta para o app (se ele estiver acordado); se não voltar, na
     próxima vez o mesmo laudo é conferido de novo e o servidor responde "igual" (rápido, sem reenviar as fotos). */
  // Versão 10: sem limite por toque. Fotos e Word/PDF vão como arquivo (Blob), que não pesa na memória ao passar para a
  // janela; ela converte um de cada vez na hora de enviar. Um único "Entrar no Google" envia tudo o que está pendente.
  const paraBlob = dataUrl => fetch(dataUrl).then(r => r.blob());
  const chaveAleatoria = () => [...crypto.getRandomValues(new Uint8Array(20))].map(x => x.toString(16).padStart(2, '0')).join('');
  let lote = null, preparando = null, loteAtivo = 0; // loteAtivo: quando a janela começou a enviar (o app não envia junto)
  function usarLote() { return molduraFalhou; }
  async function prepararLote() {
    if (preparando) return preparando;
    preparando = (async () => {
      const itens = [];
      for (const id of idsPend()) {
        if (confEst()[id]) continue; // a escolha entre duas versões é resolvida pelo app
        const c = await DB.get('caso:' + id).catch(() => null); if (!c || deOutro(c)) continue;
        const { copia, fotos } = await semFotos(c), arqs = {};
        for (const h of Object.keys(fotos)) arqs[h] = await paraBlob(fotos[h]);
        const bases = basesDe(id); tentativa(id, c.atualizadoEm); await salvarEst();
        itens.push({ tipo: 'laudo', id, caso: copia, bases, atualizadoEm: c.atualizadoEm || 0, resumo: entradaIndice(c), fotos: arqs, rotulo: typeof rotuloLaudo === 'function' ? rotuloLaudo(c) : (c.protocolo || c.numero || id) });
      }
      for (const id of Object.keys(est.exc)) itens.push({ tipo: 'excluir', id, atualizadoEm: est.exc[id] });
      const fila = (await DB.get('nuvemDocs').catch(() => null)) || [];
      for (const d of fila) itens.push({ tipo: 'doc', idDoc: d.id, nome: d.nome, arquivo: d.blob, chave: chaveAleatoria() });
      lote = { itens, faltam: 0 };
      return lote;
    })().finally(() => { preparando = null; });
    return preparando;
  }
  function lotePrecisa() { return est.ligado && est.precisaLogin && !comChave() && usarLote() && (qtdPend() || docsNaFila); }
  function prepararSePreciso() {
    if (!lotePrecisa() || preparando) return;
    if (lote && lote.itens.length === qtdPend() + docsNaFila - Object.keys(confEst()).filter(id => idsPend().includes(id)).length) return; // já pronto com o que está na fila
    prepararLote().catch(() => { lote = null; });
  }
  async function entregarAJanela(c) {
    if (comChave()) return false; // já autorizado: o próprio app envia; a janela serve para receber
    const registrar = await dadosRegistro(c.versao);
    if (!registrar && !(usarLote() && c.versao >= 10 && (qtdPend() || docsNaFila))) return false;
    return enviarLote(registrar);
  }
  async function enviarLote(registrar) {
    const l = lote && lote.itens.length ? lote : await prepararLote();
    if (!l.itens.length && !registrar) return false;
    lote = null; loteAtivo = Date.now();
    // Se o aviso da janela se perder (o iPhone congela o app embaixo dela), o app tenta a chave ao voltar; se ela não tiver sido
    // registrada, o servidor recusa e o app volta a pedir o login.
    if (registrar) { est.chaveOk = true; await salvarEst(); }
    con.fonte.postMessage({ tipo: 'lote', registrar, itens: l.itens, aparelho: aparelho(), faltam: l.faltam, fechar: instalado }, con.origem);
    setStatus(registrar ? 'A janela do Google está autorizando este aparelho a enviar os laudos…' : `A janela do Google está enviando ${l.itens.length} item(ns). Espere ela avisar que terminou.`);
    return true;
  }
  async function loteResposta(d) {
    if (d.tipo === 'loteItem') {
      if (!d.ok) return;
      if (d.item === 'laudo') {
        const c = await DB.get('caso:' + d.id).catch(() => null);
        if (d.vencedor === 'conflito' && d.outro) { confEst()[d.id] = { atualizadoEm: d.outro.atualizadoEm, aparelho: d.outro.aparelho, meu: d.atualizadoEm }; await salvarEst(); renderLista(); perguntarVersoes(); return; }
        if (d.vencedor !== 'servidor') sincronizado(d.id, d.atualizadoEm);
        const rest = d.vencedor === 'servidor' && restEst()[d.id]; // restaurado de backup: o app confere quando tiver o login
        if (rest) est.rest[d.id] = 2; else delete restEst()[d.id];
        if (!rest && est.pend[d.id] !== undefined && (!c || (c.atualizadoEm || 0) === d.atualizadoEm)) delete est.pend[d.id]; // alterado de novo depois: fica na fila
        if (d.vencedor === 'servidor' && !rest) avisarConflito([d.rotulo || d.id]);
      } else if (d.item === 'excluir') delete est.exc[d.id];
      else if (d.item === 'doc') { const f = ((await DB.get('nuvemDocs').catch(() => null)) || []).filter(x => x.id !== d.idDoc); await DB.set('nuvemDocs', f).catch(() => {}); docsNaFila = f.length; }
      est.ultimoEnvio = Date.now(); await salvarEst();
      if (typeof renderLista === 'function') renderLista();
      return;
    }
    // loteFeito
    loteAtivo = 0;
    ultimoErro = d.erro || '';
    await salvarEst(); atualizarCfg();
    setStatus(situacao() + (d.erro ? ' Último erro: ' + textoErro(d.erro) : ''));
    if (!instalado && janelaAberta()) agendar(1500); // no navegador a janela continua aberta: segue o envio normal (recebe novidades)
  }

  /* ---------- sair e apagar deste aparelho (celular trocado, devolvido ou emprestado) ---------- */
  async function sairEApagar(st) {
    if (!confirm('Sair e apagar deste aparelho?\n\nO app envia antes ao Drive da instituição o que ainda falta e depois apaga DESTE APARELHO todos os laudos, fotos, configurações e cópias da equipe.\n\nOs laudos continuam no Drive e aparecem de novo ao ligar a conta institucional em outro aparelho.')) return;
    st('Enviando o que falta…');
    try { if (enviando) await new Promise(r => setTimeout(r, 3000)); await enviar(); } catch (e) {}
    const faltam = Object.keys(est.pend).length + Object.keys(est.exc).length + ((await DB.get('nuvemDocs').catch(() => null)) || []).length;
    if (faltam && !confirm(`ATENÇÃO: ${faltam} item(ns) ainda NÃO foram enviados ao Drive (sem internet ou sem login).\n\nSe apagar agora, essas alterações serão PERDIDAS. É melhor cancelar, conectar à internet e tentar de novo.\n\nApagar mesmo assim?`)) { st('Cancelado. Nada foi apagado.'); return; }
    if (!confirm('Última confirmação: apagar agora todos os dados do app deste aparelho? Esta ação não pode ser desfeita no aparelho.')) { st('Cancelado. Nada foi apagado.'); return; }
    clearTimeout(timer); await enviarLeituras().catch(() => {}); await encerrarChave(); fechar();
    await new Promise((ok, falha) => { const tx = DB.db.transaction('kv', 'readwrite'); tx.objectStore('kv').clear(); tx.oncomplete = ok; tx.onerror = () => falha(tx.error); });
    alert('Pronto: os dados do app foram apagados deste aparelho.\n\nPara terminar, saia também da conta do Google institucional neste navegador (no Google: foto do perfil → Sair).');
    location.reload();
  }

  /* ---------- seção em Configurações ---------- */
  let elCfg = null;
  function atualizarCfg() {
    if (!elCfg || !elCfg.isConnected) return;
    const n = qtdEnviar();
    elCfg.innerHTML = est.ligado
      ? `<div class="hint" style="margin-bottom:6px">Ligada neste aparelho: <b>${esc(est.email)}</b>${est.gestor ? ' (gestor)' : ''}. ${esc(situacao().replace(/^Drive da instituição: /, ''))}${ultimoErro && !n && !est.precisaLogin && !est.semAcesso ? ' Último erro: ' + esc(textoErro(ultimoErro)) : ''}</div>
         <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${est.semAcesso ? '<button class="sm pri" data-nv="pedir">Pedir acesso</button>' : ''}${est.precisaLogin ? '<button class="sm" data-nv="janela">' + (comChave() ? 'Receber do Drive (entrar no Google)' : 'Entrar pela janela do Google') + '</button>' : ''}<button class="sm danger" data-nv="desligar">Desligar</button><button class="sm danger" data-nv="apagar" title="Para celular trocado, devolvido ou emprestado: envia o que falta e apaga deste aparelho os laudos e as configurações">Sair e apagar deste aparelho</button><span class="hint" data-nv-st></span></div>
         ${htmlCatalogo()}`
      : `<div class="hint" style="margin-bottom:6px">Desligada. Ao ligar, entre com o e-mail funcional (@politec.mt.gov.br): os laudos deste aparelho são copiados para o Drive da instituição, cada laudo salvo passa a ser enviado e os laudos que você salvar em outros aparelhos aparecem aqui. Nada é apagado do aparelho, o app continua funcionando sem internet e o Backup continua valendo.</div>
         ${htmlSemAcesso()}
         <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="sm pri" data-nv="ligar">Ligar e entrar</button>${semAcessoInfo && semAcessoInfo.situacao !== 'pedido' ? '<button class="sm pri" data-nv="pedir">Pedir acesso</button>' : ''}<button class="sm" data-nv="janela" hidden>Entrar pela janela do Google</button><span class="hint" data-nv-st></span></div>`;
    if (typeof cfgTrocouGestor === 'function') cfgTrocouGestor(); // perito e gestor veem partes diferentes das Configurações
  }
  // conta do domínio que o gestor ainda não liberou (resposta de "quem" ao tentar ligar)
  let semAcessoInfo = null;
  function htmlSemAcesso() {
    const q = semAcessoInfo; if (!q) return '';
    const quando = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const txt = q.situacao === 'pedido' ? `Pedido de acesso enviado${q.pedidoEm ? ' em ' + quando(q.pedidoEm) : ''}. Aguarde o gestor aprovar e depois toque de novo em "Ligar e entrar".`
      : q.situacao === 'recusado' ? 'O gestor recusou o pedido de acesso desta conta. Se for engano, fale com ele e peça de novo.'
      : 'Esta conta ainda não está liberada para o app online. Toque em "Pedir acesso": o pedido vai para o gestor, que aprova pelo app.';
    return `<div class="hint" style="margin:0 0 8px;padding:8px 10px;border:1px solid var(--warn);border-radius:8px"><b style="color:var(--warn)">Acesso não autorizado</b> para ${esc(q.email)}. ${esc(txt)} Nada foi enviado ao Drive.</div>`;
  }
  async function pedirAcesso(st) {
    st('Enviando o pedido ao gestor…');
    try {
      const r = await chamar('pedirAcesso', { nome: (typeof cfg === 'object' && cfg.perito) || '', aparelho: aparelho() });
      if (r.situacao === 'autorizado') { semAcessoInfo = null; est.semAcesso = false; await salvarEst(); atualizarCfg(); st('O acesso já está liberado.'); if (est.ligado) enviar(); return; }
      if (semAcessoInfo) Object.assign(semAcessoInfo, r); else semAcessoInfo = Object.assign({ email: est.email }, r);
      atualizarCfg(); st('Pedido enviado. Você pode fechar o app: quando o gestor aprovar, toque em "Ligar e entrar"' + (est.ligado ? ' (com a conta já ligada, o envio recomeça sozinho).' : '.'));
    } catch (e) { st('Não foi possível pedir: ' + e.message + '.'); }
  }
  function htmlCatalogo() {
    const i = est.catInfo;
    const txt = !i ? 'Catálogo da equipe: ainda não publicado.'
      : `Catálogo da equipe: versão ${i.versao}${i.atualizadoEm ? `, de ${new Date(i.atualizadoEm).toLocaleDateString('pt-BR')}` : ''}${i.por ? ` (${esc(i.por)})` : ''}. ${est.catVersao === i.versao ? 'Aplicada neste aparelho.' : 'Não aplicada neste aparelho.'}`;
    return `<div class="hint" style="margin:10px 0 6px">${txt}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${catNovo ? '<button class="sm pri" data-nv="catAplicar">Aplicar o catálogo da equipe</button>' : ''}${est.gestor ? `<button class="sm pri" data-nv="equipe">Laudos da equipe${est.pedidosAcesso ? ` · ${est.pedidosAcesso} pedido(s) de acesso` : ''}</button>` : ''}${est.gestor ? '<button class="sm" data-nv="catPublicar" title="Substâncias, protocolos de exame, textos fixos e listas deste aparelho viram o catálogo da equipe. Cada perito é perguntado antes de aplicar.">Publicar o catálogo deste aparelho para a equipe</button>' : ''}<span class="hint" data-nv-cat></span></div>`;
  }
  function renderCfg(el) {
    elCfg = el; atualizarCfg();
    el.onclick = async e => {
      const b = e.target.closest('[data-nv]'); if (!b) return;
      const st = t => { const s = el.querySelector('[data-nv-st]'); if (s) s.textContent = t; };
      const acao = b.dataset.nv;
      if (acao === 'desligar') { if (await desligar()) atualizarCfg(); return; }
      if (acao === 'apagar') { await sairEApagar(st); return; }
      if (acao === 'pedir') { b.disabled = true; try { if (!con) await conectar('janela'); await pedirAcesso(st); } catch (err) { st('Não foi possível conectar: ' + err.message + '.'); } finally { b.disabled = false; } return; }
      if (acao === 'equipe') { el.closest('dialog')?.close(); abrirEquipe(); return; }
      if (acao === 'catAplicar' || acao === 'catPublicar') {
        const sc = t => { const s = el.querySelector('[data-nv-cat]'); if (s) s.textContent = t; };
        if (acao === 'catAplicar') { await perguntarCatalogo(); if (typeof abrirCfg === 'function' && !catNovo) abrirCfg(); return; }
        if (!confirm('Publicar o catálogo deste aparelho para a equipe?\n\nVão: substâncias, protocolos de exame, textos fixos (diretoria, natureza, destino, balança, espectrômetro, sigla do lacre) e listas (delegados, delegacias, municípios, balanças, espectrômetros, siglas).\nNão vão: nome, cargo, matrícula, cabeçalho, rodapé, brasão e modelos rápidos.\n\nCada perito será perguntado antes de aplicar. A versão anterior fica guardada no Drive. As configurações abertas nesta tela são salvas antes.')) return;
        if (typeof coletarCfg === 'function') { coletarCfg(); await salvarCfg(); configSalva(); }
        b.disabled = true; sc('Publicando…');
        try { const v = await publicarCatalogo(); atualizarCfg(); const s = el.querySelector('[data-nv-cat]'); if (s) s.textContent = `Versão ${v} publicada.`; }
        catch (err) { sc('Não foi possível publicar: ' + err.message + '.'); }
        finally { b.disabled = false; }
        return;
      }
      b.disabled = true;
      try {
        if (acao === 'janela') {
          st('Entre na janela do Google que abriu…');
          if (est.ligado) { fechar(); const c = await conectar('janela'); est.precisaLogin = false; await salvarEst(); atualizarBotao();
            if (await entregarAJanela(c)) { st('Espere a janela do Google avisar que terminou.'); return; }
            st('Conectado. Enviando…'); await enviar(); }
          else { const q = await ligar('janela'); semAcessoInfo = q && q.semAcesso || null; if (q) atualizarCfg(); else st('Cancelado.'); }
        } else { // ligar
          st('Conectando à conta institucional…');
          const q = await ligar('moldura'); semAcessoInfo = q && q.semAcesso || null; if (q) atualizarCfg(); else st('Cancelado.');
        }
      } catch (err) {
        if (err.message === TROCOU) return; // novo toque: a janela foi aberta de novo
        st('Não foi possível conectar: ' + err.message + '.');
        const j = el.querySelector('[data-nv="janela"]'); if (j) j.hidden = false; // reserva: login pela janela (precisa de um toque)
      } finally { b.disabled = false; }
    };
  }

  /* ---------- início ---------- */
  (async () => {
    while (!pronto()) await new Promise(r => setTimeout(r, 300));
    const s = await DB.get('nuvem').catch(() => null);
    if (s) est = Object.assign(est, s);
    lido = true;
    if (!est.ligado) { if (typeof renderLista === 'function') renderLista(); return; } // sem conta: mostra o lembrete de backup, se houver
    if (!est.base) indice.forEach(x => { if (est.pend[x.id] === undefined) baseEst()[x.id] = x.atualizadoEm || 0; }); // versão anterior do app: o que não aguarda envio é o que está no Drive
    if (est.listV !== 2) { est.cursor = 0; est.listV = 2; await salvarEst(); } // uma vez: confere de novo todos os laudos do Drive
    await contarDocs();
    if (typeof renderLista === 'function') renderLista(); // a lista foi montada antes de ler o estado: mostra os selos "☁"
    if (IOS) atualizarBotao(); // o botão de entrar já aparece ao abrir, sem esperar a tentativa automática (até 20 s)
    setTimeout(() => { setStatus(situacao()); enviar(); }, 1500);
  })();
  addEventListener('online', () => agendar(2000));
  // voltou ao app: procura novidades; saiu do app (ou bloqueou a tela): envia já o que falta, antes de o celular pausar o app
  document.addEventListener('visibilitychange', () => { if (!document.hidden) agendar(300); else if (qtdEnviar()) agendar(0); });
  // janela do app ao lado de outra: voltar a ela não muda a visibilidade, só o foco
  addEventListener('focus', () => { if (est.ligado && !enviando && (ultimoErro || est.precisaLogin)) agendar(300); });
  setInterval(() => {
    if (!est.ligado || enviando || document.hidden) return;
    const t = Date.now();
    if (t - ultimaCompleta >= INTERVALO) enviar();
    else if (t - ultimoUso < EM_USO && t - ultimaProcura >= RAPIDO) procurar();
  }, 3000);
  setInterval(() => { if (est.ligado && qtdPend() && typeof renderLembreteBackup === 'function') renderLembreteBackup(); }, 5 * 60000); // sem internet também: avisa quando passar de 1 hora

  return { statusLaudo, pendDesde, salvo, restaurado, excluidos, documento, configSalva, renderCfg, enviar, situacao, abrirEquipe, get estado() { return est; }, get lido() { return lido; } };
})();
