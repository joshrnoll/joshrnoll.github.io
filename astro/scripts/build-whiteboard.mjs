import { cp } from 'node:fs/promises';
import { build } from 'esbuild';

// Bundle the drawing tools separately to keep Astro's peak memory bounded.
await build({
  entryPoints: ['src/lib/whiteboard-canvas.ts'],
  outdir: 'dist/admin',
  bundle: true,
  conditions: ['production'],
  minify: true,
  format: 'esm',
  target: 'es2022',
  define: { 'import.meta.env.DEV': 'false', 'process.env.NODE_ENV': '"production"' },
  external: ['./fonts/*'],
});
await cp('node_modules/@excalidraw/excalidraw/dist/prod/fonts', 'dist/admin/fonts', { recursive: true });
