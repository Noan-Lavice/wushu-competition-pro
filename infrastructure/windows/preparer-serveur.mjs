// Prépare le dossier du serveur pour l'installateur Windows : un node_modules
// « à plat » (sans liens symboliques, que l'installateur ne sait pas copier),
// réduit aux seuls paquets utiles à l'exécution.
//
//   node infrastructure/windows/preparer-serveur.mjs <dossier de sortie>
//
// Deux déploiements pnpm sont comparés :
//  - référence : `pnpm deploy --legacy` sans installation automatique des
//    dépendances « pairs » facultatives (prisma, typescript…) : l'ensemble
//    exact des paquets nécessaires, mais rangé avec des liens symboliques ;
//  - sortie : `pnpm deploy` avec node-linker=hoisted (dossiers réels).
// Les paquets de la sortie absents de la référence sont retirés.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const repoRoot = resolve(import.meta.dirname, '..', '..');
const output = process.argv[2] ? resolve(process.argv[2]) : null;
if (!output) {
  console.error('Usage : node infrastructure/windows/preparer-serveur.mjs <dossier de sortie>');
  process.exit(2);
}

function pnpm(args) {
  const command = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  execFileSync(command, args, { cwd: repoRoot, stdio: 'inherit', shell: process.platform === 'win32' });
}

function readPackage(dir) {
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    return pkg.name && pkg.version ? `${pkg.name}@${pkg.version}` : null;
  } catch {
    return null;
  }
}

/** Dossiers de paquets directement sous un node_modules (y compris @portée/nom). */
function packageDirs(nodeModules) {
  if (!existsSync(nodeModules)) return [];
  const dirs = [];
  for (const entry of readdirSync(nodeModules)) {
    if (entry.startsWith('.')) continue;
    const full = join(nodeModules, entry);
    if (entry.startsWith('@')) {
      for (const sub of readdirSync(full)) dirs.push(join(full, sub));
    } else {
      dirs.push(full);
    }
  }
  return dirs;
}

/** Paquets réels (non liens) du déploiement de référence. */
function referenceSet(dir) {
  const set = new Set();
  const store = join(dir, 'node_modules', '.pnpm');
  for (const entry of existsSync(store) ? readdirSync(store) : []) {
    for (const pkgDir of packageDirs(join(store, entry, 'node_modules'))) {
      if (lstatSync(pkgDir).isSymbolicLink()) continue;
      const id = readPackage(pkgDir);
      if (id) set.add(id);
    }
  }
  for (const pkgDir of packageDirs(join(dir, 'node_modules'))) {
    if (lstatSync(pkgDir).isSymbolicLink()) continue;
    const id = readPackage(pkgDir);
    if (id) set.add(id);
  }
  return set;
}

function prune(nodeModules, allowed, found, removed) {
  for (const pkgDir of packageDirs(nodeModules)) {
    const stat = lstatSync(pkgDir);
    if (stat.isSymbolicLink()) throw new Error(`Lien symbolique inattendu : ${pkgDir}`);
    const id = readPackage(pkgDir);
    if (!id || !allowed.has(id)) {
      rmSync(pkgDir, { recursive: true, force: true });
      removed.push(id ?? pkgDir);
      continue;
    }
    found.add(id);
    prune(join(pkgDir, 'node_modules'), allowed, found, removed);
  }
  // Portées vidées.
  for (const entry of existsSync(nodeModules) ? readdirSync(nodeModules) : []) {
    const full = join(nodeModules, entry);
    if (entry.startsWith('@') && readdirSync(full).length === 0) rmSync(full, { recursive: true });
  }
}

// La référence est créée à côté de la sortie, sur le même disque que le dépôt :
// sous Windows, `pnpm deploy --legacy` échoue (ENOENT) quand le dossier de
// déploiement est sur un autre lecteur (C:\…\Temp alors que le dépôt est sur D:).
mkdirSync(dirname(output), { recursive: true });
const reference = mkdtempSync(`${output}-reference-`);
try {
  rmSync(output, { recursive: true, force: true });
  pnpm(['--filter', '@wcp/server', 'deploy', '--prod', '--legacy', '--config.auto-install-peers=false', reference]);
  pnpm([
    '--filter', '@wcp/server', 'deploy', '--prod',
    '--config.inject-workspace-packages=true', '--config.node-linker=hoisted', output,
  ]);
  const allowed = referenceSet(reference);
  const found = new Set();
  const removed = [];
  // Métadonnées pnpm et liens .bin : inutiles à l'exécution.
  for (const entry of readdirSync(join(output, 'node_modules'))) {
    if (entry.startsWith('.')) rmSync(join(output, 'node_modules', entry), { recursive: true, force: true });
  }
  prune(join(output, 'node_modules'), allowed, found, removed);
  const missing = [...allowed].filter((id) => !found.has(id));
  console.log(`Paquets conservés : ${found.size} ; retirés : ${removed.length}`);
  if (removed.length > 0) console.log(`Retirés : ${removed.sort().join(', ')}`);
  if (missing.length > 0) {
    console.error(`Paquets nécessaires absents de la sortie : ${missing.join(', ')}`);
    process.exit(1);
  }
} finally {
  rmSync(reference, { recursive: true, force: true });
}
