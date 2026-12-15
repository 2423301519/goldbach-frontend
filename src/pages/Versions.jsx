import { request } from '../api/http.mjs'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigation } from '../components/Navigation'
import { Failure } from '../components/Common'
import { useTitle } from '../hooks'
import { tr } from '../js/config.mjs'

function useVersion(route, params) {
  return useQuery({
    queryKey: ['versions', route, params],
    enabled: !!params,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await request('/api/versions/' + route + '?' + new URLSearchParams(params), {
        signal,
        fallback: tr('找不到该版本或路径', 'Version or path not found'),
      })
      return route === 'source' ? response.text() : response.json()
    },
  })
}
export default function Versions() {
  const title = tr('题库与证明版本', 'Catalogue and proof versions')
  useTitle(title, title)
  const [refs, setRefs] = useState(null)
  const [file, setFile] = useState(null)
  const [source, setSource] = useState(null)
  const [fields, setFields] = useState({ ref: 'main', path: 'research/gaps.json' })
  const diff = useVersion('diff', refs)
  const patch = useVersion('diff', file)
  const text = useVersion('source', source)
  const result = diff.data
  function compare(e) {
    e.preventDefault()
    setFile(null)
    setRefs({ ...Object.fromEntries(new FormData(e.currentTarget)), offset: 0 })
  }
  function select(path) {
    setFile({ base: result.base, head: result.head, path })
    setFields({ ref: result.head, path })
  }
  return (
    <>
      <Navigation />
      <main id="main" className="shell versions">
        <h1>{title}</h1>
        <form id="compare" onSubmit={compare}>
          <label>
            {tr('基准提交或分支', 'Base commit or branch')}
            <input name="base" required />
          </label>
          <label>
            {tr('目标提交或分支', 'Head commit or branch')}
            <input name="head" defaultValue="main" required />
          </label>
          <button className="button" disabled={diff.isFetching}>
            {tr('对比', 'Compare')}
          </button>
        </form>
        <p>
          {tr(
            '输入两个提交 SHA 或分支名，再选择文件查看 Lean 差异。',
            'Enter two commit SHAs or branches, then select a Lean file to inspect its diff.',
          )}
        </p>
        {diff.isError && <Failure query={diff} text={diff.error.message} />}
        {result && (
          <>
            <p id="summary" role="status">
              {result.total} {tr('个文件', 'files')} · +{result.added} / −{result.deleted}
            </p>
            <table>
              <thead>
                <tr>
                  <th>{tr('文件', 'File')}</th>
                  <th>{tr('增加', 'Added')}</th>
                  <th>{tr('删除', 'Deleted')}</th>
                </tr>
              </thead>
              <tbody id="files">
                {result.files.map((f) => (
                  <tr key={f.path}>
                    <td>
                      {f.path.startsWith('lean/') && f.path.endsWith('.lean') ? (
                        <button type="button" onClick={() => select(f.path)}>
                          {f.path}
                        </button>
                      ) : (
                        f.path
                      )}
                    </td>
                    <td>{f.added ?? '—'}</td>
                    <td>{f.deleted ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {result.files.length > 0 && refs.offset + result.files.length < result.total && (
              <button
                id="next"
                onClick={() => setRefs({ ...refs, offset: refs.offset + result.files.length })}
              >
                {tr('下一页', 'Next')}
              </button>
            )}
          </>
        )}
        <section>
          <h2>{tr('Lean 差异', 'Lean diff')}</h2>
          <pre id="patch">
            {patch.error?.message ??
              patch.data?.patch ??
              (patch.isFetching ? '…' : tr('选择列表中的 Lean 文件', 'Select a Lean file'))}
          </pre>
        </section>
        <form
          id="source"
          onSubmit={(e) => {
            e.preventDefault()
            setSource(fields)
          }}
        >
          <h2>{tr('历史题面与源码', 'Historical statements and sources')}</h2>
          <label>
            {tr('提交或分支', 'Commit or branch')}
            <input
              name="ref"
              value={fields.ref}
              required
              onChange={(e) => setFields({ ...fields, ref: e.target.value })}
            />
          </label>
          <label>
            {tr('仓库内路径', 'Repository path')}
            <input
              name="path"
              value={fields.path}
              required
              size={36}
              onChange={(e) => setFields({ ...fields, path: e.target.value })}
            />
          </label>
          <button className="button" disabled={text.isFetching}>
            {tr('查看', 'View')}
          </button>
          <pre id="text">{text.error?.message ?? text.data}</pre>
        </form>
      </main>
    </>
  )
}
