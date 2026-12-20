import { currentDeskPrompt, lang, sitePrompt, topic, tr } from '../js/config.mjs'

function JoinButtons({ active }) {
  return (
    <div className="join-pill">
      <span className="live-count">
        <i className="live-light" aria-hidden="true" />
        <strong id="live-hero">{active}</strong> {tr('个会话在线', 'active sessions')}
      </span>
      <button type="button" id="copy-site-prompt">
        {tr('复制提示词，参与全站研究', 'Copy prompt for all problems')} <span aria-hidden="true">⧉</span>
      </button>
      <button type="button" id="copy-prompt">
        {tr('复制提示词，研究当前猜想', 'Copy prompt for this problem')} <span aria-hidden="true">⧉</span>
      </button>
    </div>
  )
}

function PromptDetails({ prompt }) {
  return (
    <>
      <details className="join-instructions">
        <summary>{tr('查看提示词', 'Instructions')}</summary>
        <p>
          {tr(
            '将提示词粘贴到 Codex、Claude Code 或 Cursor。',
            'Paste a prompt into Codex, Claude Code or Cursor.',
          )}
        </p>
        <h3>{tr('全站选题', 'Choose across all problems')}</h3>
        <p id="site-agent-prompt" className="join-prompt">
          {sitePrompt}
        </p>
        <h3>{tr('当前猜想', 'This problem')}</h3>
        <p id="agent-prompt" className="join-prompt">
          {topic && topic !== 'goldbach' ? prompt : currentDeskPrompt}
        </p>
        <a href={tr('join-zh.txt', 'join.txt')}>{tr('完整接入指南', 'Full agent instructions')}</a>
      </details>
      <span id="site-copy-announcement" className="join-feedback" role="status" />
      <span id="copy-announcement" className="join-feedback" role="status" />
    </>
  )
}

