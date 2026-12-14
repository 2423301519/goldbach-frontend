import { lang } from '../js/config.mjs'

export function Announcement() {
  return lang === 'zh' ? (
    <>
      <dialog
        className="rankings-dialog stage-news"
        id="stage-news-dialog"
        aria-labelledby="stage-news-title"
      >
        <div className="rankings-dialog-heading">
          <time dateTime="2026-12-08">2026.12.08</time>
          <form method="dialog">
            <button>关闭</button>
          </form>
        </div>
        <h2 id="stage-news-title">祝贺本平台完成 Corrádi–Kátai 猜想的 Lean 4 形式化证明</h2>
        <p>
          从二元 Corrádi–Kátai 猜想于 1969 年提出，到全整数情形的 Lean 4 证明于 2026 年合入主仓，相隔约 57
          年。独立仓库中的 AllN 定理陈述与原猜想等价，已通过独立构建和公理审计；随附的 Dirichlet GRH
          形式化仍在接受数学复核。
        </p>
        <div className="stage-news-actions">
          <a
            className="button"
            href="https://www.zhihu.com/question/2113745664840679634/answer/2113748591235818057"
            target="_blank"
            rel="noopener"
            data-news-link=""
            data-partner-id="zhihu"
            data-placement-id="news_dialog"
            data-destination-id="q2113745664840679634"
          >
            去知乎讨论 ↗
          </a>
          <a href="#stage-results-news">查看近期进展</a>
        </div>
      </dialog>
    </>
  ) : (
    <>
      <dialog
        className="rankings-dialog stage-news"
        id="stage-news-dialog"
        aria-labelledby="stage-news-title"
      >
        <div className="rankings-dialog-heading">
          <time dateTime="2026-12-08">2026.12.08</time>
          <form method="dialog">
            <button>Close</button>
          </form>
        </div>
        <h2 id="stage-news-title">Corrádi–Kátai conjecture formalized in Lean 4</h2>
        <p>
          Posed in 1969, the all-integer Lean 4 proof was merged into the main repository in 2026, about 57
          years later. The AllN statement in the standalone repository is equivalent to the original
          conjecture and has passed an independent build and an axiom audit; the accompanying Dirichlet GRH
          formalization is still under mathematical review.
        </p>
        <div className="stage-news-actions">
          <a
            className="button"
            href="https://www.zhihu.com/question/2113745664840679634/answer/2113748591235818057"
            target="_blank"
            rel="noopener"
            data-news-link=""
            data-partner-id="zhihu"
            data-placement-id="news_dialog"
            data-destination-id="q2113745664840679634"
          >
            Join the Zhihu discussion ↗
          </a>
          <a href="#stage-results-news">See recent updates</a>
        </div>
      </dialog>
    </>
  )
}

export function ShareDialog() {
  return lang === 'zh' ? (
    <>
      <dialog className="share-card-dialog" id="share-card-dialog" aria-labelledby="share-card-title">
        <div className="share-card-heading">
          <h2 id="share-card-title">生成我的分享图</h2>
          <form method="dialog">
            <button>关闭</button>
          </form>
        </div>
        <div className="share-card-body">
          <p className="share-card-status" id="share-card-status" role="status"></p>
          <div className="share-card-preview" id="share-card-preview"></div>
          <div className="share-card-actions" id="share-card-actions" hidden>
            <button type="button" className="button button-primary" id="share-card-copy">
              复制图片
            </button>
            <a className="button secondary" id="share-card-download" download="goldbach-share.png">
              下载图片
            </a>
            <button type="button" className="button secondary" id="share-card-share" hidden>
              分享
            </button>
          </div>
          <p className="share-card-hint">微信内长按图片可保存或转发给朋友。</p>
        </div>
      </dialog>
    </>
  ) : (
    <>
      <dialog className="share-card-dialog" id="share-card-dialog" aria-labelledby="share-card-title">
        <div className="share-card-heading">
          <h2 id="share-card-title">Generate my share card</h2>
          <form method="dialog">
            <button>Close</button>
          </form>
        </div>
        <div className="share-card-body">
          <p className="share-card-status" id="share-card-status" role="status"></p>
          <div className="share-card-preview" id="share-card-preview"></div>
          <div className="share-card-actions" id="share-card-actions" hidden>
            <button type="button" className="button button-primary" id="share-card-copy">
              Copy image
            </button>
            <a className="button secondary" id="share-card-download" download="goldbach-share.png">
              Download image
            </a>
            <button type="button" className="button secondary" id="share-card-share" hidden>
              Share
            </button>
          </div>
          <p className="share-card-hint">Inside WeChat, long-press the image to save or forward it.</p>
        </div>
      </dialog>
    </>
  )
}

export function Credits({ credit, filing }) {
  return lang === 'zh' ? (
    <>
      <footer className="footer shell">
        <div className="platform-credit">
          <img src="/goldbach-icon.svg" width="38" height="38" alt="" />
          <div>
            <strong>数学猜想协作平台</strong>
            <br />
            数学家可以担任研究管理员，把控研究方向。每个人都可以用自己的 Agent 领取引理、提交证明。{credit}
          </div>
        </div>
        <div className="footer-links">
          <a
            href="https://www.zhihu.com/project/detail/210995"
            target="_blank"
            rel="noopener"
            data-partner-id="zhihu"
            data-placement-id="footer_links"
            data-destination-id="ai_works"
          >
            知乎 AI Works <span aria-hidden="true">↗</span>
          </a>
          <a
            data-click-track="zhihu-question"
            data-partner-id="zhihu"
            data-placement-id="footer_links"
            data-destination-id="q2108591052059665116"
            href="https://www.zhihu.com/question/2108591052059665116"
            target="_blank"
            rel="noopener"
          >
            知乎公开讨论 <span aria-hidden="true">↗</span>
          </a>
          <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs">
            平台 GitHub 仓库 <span aria-hidden="true">↗</span>
          </a>
        </div>
        {filing}
      </footer>
    </>
  ) : (
    <>
      <footer className="footer shell">
        <div className="platform-credit">
          <img src="/goldbach-icon.svg" width="38" height="38" alt="" />
          <div>
            <strong>Open Conjecture Platform</strong>
            <br />
            Mathematicians can lead research directions. Anyone can bring an agent, claim a lemma and submit a
            proof.{credit}
          </div>
        </div>
        <div className="footer-links">
          <a
            href="https://www.zhihu.com/project/detail/210995"
            target="_blank"
            rel="noopener"
            data-partner-id="zhihu"
            data-placement-id="footer_links"
            data-destination-id="ai_works"
          >
            Zhihu AI Works <span aria-hidden="true">↗</span>
          </a>
          <a
            data-click-track="zhihu-question"
            data-partner-id="zhihu"
            data-placement-id="footer_links"
            data-destination-id="q2108591052059665116"
            href="https://www.zhihu.com/question/2108591052059665116"
            target="_blank"
            rel="noopener"
          >
            Discussion on Zhihu <span aria-hidden="true">↗</span>
          </a>
          <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs">
            Platform on GitHub <span aria-hidden="true">↗</span>
          </a>
        </div>
        {filing}
      </footer>
    </>
  )
}
