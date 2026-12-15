import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { OutputOptions } from 'rolldown';
import { visualizer } from 'rollup-plugin-visualizer';
import type { UserConfig } from 'tsdown';

export const getCjsIndexWriter = (pkgName: string, altPath?: string) => async (): Promise<void> => {
  const ap = altPath ? `.${altPath}` : '';
  const prodfilename = `${pkgName}.cjs.production${ap}.js`;
  const devfilename = `${pkgName}.cjs.development${ap}.js`;
  const indexFilename = altPath ?? 'index';

  await Promise.all([
    writeFile(
      `dist/cjs/${indexFilename}.js`,
      `'use strict';
if (process.env.NODE_ENV === 'production') {
  module.exports = require('./${prodfilename}');
} else {
  module.exports = require('./${devfilename}');
}
`
    ),
    writeFile(`dist/cjs/${indexFilename}.d.ts`, `export * from './${devfilename}';`),
  ]);
};

export const commonBuildOptions: UserConfig = {
  sourcemap: true,
  // Builds share out dirs (dev/prod); module-id hashes would collide (rolldown/tsdown#1160)
  hash: 'content',
  platform: 'neutral',
  dts: { oxc: {} },
  deps: {
    neverBundle: ['jsonata', 'numeric-quantity', 'sequelize', 'spel2js', '@tanstack/db'],
    onlyBundle: ['clsx', 'type-fest'],
  },
  checks: { pluginTimings: false },
};

type OutputOptionsFn = Extract<NonNullable<UserConfig['outputOptions']>, Function>;
type ChunkFileNames = NonNullable<OutputOptions['entryFileNames']>;

/**
 * Unbundled builds emit bundled deps (`onlyBundle`) under `dist/node_modules/`. Rename to
 * `dist/_vendor/` so pack tools that skip nested `node_modules` can't drop them.
 */
const vendorize =
  (fileNames: ChunkFileNames): ChunkFileNames =>
  chunk => {
    const name = typeof fileNames === 'function' ? fileNames(chunk) : fileNames;
    return chunk.name.startsWith('node_modules/')
      ? name.replace('[name]', chunk.name.replace(/^node_modules\//, '_vendor/'))
      : name;
  };

export const vendorizeOutputOptions: OutputOptionsFn = opts => ({
  ...opts,
  ...(opts.entryFileNames ? { entryFileNames: vendorize(opts.entryFileNames) } : {}),
  ...(opts.chunkFileNames ? { chunkFileNames: vendorize(opts.chunkFileNames) } : {}),
});

export interface TsdownCommonConfigOptions {
  /**
   * Emit the dev ESM build (`.mjs`) as one file per source module for finer tree-shaking.
   * Bundled builds (legacy ESM, production ESM, CJS) are unaffected.
   */
  unbundleEsm?: boolean;
  /**
   * Extra entries for the dev ESM build. With `unbundleEsm`, entries in one build share module
   * files, so sub-path entry points don't duplicate code from the main entry.
   */
  esmEntries?: Record<string, string>;
  /** Extra options merged into the dev ESM build only. */
  esmOptions?: UserConfig;
}

export const tsdownCommonConfig =
  (sourceDir: string, { unbundleEsm, esmEntries, esmOptions }: TsdownCommonConfigOptions = {}) =>
  async (options: UserConfig): Promise<UserConfig[]> => {
    const pkgName = `react-querybuilder${sourceDir.endsWith('react-querybuilder') ? '' : `_${sourceDir.split('/').at(-1)}`}`;
    const x = (await Bun.file(path.join(sourceDir + '/src/index.tsx')).exists()) ? 'x' : '';
    const entryPoint = `src/index.ts${x}`;

    const commonOptions = {
      entry: { [pkgName]: entryPoint },
      ...commonBuildOptions,
      ...options,
    } satisfies UserConfig;

    const productionOptions = {
      minify: true,
      define: { NODE_ENV: 'production' },
    } satisfies UserConfig;

    const opts: UserConfig[] = [
      // ESM, standard bundler dev, embedded `process` references
      {
        ...commonOptions,
        ...esmOptions,
        entry: { [pkgName]: entryPoint, ...esmEntries },
        ...(unbundleEsm ? { unbundle: true, outputOptions: vendorizeOutputOptions } : {}),
        format: 'esm',
        clean: true,
        plugins: (['sunburst', 'treemap', 'flamegraph'] as const).map(template =>
          visualizer({
            template,
            filename: `./build-analysis.${template}.html`,
            brotliSize: true,
            gzipSize: true,
            title: `${sourceDir.split('/').at(-1)} Bundle Size (${template})`,
          })
        ),
      },
      // ESM, Webpack 4 support. Target ES2017 syntax to compile away optional chaining and spreads
      {
        ...commonOptions,
        entry: { [`${pkgName}.legacy-esm`]: entryPoint },
        // ESBuild outputs `'.mjs'` by default for the 'esm' format. Force '.js'
        outExtensions: () => ({ js: '.js' }),
        target: 'es2017',
        format: 'esm',
      },
      // ESM for use in browsers. Minified, with `process` compiled away
      {
        ...commonOptions,
        ...productionOptions,
        entry: { [`${pkgName}.production`]: entryPoint },
        format: 'esm',
        outExtensions: () => ({ js: '.mjs' }),
      },
      // CJS development
      {
        ...commonOptions,
        entry: { [`${pkgName}.cjs.development`]: entryPoint },
        format: 'cjs',
        outDir: './dist/cjs/',
      },
      // CJS production
      {
        ...commonOptions,
        ...productionOptions,
        entry: { [`${pkgName}.cjs.production`]: entryPoint },
        format: 'cjs',
        outDir: './dist/cjs/',
        onSuccess: getCjsIndexWriter(pkgName),
      },
    ];

    return opts;
  };