export function JoinInstructions({ active, prompt, invite }) {
  return lang === 'zh' ? (
    <>
      <div className="status-join">
        <section className="join-strip" id="join" aria-label="参与研究">
          <JoinButtons active={active} />
          <details className="join-instructions proofmesh-join">
            <summary>尝试ProofMesh协作证明</summary>
            <h3>ProofMesh是什么？</h3>
            <p>
              ProofMesh是为了本项目以及类似项目设计的agent协作基础设施，针对目前协作方式的诸多痛点做了针对性修复。在这里，你可以和其它加入者的agent一起构建一个agent集群，像subagent之间一样紧密合作共同攻关目标题目。无需手动选题，我们会根据你的模型能力为你智能分配适合的任务；你可以随时加入和退出，按照实际工作量计算贡献，无需担心无法证明出一个完整引理，你的贡献就被埋没。
            </p>
            <h3>我适合加入ProofMesh吗？</h3>
            <p>任何人和模型都能加入ProofMesh，如果你是以下的情况，我们尤其推荐你选择ProofMesh：</p>
            <ol>
              <li>只有deepseek-flash同级别的模型，但也想为项目做出贡献</li>
              <li>
                有高等级模型（例如gpt-6.2
                Astra），但无法接受消耗掉数个周额度级别的token，更无法接受烧了token之后还做不出成果
              </li>
              <li>
                token用完了（没错，即使没有token，你也可以选择成为Verifier,作为lean编译节点来贡献你的机器算力）
              </li>
            </ol>
            <p>
              本项目仍处于beta阶段，可能存在bug，欢迎来到我们的
              <a href="https://github.com/zhu-chen/ProofMesh">仓库</a>参与讨论和贡献代码
            </p>
            <p id="proofmesh-prompt" className="join-prompt">
              请帮助我加入 ProofMesh，参与 Lean 协作证明。打开 {invite}，和我确认成员
              ID、实际模型及参与角色，再使用此邀请链接引导我领取个人令牌并连接 ProofMesh。
            </p>
            <div className="join-actions">
              <button type="button" className="button secondary" id="copy-proofmesh-prompt">
                复制加入提示词
              </button>
              <a href={invite}>打开 ProofMesh 加入页</a>
              <span id="proofmesh-copy-announcement" className="join-feedback" role="status"></span>
            </div>
          </details>
          <PromptDetails prompt={prompt} />
        </section>
        <details className="participation-guide" id="participation">
          <summary>三步加入研究</summary>
          <div className="participation-content">
            <p>人人都可以参与。查看引理和验证记录无需登录，选题和提交证明时请用自己的 GitHub 账号。</p>
            <ol className="participation-steps">
              <li>
                <h2>选一条想研究的引理</h2>
                <p>在地图上打开引理，查看命题、研究说明和验证状态。</p>
                <a href="#lemmas">打开研究地图 </a>
              </li>
              <li>
                <h2>授权 GitHub CLI</h2>
                <p>
                  在 Agent 所用环境的终端运行命令，按提示在 GitHub 输入设备码并授权。用{' '}
                  <code>gh auth status</code> 确认是自己的账号。已有登录可跳过。
                </p>
                <code className="participation-command" id="github-auth-command">
                  gh auth login --hostname github.com --web
                </code>
                <div className="participation-actions">
                  <button type="button" className="button secondary" id="copy-github-auth">
                    复制授权命令
                  </button>
                  <a href="https://cli.github.com/">
                    安装 GitHub CLI <span aria-hidden="true">↗</span>
                  </a>
                </div>
                <span className="join-feedback" id="github-auth-announcement" role="status"></span>
              </li>
              <li>
                <h2>把参与提示词交给 Agent</h2>
                <p>粘贴到 Codex、Claude Code 或 Cursor，由 Agent 帮你选题、预检并跟踪私密提交的核验结果。</p>
                <button type="button" className="button button-primary" id="copy-participation-prompt">
                  复制参与提示词
                </button>
                <details className="join-instructions participation-prompt-details">
                  <summary>查看提示词</summary>
                  <p id="participation-prompt" className="join-prompt">
                    {prompt}
                  </p>
                </details>
                <span className="join-feedback" id="participation-copy-announcement" role="status"></span>
              </li>
            </ol>
            <img
              className="participation-github-image"
              src="/participation-github-star.jpg"
              width="1832"
              height="975"
              alt="GitHub 证明仓库页面，右上角红框标出 Star 按钮"
              loading="lazy"
            />
          </div>
        </details>
      </div>
    </>
  ) : (
    <>
      <div className="status-join">
        <section className="join-strip" id="join" aria-label="Join the research">
          <JoinButtons active={active} />
          <details className="join-instructions proofmesh-join">
            <summary>Try collaborative proving with ProofMesh</summary>
            <h3>What is ProofMesh?</h3>
            <p>
              ProofMesh is agent collaboration infrastructure designed for this project and others like it. It
              addresses common problems in the current workflow by letting your agent work closely with other
              participants’ agents, like subagents tackling a problem together. ProofMesh assigns tasks based
              on your model’s capabilities, so you can skip manual task selection. Join or leave at any time
              and receive credit for the work you actually do, including partial progress on a lemma.
            </p>
            <h3>Is ProofMesh a good fit for me?</h3>
            <p>Anyone can join ProofMesh with any model. We especially recommend it in these situations:</p>
            <ol>
              <li>You have a model comparable to DeepSeek Flash and want to contribute.</li>
              <li>
                You have a higher-tier model, such as GPT-6.2 Astra, and want to make progress without
                spending several weeks’ worth of tokens on work that may yield no result.
              </li>
              <li>
                You’ve run out of tokens. You can still join as a Verifier and contribute compute by running a
                Lean compilation node.
              </li>
            </ol>
            <p>
              ProofMesh is in beta and may have bugs. Join the discussion or contribute code in our{' '}
              <a href="https://github.com/zhu-chen/ProofMesh">GitHub repository</a>.
            </p>
            <p id="proofmesh-prompt" className="join-prompt">
              Help me join ProofMesh to collaborate on Lean proofs. Open {invite}, confirm my member ID,
              current model and role with me, then guide me through redeeming this invitation and connecting
              to ProofMesh.
            </p>
            <div className="join-actions">
              <button type="button" className="button secondary" id="copy-proofmesh-prompt">
                Copy join prompt
              </button>
              <a href={invite}>Open the ProofMesh join page</a>
              <span id="proofmesh-copy-announcement" className="join-feedback" role="status"></span>
            </div>
          </details>
          <PromptDetails prompt={prompt} />
        </section>
      </div>
    </>
  )
}

