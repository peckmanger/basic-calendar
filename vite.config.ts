import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

/** Writes the service worker with the list of files the app needs offline. */
const sw = (): Plugin => ({
  name: 'service-worker',
  apply: 'build',
  generateBundle(_, bundle) {
    const pub = readdirSync('public', { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name);
    const files = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html' && !/latin-ext|roboto-extra|cyrillic|greek|vietnamese|math|symbols/.test(f)), ...pub];
    const h = createHash('sha256');
    for (const f of Object.values(bundle)) h.update(f.type === 'chunk' ? f.code : f.source);
    for (const f of pub) h.update(readFileSync('public/' + f));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('src/sw.js', 'utf8').replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', h.digest('hex').slice(0, 12)) });
  },
});
export default defineConfig({ base: './', plugins: [preact(), sw()], build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
