import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const root = process.cwd();
const esbuildBin = path.join(root, 'node_modules', '.bin', 'esbuild');

if (!fs.existsSync(esbuildBin)) {
  console.error('[build-server] Missing local esbuild binary at', esbuildBin);
  process.exit(1);
}

execFileSync(
  esbuildBin,
  [
    'server.ts',
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--target=node22',
    '--packages=external',
    '--minify',
    '--outfile=server.js',
  ],
  { stdio: 'inherit', cwd: root },
);

const stat = fs.statSync(path.join(root, 'server.js'));
console.log(`[build-server] Built server.js (${(stat.size / 1024).toFixed(1)} KB)`);
