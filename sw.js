// Cache offline do app. Ao publicar uma nova versão, altere VERSAO.
const VERSAO = 'laudos-20261221-2100';
const ESPERA_REDE = 2500; // ms de espera pela rede antes de abrir a cópia do aparelho
const ARQUIVOS = [
  './', './index.html', './listas.js', './estatisticas.js', './nuvem.js', './manifest.webmanifest', './icone-gpe-192.png', './icone-gpe-512.png', './icone-gpe-mascara-192.png', './icone-gpe-mascara-512.png', './icone-gpe-apple-180.png', './modelo/brasao-politec.png',
  './lib/pdfjs/pdf.min.mjs', './lib/pdfjs/pdf.worker.min.mjs',
  './lib/tesseract/tesseract.min.js', './lib/tesseract/worker.min.js', './lib/tesseract/tesseract-core-simd-lstm.wasm.js',
  './lib/tessdata/por.traineddata.gz'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Rede primeiro para a página (pega atualizações, com limite de espera); cache primeiro para as bibliotecas pesadas.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // Leitor de código de barras (iPhone): biblioteca externa guardada no aparelho após o 1º uso.
  if (req.url.startsWith('https://cdn.jsdelivr.net/npm/@zxing/')) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(resp => { if (resp.ok) { const cp = resp.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); } return resp; })));
    return;
  }
  if (new URL(req.url).origin !== location.origin) return;
  const pagina = req.mode === 'navigate' || /\/(index\.html|listas\.js|nuvem\.js|estatisticas\.js|config-local\.js)?$/.test(new URL(req.url).pathname);
  if (pagina) {
    // Rede primeiro, mas sem ficar esperando com sinal fraco: se a rede não responder em ESPERA_REDE ms,
    // abre a cópia guardada no aparelho; a resposta da rede, quando chegar, atualiza a cópia para a próxima abertura.
    const rede = fetch(req).then(r => { if (r.ok) { const cp = r.clone(); return caches.open(VERSAO).then(c => c.put(req, cp)).then(() => r, () => r); } return r; });
    const doAparelho = () => caches.match(req).then(r => r || caches.match('./index.html'));
    e.respondWith(new Promise(resolve => {
      let pronto = false; const usar = r => { if (!pronto && r) { pronto = true; resolve(r); } };
      const t = setTimeout(() => doAparelho().then(usar), ESPERA_REDE); // sem cópia guardada (1º acesso): continua esperando a rede
      rede.then(r => { clearTimeout(t); usar(r); })
        .catch(() => { clearTimeout(t); doAparelho().then(r => usar(r || Response.error())); });
    }));
    e.waitUntil(rede.catch(() => {})); // mantém o service worker ativo até guardar a versão nova
  } else {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(resp => { if (resp.ok) { const cp = resp.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); } return resp; })));
  }
});
