// Cache offline do app. Ao publicar uma nova versão, altere VERSAO.
const VERSAO = 'laudos-20261210-1830';
const ARQUIVOS = [
  './', './index.html', './listas.js', './estatisticas.js', './manifest.webmanifest', './icone-192.png', './icone-512.png', './modelo/brasao-politec.png',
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
// Rede primeiro para a página (pega atualizações); cache primeiro para as bibliotecas pesadas.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // Leitor de código de barras (iPhone): biblioteca externa guardada no aparelho após o 1º uso.
  if (req.url.startsWith('https://cdn.jsdelivr.net/npm/@zxing/')) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(resp => { if (resp.ok) { const cp = resp.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); } return resp; })));
    return;
  }
  if (new URL(req.url).origin !== location.origin) return;
  const pagina = req.mode === 'navigate' || /\/(index\.html|listas\.js|config-local\.js)?$/.test(new URL(req.url).pathname);
  if (pagina) {
    e.respondWith(fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); } return r; })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
  } else {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(resp => { if (resp.ok) { const cp = resp.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); } return resp; })));
  }
});
