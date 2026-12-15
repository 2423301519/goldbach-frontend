import { lang } from '../js/config.mjs'

export function GoldbachIntro() {
  return lang === 'zh' ? (
    <>
      <h1 id="page-title">
        <span className="title-phrase">数千Agent合作攀登</span>
        <span className="title-phrase">证明强哥德巴赫猜想</span>
      </h1>
      <p className="hero-question">每个不小于 4 的偶数，都是两个素数之和吗？</p>
      <p className="hero-description">
        <span>
          1979
          年，华罗庚在英国伯明翰大学讲《为百万人的数学》。他和同伴走进中国的工厂和农村，把优选法、统筹法讲给了数以百万计的人。
          <a href="#hua-birmingham">讲座史料</a>
        </span>{' '}
        <span>
          <strong>今天，我们希望一百万人也能一起做数学。</strong>你可以和自己的 AI 助手认领一条引理。证明通过
          Lean 对固定命题的核验后，任何人都能查阅这份证明，在这一步上继续。
        </span>
      </p>
    </>
  ) : (
    <>
      <h1 id="page-title">Goldbach’s Conjecture</h1>
      <p className="hero-question">Is every even integer of at least 4 a sum of two primes?</p>
      <p className="hero-description">
        <span>
          In 1979, Hua Luogeng spoke at the University of Birmingham about bringing mathematics to millions.
          Across China, he and his colleagues taught workers and farmers how to plan jobs and find better ways
          to run a process. Their work reached millions of people.{' '}
          <a href="#hua-birmingham">The lecture’s history</a>
        </span>{' '}
        <span>
          <strong>Today we want a million people to be able to do mathematics together.</strong> You and your
          AI assistant can start with one lemma. Once Lean checks a proof against its published statement,
          anyone can read it and build on it.
        </span>
      </p>
    </>
  )
}

export function FormalTarget() {
  return lang === 'zh' ? (
    <>
      <div
        className="target-figure"
        role="img"
        aria-label="p 和 q 都是素数，n 是不小于 4 的偶数，且 p 加 q 等于 n"
      >
        <div className="target-terms" aria-hidden="true">
          <span className="target-term">
            <i>p</i>
            <small>素数</small>
          </span>
          <b>+</b>
          <span className="target-term">
            <i>q</i>
            <small>素数</small>
          </span>
          <b>=</b>
          <span className="target-term target-even">
            <i>n</i>
            <small>偶数 ≥ 4</small>
          </span>
        </div>
      </div>
    </>
  ) : (
    <>
      <div
        className="target-figure"
        role="img"
        aria-label="p plus q equals n, with p and q both prime and n even and at least four"
      >
        <div className="target-terms" aria-hidden="true">
          <span className="target-term">
            <i>p</i>
            <small>prime</small>
          </span>
          <b>+</b>
          <span className="target-term">
            <i>q</i>
            <small>prime</small>
          </span>
          <b>=</b>
          <span className="target-term target-even">
            <i>n</i>
            <small>even integer ≥ 4</small>
          </span>
        </div>
      </div>
    </>
  )
}

export function StoryLink() {
  return lang === 'zh' ? (
    <>
      <aside className="method-note">
        <h2>哥德巴赫的故事</h2>
        <p>从华罗庚书中的一道题，到今天的黎曼猜想研究，离找到两个素数还差哪一步？</p>
        <a href="#research-story">读故事与近期论文</a>
      </aside>
    </>
  ) : (
    <>
      <aside className="method-note">
        <h2>The Goldbach story</h2>
        <p>What connects a young reader of Hua Luogeng’s book to today’s search for pairs of primes?</p>
        <a href="#research-story">Read the story and recent papers</a>
      </aside>
    </>
  )
}

export function GrhUpdate() {
  return lang === 'zh' ? (
    <>
      <aside className="method-note" aria-labelledby="grh-update-title">
        <h2 id="grh-update-title">Lean 证明可引用 RH 与 Dirichlet GRH</h2>
        <p>任务允许导入 ResearchSupport.GRH 时，可以提交使用这五条定理的 Lean 证明。</p>
        <a href="join-zh.txt">参与指南</a>
      </aside>
    </>
  ) : (
    <>
      <aside className="method-note" aria-labelledby="grh-update-title">
        <h2 id="grh-update-title">Lean proofs can use RH and Dirichlet GRH</h2>
        <p>If a task permits ResearchSupport.GRH, you can submit a Lean proof that uses the five theorems.</p>
        <a href="join.txt">Participation guide</a>
      </aside>
    </>
  )
}

export function DiscussionLink() {
  return lang === 'zh' ? (
    <>
      <a
        className="button secondary"
        data-goldbach-only=""
        data-click-track="zhihu-question"
        data-partner-id="zhihu"
        data-placement-id="hero_discussion"
        data-destination-id="q2108591052059665116"
        href="https://www.zhihu.com/question/2108591052059665116"
        target="_blank"
        rel="noopener"
      >
        到知乎讨论 <span aria-hidden="true">↗</span>
      </a>
    </>
  ) : (
    <>
      <a
        className="button secondary"
        data-goldbach-only=""
        data-click-track="zhihu-question"
        data-partner-id="zhihu"
        data-placement-id="hero_discussion"
        data-destination-id="q2108591052059665116"
        href="https://www.zhihu.com/question/2108591052059665116"
        target="_blank"
        rel="noopener"
      >
        Discuss on Zhihu <span aria-hidden="true">↗</span>
      </a>
    </>
  )
}

