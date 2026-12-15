import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

const deskPath = '^/problems/[a-z0-9-]+/'
const fragments = '^/_web/(?:problems/(?:[a-z0-9-]+/)?|community/|research-changes)?(?:\\?|$)'
const publicSite = 'https://www.goldbach.tech'

// Use the same routing for the development server and the production-build preview.
function routes(server) {
  server.middlewares.use((req, res, next) => {
    const path = req.url.split('?')[0]
    const suffix = req.url.slice(path.length)
    if (/^\/(?:community|ratings|problems(?:\/[a-z0-9-]+)?)$/.test(path)) {
      res.writeHead(308, { Location: path + '/' + suffix }).end()
      return
    }
    if (/^\/admin\/?$/.test(path)) {
      res.setHeader('Cache-Control', 'no-store')
      req.url = '/admin/index.html' + suffix
    } else if (
      /^\/(?:community\/|ratings\/|problems\/(?:[a-z0-9-]+\/)?|versions\/?|research-changes\/?)$/.test(path)
    ) {
      req.url = '/index.html' + suffix
    }
    next()
  })
}

function backendProxy(target, readOnly, legacy) {
  const options = {
    target,
    changeOrigin: true,
    timeout: 35000,
    bypass(req, res) {
      if (!readOnly) return
      // A checkout without configuration can preview public data, never submit to production.
      if (
        !['GET', 'HEAD'].includes(req.method) ||
        req.headers['x-goldbach-token'] ||
        req.headers.authorization
      ) {
        res.writeHead(403, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            error: 'read_only_preview',
            message: 'Set GOLDBACH_BACKEND for an authenticated backend.',
          }),
        )
        return false
      }
      delete req.headers.cookie
    },
    configure(proxy) {
      if (readOnly)
        proxy.on('proxyRes', (response) => {
          delete response.headers['set-cookie']
        })
    },
  }
  return {
    '^/(?:api/|health(?:\\?|$)|auth/|downloads/|uploads/|sponsors/|verified-imports\\.json|join(?:-zh)?\\.txt)':
      options,
    [deskPath + '(?:api/|join(?:-zh)?\\.txt)']: options,
    '^/(?:discussion(?:-wechat)?-qr|core-team-signup)\\.svg': options,
    ...(legacy && { [fragments]: { ...options, rewrite: (path) => path.slice('/_web'.length) } }),
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = backendProxy(
    env.GOLDBACH_BACKEND || publicSite,
    !env.GOLDBACH_BACKEND,
    env.VITE_WEB_FRAGMENTS !== 'false',
  )
  return {
    appType: 'mpa',
    plugins: [
      react(),
      { name: 'goldbach-routes', configureServer: routes, configurePreviewServer: routes },
      {
        name: 'admin-dev-refresh',
        apply: 'serve',
        // Allow the local hot-reload socket during development only.
        transformIndexHtml(html, ctx) {
          return ctx.path === '/admin/index.html'
            ? html.replace("connect-src 'self'", "connect-src 'self' ws:")
            : html
        },
      },
    ],
    server: { proxy },
    preview: { proxy },
    build: {
      rolldownOptions: {
        input: { site: resolve('index.html'), admin: resolve('admin/index.html') },
      },
    },
  }
})
