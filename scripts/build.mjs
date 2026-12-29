import { build } from 'esbuild';
import { cp, mkdir, rm, readFile, writeFile, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const nodeModules = path.join(root, 'node_modules');
const args = new Set(process.argv.slice(2));

async function copyVendor() {
  await mkdir(path.join(dist, 'vendor/tesseract'), { recursive: true });
  await mkdir(path.join(dist, 'vendor/tesseract-core'), { recursive: true });
  await mkdir(path.join(dist, 'vendor/tessdata'), { recursive: true });
  await mkdir(path.join(dist, 'fonts'), { recursive: true });

  await copyFile(path.join(nodeModules, 'tesseract.js/dist/worker.min.js'), path.join(dist, 'vendor/tesseract/worker.min.js'));
  await copyFile(path.join(nodeModules, 'tesseract.js/LICENSE.md'), path.join(dist, 'vendor/tesseract/LICENSE.md'));

  for (const file of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) {
    await copyFile(path.join(nodeModules, 'tesseract.js-core', file), path.join(dist, 'vendor/tesseract-core', file));
  }
  await copyFile(path.join(nodeModules, 'tesseract.js-core/LICENSE'), path.join(dist, 'vendor/tesseract-core/LICENSE'));
  await copyFile(path.join(nodeModules, '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), path.join(dist, 'vendor/tessdata/eng.traineddata.gz'));

  const fonts = [
    ['@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2', 'manrope-latin-wght-normal.woff2'],
    ['@fontsource-variable/manrope/files/manrope-latin-ext-wght-normal.woff2', 'manrope-latin-ext-wght-normal.woff2'],
    ['@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2', 'instrument-serif-latin-400-normal.woff2'],
    ['@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2', 'instrument-serif-latin-400-italic.woff2'],
  ];
  for (const [from, to] of fonts) {
    await copyFile(path.join(nodeModules, from), path.join(dist, 'fonts', to));
  }
}

async function main() {
  const t0 = Date.now();
  if (!args.has('--no-clean')) await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  const define = { 'process.env.NODE_ENV': '"production"' };
  const shared = {
    bundle: true,
    target: ['chrome116'],
    define,
    logLevel: 'warning',
    legalComments: 'none',
    sourcemap: args.has('--sourcemap') ? 'inline' : false,
    minify: !args.has('--debug'),
    // Fonts are copied to dist/fonts and referenced relatively from dist/assets/*.css.
    external: ['../fonts/*'],
  };

  // React pages: dashboard + side panel.
  await build({
    ...shared,
    entryPoints: {
      dashboard: path.join(root, 'src/dashboard/main.tsx'),
      sidepanel: path.join(root, 'src/sidepanel/main.tsx'),
    },
    outdir: path.join(dist, 'assets'),
    entryNames: '[name]',
    assetNames: '[name]',
    format: 'esm',
    jsx: 'automatic',
  });

  // Service worker (ES module because manifest declares "type": "module").
  await build({
    ...shared,
    entryPoints: [path.join(root, 'src/background.ts')],
    outfile: path.join(dist, 'background.js'),
    format: 'esm',
  });

  // Content scripts and offscreen OCR document (classic scripts).
  await build({
    ...shared,
    entryPoints: [path.join(root, 'src/clipboard-hook.ts')],
    outfile: path.join(dist, 'clipboard-hook.js'),
    format: 'iife',
  });
  await build({
    ...shared,
    entryPoints: [path.join(root, 'src/content.ts')],
    outfile: path.join(dist, 'content.js'),
    format: 'iife',
  });
  await build({
    ...shared,
    entryPoints: [path.join(root, 'src/profile-location.ts')],
    outfile: path.join(dist, 'profile-location.js'),
    format: 'iife',
  });
  await build({
    ...shared,
    entryPoints: [path.join(root, 'src/profile-snapshot.ts')],
    outfile: path.join(dist, 'profile-snapshot.js'),
    format: 'iife',
  });
  await build({
    ...shared,
    entryPoints: [path.join(root, 'src/offscreen.ts')],
    outfile: path.join(dist, 'offscreen.js'),
    format: 'iife',
  });

  // Static HTML and icons; the manifest version always follows package.json.
  await cp(path.join(root, 'src/static'), dist, { recursive: true });
  const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const manifest = JSON.parse(await readFile(path.join(root, 'src/manifest.json'), 'utf8'));
  if (manifest.version !== packageJson.version) {
    console.warn(
      `[PostVault] src/manifest.json version ${manifest.version} differs from package.json ${packageJson.version}; building with ${packageJson.version}.`,
    );
  }
  manifest.version = packageJson.version;
  await writeFile(path.join(dist, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await copyVendor();

  const files = ['background.js', 'content.js', 'profile-snapshot.js', 'offscreen.js', 'assets/dashboard.js', 'assets/dashboard.css', 'assets/sidepanel.js', 'assets/sidepanel.css'];
  console.log(`Built extension in ${Date.now() - t0}ms → dist/`);
  for (const file of files) {
    try {
      const info = await stat(path.join(dist, file));
      console.log(`  ${file.padEnd(28)} ${(info.size / 1024).toFixed(0)} KB`);
    } catch {
      // Optional output (e.g. CSS not yet emitted).
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
