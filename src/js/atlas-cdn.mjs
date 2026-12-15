// Immutable files contain only public structure and translations. The overview
// identifies the files and carries verdicts in exactly the same node order.
const digestPattern = /^[0-9a-f]{64}$/
const MiB = 1024 * 1024
const nonempty = (value) => typeof value === 'string' && value.length > 0

export class AtlasBusyError extends Error {}

export function atlasDescriptor(overview) {
  if (overview.atlas) return overview.atlas
  // Until CDN read-back succeeds, these hashes are available only on this site.
  return overview.atlas_origin?.origin === true ? { ...overview.atlas_origin, originOnly: true } : null
}

function proofBits(atlas, counts) {
  const { count, proofs } = atlas
  if (
    atlas.v !== 1 ||
    !['production', 'staging'].includes(atlas.environment) ||
    ![atlas.core, atlas.zh, atlas.en].every((h) => typeof h === 'string' && digestPattern.test(h)) ||
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > 100000 ||
    count !== counts?.published ||
    typeof proofs !== 'string' ||
    proofs.length !== Math.ceil(count / 24) * 4
  )
    throw new Error('Invalid atlas descriptor')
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
  const capped = stream.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        limit -= chunk.byteLength
        if (limit < 0) throw new Error('Oversized atlas file')
        controller.enqueue(chunk)
      },
    }),
  )
  return new Response(capped)
}

export function decodeAtlas(parts) {
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))
  return bounded(stream, 64 * MiB).json()
}

async function download(url, hash, signal, origin) {
  const response = await fetch(url, {
    signal,
    credentials: origin ? 'same-origin' : 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  })
  if (origin && (response.status === 429 || response.status >= 500))
    throw new AtlasBusyError('Atlas origin busy')
  if (response.status !== 200) throw new Error('Atlas file unavailable')
  const bytes = await bounded(response.body, 8 * MiB).arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') !== hash)
    throw new Error('Atlas digest mismatch')
  signal.throwIfAborted()
  return decodeAtlas([bytes])
}

function combine(core, texts, count, proved) {
  if (!Array.isArray(core) || !Array.isArray(texts) || core.length !== count || texts.length !== count)
    throw new Error('Incorrect atlas length')
  const ids = new Set()
  return core.map(({ id, route, program, role, parents, originId }, i) => {
    const text = texts[i]
    if (
      ![id, route, program, role, text].every(nonempty) ||
      ids.has(id) ||
      !Array.isArray(parents) ||
      !parents.every(nonempty) ||
      (originId !== undefined && (!nonempty(originId) || originId === id))
    )
      throw new Error('Invalid atlas node')
    ids.add(id)
    const node = { id, route, program, role, parents, text, proved: proved(i) }
    if (originId) node.originId = originId
    return node
  })
}

export function cdnAtlasLoader() {
  // One verified file per layer. Updating verdicts alone needs no downloads.
  const cache = new Map()
  const pending = new Map()
  let skipCdnUntil = 0

  // A proof update or language switch may share an in-flight file. Stop the
  // physical transfer only when its last consumer leaves.
  function transfer(url, hash, origin, timeout, signal) {
    signal?.throwIfAborted()
    let job = pending.get(url)
    if (!job) {
      const controller = new AbortController()
      const deadline = AbortSignal.any([controller.signal, AbortSignal.timeout(timeout)])
      job = { controller, users: 0, result: download(url, hash, deadline, origin) }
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
    const last = cache.get(part)
    if (last?.hash === hash) return last.data
    const origin = atlas.origin === true
    let data
    if (!origin || (!atlas.originOnly && Date.now() >= skipCdnUntil)) {
      const folder = atlas.environment === 'production' ? 'prod' : 'staging'
      const url = `https://static.goldbach.tech/assets/site/${folder}/atlas/v1/${hash}.gz`
      try {
        data = await transfer(url, hash, false, origin ? 3000 : 10000, signal)
      } catch (error) {
        signal?.throwIfAborted()
        if (!origin) throw error
        skipCdnUntil = Date.now() + 30000
      }
    }
    if (data === undefined) {
      try {
        data = await transfer('/api/atlas?sha256=' + hash, hash, true, 10000, signal)
      } catch (error) {
        signal?.throwIfAborted()
        // A stalled origin is unlikely to handle several more dynamic reads.
        if (error?.name === 'TimeoutError') throw new AtlasBusyError('Atlas origin timed out')
        throw error
      }
    }
    signal?.throwIfAborted()
    cache.set(part, { hash, data })
    return data
  }

  return async (atlas, counts, lang, signal) => {
    if (!atlas || !globalThis.crypto?.subtle || !['zh', 'en'].includes(lang)) return null
    try {
      signal?.throwIfAborted()
      const proved = proofBits(atlas, counts)
      // A busy response from either file must take precedence over a 404
      // from the other. Do not send the legacy catalogue and paging requests.
      const files = await Promise.allSettled([read(atlas, 'core', signal), read(atlas, lang, signal)])
      signal?.throwIfAborted()
      const busy = files.find((file) => file.reason instanceof AtlasBusyError)
      if (busy) throw busy.reason
      if (files.some((file) => file.status === 'rejected')) return null
      return combine(files[0].value, files[1].value, atlas.count, proved)
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof AtlasBusyError) throw error
      return null
    }
  }
}
