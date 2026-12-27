import fs from 'fs';
import path from 'path';

const nmDir = path.resolve(process.cwd(), 'node_modules');
let removedCount = 0;
let removedBytes = 0;

function removeFile(full) {
  try {
    const stat = fs.statSync(full);
    fs.unlinkSync(full);
    removedCount++;
    removedBytes += stat.size;
  } catch {
    // Ignore locked/missing files
  }
}

function removeDirRecursive(dir) {
  if (!fs.existsSync(dir)) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      removeDirRecursive(full);
    } else if (entry.isFile()) {
      removeFile(full);
    }
  }
  try {
    fs.rmdirSync(dir);
  } catch {
    // Ignore non-empty dir
  }
}

function removeMatchingFiles(dir, predicate) {
  if (!fs.existsSync(dir)) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && predicate(entry.name)) {
      removeFile(full);
    }
  }
}

function walk(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.isFile()) {
      const lower = entry.name.toLowerCase();
      if (
        lower.endsWith('.map') ||
        lower.endsWith('.md') ||
        lower.endsWith('.flow') ||
        lower.endsWith('.tsbuildinfo') ||
        lower.startsWith('changelog') ||
        lower.startsWith('readme')
      ) {
        removeFile(full);
      }
    }
  }
}

if (fs.existsSync(nmDir)) {
  walk(nmDir);

  // 1. Remove non-runtime caches, telemetry, Node-only gRPC/protobuf, and unused @types/three physics deps
  const safePruneDirs = [
    path.join(nmDir, '.vite'),
    path.join(nmDir, '@opentelemetry'),
    path.join(nmDir, '@grpc'),
    path.join(nmDir, 'protobufjs'),
    path.join(nmDir, '@protobufjs'),
    path.join(nmDir, 'long'),
    path.join(nmDir, 'web-vitals'),
    path.join(nmDir, 'import-in-the-middle'),
    path.join(nmDir, '@dimforge'),
    path.join(nmDir, 'meshoptimizer'),
    path.join(nmDir, '@tweenjs'),
    path.join(nmDir, 'three', 'src'),
  ];

  // 2. Remove unused Firebase products & compat wrappers (app only uses app, auth, firestore, database in browser)
  const unusedFirebaseProducts = [
    'ai',
    'analytics',
    'analytics-compat',
    'app-check',
    'app-check-compat',
    'app-compat',
    'auth-compat',
    'crashlytics',
    'data-connect',
    'database-compat',
    'firestore-compat',
    'functions',
    'functions-compat',
    'installations',
    'installations-compat',
    'messaging',
    'messaging-compat',
    'performance',
    'performance-compat',
    'remote-config',
    'remote-config-compat',
    'storage',
    'storage-compat',
  ];
  for (const pkg of unusedFirebaseProducts) {
    safePruneDirs.push(path.join(nmDir, '@firebase', pkg));
    safePruneDirs.push(path.join(nmDir, 'firebase', pkg));
  }
  safePruneDirs.push(path.join(nmDir, 'firebase', 'compat'));

  // 3. Remove unused platform targets inside @firebase/{firestore,auth,database} (keep browser ESM + .d.ts)
  safePruneDirs.push(
    path.join(nmDir, '@firebase', 'firestore', 'dist', 'lite'),
    path.join(nmDir, '@firebase', 'firestore', 'dist', 'firestore'),
    path.join(nmDir, '@firebase', 'firestore', 'dist', 'intermediate'),
    path.join(nmDir, '@firebase', 'auth', 'dist', 'cordova'),
    path.join(nmDir, '@firebase', 'auth', 'dist', 'rn'),
    path.join(nmDir, '@firebase', 'auth', 'dist', 'node'),
    path.join(nmDir, '@firebase', 'auth', 'dist', 'node-esm'),
    path.join(nmDir, '@firebase', 'auth', 'dist', 'web-extension-cjs'),
    path.join(nmDir, '@firebase', 'auth', 'dist', 'web-extension-esm'),
    path.join(nmDir, '@firebase', 'auth', 'dist', 'browser-cjs'),
    path.join(nmDir, '@firebase', 'auth', 'dist', 'src'),
    path.join(nmDir, '@firebase', 'auth', 'dist', 'test'),
    path.join(nmDir, '@firebase', 'database', 'dist', 'node-esm'),
    path.join(nmDir, '@firebase', 'database', 'dist', 'src'),
    path.join(nmDir, 'lucide-react', 'dist', 'cjs'),
    path.join(nmDir, 'lucide-react', 'dist', 'umd'),
  );
  if (fs.existsSync(path.join(nmDir, '@tailwindcss', 'oxide-linux-x64-gnu'))) {
    safePruneDirs.push(path.join(nmDir, '@tailwindcss', 'oxide-wasm32-wasi'));
  }

  for (const d of safePruneDirs) {
    removeDirRecursive(d);
  }

  // 4. Prune unused standalone firebase-*.js bundles in node_modules/firebase root
  removeMatchingFiles(path.join(nmDir, 'firebase'), (name) =>
    /^firebase-.*\.js$/i.test(name),
  );

  // 5. Prune unused RN / Node / CJS / pipelines files inside @firebase/firestore & @firebase/database & @firebase/auth
  removeMatchingFiles(path.join(nmDir, '@firebase', 'firestore', 'dist'), (name) =>
    /\.(rn|node\.cjs|node\.mjs|cjs)\.js$/i.test(name) ||
    /\.node\.mjs$/i.test(name) ||
    /^pipelines/i.test(name) ||
    name === 'internal.pipelines.d.ts' ||
    name === 'private.pipelines.d.ts',
  );
  removeMatchingFiles(path.join(nmDir, '@firebase', 'database', 'dist'), (name) =>
    name === 'index.node.cjs.js' ||
    name === 'index.cjs.js' ||
    name === 'index.standalone.js',
  );
  removeFile(path.join(nmDir, '@firebase', 'auth', 'dist', 'index.webworker.js'));
  // 5b. Prune unused react-dom SSR/edge/bun/profiling/test-utils bundles (SPA only uses client)
  removeMatchingFiles(path.join(nmDir, 'react-dom', 'cjs'), (name) =>
    /^react-dom-(profiling|server|server-legacy|test-utils)\./i.test(name) ||
    /^react-dom\.react-server\./i.test(name),
  );

  // 6. Prune unused Three.js WebGPU / TSL builds & unused jsm modules
  for (const unusedThreeBuild of [
    'three.webgpu.js',
    'three.webgpu.nodes.js',
    'three.tsl.js',
  ]) {
    removeFile(path.join(nmDir, 'three', 'build', unusedThreeBuild));
  }
  const threeJsmDir = path.join(nmDir, 'three', 'examples', 'jsm');
  const keepJsmDirs = new Set(['loaders', 'utils', 'postprocessing', 'shaders']);
  if (fs.existsSync(threeJsmDir)) {
    for (const entry of fs.readdirSync(threeJsmDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !keepJsmDirs.has(entry.name)) {
        removeDirRecursive(path.join(threeJsmDir, entry.name));
      }
    }
    // Keep only GLTFLoader.js inside loaders/
    const loadersDir = path.join(threeJsmDir, 'loaders');
    if (fs.existsSync(loadersDir)) {
      for (const entry of fs.readdirSync(loadersDir, { withFileTypes: true })) {
        const full = path.join(loadersDir, entry.name);
        if (entry.isDirectory()) {
          removeDirRecursive(full);
        } else if (entry.isFile() && entry.name !== 'GLTFLoader.js') {
          removeFile(full);
        }
      }
    }
  }

  // 7. Prune unused lucide-react dynamic / prefixed / suffixed typing bundles (~8.2 MB)
  for (const f of [
    path.join(nmDir, 'lucide-react', 'dynamicIconImports.d.ts'),
    path.join(nmDir, 'lucide-react', 'dynamic.d.ts'),
    path.join(nmDir, 'lucide-react', 'dynamicIconImports.mjs'),
    path.join(nmDir, 'lucide-react', 'dynamic.mjs'),
    path.join(nmDir, 'lucide-react', 'dist', 'lucide-react.prefixed.d.ts'),
    path.join(nmDir, 'lucide-react', 'dist', 'lucide-react.suffixed.d.ts'),
  ]) {
    removeFile(f);
  }
}

console.log(
  `[prune-build] Removed ${removedCount} non-runtime files from node_modules (${(removedBytes / 1048576).toFixed(2)} MB)`,
);

