// The overview identifies either a complete CDN snapshot or a verified base
// with a small insertion patch. A pending origin-only version cannot start a map.
const digestPattern = /^[0-9a-f]{64}$/
const MiB = 1024 * 1024
const nonempty = (value) => typeof value === 'string' && value.length > 0
const digest = (value) => typeof value === 'string' && digestPattern.test(value)

export class AtlasDeltaError extends Error {}

export function atlasDescriptor(overview) {
  if (overview.atlas) {
    const atlas = overview.atlas
    return atlas.delta === undefined && atlas.base_count === undefined ? atlas : null
  }
  return overview.atlas_delta?.delta && overview.atlas_delta.base_count ? overview.atlas_delta : null
}

function proofBits(atlas, counts) {
  const { count, proofs, base_count, delta } = atlas
  if (
    atlas.v !== 1 ||
    !['production', 'staging'].includes(atlas.environment) ||
    ![atlas.core, atlas.zh, atlas.en].every(digest) ||
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > 100000 ||
    count !== counts?.published ||
    typeof proofs !== 'string' ||
    proofs.length !== Math.ceil(count / 24) * 4
  )
    throw new Error('Invalid atlas descriptor')
  if (delta !== undefined || base_count !== undefined) {
    if (
      !digest(delta) ||
      !Number.isSafeInteger(base_count) ||
      base_count < 1 ||
      base_count >= count ||
      count - base_count > 48
    )
      throw new Error('Invalid atlas delta descriptor')
  }
  const bits = atob(proofs)
  if (bits.length !== Math.ceil(count / 8) || btoa(bits) !== proofs)
    throw new Error('Invalid atlas proof bitmap')
  const proved = (i) => !!(bits.charCodeAt(i >> 3) & (1 << (i & 7)))
  let total = 0
  for (let i = 0; i < bits.length * 8; i++) {
    if (!proved(i)) continue
    if (i >= count) throw new Error('Invalid atlas proof padding')
    total++
  }
  if (total !== counts.accepted) throw new Error('Inconsistent atlas proof count')
  return proved
}

function bounded(stream, limit) {
  return new Response(
    stream.pipeThrough(
      new TransformStream({
        transform(chunk, controller) {
          limit -= chunk.byteLength
          if (limit < 0) throw new Error('Oversized atlas file')
          controller.enqueue(chunk)
        },
      }),
    ),
  )
}

async function download(url, hash, signal, delta) {
  const response = await fetch(url, {
    signal,
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  })
  if (response.status !== 200) throw new Error('Atlas file unavailable')
  const bytes = await bounded(response.body, delta ? 32 * 1024 : 8 * MiB).arrayBuffer()
  const checksum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(checksum, (n) => n.toString(16).padStart(2, '0')).join('') !== hash)
    throw new Error('Atlas digest mismatch')
  signal.throwIfAborted()
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return bounded(stream, delta ? 256 * 1024 : 64 * MiB).json()
}

function node({ id, route, program, role, parents, originId }, text, ids) {
  if (
    ![id, route, program, role, text].every(nonempty) ||
    ids.has(id) ||
    !Array.isArray(parents) ||
    !parents.every(nonempty) ||
    (originId !== undefined && (!nonempty(originId) || originId === id))
  )
    throw new Error('Invalid atlas node')
  ids.add(id)
  const row = { id, route, program, role, parents, text }
  if (originId) row.originId = originId
  return row
}

// The server only sends new rows. Their indices and the proof bitmap both
// refer to the final order. Never mutate cached CDN data while merging.
function insertRows(base, ids, patch, count, lang) {
  if (!Array.isArray(patch) || patch.length !== count - base.length)
    throw new Error('Incorrect atlas delta length')
  const result = []
  let pos = 0
  for (const [inserted, item] of patch.entries()) {
    const { index } = item
    const before = index - inserted
    if (
      !Number.isInteger(index) ||
      before < pos ||
      before > base.length ||
      !nonempty(item.zh) ||
      !nonempty(item.en)
    )
      throw new Error('Invalid atlas insertion')
    while (pos < before) result.push(base[pos++])
    result.push(node(item, item[lang], ids))
  }
  while (pos < base.length) result.push(base[pos++])
  return result
}

export function cdnAtlasLoader() {
  const cache = new Map()
  const pending = new Map()

  // A proof update or language switch may share an in-flight file. Stop the
  // physical transfer only when its last consumer leaves.
  function transfer(url, hash, delta, signal) {
    signal?.throwIfAborted()
    let job = pending.get(url)
    if (!job) {
      const controller = new AbortController()
      const deadline = AbortSignal.any([controller.signal, AbortSignal.timeout(delta ? 5000 : 10000)])
      job = { controller, users: 0, result: download(url, hash, deadline, delta) }
      pending.set(url, job)
    }
    job.users++
    const release = () => {
      if (--job.users === 0) {
        pending.delete(url)
        job.controller.abort()
      }
    }
    if (!signal) return job.result.finally(release)
    return new Promise((resolve, reject) => {
      const cancel = () => {
        release()
        reject(signal.reason)
      }
      signal.addEventListener('abort', cancel, { once: true })
      job.result.then(resolve, reject).finally(() => {
        signal.removeEventListener('abort', cancel)
        if (!signal.aborted) release()
      })
    })
  }

  async function read(atlas, part, signal) {
    const hash = atlas[part]
    const folder = atlas.environment === 'production' ? 'prod' : 'staging'
    const delta = part === 'delta'
    const url = delta
      ? '/api/atlas-delta?sha256=' + hash
      : `https://static.goldbach.tech/assets/site/${folder}/atlas/v1/${hash}.gz`
    const last = cache.get(part)
    if (last?.url === url) return last.data
    const data = await transfer(url, hash, delta, signal)
    signal?.throwIfAborted()
    cache.set(part, { url, data })
    return data
  }

  return async (atlas, counts, lang, signal) => {
    signal?.throwIfAborted()
    if (!atlas || !globalThis.crypto?.subtle || !['zh', 'en'].includes(lang))
      throw new Error('No verifiable CDN atlas')
    const proved = proofBits(atlas, counts)
    const [core, texts] = await Promise.all([read(atlas, 'core', signal), read(atlas, lang, signal)])
    signal?.throwIfAborted()
    const size = atlas.base_count ?? atlas.count
    if (!Array.isArray(core) || !Array.isArray(texts) || core.length !== size || texts.length !== size)
      throw new Error('Incorrect atlas length')
    const ids = new Set()
    let rows = core.map((item, i) => node(item, texts[i], ids))

    // This is the only map request to the API. It is unreachable until both
    // CDN layers have passed all integrity, shape and uniqueness checks.
    if (atlas.delta) {
      try {
        const patch = await read(atlas, 'delta', signal)
        signal?.throwIfAborted()
        rows = insertRows(rows, ids, patch, atlas.count, lang)
      } catch (error) {
        signal?.throwIfAborted()
        throw new AtlasDeltaError('Atlas delta unavailable', { cause: error })
      }
    }
    rows.forEach((row, i) => {
      row.proved = proved(i)
    })
    return rows
  }
}
