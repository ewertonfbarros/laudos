// Cache offline do app. Ao mudar um arquivo de ARQUIVOS (bibliotecas, ícones), altere VERSAO.
// Os arquivos de PAGINA não precisam: a cada abertura o app busca o conjunto deles na rede.
const VERSAO = 'laudos-20261227-0030';
const ESPERA_REDE = 2500; // ms de espera pela rede antes de abrir a cópia do aparelho
/* Página, estilos e scripts formam um CONJUNTO: são buscados juntos, guardados juntos e usados juntos, para nunca abrir o app com
   uma parte nova e outra antiga. Cada conjunto tem o seu próprio cache, que só vale depois de completo (marca CHEIO). */
const PAGINA = ['./index.html', './estilo.css', './listas.js', './configuracoes.js', './acoes-laudos.js', './backup.js', './requisicao.js', './arquivos.js', './fonte-pdf.js', './estatisticas.js', './nuvem.js'];
const CONJUNTO = VERSAO + '-pagina-', CHEIO = './__completo';
const ARQUIVOS = [
  './manifest.webmanifest', './icone-gpe-192.png', './icone-gpe-512.png', './icone-gpe-mascara-192.png', './icone-gpe-mascara-512.png', './icone-gpe-apple-180.png', './modelo/brasao-politec.png',
  './lib/pdfjs/pdf.min.mjs', './lib/pdfjs/pdf.worker.min.mjs',
  './lib/tesseract/tesseract.min.js', './lib/tesseract/worker.min.js', './lib/tesseract/tesseract-core-simd-lstm.wasm.js',
  './lib/zxing/zxing.min.js',
  './lib/tessdata/por.traineddata.gz'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => buscarConjunto()).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO && !k.startsWith(CONJUNTO)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const endereco = p => new URL(p, self.registration.scope).href;
// conjuntos completos guardados no aparelho, do mais novo para o mais antigo
async function conjuntos() {
  const ks = (await caches.keys()).filter(k => k.startsWith(CONJUNTO)).sort((a, b) => b.slice(CONJUNTO.length) - a.slice(CONJUNTO.length)), bons = [];
  for (const k of ks) if (await (await caches.open(k)).match(endereco(CHEIO))) bons.push(k);
  return bons;
}
// Busca o conjunto na rede e guarda, se mudou. Devolve o nome do cache; falha se faltar algum arquivo.
let buscando = null;
function buscarConjunto() { return buscando || (buscando = buscarJa().finally(() => { buscando = null; })); }
const baixarTudo = () => Promise.all(PAGINA.map(p => fetch(endereco(p), { cache: 'no-cache' }).then(async r => {
  if (!r.ok) throw new Error(p + ': ' + r.status);
  return { url: endereco(p), tipo: r.headers.get('content-type') || '', texto: await r.text() }; // o arquivo inteiro já chegou
})));
const iguais = (a, b) => a.every((x, i) => x.texto === b[i].texto);
async function buscarJa() {
  let novos = await baixarTudo();
  const [atual] = await conjuntos();
  if (atual) {
    const c = await caches.open(atual);
    const guardados = await Promise.all(novos.map(async n => { const r = await c.match(n.url); return { texto: r ? await r.text() : null }; }));
    if (iguais(novos, guardados)) return atual;
  }
  // Versão nova: confere de novo, porque a publicação pode ter acontecido no meio da busca (o que não mudou não é baixado outra vez)
  for (let i = 0; ; i++) {
    const outra = await baixarTudo();
    if (iguais(novos, outra)) break;
    if (i === 2) throw new Error('arquivos mudando durante a busca');
    novos = outra;
  }
  const nome = CONJUNTO + Date.now(), c = await caches.open(nome);
  for (const n of novos) await c.put(n.url, new Response(n.texto, { headers: { 'Content-Type': n.tipo } }));
  await c.put(endereco(CHEIO), new Response('1'));
  // guarda também o anterior: uma página que acabou de abrir pode ainda estar usando
  const bons = await conjuntos(), ks = await caches.keys();
  await Promise.all(ks.filter(k => k.startsWith(CONJUNTO) && !bons.slice(0, 2).includes(k)).map(k => caches.delete(k)));
  return nome;
}

const conjuntoDe = {}; // aba -> conjunto com que ela abriu
let ultimo = '';
async function abrirPagina(req, aba, rede) {
  let nome = await Promise.race([rede.catch(() => ''), new Promise(ok => setTimeout(ok, ESPERA_REDE, ''))]);
  if (!nome) [nome] = await conjuntos();                // rede lenta ou sem internet: abre a cópia do aparelho, inteira
  if (!nome) nome = await rede.catch(() => '');         // ainda sem cópia (1º acesso): continua esperando a rede
  if (!nome) return fetch(req);
  if (aba) conjuntoDe[aba] = nome;
  ultimo = nome;
  return (await caches.open(nome)).match(endereco('./index.html'));
}
async function parteDaPagina(req, aba) {
  const nome = conjuntoDe[aba] || ultimo || (await conjuntos())[0];
  const r = nome && await (await caches.open(nome)).match(endereco(new URL(req.url).pathname));
  return r || fetch(req);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const eh = p => url.pathname === new URL(endereco(p)).pathname;
  if (req.mode === 'navigate') {
    if (!eh('./') && !eh('./index.html')) return; // outra página do site: direto na rede
    const rede = buscarConjunto();
    e.respondWith(abrirPagina(req, e.resultingClientId, rede));
    e.waitUntil(rede.catch(() => {})); // mantém o service worker ativo até guardar a versão nova
  } else if (PAGINA.some(eh)) {
    e.respondWith(parteDaPagina(req, e.clientId));
  } else if (eh('./config-local.js')) { // só existe na cópia usada no computador: rede primeiro
    e.respondWith(fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); } return r; })
      .catch(() => caches.match(req).then(r => r || new Response('', { status: 404 }))));
  } else {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(resp => { if (resp.ok) { const cp = resp.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); } return resp; })));
  }
});
