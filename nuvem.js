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
   - Word/PDF gerado (etapa 5): uma cópia vai para documentos/<perito> no Drive (mesmo nome: a anterior vai para versoes).
   - A conversa com o Google passa pela "ponte" do servidor (google/servidor), aberta numa moldura oculta;
     se o navegador bloquear a moldura, o perito toca em "Entrar pela janela do Google".
   Usa do app: DB, indice, caso, entradaIndice, setStatus, esc, renderLista, renderForm, atualizarPreviewAgora, ordemLaudos, novoCaso. */
window.Nuvem = (() => {
  const URL_SERVIDOR = 'https://script.google.com/a/macros/politec.mt.gov.br/s/AKfycbx_uOvTEe7XbdrlaPexZd6GIX_KmksvoULcCvnbPFqBMJF3lzyFd5Z3_VbeEchV37hrhg/exec';
  const ORIGENS = /^https:\/\/([a-z0-9-]+\.)*(google\.com|googleusercontent\.com)$/;
  const ESPERA_MOLDURA = 20000, ESPERA_JANELA = 180000, ESPERA_RESPOSTA = 120000;
  // estado guardado no aparelho (chave 'nuvem'): ligado, conta, pendências de envio e exclusão
  const EST0 = { ligado: false, email: '', gestor: false, pend: {}, exc: {}, ultimoEnvio: 0, precisaLogin: false, cursor: 0 };
  let est = JSON.parse(JSON.stringify(EST0));
  const INTERVALO = 2 * 60000;   // com o app aberto e visível, procura novidades a cada 2 minutos
  let ultimaDigitacao = 0;       // não troca o laudo aberto enquanto o perito digita
  addEventListener('input', e => { if (e.target.closest && e.target.closest('#form')) ultimaDigitacao = Date.now(); }, true);
  let con = null;          // conexão aberta: {fonte, origem, el (iframe) ou janela, aberta}
  let abrindo = null;      // promessa da conexão em andamento
  let enviando = false, timer = null, ultimoErro = '';
  const respostas = {}; let nPedido = 0;

  const pronto = () => typeof DB !== 'undefined' && DB.db;
  const salvarEst = () => DB.set('nuvem', est).catch(() => {});
  const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const qtdPend = () => Object.keys(est.pend).length + Object.keys(est.exc).length;
  function aparelho() {
    const u = navigator.userAgent;
    const so = /iPhone|iPad/.test(u) ? 'iPhone/iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'outro';
    const nav = /Edg\//.test(u) ? 'Edge' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Safari/.test(u) ? 'Safari' : '';
    return (so + ' ' + nav).trim();
  }

  /* ---------- conexão com a ponte ---------- */
  addEventListener('message', ev => {
    if (!ORIGENS.test(ev.origin) || !ev.data || typeof ev.data !== 'object') return;
    const d = ev.data;
    if (d.tipo === 'pronto' && abrindo && abrindo.esperando && abrindo.modo === d.modo) {
      abrindo.esperando = false; abrindo.ok({ fonte: ev.source, origem: ev.origin, modo: d.modo, el: abrindo.el });
    } else if (d.tipo === 'resposta' && con && ev.source === con.fonte && respostas[d.id]) {
      const r = respostas[d.id]; delete respostas[d.id]; clearTimeout(r.t); r.ok(d.r);
    }
  });
  function fechar() {
    if (con) { try { con.modo === 'janela' ? con.el.close() : con.el.remove(); } catch (e) {} }
    con = null;
  }
  // modo 'moldura' (automático) ou 'janela' (precisa ser chamado direto do toque do perito)
  function conectar(modo) {
    if (con && (con.modo === 'moldura' || !con.el.closed)) return Promise.resolve(con);
    if (abrindo) return abrindo.p;
    fechar();
    const a = { modo, esperando: true };
    a.p = new Promise((ok, falha) => {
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
  // iPhone/iPad (e navegadores que bloqueiam a moldura): depois da 1ª falha nesta abertura do app,
  // não tenta mais a moldura; o perito toca em "Entrar no Google" e a janela fica aberta enquanto o app está aberto.
  let molduraFalhou = false;
  async function chamar(acao, dados) {
    if (molduraFalhou && !(con && con.modo === 'janela' && !con.el.closed)) throw new Error('Entre com a janela do Google');
    const c = await conectar('moldura').catch(e => { if (/não deixou conectar/.test(e.message)) molduraFalhou = true; throw e; });
    if (c.modo === 'janela' && c.el.closed) { con = null; throw new Error('a janela do Google foi fechada'); }
    const r = await new Promise((ok, falha) => {
      const id = ++nPedido;
      respostas[id] = { ok, t: setTimeout(() => { delete respostas[id]; fechar(); falha(new Error('o Google não respondeu')); }, ESPERA_RESPOSTA) };
      c.fonte.postMessage({ tipo: 'pedido', id, acao, dados }, c.origem);
    });
    if (!r || !r.ok) throw new Error((r && r.erro) || 'erro no servidor');
    return r.r;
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
    await trocarSrc(copia, async v => { if (!v.startsWith('data:image/')) return; const h = await hash(v); fotos[h] = v; return REF + h; });
    return { copia, fotos };
  }
  async function enviarFotos(fotos) {
    const hs = Object.keys(fotos); if (!hs.length) return;
    const r = await chamar('fotosFaltando', { hashes: hs });
    for (const h of r.faltando || []) await chamar('fotoSalvar', { hash: h, dados: fotos[h] });
  }
  async function comFotos(c, local, dono) { // laudo recebido: põe as fotos de volta (reaproveita as que já estão no aparelho)
    const daqui = {};
    if (local) await trocarSrc(JSON.parse(JSON.stringify(local)), async v => { if (v.startsWith('data:image/')) daqui[await hash(v)] = v; });
    await trocarSrc(c, async v => {
      if (!v.startsWith(REF)) return;
      const h = v.slice(REF.length);
      if (daqui[h]) return daqui[h];
      const r = await chamar('fotoLer', { hash: h, dono });
      return r && r.dados ? (daqui[h] = r.dados) : '';
    });
    return c;
  }

  /* ---------- Word/PDF gerado (etapa 5): cópia em documentos/<perito>; sem internet, espera na fila do aparelho ---------- */
  const paraBase64 = blob => new Promise((ok, falha) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = () => falha(fr.error); fr.readAsDataURL(blob); });
  async function documento(blob, nome) {
    if (!est.ligado || !blob || !nome) return;
    const fila = (await DB.get('nuvemDocs').catch(() => null)) || [];
    fila.push({ nome, blob }); await DB.set('nuvemDocs', fila).catch(() => {});
    agendar(1000);
  }
  async function enviarDocumentos() {
    let n = 0;
    for (;;) {
      const fila = (await DB.get('nuvemDocs')) || [];
      if (!fila.length) return n;
      const d = fila[0];
      await chamar('documentoSalvar', { nome: d.nome, dados: await paraBase64(d.blob), aparelho: aparelho() });
      const f2 = (await DB.get('nuvemDocs')) || []; f2.shift(); await DB.set('nuvemDocs', f2); n++;
    }
  }

  /* ---------- dados pessoais (etapa 7): nome, cargo, matrícula, tratamento e cabeçalho/rodapé do perito ---------- */
  const PESSOAIS = ['perito', 'cargo', 'matricula', 'peritoGenero', 'orgLinhas', 'endLinhas', 'missaoTitulo', 'missaoTexto', 'cor', 'logo', 'logoW', 'logoH'];
  const meusDados = () => Object.fromEntries(PESSOAIS.map(k => [k, cfg[k] ?? '']));
  let pessoalVisto = 0;
  async function aplicarPessoais(d) {
    PESSOAIS.forEach(k => { if (k in d) cfg[k] = d[k]; });
    await salvarCfg(); if (typeof renderMarca === 'function') renderMarca();
    if (typeof atualizarPreviewAgora === 'function') atualizarPreviewAgora();
  }
  async function enviarPessoais() {
    if (!String(cfg.perito || '').trim()) return;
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
  function configSalva() { if (est.ligado) { est.pessoalPend = true; salvarEst(); agendar(2000); } }

  /* ---------- envio ---------- */
  function situacao() {
    if (!est.ligado) return '';
    const n = qtdPend();
    if (est.precisaLogin) return `Drive da instituição: toque em "Entrar no Google" para enviar e receber os laudos.${n ? ` ${n} laudo(s) aguardando envio.` : ''}`;
    if (n) return `Drive da instituição: ${n} laudo(s) aguardando envio${navigator.onLine ? '' : ' (sem internet)'}.`;
    return est.ultimoEnvio ? `Laudos no aparelho e no Drive da instituição (último envio às ${hora(est.ultimoEnvio)}).` : 'Laudos no aparelho e no Drive da instituição.';
  }
  function agendar(ms) { clearTimeout(timer); if (est.ligado) timer = setTimeout(enviar, ms); }
  async function enviar(soEnvio) {
    if (!est.ligado || enviando || !pronto()) return;
    if (soEnvio && !qtdPend() && !est.pessoalPend) return;
    if (!navigator.onLine) { if (qtdPend()) setStatus(situacao()); return; }
    enviando = true; let n = 0, recebidos = 0;
    try {
      for (const id of Object.keys(est.pend)) {
        const quando = est.pend[id], c = await DB.get('caso:' + id);
        if (c) {
          const { copia, fotos } = await semFotos(c);
          await enviarFotos(fotos);
          await chamar('salvar', { id, caso: copia, atualizadoEm: c.atualizadoEm || 0, resumo: entradaIndice(c), aparelho: aparelho() });
        }
        if (est.pend[id] === quando) delete est.pend[id]; // alterado de novo durante o envio: fica para a próxima
        n++; await salvarEst();
      }
      for (const id of Object.keys(est.exc)) {
        await chamar('excluir', { id, atualizadoEm: est.exc[id], aparelho: aparelho() });
        delete est.exc[id]; n++; await salvarEst();
      }
      n += await enviarDocumentos();
      if (est.pessoalPend) { await enviarPessoais(); est.pessoalPend = false; await salvarEst(); }
      if (!soEnvio) await receberPessoais();
      if (!soEnvio) recebidos = await receber();
      est.precisaLogin = false; ultimoErro = '';
      if (n || recebidos) { est.ultimoEnvio = Date.now(); await salvarEst(); }
      if (n || recebidos) setStatus(situacao() + (recebidos ? ` ${recebidos} laudo(s) atualizado(s) de outro aparelho.` : ''));
    } catch (e) {
      ultimoErro = e.message;
      if (/não deixou conectar|bloqueou|login|conta|Entre com/.test(e.message)) est.precisaLogin = true;
      await salvarEst();
      setStatus(situacao() + (est.precisaLogin ? '' : ' Erro: ' + e.message));
      agendar(120000); // tenta de novo em 2 minutos
    } finally {
      enviando = false;
      if (con && con.modo === 'janela' && !qtdPend() && !molduraFalhou) fechar(); // a janela de login só fica aberta enquanto precisa
      atualizarCfg(); atualizarBotao();
      if (qtdPend() && !ultimoErro) agendar(3000);
    }
  }

  /* Traz o que mudou no Drive desde a última vez (laudos do próprio perito, salvos em outro aparelho). */
  async function receber() {
    const r = await chamar('listar', { desde: est.cursor || 0 });
    let n = 0, mudouLista = false, mudouAberto = false, adiar = false;
    for (const it of r.itens || []) {
      if (est.pend[it.id] || est.exc[it.id]) continue; // há mudança daqui ainda não enviada: ela é que vai ao servidor primeiro
      const local = await DB.get('caso:' + it.id);
      const tLocal = local ? (local.atualizadoEm || 0) : -1;
      const aberto = typeof caso !== 'undefined' && caso && caso.id === it.id;
      if (aberto && Date.now() - ultimaDigitacao < 15000) { adiar = true; continue; } // perito digitando: este laudo fica para a próxima rodada
      if (aberto && (caso.atualizadoEm || 0) > it.atualizadoEm) continue;
      if (it.excluido) {
        if (!local || tLocal > it.atualizadoEm) continue;
        await DB.del('caso:' + it.id);
        indice = indice.filter(x => x.id !== it.id); mudouLista = true; n++;
        if (aberto) mudouAberto = 'excluido';
        continue;
      }
      if (tLocal >= it.atualizadoEm) continue;
      const l = await chamar('ler', { id: it.id });
      if (!l || !l.existe || l.excluido || !l.caso) continue;
      await comFotos(l.caso, local);
      await DB.set('caso:' + it.id, l.caso);
      const e = entradaIndice(l.caso), i = indice.findIndex(x => x.id === it.id);
      if (i >= 0) indice[i] = e; else indice.unshift(e);
      mudouLista = true; n++;
      if (aberto) mudouAberto = l.caso;
    }
    if (mudouLista) await DB.set('indice', indice);
    if (!adiar) { est.cursor = r.agora || est.cursor; await salvarEst(); } else agendar(20000);
    if (mudouAberto === 'excluido') {
      if (indice.length) await abrirCaso(ordemLaudos()[0].id); else { caso = novoCaso(); caso._vazio = true; renderForm(); atualizarPreviewAgora(); }
    } else if (mudouAberto) { caso = mudouAberto; renderForm(); atualizarPreviewAgora(); }
    if (mudouLista) renderLista();
    return n;
  }

  /* ---------- ganchos chamados pelo app ---------- */
  function salvo(c) { // laudo gravado neste aparelho
    if (!est.ligado || !c || !c.id) return;
    est.pend[c.id] = c.atualizadoEm || Date.now(); delete est.exc[c.id];
    salvarEst(); agendar(5000);
  }
  function excluidos(ids) {
    if (!est.ligado) return;
    const agora = Date.now();
    ids.forEach(id => { delete est.pend[id]; est.exc[id] = agora; });
    salvarEst(); agendar(3000);
  }

  /* ---------- ligar / desligar (Configurações) ---------- */
  async function ligar(modo) {
    const quem = await (async () => { await conectar(modo); return chamar('quem'); })();
    const n = indice.length;
    if (n && !confirm(`Conectado como ${quem.email}.\n\nCopiar ${n === 1 ? 'o laudo' : `os ${n} laudos`} deste aparelho para o Drive da instituição?\n\nNada é apagado do aparelho. Daqui em diante, cada laudo salvo também é enviado, e os seus laudos de outros aparelhos aparecem aqui.`)) {
      fechar(); return null;
    }
    est = Object.assign(est, { ligado: true, email: quem.email, gestor: !!quem.gestor, precisaLogin: false, cursor: 0 });
    indice.forEach(x => { if (!(x.id in est.pend)) est.pend[x.id] = x.atualizadoEm || 0; });
    await salvarEst();
    try { await pessoaisAoLigar(); pessoalVisto = Date.now(); } catch (e) {}
    enviar();
    return quem;
  }
  async function desligar() {
    if (!confirm('Desligar a conta institucional neste aparelho?\n\nOs laudos continuam no aparelho e as cópias já enviadas continuam no Drive. Os próximos laudos salvos não serão mais enviados.')) return false;
    clearTimeout(timer); fechar();
    est = JSON.parse(JSON.stringify(EST0)); atualizarBotao();
    await salvarEst(); setStatus('Dados salvos apenas neste aparelho.');
    return true;
  }

  /* ---------- botão "Entrar no Google" na barra do topo (aparece só quando precisa de um toque para entrar) ---------- */
  let elBotao = null;
  function atualizarBotao() {
    const mostrar = est.ligado && est.precisaLogin;
    if (!elBotao && mostrar) {
      const cfgBtn = document.getElementById('bCfg'); if (!cfgBtn) return;
      elBotao = document.createElement('button');
      elBotao.type = 'button'; elBotao.className = 'pri'; elBotao.hidden = true;
      elBotao.textContent = 'Entrar no Google';
      elBotao.title = 'Entrar na conta institucional para enviar e receber os laudos do Drive da instituição';
      elBotao.onclick = entrarPelaJanela;
      cfgBtn.before(elBotao);
    }
    if (elBotao && elBotao.hidden !== !mostrar) { elBotao.hidden = !mostrar; if (typeof medirTopo === 'function') requestAnimationFrame(medirTopo); }
  }
  async function entrarPelaJanela() { // precisa ser chamado direto do toque do perito
    fechar();
    const p = conectar('janela');
    setStatus('Entre na janela do Google que abriu…');
    try { await p; est.precisaLogin = false; await salvarEst(); atualizarBotao(); setStatus('Conectado. Enviando…'); await enviar(); }
    catch (e) { setStatus('Não foi possível entrar: ' + e.message + '.'); }
  }

  /* ---------- seção em Configurações ---------- */
  let elCfg = null;
  function atualizarCfg() {
    if (!elCfg || !elCfg.isConnected) return;
    const n = qtdPend();
    elCfg.innerHTML = est.ligado
      ? `<div class="hint" style="margin-bottom:6px">Ligada neste aparelho: <b>${esc(est.email)}</b>${est.gestor ? ' (gestor)' : ''}. ${esc(situacao().replace(/^Drive da instituição: /, ''))}${ultimoErro && !est.precisaLogin ? ' Último erro: ' + esc(ultimoErro) : ''}</div>
         <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${n ? '<button class="sm pri" data-nv="enviar">Enviar agora</button>' : ''}${est.precisaLogin ? '<button class="sm" data-nv="janela">Entrar pela janela do Google</button>' : ''}<button class="sm danger" data-nv="desligar">Desligar</button><span class="hint" data-nv-st></span></div>`
      : `<div class="hint" style="margin-bottom:6px">Desligada. Ao ligar, entre com o e-mail funcional (@politec.mt.gov.br): os laudos deste aparelho são copiados para o Drive da instituição, cada laudo salvo passa a ser enviado e os laudos que você salvar em outros aparelhos aparecem aqui. Nada é apagado do aparelho, o app continua funcionando sem internet e o Backup continua valendo.</div>
         <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="sm pri" data-nv="ligar">Ligar e entrar</button><button class="sm" data-nv="janela" hidden>Entrar pela janela do Google</button><span class="hint" data-nv-st></span></div>`;
  }
  function renderCfg(el) {
    elCfg = el; atualizarCfg();
    el.onclick = async e => {
      const b = e.target.closest('[data-nv]'); if (!b) return;
      const st = t => { const s = el.querySelector('[data-nv-st]'); if (s) s.textContent = t; };
      const acao = b.dataset.nv;
      if (acao === 'desligar') { if (await desligar()) atualizarCfg(); return; }
      if (acao === 'enviar') { est.precisaLogin = false; st('Enviando…'); await enviar(); return; }
      b.disabled = true;
      try {
        if (acao === 'janela') {
          st('Entre na janela do Google que abriu…');
          if (est.ligado) { fechar(); await conectar('janela'); est.precisaLogin = false; await salvarEst(); atualizarBotao(); st('Conectado. Enviando…'); await enviar(); }
          else { const q = await ligar('janela'); if (q) atualizarCfg(); else st('Cancelado.'); }
        } else { // ligar
          st('Conectando à conta institucional…');
          const q = await ligar('moldura'); if (q) atualizarCfg(); else st('Cancelado.');
        }
      } catch (err) {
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
    if (!est.ligado) return;
    setTimeout(() => { setStatus(situacao()); enviar(); }, 1500);
  })();
  addEventListener('online', () => agendar(2000));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) agendar(1500); }); // voltou ao app: procura novidades
  setInterval(() => { if (est.ligado && !enviando && !document.hidden) enviar(); }, INTERVALO);

  return { salvo, excluidos, documento, configSalva, renderCfg, enviar, situacao, get estado() { return est; } };
})();
