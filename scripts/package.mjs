// Zips dist/chrome and dist/firefox for store upload. Uses the system `zip`
// utility; the build itself stays dependency-free.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');

for (const target of ['chrome', 'firefox']) {
  const source = join(DIST, target);
  if (!existsSync(source)) {
    console.error(`Missing ${source}. Run "npm run build" first.`);
    process.exit(1);
  }
  const archive = join(DIST, `fingerprint-manager-${target}.zip`);
  const result = spawnSync(
    'zip',
    ['-r', '-q', '-X', '-FS', archive, '.', '-x', '.DS_Store', '*/.*', '__MACOSX/*'],
    { cwd: source },
  );
  if (result.status !== 0) {
    console.error(`Failed to zip ${target}: ${result.stderr?.toString() ?? ''}`);
    process.exit(1);
  }
  console.log(`Packaged ${archive}`);
}
