const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ASSETS = path.join(DIST, 'assets');

if (fs.existsSync(DIST)) {
  fs.rmSync(DIST, { recursive: true, force: true });
}
fs.mkdirSync(ASSETS, { recursive: true });

const targets = [
  { name: 'customer-pwa', src: path.join(ROOT, 'customer-pwa', 'index.html'), outHtml: 'customer-pwa.html' },
  { name: 'restaurant-kds', src: path.join(ROOT, 'restaurant-kds', 'index.html'), outHtml: 'restaurant-kds.html' },
  { name: 'restaurant-cardapio', src: path.join(ROOT, 'restaurant-admin', 'cardapio.html'), outHtml: 'restaurant-cardapio.html' },
  { name: 'superadmin', src: path.join(ROOT, 'superadmin', 'index.html'), outHtml: 'superadmin.html' },
  { name: 'driver-app', src: path.join(ROOT, 'driver-app', 'index.html'), outHtml: 'driver-app.html' }
];

for (const t of targets) {
  let html = fs.readFileSync(t.src, 'utf8');
  const babelRegex = /<script\s+type=["']text\/babel["']\s*>([\s\S]*?)<\/script>/i;
  const match = html.match(babelRegex);

  if (!match) {
    console.warn(`⚠️ Nenhum <script type="text/babel"> encontrado em ${t.name}`);
    fs.writeFileSync(path.join(DIST, t.outHtml), html);
    continue;
  }

  const jsxSource = match[1];
  const result = esbuild.transformSync(jsxSource, {
    loader: 'jsx',
    minify: true,
    target: ['es2020'],
    jsx: 'transform'
  });

  const hash = crypto.createHash('sha256').update(result.code).digest('hex').slice(0, 8);
  const jsFileName = `${t.name}.${hash}.js`;
  fs.writeFileSync(path.join(ASSETS, jsFileName), result.code);

  // Remover @babel/standalone do HTML compilado
  html = html.replace(/<script\s+src=["']https:\/\/unpkg\.com\/@babel\/standalone\/babel\.min\.js["']\s*><\/script>\s*/gi, '');

  // Adicionar defer aos scripts de terceiros no head (mantendo ordem de execução antes do bundle)
  html = html.replace(/<script\s+src=["'](https:\/\/[^"']+)["']\s*><\/script>/gi, (full, url) => {
    // Tailwind JIT precisa rodar cedo ou com defer; todos em defer preservam ordem exata!
    return `<script src="${url}" defer></script>`;
  });

  // Substituir bloco inline JSX pelo bundle pré-compilado com hash e defer
  html = html.replace(babelRegex, `<script src="/assets/${jsFileName}" defer></script>`);

  fs.writeFileSync(path.join(DIST, t.outHtml), html);
  const origKB = Math.round(jsxSource.length / 1024);
  const minKB = Math.round(result.code.length / 1024);
  console.log(`✅ ${t.name}: ${origKB} KB JSX -> ${minKB} KB JS minificado (/assets/${jsFileName})`);
}
