import { Children, useEffect, useId, useRef } from 'react'
import { lang, tr } from '../js/config.mjs'

const report = {
  id: '2118501979664274789',
  date: '2026-12-22',
  title: tr(
    '一起来证明哥德巴赫猜想活动 2026.12.22 进展汇报',
    'Goldbach proof project: December 22, 2026 progress report',
  ),
  summary: tr(
    '12 月 11 日至 21 日，Our Goldbach⁺ 开放数学研究社区在 11 天内公布了 17 项数学研究成果，涉及 Kotzig 完美一因子分解猜想、Erdős 第 1174 号问题等。',
    'From December 11 to 21, the Our Goldbach⁺ community announced 17 research results in 11 days, including work on Kotzig’s perfect one-factorization conjecture and Erdős problem 1174.',
  ),
}
const seenKey = 'goldbach.stage-news.zhihu-' + report.id

function ReportLink({ id = report.id, placement, ...props }) {
  return (
    <a
      href={'https://zhuanlan.zhihu.com/p/' + id}
      target="_blank"
      rel="noopener noreferrer"
      data-partner-id="zhihu"
      data-placement-id={placement}
      data-destination-id={'p' + id}
      {...props}
    >
      {tr('阅读知乎原文', 'Read on Zhihu')} ↗
    </a>
  )
}

export function Announcement() {
  const dialog = useRef(null)
  useEffect(() => {
    if (location.hash || new URLSearchParams(location.search).has('lemma')) return
    try {
      if (localStorage.getItem(seenKey) === '1') return
    } catch {}
    dialog.current.showModal?.()
  }, [])

  function remember() {
    try {
      localStorage.setItem(seenKey, '1')
    } catch {}
  }

  function showUpdates() {
    dialog.current.close()
    document.getElementById('stage-results-news')?.focus({ preventScroll: true })
  }

  return (
    <dialog
      ref={dialog}
      className="rankings-dialog stage-news"
      id="stage-news-dialog"
      aria-labelledby="stage-news-title"
      onClose={remember}
    >
      <div className="rankings-dialog-heading">
        <time dateTime={report.date}>{report.date.replaceAll('-', '.')}</time>
        <form method="dialog">
          <button>{tr('关闭', 'Close')}</button>
        </form>
      </div>
      <h2 id="stage-news-title">{report.title}</h2>
      <p>{report.summary}</p>
      <div className="stage-news-actions">
        <ReportLink
          placement="news_dialog"
          className="button"
          data-news-link=""
          onClick={() => dialog.current.close()}
        />
        <a href="#stage-results-news" onClick={showUpdates}>
          {tr('查看近期进展', 'See recent updates')}
        </a>
      </div>
    </dialog>
  )
}

function Update({ date, dateLabel, title, titleLang, summary, source, children, latest }) {
  const count = Children.count(children)
  const titleId = useId()
  const sourcesId = useId()
  return (
    <li id={latest ? 'stage-results-news' : undefined} tabIndex={latest ? -1 : undefined}>
      <time dateTime={date}>{dateLabel ?? date.replaceAll('-', '.')}</time>
      <h4 lang={titleLang} id={titleId}>
        {title}
      </h4>
      <p>{summary}</p>
      <div className="story-sources">
        {source}
        {count > 0 && (
          <>
            <button type="button" popoverTarget={sourcesId} aria-describedby={titleId}>
              {tr('更多资料', 'More sources')} ({count})
            </button>
            <div id={sourcesId} popover="auto" role="group" aria-labelledby={titleId}>
              <button type="button" popoverTarget={sourcesId} popoverTargetAction="hide">
                {tr('关闭', 'Close')}
              </button>
              {children}
            </div>
          </>
        )}
      </div>
    </li>
  )
}

function ExternalSource({ children, ...props }) {
  return (
    <a target="_blank" rel="noopener noreferrer" {...props}>
      {children} ↗
    </a>
  )
}

