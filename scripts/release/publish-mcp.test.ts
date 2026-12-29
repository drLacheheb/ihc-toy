import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { packAllMcpApps, publishMcpReleaseAssets } from './publish-mcp.ts'
import { REPOSITORY } from './release.ts'

const SHA = '0123456789abcdef0123456789abcdef01234567'

async function writeAppManifest(root: string, folder: string, name: string): Promise<void> {
  const dir = path.join(root, folder)
  await mkdir(dir, { recursive: true })
  await writeFile(
    path.join(dir, 'package.json'),
    `${JSON.stringify({ name, version: '0.1.0', private: true, bin: { [name]: './dist/index.js' } }, null, 2)}\n`
  )
}

async function createTempAppsRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ihc-toy-release-test-'))
  await writeAppManifest(root, 'purchase-mcp', 'ihc-purchase-mcp')
  await writeAppManifest(root, 'powershell-ssh-mcp', 'powershell-ssh-mcp')
  return root
}

await test('packs all MCP apps locally with sha256 checksums and supports app filter', async () => {
  const appsRoot = await createTempAppsRoot()
  const outputDir = path.join(appsRoot, 'release-out')
  const bytes = Buffer.from('fake-tgz-bytes')
  const expectedSha = createHash('sha256').update(bytes).digest('hex')
  try {
    const assets = await packAllMcpApps({
      appsRoot,
      outputDir,
      run: async (_bin, args, cwd) => {
        const dest = args[2] ?? ''
        const pkg = JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')) as {
          name: string
          version: string
        }
        const filename = `${pkg.name}-${pkg.version}.tgz`
        await writeFile(path.join(dest, filename), bytes)
        return filename
      }
    })
    assert.deepEqual(
      assets.map((asset) => asset.tarballName),
      ['ihc-purchase-mcp.tgz', 'powershell-ssh-mcp.tgz']
    )
    assert.equal(assets[0]?.sha256, expectedSha)
    const checksumText = await readFile(path.join(outputDir, 'ihc-purchase-mcp.tgz.sha256'), 'utf8')
    assert.equal(checksumText, `${expectedSha}  ihc-purchase-mcp.tgz\n`)
  } finally {
    await rm(appsRoot, { recursive: true, force: true })
  }
})

await test('publishes only the tagged app for per-app tags, restores manifest, and cleans staging', async () => {
  const appsRoot = await createTempAppsRoot()
  const bytes = Buffer.from('release-tarball')
  const calls: { binary: string; args: string[] }[] = []
  let stagingDir = ''
  try {
    const result = await publishMcpReleaseAssets(
      { ref: 'refs/tags/powershell-ssh-mcp@0.2.0', sha: SHA, appsRoot },
      async (binary, args) => {
        calls.push({ binary, args })
        if (binary === 'npm') {
          stagingDir = args[2] ?? ''
          await writeFile(path.join(stagingDir, 'powershell-ssh-mcp-0.2.0.tgz'), bytes)
        }
        return ''
      },
      () =>
        Promise.resolve({
          sha: SHA,
          tagName: 'powershell-ssh-mcp@0.2.0',
          isDraft: false,
          isPrerelease: false,
          publishedAt: '2026-12-29T00:00:00Z'
        })
    )
    assert.equal(result.tag, 'powershell-ssh-mcp@0.2.0')
    assert.equal(result.appName, 'powershell-ssh-mcp')
    assert.equal(result.version, '0.2.0')
    assert.deepEqual(
      result.assets.map((asset) => asset.tarballName),
      ['powershell-ssh-mcp.tgz']
    )
    assert.equal(calls.length, 2)
    const [, ghCall] = calls
    assert.ok(ghCall)
    assert.deepEqual(ghCall.args.slice(0, 3), ['release', 'upload', 'powershell-ssh-mcp@0.2.0'])
    assert.deepEqual(ghCall.args.slice(5), ['--repo', REPOSITORY, '--clobber'])
    const restored = JSON.parse(
      await readFile(path.join(appsRoot, 'powershell-ssh-mcp/package.json'), 'utf8')
    ) as { version: string }
    assert.equal(restored.version, '0.1.0')
    await assert.rejects(() => access(stagingDir))
  } finally {
    await rm(appsRoot, { recursive: true, force: true })
  }
})

await test('rejects non-per-app tags, prereleases, and unknown app names before running npm or gh', async () => {
  const appsRoot = await createTempAppsRoot()
  let invoked = false
  const spyRun = () => {
    invoked = true
    return Promise.resolve('')
  }
  try {
    await assert.rejects(() =>
      publishMcpReleaseAssets({ ref: 'refs/tags/v0.1.0', sha: SHA, appsRoot }, spyRun)
    )
    await assert.rejects(() =>
      publishMcpReleaseAssets(
        { ref: 'refs/tags/ihc-purchase-mcp@0.1.0-beta.1', sha: SHA, appsRoot },
        spyRun
      )
    )
    await assert.rejects(() =>
      publishMcpReleaseAssets(
        { ref: 'refs/tags/unknown-mcp@0.1.0', sha: SHA, appsRoot },
        spyRun,
        () =>
          Promise.resolve({
            sha: SHA,
            tagName: 'unknown-mcp@0.1.0',
            isDraft: false,
            isPrerelease: false,
            publishedAt: '2026-12-29T00:00:00Z'
          })
      )
    )
    assert.equal(invoked, false)
  } finally {
    await rm(appsRoot, { recursive: true, force: true })
  }
})
