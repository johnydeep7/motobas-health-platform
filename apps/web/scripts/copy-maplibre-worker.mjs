// MapLibre runs its parsing in a worker. Under Turbopack the worker's module chunk is emitted for the bundler's own
// runtime and fails to start on its own, so the map draws an empty panel. Copying the package's own worker into public/
// gives it a plain module URL the browser can start, and DirectoryMap points MapLibre at it.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, '..', '..', '..', 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl-worker.mjs');
const target = join(here, '..', 'public', 'maplibre-gl-worker.mjs');

if (!existsSync(source)) {
  console.warn(`maplibre worker not found at ${source}; the map will fall back to the bundled worker`);
} else {
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
  console.log(`maplibre worker copied to ${target}`);
}