export function RecentUpdates() {
  return (
    <aside className="story-papers" aria-labelledby="story-news-title">
      <div className="story-news-heading">
        <h3 className="story-news-title" id="story-news-title">
          {tr('近期进展与原文', 'Recent results and original sources')}
        </h3>
        <a className="button button-primary" href={'/?view=papers&lang=' + lang}>
          {tr('科研成果', 'Research Results')} <span aria-hidden="true">→</span>
        </a>
      </div>
      <ol className="story-news">
        <Update
          latest
          date={report.date}
          title={report.title}
          summary={report.summary}
          source={<ReportLink placement="story_discussion" />}
        />
        <Update
          date="2026-12-14"
          title="一起来证明哥德巴赫猜想活动最新进展：开源众筹项目也能创造数学核弹雨了？"
          titleLang="zh-CN"
          summary={tr(
            '社区报告汇总了特征二有限域上的多项式孪生素数、强二元哥德巴赫及整数 Skolem 问题等进展。',
            'The report covers twin primes and binary Goldbach over polynomial rings in characteristic two, and the integer Skolem problem.',
          )}
          source={<ReportLink id="2115910517739082842" placement="story_discussion" />}
        >
          <ExternalSource href="https://github.com/OurGoldbachProofs/char2-twin-primes-goldbach">
            {tr('论文与证明源码', 'Paper and proof code')}
          </ExternalSource>
          <ExternalSource href="https://github.com/OurGoldbachProofs/char2-twin-primes-goldbach/discussions/2">
            {tr('独立复现报告', 'Independent reproduction report')}
          </ExternalSource>
        </Update>
        <Update
          date="2026-12-08"
          title={tr('二元 Corrádi–Kátai 猜想的 Lean 形式化', 'Corrádi–Kátai formalization')}
          summary={tr(
            '全整数版本通过独立构建与公理审计。证明依赖的 Dirichlet GRH 形式化仍在接受数学复核。',
            'The all-integer proof passed build and axiom checks. Its formalization of Dirichlet GRH remains under mathematical review.',
          )}
          source={
            <ExternalSource
              href="https://www.zhihu.com/question/2113745664840679634/answer/2113748591235818057"
              rel="noopener"
              data-partner-id="zhihu"
              data-placement-id="story_discussion"
              data-destination-id="q2113745664840679634"
            >
              {tr('去知乎讨论', 'Join the Zhihu discussion')}
            </ExternalSource>
          }
        >
          <ExternalSource href="https://github.com/Goldbach-Proofs/binary-goldbach-chowla">
            {tr('项目仓库', 'Project repository')}
          </ExternalSource>
          <ExternalSource href="https://doi.org/10.5281/zenodo.24971842">
            {tr('Zenodo 归档', 'Zenodo archive')}
          </ExternalSource>
          <ExternalSource href="https://arxiv.org/html/2608.13266v1#S1.SS2">
            {tr('猜想原文与历史', 'Conjecture and history')}
          </ExternalSource>
          <ExternalSource href="https://academic.oup.com/imrn/article/2024/16/11865/7704606">
            {tr('Mangerel 论文', 'Mangerel’s paper')}
          </ExternalSource>
          <ExternalSource href="https://arxiv.org/html/2608.13266v1#S1.SS1">
            {tr('Krishnamoorthy 定理 2', 'Krishnamoorthy’s Theorem 2')}
          </ExternalSource>
          <ExternalSource href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/8681">
            {tr('Liouville 合入记录', 'Liouville merge record')}
          </ExternalSource>
          <ExternalSource href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/8701">
            {tr('Möbius 合入记录', 'Möbius merge record')}
          </ExternalSource>
          <ExternalSource href="https://github.com/Visio-Vanitas/goldbach-chowla/commit/6a59896">
            {tr('初始提交', 'Initial commit')}
          </ExternalSource>
          <ExternalSource href="https://github.com/CGandGameEngineLearner/goldbach-proofs/commit/e7398f631e">
            {tr('次弧组装提交', 'Minor-arc assembly commit')}
          </ExternalSource>
        </Update>
        <Update
          date="2026-12-03"
          title={tr('哥德巴赫「1+2」进展登顶知乎热榜', 'Goldbach 1+2 tops Zhihu')}
          summary={tr(
            '两支团队通过 AI 与公众协作推进全偶数「1+2」证明，相关讨论登上知乎热榜第一。',
            'Two teams worked with AI and public contributors on the 1+2 result for all even numbers. The discussion ranked first on Zhihu.',
          )}
          source={
            <ExternalSource
              href="https://www.zhihu.com/question/2111218798225253899"
              rel="noopener"
              data-click-track="zhihu-question"
              data-partner-id="zhihu"
              data-placement-id="story_discussion"
              data-destination-id="q2111218798225253899"
            >
              {tr('前往知乎热榜讨论', 'Join the Zhihu discussion')}
            </ExternalSource>
          }
        />
        <Update
          date="2026-11-26"
          title={tr('千早爱音提交「1+3」条件证明稿', 'Visio-Vanitas’s conditional 1+3 proof')}
          summary={tr(
            '该稿在 Dirichlet GRH 下讨论所有不小于 4 的偶数。证明稿与 Lean 证书仍待独立复核。',
            'The draft assumes Dirichlet GRH and covers even numbers from four onward. The draft and Lean certificate await independent review.',
          )}
          source={
            <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs/blob/main/research/checkpoint/2026-11-27-one-plus-three/proof.md">
              {tr('阅读证明稿', 'Read the manuscript')}
            </a>
          }
        >
          <ExternalSource href="https://www.bilibili.com/video/BV1Qp1TzzE6f/" data-news-video="">
            {tr('观看 B 站原视频', 'Watch the original video on Bilibili')}
          </ExternalSource>
          <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/3289">
            {tr('查看提交与复核说明', 'View the submission and review notes')} ↗
          </a>
        </Update>
        <Update
          date="2026-11-21"
          dateLabel={tr('2026.11.21', '21 Nov 2026')}
          title={tr('黎曼猜想的 Lean 核验', 'Lean checks for the Riemann hypothesis')}
          summary={tr(
            'Lean 与 Mathlib 社区确认，所核验的命题与 Mathlib 定义一致，证明通过多个检查器。',
            'The Lean and Mathlib communities confirmed that the statement matches Mathlib’s definition and that multiple checkers accepted the proof.',
          )}
          source={tr(
            <a href="https://www.thepaper.cn/newsDetail_forward_34530277">澎湃新闻报道</a>,
            <a href="https://www.nature.com/articles/d41586-026-03812-7">Nature news report</a>,
          )}
        >
          <a href="https://leanprover-community.github.io/blog/posts/riemann-hypothesis/">
            {tr('社区核验声明', 'Community verification statement')}
          </a>
          <a href="https://math.mit.edu/~drew/grh/">{tr('MIT 核验记录', 'MIT verification record')}</a>
        </Update>
        <Update
          date="2026-11-13"
          dateLabel={tr('2026.11.13', '13 Nov 2026')}
          title={tr('强哥德巴赫猜想的条件性路线', 'A conditional route to binary Goldbach')}
          summary={tr(
            '李嘉旻、刘建亚在 Dirichlet GRH 和两项谱假设之一成立的条件下，给出充分大偶数的两素数分解。',
            'Li and Liu obtain a two-prime sum for every sufficiently large even number under Dirichlet GRH and either of two spectral assumptions.',
          )}
          source={tr(
            <a href="https://mrc.sdu.edu.cn/info/1018/2193.htm">山东大学 · 中文摘要</a>,
            <a href="https://mrc.sdu.edu.cn/english/info/1018/1514.htm">Shandong University abstract</a>,
          )}
        >
          <a href="https://mrc.sdu.edu.cn/__local/6/14/8E/28753731EE31D7635BAF60732C2_0C644604_2CE958.pdf">
            {tr('作者论文（PDF）', 'Authors’ manuscript (PDF)')}
          </a>
        </Update>
        <Update
          date="2026-06-01"
          dateLabel={tr('2026.06.01', '1 Jun 2026')}
          title={tr('从「1+2」到「1+1.9」', 'From 1+2 to 1+1.9')}
          summary={tr(
            <>
              李嘉旻、刘建亚将充分大的偶数写成 p + rq，其中 p、q 为素数，r 为 1 或素数，且 r ≤ q<sup>0.9</sup>
              。
            </>,
            <>
              Li and Liu write large even numbers as p + rq, with p and q prime, r either prime or 1, and r ≤
              q<sup>0.9</sup>.
            </>,
          )}
          source={<a href="https://arxiv.org/abs/2606.05224">{tr('arXiv 预印本', 'arXiv preprint')}</a>}
        >
          <a href="https://math.xmu.edu.cn/info/1017/41540.htm">
            {tr('厦门大学讲座报道', 'Xiamen University lecture report (Chinese)')}
          </a>
        </Update>
      </ol>
    </aside>
  )
}
