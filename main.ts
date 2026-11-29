// BANGUN! Physics Sandbox Lab — the hand-in program (Node 22, standard
// library only). The game itself is the game/ folder beside this file: plain
// static files a desktop browser loads fully offline. This program copies
// game/ and screenshots/ into the output directory and writes dossier.json
// there with the vendored make.fun library.
//
// The output directory is a mount point in the grader, so it is never
// removed itself — only its CONTENTS are cleared (removing the directory
// throws EBUSY and the run dies before any work happens).
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it:    node serve.ts   →   http://localhost:8080

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Clear the output's contents only — never the directory itself.
mkdirSync(out, { recursive: true });
for (const child of readdirSync(out)) {
  rmSync(join(out, child), { recursive: true, force: true });
}

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps for this competition: they refuse an entry the
// scorer would refuse, before it ever leaves the machine.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('main.ts: dossier.json written to ' + out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every refusal we can
  // find ourselves, so one local run shows everything that needs fixing.
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

// ---- dossier refusal reporting -------------------------------------------
// buildDossier throws on the FIRST problem it meets. The helpers below walk
// the same ground it walks — the game/ tree and the screenshots/ folder —
// and collect every refusal at once: cap breaches with the measured number,
// missing pieces, and files that break a format rule.

import { closeSync, lstatSync, openSync, readSync } from 'node:fs';

const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function listDir(path: string, shown: string, found: string[]): { name: string }[] {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    found.push('dossier: ' + shown + ' cannot be read');
    return [];
  }
}

/** Every refusal in the game/ tree: entry count, byte total, path lengths, the index page. */
function gameTreeRefusals(dir: string, caps: DossierCaps, found: string[]): void {
  const treeDir = join(dir, 'game');
  if (!isDir(treeDir)) {
    found.push('dossier: game/ is missing or not a directory');
    return;
  }
  const maxEntries = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPath = caps.game_path_max_bytes ?? 1000;
  let entries = 0;
  let totalBytes = 0;
  let indexBytes: number | null = null;
  const stack: string[] = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    const shown = rel === '' ? 'game/' : 'game/' + rel + '/';
    for (const entry of listDir(rel === '' ? treeDir : join(treeDir, rel), shown, found)) {
      const path = rel === '' ? entry.name : rel + '/' + entry.name;
      entries += 1;
      const pathBytes = Buffer.byteLength(path);
      if (pathBytes > maxPath) {
        found.push('dossier cap: game/' + path + ' is a path of ' + pathBytes + ' bytes (max ' + maxPath + ')');
      }
      const stat = lstatSync(join(treeDir, path));
      if (stat.isDirectory()) {
        stack.push(path);
      } else if (stat.isFile()) {
        totalBytes += stat.size;
        if (path === 'index.html') indexBytes = stat.size;
      } else {
        found.push('dossier: game/' + path + ' is a link or special file (plain files and directories only)');
      }
    }
  }
  if (entries > maxEntries) {
    found.push('dossier cap: game/ has ' + entries + ' files and directories (max ' + maxEntries + ')');
  }
  if (totalBytes > maxBytes) {
    found.push('dossier cap: game/ files come to ' + totalBytes + ' bytes (max ' + maxBytes + ')');
  }
  if (indexBytes === null) {
    found.push('dossier: game/index.html is missing (the page a browser opens, at game/ root)');
  } else if (indexBytes > 1048576) {
    found.push('dossier cap: game/index.html is ' + indexBytes + ' bytes (max 1,048,576)');
  }
}

/** Every refusal in screenshots/: count, per-file size, names, PNG/JPEG magic. */
function screenshotRefusals(dir: string, caps: DossierCaps, found: string[]): void {
  const shotsDir = join(dir, 'screenshots');
  if (!isDir(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory');
    return;
  }
  const maxShots = caps.screenshots?.max ?? 4;
  const maxBytes = caps.screenshots?.max_bytes ?? 262144;
  const shots = listDir(shotsDir, 'screenshots/', found)
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
  if (shots.length === 0) {
    found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  }
  if (shots.length > maxShots) {
    found.push('dossier cap: screenshots/ has ' + shots.length + ' files (max ' + maxShots + '): ' + shots.join(', '));
  }
  for (const name of shots) {
    const path = join(shotsDir, name);
    if (!IMAGE_NAME.test(name)) {
      found.push('dossier: screenshots/' + name + ': a name is letters, digits and . _ -, 1 to 128 characters');
    }
    const bytes = lstatSync(path).size;
    if (bytes > maxBytes) {
      found.push('dossier cap: screenshots/' + name + ' is ' + bytes + ' bytes (max ' + maxBytes + ')');
    }
    const head = Buffer.alloc(8);
    const fd = openSync(path, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!head.equals(PNG_MAGIC) && !isJpeg) {
      found.push('dossier: screenshots/' + name + ' is neither a PNG nor a JPEG');
    }
  }
}

/** The full stderr report for a refused dossier: every refusal, then buildDossier's own words. */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const found: string[] = [];
  try {
    gameTreeRefusals(dir, caps, found);
    screenshotRefusals(dir, caps, found);
  } catch {
    // A file vanished mid-walk; buildDossier's own message below still names the refusal.
  }
  if (found.length === 0) return 'main.ts: no dossier.json written: ' + err.message;
  return [
    'main.ts: no dossier.json written: buildDossier refuses this entry (' + found.length + (found.length === 1 ? ' reason' : ' reasons') + '):',
    ...found.map((line) => '  ' + line),
    '(buildDossier stopped at the first it met: ' + err.message + ')',
  ].join('\n');
}