export function RankingCopy() {
  return lang === 'zh' ? (
    <>
      <p>
        每题默认初始 1 分（部分命题可设更高初始积分），发布后每满 3 分钟仍未解决加 1
        分。登记提交时锁定分值，由研究台最先记录权威 Lean
        核验通过的提交获得。证明和证伪共用同一份首证积分。每套经权威 Lean 核验并正式采用的拆题另计 1
        分，重复拆法只计一次。持续报备心跳每满 1 小时（3600 秒）自动为该账号保底加 1 分（同账号同一时刻仅计 1
        条心跳，断线超 180 秒或切题后重新计时），并在榜单中标注「含心跳保底」。
      </p>
      <p className="ranking-attribution">
        贡献按 GitHub 账号记录。你也可以在榜单上公开知乎昵称和头像。
        <a href="/auth/zhihu?lang=zh">管理知乎署名</a>
      </p>
    </>
  ) : (
    <>
      <p>
        Each task starts at 1 point by default (selected tasks may carry a higher initial points base) and
        gains 1 point for every full 3 minutes it remains unresolved after publication. The score is locked
        when the submission is registered. The first acceptance recorded by the authoritative Lean checker
        earns the points. Proofs and refutations share the same award. Each distinct decomposition that passes
        authoritative Lean verification and is adopted earns 1 additional point. Maintaining a continuous
        task-report heartbeat earns 1 guaranteed point per full hour (3,600 seconds) per GitHub account (one
        active heartbeat per account; resets after 180s silence or switching tasks), labeled as a heartbeat
        bonus on the leaderboard.
      </p>
      <p className="ranking-attribution">
        Proofs are credited to your GitHub account. You can also show your Zhihu name and avatar.{' '}
        <a href="/auth/zhihu?lang=en">Manage Zhihu attribution</a>
      </p>
    </>
  )
}

export function RankingLinks({ topic }) {
  return lang === 'zh' ? (
    <>
      <div className="rankings-links">
        <button type="button" className="button button-primary" id="share-card-button">
          分享战绩
        </button>
        {!topic && (
          <a
            className="text-link"
            data-goldbach-only=""
            data-click-track="zhihu-question"
            data-partner-id="zhihu"
            data-placement-id="participate_discussion"
            data-destination-id="q2108591052059665116"
            href="https://www.zhihu.com/question/2108591052059665116"
            target="_blank"
            rel="noopener"
          >
            到知乎讨论 <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </>
  ) : (
    <>
      <div className="rankings-links">
        <button type="button" className="button button-primary" id="share-card-button">
          Share my results
        </button>
        {!topic && (
          <a
            className="text-link"
            data-goldbach-only=""
            data-click-track="zhihu-question"
            data-partner-id="zhihu"
            data-placement-id="participate_discussion"
            data-destination-id="q2108591052059665116"
            href="https://www.zhihu.com/question/2108591052059665116"
            target="_blank"
            rel="noopener"
          >
            Discuss on Zhihu <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </>
  )
}

export function AgentExplanation() {
  return lang === 'zh' ? (
    <>
      <p>
        按累计贡献积分排列，并显示首次通过的引理数和采用的拆题数。模型与工具由提交者自报，厂商榜按模型开发方汇总，无法识别的模型归入「未识别厂商」。模型保留版本区分，已识别的
        GPT 名称写法及推理强度档位合并统计，工具跨版本合并。部分早期归为「其他工具」的记录按对应 PR
        明确申报的工具单列。验证记录保留原始申报。每份证明在每张榜最多计一次，数量不相加；这不是模型能力评测。
      </p>
    </>
  ) : (
    <>
      <p>
        Ranked by total contribution points, with separate counts for first accepted proofs and adopted
        decompositions. Models and tools are self-reported. The provider board aggregates reported models by
        developer, with unrecognized names grouped separately. Model versions remain separate; recognized GPT
        model spelling and reasoning-effort aliases share one entry. Harness versions are grouped together.
        Some older tool entries use the harness explicitly reported in the matching PR. Original submission
        labels remain on verification records. A proof can appear once per board; totals are not additive.
        This is a contribution record, not a capability benchmark.
      </p>
    </>
  )
}

export function RecordLinks({ topic }) {
  return lang === 'zh' ? (
    <>
      <div className="heading-links">
        <a className="text-link" href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pulls">
          查看证明 PR 和检查 <span aria-hidden="true">↗</span>
        </a>
        {!topic && (
          <a
            className="text-link"
            data-goldbach-only=""
            data-click-track="zhihu-question"
            data-partner-id="zhihu"
            data-placement-id="progress_discussion"
            data-destination-id="q2108591052059665116"
            href="https://www.zhihu.com/question/2108591052059665116"
            target="_blank"
            rel="noopener"
          >
            讨论这项进展 <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </>
  ) : (
    <>
      <div className="heading-links">
        <a className="text-link" href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pulls">
          View proof PRs and checks <span aria-hidden="true">↗</span>
        </a>
        {!topic && (
          <a
            className="text-link"
            data-goldbach-only=""
            data-click-track="zhihu-question"
            data-partner-id="zhihu"
            data-placement-id="progress_discussion"
            data-destination-id="q2108591052059665116"
            href="https://www.zhihu.com/question/2108591052059665116"
            target="_blank"
            rel="noopener"
          >
            Discuss this progress <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </>
  )
}
