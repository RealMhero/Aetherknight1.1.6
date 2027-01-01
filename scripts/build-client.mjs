import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import esbuild from 'esbuild';
import { compile as compileTailwind, optimize as optimizeCss } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const assetsDir = path.join(distDir, 'assets');

const ES_IMPORTED_SRC_IMAGES = new Set([
  'aether_hero_knight_1797794230634.jpg',
  'patch_demon_citadel_1797794230681.jpg',
  'patch_seraph_awakening_1797794231416.jpg',
  'patch_shadow_assassin_1797794231717.jpg',
]);

const USED_AISTUDIO_ASSETS = new Set([
  '1797088654496_6bb84b96.jpg',
  '1797672764593_654103b7.jpg',
  '1798027473096_472fa5cd.webp',
  '1798027496547_eaab42bb.webp',
  '1798027549141_d6b04254.webp',
  '1798296852699_920948b6.jpg',
]);

function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key.startsWith('VITE_')) {
      out[key] = val;
    }
  }
  return out;
}

function loadViteEnv() {
  const env = {
    ...parseEnvFile(path.join(root, '.env')),
    ...parseEnvFile(path.join(root, '.env.local')),
    ...parseEnvFile(path.join(root, '.env.production')),
    ...parseEnvFile(path.join(root, '.env.production.local')),
  };
  for (const [k, v] of Object.entries(process.env)) {
    if (k.startsWith('VITE_') && typeof v === 'string') {
      env[k] = v;
    }
  }
  return env;
}

async function buildCss() {
  const cssInputPath = path.join(root, 'src', 'index.css');
  const rawCss = fs.readFileSync(cssInputPath, 'utf8');
  const compiler = await compileTailwind(rawCss, {
    base: path.dirname(cssInputPath),
    onDependency: () => {},
  });
  const scanner = new Scanner({
    sources: [
      { base: path.join(root, 'src'), pattern: '**/*', negated: false },
      { base: root, pattern: 'index.html', negated: false },
    ],
  });
  const candidates = scanner.scan();
  const built = compiler.build(candidates);
  const optimized = optimizeCss(built, {
    file: 'index.css',
    minify: true,
  });
  const cssContent = optimized.code;
  const hash = crypto.createHash('sha256').update(cssContent).digest('hex').slice(0, 8);
  const cssRelPath = `assets/index-${hash}.css`;
  fs.writeFileSync(path.join(distDir, cssRelPath), cssContent);
  return { cssRelPath, size: Buffer.byteLength(cssContent) };
}

function copyStaticAssets(buildId, builtAt) {
  const publicDir = path.join(root, 'public');
  if (fs.existsSync(publicDir)) {
    fs.cpSync(publicDir, distDir, { recursive: true, force: true });
  }

  const distAistudio = path.join(distDir, 'assets', 'aistudio');
  if (fs.existsSync(distAistudio)) {
    for (const entry of fs.readdirSync(distAistudio)) {
      if (!USED_AISTUDIO_ASSETS.has(entry)) {
        fs.rmSync(path.join(distAistudio, entry), { recursive: true, force: true });
      }
    }
  }

  const srcAssets = path.join(root, 'src', 'assets');
  const distAssets = path.join(distDir, 'src', 'assets');
  if (fs.existsSync(srcAssets)) {
    fs.cpSync(srcAssets, distAssets, {
      recursive: true,
      force: true,
      filter: (srcPath) => !ES_IMPORTED_SRC_IMAGES.has(path.basename(srcPath)),
    });
  }

  fs.writeFileSync(
    path.join(distDir, 'version.json'),
    JSON.stringify({ buildId, builtAt }, null, 2),
    'utf8',
  );
}

async function main() {
  const t0 = Date.now();
  const builtAt = new Date().toISOString();
  const buildId = `${builtAt.replace(/[-:.TZ]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 8)}`;
  const viteEnv = loadViteEnv();

  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(assetsDir, { recursive: true });

  const [cssResult, jsResult] = await Promise.all([
    buildCss(),
    esbuild.build({
      entryPoints: [path.join(root, 'src', 'main.tsx')],
      bundle: true,
      splitting: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      minify: true,
      sourcemap: false,
      treeShaking: true,
      jsx: 'automatic',
      outdir: distDir,
      entryNames: 'assets/index-[hash]',
      chunkNames: 'assets/[name]-[hash]',
      assetNames: 'assets/[name]-[hash]',
      publicPath: '/',
      conditions: ['browser', 'import', 'module', 'default'],
      mainFields: ['browser', 'module', 'main'],
      alias: {
        '@': root,
      },
      define: {
        'process.env.NODE_ENV': '"production"',
        __APP_BUILD_ID__: JSON.stringify(buildId),
        'import.meta.env': JSON.stringify({
          BASE_URL: '/',
          MODE: 'production',
          DEV: false,
          PROD: true,
          SSR: false,
          ...viteEnv,
        }),
      },
      loader: {
        '.jpg': 'file',
        '.jpeg': 'file',
        '.png': 'file',
        '.webp': 'file',
        '.svg': 'file',
        '.gif': 'file',
      },
      metafile: true,
      logLevel: 'warning',
      plugins: [
        {
          name: 'external-compiled-css',
          setup(build) {
            build.onLoad({ filter: /\.css$/ }, () => ({
              contents: '',
              loader: 'empty',
            }));
          },
        },
      ],
    }),
  ]);

  copyStaticAssets(buildId, builtAt);

  const outputs = jsResult.metafile.outputs;
  const entryKey = Object.keys(outputs).find(
    (k) => outputs[k].entryPoint && outputs[k].entryPoint.endsWith('src/main.tsx'),
  );
  if (!entryKey) {
    throw new Error('[build-client] Failed to locate entry chunk for src/main.tsx');
  }

  const entryRelPath = path.relative(distDir, path.resolve(root, entryKey)).replace(/\\/g, '/');
  const preloadSet = new Set();
  for (const imp of outputs[entryKey].imports || []) {
    if (imp.kind === 'import-statement' && !imp.external && imp.path.endsWith('.js')) {
      preloadSet.add(path.relative(distDir, path.resolve(root, imp.path)).replace(/\\/g, '/'));
    }
  }

  const preloadTags = [...preloadSet]
    .map((p) => `    <link rel="modulepreload" crossorigin href="/${p}" />`)
    .join('\n');
  const cssTag = `    <link rel="stylesheet" crossorigin href="/${cssResult.cssRelPath}" />`;
  const scriptTag = `<script type="module" crossorigin src="/${entryRelPath}"></script>`;

  const rawHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const builtHtml = rawHtml
    .replace(
      /<script\s+type="module"\s+src="\/src\/main\.tsx"\s*><\/script>/i,
      scriptTag,
    )
    .replace(
      '</head>',
      `${preloadTags ? `${preloadTags}\n` : ''}${cssTag}\n  </head>`,
    );

  if (!builtHtml.includes(entryRelPath)) {
    throw new Error('[build-client] Failed to inject entry script into dist/index.html');
  }
  fs.writeFileSync(path.join(distDir, 'index.html'), builtHtml, 'utf8');

  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  const chunkCount = Object.keys(outputs).filter((k) => k.endsWith('.js')).length;
  const totalJsBytes = Object.entries(outputs)
    .filter(([k]) => k.endsWith('.js'))
    .reduce((sum, [, v]) => sum + v.bytes, 0);

  console.log(
    `[build-client] Built ${chunkCount} JS chunks (${(totalJsBytes / 1048576).toFixed(2)} MB) + ${cssResult.cssRelPath} (${(cssResult.size / 1024).toFixed(1)} KB) in ${elapsed}s`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
