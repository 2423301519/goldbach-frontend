// Refresh only before releasing to staging. Production reuses the identical staged bytes.
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { atlasEntry, atlasPageSize, atlasStamp, decodeAtlas, localizedAtlas } from '../src/js/atlas-data.mjs'

const dataDir = fileURLToPath(new URL('../src/data/', import.meta.url))
const names = ['core', 'zh', 'en']
const chunkSize = 350000 // Leave room for base64 under Vite's 500 kB JS chunk budget.
const hash = /^[0-9a-f]{64}$/

export async function readIndex(dir = dataDir) {
  const files = (await readdir(dir)).sort()
  const [core, zh, en] = await Promise.all(
    names.map(async (name) => {
      const parts = files.filter(
        (file) => file.startsWith('goldbach-' + name + '-') && file.endsWith('.atlas'),
      )
      return decodeAtlas(await Promise.all(parts.map((file) => readFile(join(dir, file)))))
    }),
  )
  const chinese = localizedAtlas(core, zh)
  const english = localizedAtlas(core, en)
  const nodes = chinese.nodes.map((node, i) => ({
    ...node,
    text: { zh: node.text, en: english.nodes[i].text },
  }))
  return { ...core, nodes }
}

export async function writeIndex({ manifest_sha256, catalogue_revision, nodes }, dir = dataDir) {
  if (!hash.test(manifest_sha256) || !nodes.length || new Set(nodes.map((n) => n.id)).size !== nodes.length)
    throw new Error('Incomplete atlas index')
  const parts = {
    core: { manifest_sha256, catalogue_revision, nodes: nodes.map(({ text, ...node }) => node) },
    zh: { manifest_sha256, texts: nodes.map((n) => n.text.zh) },
    en: { manifest_sha256, texts: nodes.map((n) => n.text.en) },
  }
  await mkdir(dir, { recursive: true })
  const tmp = await mkdtemp(join(dir, '.refresh-'))
  try {
    const stale = new Set((await readdir(dir)).filter((f) => /^goldbach-(core|zh|en)-\d+\.atlas$/.test(f)))
    for (const name of names) {
      const bytes = gzipSync(JSON.stringify(parts[name]), { level: 9 })
      for (let pos = 0; pos < bytes.length; pos += chunkSize) {
        const file = 'goldbach-' + name + '-' + String(pos / chunkSize).padStart(3, '0') + '.atlas'
        await writeFile(join(tmp, file), bytes.subarray(pos, pos + chunkSize))
        stale.delete(file)
      }
    }
    for (const file of await readdir(tmp)) await rename(join(tmp, file), join(dir, file))
    for (const file of stale) await unlink(join(dir, file))
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}

// Same compact, ordered JSON as the server's _catalogue_manifest (ASCII escapes).
function checkManifest({ manifest, manifest_sha256 }) {
  if (
    !Array.isArray(manifest) ||
    !manifest.length ||
    manifest.some(
      ([id, generated, sha]) =>
        !id || typeof id !== 'string' || typeof generated !== 'boolean' || !hash.test(sha),
    ) ||
    new Set(manifest.map(([id]) => id)).size !== manifest.length
  )
    throw new Error('Invalid public atlas manifest')
  const json = JSON.stringify(manifest).replace(
    /[^ -~]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )
  if (createHash('sha256').update(json).digest('hex') !== manifest_sha256)
    throw new Error('Atlas manifest digest mismatch')
}

export async function refreshAtlas({
  origin = 'https://www.goldbach.tech',
  dir = dataDir,
  full = false,
  pause = 200,
} = {}) {
  const get = async (path) => {
    const response = await fetch(new URL('/api/' + path, origin), {
      signal: AbortSignal.timeout(30000),
      redirect: 'error',
    })
    if (!response.ok) throw new Error(path + ' failed with HTTP ' + response.status)
    return response.json()
  }
  const status = (known) => get('catalogue-status?view=compact' + (known ? '&known_manifest=' + known : ''))
  const previous = full ? null : await readIndex(dir)
  let revision = previous?.catalogue_revision
  const cached = new Map(previous?.nodes.map((n) => [n.id, n]))
  let catalogue = await status(previous?.manifest_sha256)
  if (previous && catalogue.manifest_sha256 === previous.manifest_sha256) {
    if (catalogue.catalogue_revision === revision) return { count: cached.size, pages: 0 }
    catalogue = await status()
  }

  let pages = 0
  for (let attempt = 0; attempt < 3; attempt++) {
    checkManifest(catalogue)
    const { manifest, manifest_sha256, catalogue_revision } = catalogue
    // Route, dependency or wording changes can leave the statement stamp unchanged.
    if (revision !== catalogue_revision) cached.clear()
    revision = catalogue_revision
    let drift = false
    for (let start = 0; start < manifest.length; start += atlasPageSize) {
      const entries = manifest.slice(start, start + atlasPageSize)
      if (entries.every((e) => cached.get(e[0])?.stamp === atlasStamp(e))) continue
      const page = 1 + start / atlasPageSize
      if (pages++) await delay(pause)
      const data = await get('task-page?lang=zh&limit=' + atlasPageSize + '&page=' + page)
      if (
        data.page !== page ||
        data.total !== manifest.length ||
        data.gaps.length !== entries.length ||
        data.gaps.some((gap, i) => gap.id !== entries[i][0])
      ) {
        drift = true
        break
      }
      data.gaps.forEach((gap, i) => {
        const node = atlasEntry(gap, 'zh', entries[i])
        node.text = { zh: node.text, en: atlasEntry(gap, 'en', entries[i]).text }
        cached.set(node.id, node)
      })
    }
    // Keep good rows in memory across a changing catalogue. Publish only one verified version.
    const latest = await status(manifest_sha256)
    if (!drift && latest.manifest_sha256 === manifest_sha256 && latest.catalogue_revision === revision) {
      const nodes = manifest.map(([id]) => cached.get(id))
      await writeIndex({ manifest_sha256, catalogue_revision, nodes }, dir)
      return { count: nodes.length, pages }
    }
    if (attempt < 2) catalogue = latest.manifest ? latest : await status()
  }
  throw new Error('Atlas changed during synchronization. Previous index retained.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const { count, pages } = await refreshAtlas({
    origin: args.find((arg) => !arg.startsWith('--')),
    full: args.includes('--full'),
  })
  console.log('Goldbach atlas synced:', count, 'lemmas,', pages, 'pages fetched for both languages')
}
