/**
 * Сборка клиентской части системы вне приложения VTTG.
 *
 * Модули приложения (`@/…`, `@vtt/shared`, `vue`) помечены внешними и
 * резолвятся в рантайме из `globalThis.__VTTHost` / `globalThis.Vue` — в бандл
 * они не попадают, поэтому синглтоны приложения не задваиваются.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

const root = path.dirname(fileURLToPath(import.meta.url));

/** Модули, которые система берёт у приложения во время работы. */
const HOST_MODULES = [
  'vue',
  '@vtt/shared',
  '@/core/entityUtils',
  '@/core/compendiumDataClient',
  '@/shared_ui/composables/useModalManager',
  '@/shared_ui/consts',
  '@/shared_ui/components/AssetBrowser.vue',
  '@/stores/chatStore',
  '@/system-runtime/activeSocket',
  '@/stores/diceRollerStore',
  '@/stores/systemSettingsStore',
  '@/stores/systemRecordsStore',
  '@/stores/systemSettingsStore',
  '@/stores/targetStore',
  '@/stores/worldCountersStore',
  '@/stores/worldStore',
];

const EXTERNAL = new Set(HOST_MODULES);

/**
 * @param {string} id
 * @returns {string}
 */
function hostGlobal(id) {
  return id === 'vue'
    ? 'globalThis.Vue'
    : `globalThis.__VTTHost[${JSON.stringify(id)}]`;
}

export default defineConfig({
  plugins: [
    {
      name: 'vttg-host-externals',
      enforce: 'pre',
      resolveId(source) {
        if (EXTERNAL.has(source)) {
          return { id: source, external: true };
        }

        if (source.startsWith('/assets/')) {
          return `\0vttg-app-asset:${source}`;
        }

        return null;
      },
      load(id) {
        if (id.startsWith('\0vttg-app-asset:')) {
          return `export default ${JSON.stringify(id.slice('\0vttg-app-asset:'.length))};`;
        }

        return null;
      },
      renderDynamicImport({ targetModuleId }) {
        if (targetModuleId && EXTERNAL.has(targetModuleId)) {
          return {
            left: 'Promise.resolve(globalThis.__VTTHost[',
            right: '])',
          };
        }

        return null;
      },
    },
    vue(),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    copyPublicDir: false,
    cssCodeSplit: false,
    lib: {
      entry: path.resolve(root, 'src/client/systemEntry.js'),
      formats: ['iife'],
      name: '__vttgSystemCortexPrime',
      fileName: () => 'client.js',
      cssFileName: 'client',
    },
    rollupOptions: {
      external: [...EXTERNAL],
      output: {
        inlineDynamicImports: true,
        globals: hostGlobal,
        interop: 'esModule',
      },
    },
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
});
