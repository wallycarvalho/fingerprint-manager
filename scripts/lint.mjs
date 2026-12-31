import { readdirSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TRACKED = ['build.mjs', 'scripts', 'src', 'test'];
const FORBIDDEN_IN_SRC = [
  { pattern: /\binnerHTML\b/, reason: 'use textContent instead of innerHTML' },
  { pattern: /\beval\s*\(/, reason: 'eval is forbidden' },
  { pattern: /new\s+Function\s*\(/, reason: 'dynamic code generation is forbidden' },
  { pattern: /\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon)\b/, reason: 'no network requests allowed' },
  { pattern: /\b(?:insertAdjacentHTML|outerHTML|document\.write)\b/, reason: 'use textContent / DOM APIs instead of HTML parsing' },
  { pattern: /\b(?:localStorage|sessionStorage)\b/, reason: 'use extension storage, not page storage' },
];

function collectFiles(entry) {
  const fullPath = join(ROOT, entry);
  if (statSync(fullPath).isFile()) return [fullPath];
  return readdirSync(fullPath, { withFileTypes: true }).flatMap((dirent) =>
    collectFiles(join(entry, dirent.name)),
  );
}

const files = TRACKED.flatMap(collectFiles);
const problems = [];

for (const file of files) {
  const display = relative(ROOT, file);
  if (/\.(?:js|mjs)$/.test(file)) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (result.status !== 0) {
      problems.push(`${display}: syntax error\n${result.stderr.trim()}`);
    }
  }
  if (display.startsWith('src') && !display.endsWith('.md')) {
    const text = readFileSync(file, 'utf8');
    for (const rule of FORBIDDEN_IN_SRC) {
      if (rule.pattern.test(text)) {
        problems.push(`${display}: ${rule.reason} (matched ${rule.pattern})`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Lint passed (${files.length} files checked).`);
