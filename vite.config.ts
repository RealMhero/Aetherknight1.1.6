import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const __configDir = path.dirname(fileURLToPath(import.meta.url));

const ES_IMPORTED_SRC_IMAGES = new Set([
  'aether_hero_knight_1797794230634.jpg',
  'patch_demon_citadel_1797794230681.jpg',
  'patch_seraph_awakening_1797794231416.jpg',
  'patch_shadow_assassin_1797794231717.jpg',
]);

export default defineConfig(({command}) => {
  const builtAt = new Date().toISOString();
  const buildId =
    command === 'build'
      ? `${builtAt.replace(/[-:.TZ]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 8)}`
      : 'dev';

  return {
    cacheDir: '/tmp/vite-cache',
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Skips files already bundled via ES import.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__configDir, 'dist');
          const srcAssets = path.resolve(__configDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {
              recursive: true,
              force: true,
              filter: (srcPath) => !ES_IMPORTED_SRC_IMAGES.has(path.basename(srcPath)),
            });
          }
          if (fs.existsSync(distDir)) {
            const usedAistudioAssets = new Set([
              '1797088654496_6bb84b96.jpg',
              '1797672764593_654103b7.jpg',
              '1798027473096_472fa5cd.webp',
              '1798027496547_eaab42bb.webp',
              '1798027549141_d6b04254.webp',
              '1798296852699_920948b6.jpg',
            ]);
            const distAistudio = path.join(distDir, 'assets/aistudio');
            if (fs.existsSync(distAistudio)) {
              for (const entry of fs.readdirSync(distAistudio)) {
                if (!usedAistudioAssets.has(entry)) {
                  fs.rmSync(path.join(distAistudio, entry), {recursive: true, force: true});
                }
              }
            }
            fs.writeFileSync(
              path.join(distDir, 'version.json'),
              JSON.stringify({buildId, builtAt}, null, 2),
              'utf8',
            );
          }
        },
      },
    ],
    build: {
      sourcemap: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 1200,
      rollupOptions: {
        maxParallelFileOps: 2,
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('/three/')) return 'three-vendor';
            if (id.includes('/firebase/') || id.includes('/@firebase/')) return 'firebase-vendor';
            if (
              id.includes('/react/') ||
              id.includes('/react-dom/') ||
              id.includes('/lucide-react/')
            ) {
              return 'react-vendor';
            }
          },
        },
      },
    },
    // Pre-bundle core libraries + Three.js & Firebase modules at boot so lazy
    // discovery with HMR disabled cannot split or invalidate .vite/deps hashes mid-flight.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        'three',
        'three/examples/jsm/loaders/GLTFLoader.js',
        'three/examples/jsm/utils/BufferGeometryUtils.js',
        'three/examples/jsm/utils/SkeletonUtils.js',
        'three/addons/postprocessing/EffectComposer.js',
        'three/addons/postprocessing/RenderPass.js',
        'three/addons/postprocessing/UnrealBloomPass.js',
        'three/addons/postprocessing/OutputPass.js',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'firebase/database',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__configDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
