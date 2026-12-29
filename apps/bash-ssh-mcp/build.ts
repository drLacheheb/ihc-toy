import { createRequire } from 'node:module'

import { buildMcpBundle } from '@ihc/mcp-kit/build'

const bashPkgRequire = createRequire(
  new URL('../../packages/bash-core/package.json', import.meta.url)
)

await buildMcpBundle({
  appRoot: import.meta.dirname,
  external: ['cpu-features', '@napi-rs/keyring'],
  copyAssets: [
    {
      from: bashPkgRequire.resolve('web-tree-sitter/web-tree-sitter.wasm'),
      to: 'web-tree-sitter.wasm'
    },
    {
      from: bashPkgRequire.resolve('tree-sitter-bash/tree-sitter-bash.wasm'),
      to: 'tree-sitter-bash.wasm'
    }
  ]
})
