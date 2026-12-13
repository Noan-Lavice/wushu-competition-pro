// Convertit le guide d'utilisation (Markdown) en pages HTML autonomes,
// lisibles sans connexion depuis le menu Démarrer.
//
//   node infrastructure/windows/docs-html.mjs <dossier source> <dossier de sortie>
//
// Les fichiers sont pris dans l'ordre de leur nom (01-…, 02-…) ; le premier
// titre « # » sert de titre de page et d'entrée du sommaire. Les liens entre
// fichiers .md deviennent des liens vers les pages .html.
import { mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { marked } from 'marked';

const [source, output] = process.argv.slice(2).map((p) => (p ? resolve(p) : p));
if (!source || !output) {
  console.error('Usage : node infrastructure/windows/docs-html.mjs <source> <sortie>');
  process.exit(2);
}

const STYLE = `
  body { font-family: "Segoe UI", system-ui, sans-serif; line-height: 1.55; color: #1c1917; margin: 0; background: #fafaf9; }
  header { background: #1c1917; color: #fafaf9; padding: 0.8rem 1.5rem; }
  header a { color: #fbbf24; text-decoration: none; font-weight: 600; }
  main { max-width: 52rem; margin: 0 auto; padding: 1.5rem; background: #fff; min-height: 100vh; }
  h1 { color: #b45309; } h2 { border-bottom: 1px solid #e7e5e4; padding-bottom: 0.2rem; margin-top: 2rem; }
  code { background: #f5f5f4; padding: 0.1rem 0.3rem; border-radius: 4px; }
  pre { background: #f5f5f4; padding: 0.8rem; overflow-x: auto; border-radius: 6px; }
  pre code { padding: 0; }
  table { border-collapse: collapse; width: 100%; margin: 1rem 0; }
  th, td { border: 1px solid #d6d3d1; padding: 0.35rem 0.6rem; text-align: left; vertical-align: top; }
  th { background: #f5f5f4; }
  blockquote { border-left: 4px solid #f59e0b; margin: 1rem 0; padding: 0.2rem 1rem; background: #fffbeb; }
  img { max-width: 100%; border: 1px solid #e7e5e4; }
  nav ol { padding-left: 1.4rem; } nav li { margin: 0.3rem 0; }
  .pied { color: #78716c; font-size: 0.85rem; margin-top: 3rem; }
`;

function escapeHtml(text) {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function page(title, body, version) {
  return `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} : Wushu Competition Pro</title><style>${STYLE}</style></head>
<body><header><a href="index.html">Wushu Competition Pro : guide d'utilisation</a></header>
<main>${body}<p class="pied">Version ${escapeHtml(version)}</p></main></body></html>
`;
}

const version = process.env.WCP_VERSION ?? JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const files = readdirSync(source).filter((f) => f.endsWith('.md')).sort();
if (files.length === 0) throw new Error(`Aucun fichier .md dans ${source}`);
mkdirSync(output, { recursive: true });

const entries = [];
for (const file of files) {
  const markdown = readFileSync(join(source, file), 'utf8');
  const title = (markdown.match(/^#\s+(.+)$/m)?.[1] ?? basename(file, '.md')).trim();
  const html = marked.parse(markdown.replace(/\]\(([^)#\s]+)\.md(#[^)]*)?\)/g, (_m, target, hash) => `](${target}.html${hash ?? ''})`), {
    async: false,
    gfm: true,
  });
  const target = basename(file, extname(file)) + '.html';
  writeFileSync(join(output, target), page(title, html, version));
  entries.push({ title, target });
}

// Images éventuelles (dossier images/ à côté des pages).
const images = join(source, 'images');
if (existsSync(images) && statSync(images).isDirectory()) {
  mkdirSync(join(output, 'images'), { recursive: true });
  for (const image of readdirSync(images)) copyFileSync(join(images, image), join(output, 'images', image));
}

const index = `<h1>Guide d'utilisation</h1>
<p>Ce guide est installé avec le logiciel et se lit sans connexion Internet.</p>
<nav><ol>${entries.map((e) => `<li><a href="${e.target}">${escapeHtml(e.title)}</a></li>`).join('')}</ol></nav>`;
writeFileSync(join(output, 'index.html'), page("Guide d'utilisation", index, version));
console.log(`Guide : ${entries.length} pages écrites dans ${output}`);
