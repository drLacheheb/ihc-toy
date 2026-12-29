import { chmod, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { build } from 'esbuild'

export interface CopyBundleAsset {
  readonly from: string
  readonly to: string
}

export interface BuildMcpBundleOptions {
  readonly appRoot: string
  readonly external?: readonly string[] | undefined
  readonly copyAssets?: readonly CopyBundleAsset[] | undefined
}

export async function buildMcpBundle(options: BuildMcpBundleOptions): Promise<string> {
  const distDir = resolve(options.appRoot, 'dist')
  const outfile = resolve(distDir, 'index.js')
  await build({
    entryPoints: [resolve(options.appRoot, 'src/index.ts')],
    bundle: true,
    minify: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    external: [...(options.external ?? [])],
    banner: {
      js: [
        '#!/usr/bin/env node',
        "import { createRequire as __ihcCreateRequire } from 'node:module';",
        "import { dirname as __ihcDirname } from 'node:path';",
        "import { fileURLToPath as __ihcFileURLToPath } from 'node:url';",
        'const require = __ihcCreateRequire(import.meta.url);',
        'const __filename = __ihcFileURLToPath(import.meta.url);',
        'const __dirname = __ihcDirname(__filename);'
      ].join('\n')
    },
    outfile
  })
  await chmod(outfile, 0o755)
  for (const asset of options.copyAssets ?? []) {
    await copyFile(asset.from, resolve(distDir, asset.to))
  }
  return outfile
}