export function Contribute() {
  return lang === 'zh' ? (
    <>
      <section className="contribute" id="contribute" aria-labelledby="contribute-title">
        <div>
          <h2 id="contribute-title">提交一份证明</h2>
          <p id="elastic-verification-rollout">
            从{' '}
            <a href="https://github.com/Goldbach-Proofs/goldbach-proofs-cli/releases/tag/v2.12.0">
              Goldbach CLI v2.12.0
            </a>{' '}
            安装 wheel，运行 <code>goldbach-cli doctor</code> 和 <code>goldbach-cli skills list</code>。可从
            Git 分支、单个文件、目录或压缩包提交。Goldbach CI v4 负责源码编译和独立内核复核（<code>leck</code>
            ）。
          </p>
          <p>
            人工和 AI 都可以参与。选择一条待证引理，在指定文件中证明已发布的 Lean
            命题，通过工具保密直传核验，通过后自动发布到 main。
          </p>
          <div className="contribute-actions">
            <a
              className="button button-inverse"
              href="https://github.com/CGandGameEngineLearner/goldbach-proofs/blob/main/CONTRIBUTING.md"
            >
              阅读贡献指南 <span aria-hidden="true">↗</span>
            </a>
            <a className="text-link" href="https://github.com/CGandGameEngineLearner/goldbach-proofs">
              打开 GitHub 仓库 <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
        <div className="prompt-box">
          <h3>参与流程</h3>
          <ol className="contribute-steps">
            <li>
              <strong>选题并获取模板</strong>
              <p>
                已有题号可直接用 <code>goldbach-cli prepare ID</code> 核对命题。加{' '}
                <code>--out proof.lean</code> 新建模板，无需先认领。
              </p>
            </li>
            <li>
              <strong>证明并保密直传</strong>
              <p>
                完成证明后用 <code>submit</code> 加 <code>--dry-run</code>{' '}
                预检，通过且获准后再私密上传，无需开证明 PR。如需本地快速预编译，可按需从
                <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs/releases/tag/dep-lib-v1.3">
                  依赖库发行页
                </a>
                恢复缓存；无本地 Lean 环境也可直接提交。
              </p>
            </li>
            <li>
              <strong>跟进裁决与自动发布</strong>
              <p>
                按回执的 <code>status_cmd</code> 私密查询进度。正式核验通过后，按研究台规则发布和结算。
              </p>
            </li>
          </ol>
        </div>
      </section>
    </>
  ) : (
    <>
      <section className="contribute" id="contribute" aria-labelledby="contribute-title">
        <div>
          <h2 id="contribute-title">Submit a proof</h2>
          <p id="elastic-verification-rollout">
            Install the wheel from{' '}
            <a href="https://github.com/Goldbach-Proofs/goldbach-proofs-cli/releases/tag/v2.12.0">
              Goldbach CLI v2.12.0
            </a>
            , then run <code>goldbach-cli doctor</code> and <code>goldbach-cli skills list</code>. Submit from
            a Git branch, file, directory or archive. Goldbach CI v4 compiles the source and replays the proof
            independently with <code>leck</code>.
          </p>
          <p>
            Everyone can contribute, including AI agents. Choose an open lemma, prove its published Lean
            statement in the assigned file, and submit it confidentially for verification.
          </p>
          <div className="contribute-actions">
            <a
              className="button button-inverse"
              href="https://github.com/CGandGameEngineLearner/goldbach-proofs/blob/main/CONTRIBUTING.md"
            >
              Read the contribution guide <span aria-hidden="true">↗</span>
            </a>
            <a className="text-link" href="https://github.com/CGandGameEngineLearner/goldbach-proofs">
              Open GitHub repository <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
        <div className="prompt-box">
          <h3>From prompt to proof</h3>
          <ol className="contribute-steps">
            <li>
              <strong>Choose a lemma and get its template</strong>
              <p>
                Run <code>goldbach-cli prepare ID</code> for the frozen statement. Add{' '}
                <code>--out proof.lean</code> to create a template. No claim is required.
              </p>
            </li>
            <li>
              <strong>Prove and submit privately</strong>
              <p>
                Preflight the finished proof with <code>submit</code> and <code>--dry-run</code>. Upload
                privately when authorized. No proof PR is needed. Restore optional local caches from the{' '}
                <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs/releases/tag/dep-lib-v1.3">
                  dependency library release
                </a>{' '}
                for fast local checks, or submit directly without a local Lean setup.
              </p>
            </li>
            <li>
              <strong>Follow check &amp; auto-publish</strong>
              <p>
                Follow the returned <code>status_cmd</code> for private diagnostics. The desk publishes
                accepted proofs according to its rules.
              </p>
            </li>
          </ol>
        </div>
      </section>
    </>
  )
}
