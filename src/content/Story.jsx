import { lang } from '../js/config.mjs'

export function Story() {
  return lang === 'zh' ? (
    <>
      <section className="section road-section" id="roadmap">
        <article className="goldbach-story" id="research-story" aria-labelledby="story-title">
          <div className="story-lead">
            <header className="section-heading">
              <div>
                <h2 id="story-title">给定一个偶数，两个素数在哪里？</h2>
                <p>
                  把 30 拆成两个素数，有 7 + 23、11 + 19 和 13 + 17 三种拆法。换成任何一个大于 2
                  的偶数，我们还能保证至少有一对吗？
                </p>
              </div>
            </header>
            <div className="story-evidence">
              <dl className="story-ladder" aria-label="偶数拆分为两素数之和的示例">
                <div>
                  <dt>4</dt>
                  <dd className="ladder-sum">= 2 + 2</dd>
                  <dd className="ladder-count">1 种</dd>
                </div>
                <div>
                  <dt>6</dt>
                  <dd className="ladder-sum">= 3 + 3</dd>
                  <dd className="ladder-count">1 种</dd>
                </div>
                <div>
                  <dt>8</dt>
                  <dd className="ladder-sum">= 3 + 5</dd>
                  <dd className="ladder-count">1 种</dd>
                </div>
                <div>
                  <dt>10</dt>
                  <dd className="ladder-sum">= 3 + 7 = 5 + 5</dd>
                  <dd className="ladder-count">2 种</dd>
                </div>
                <div>
                  <dt>30</dt>
                  <dd className="ladder-sum">= 7 + 23 = 11 + 19 = 13 + 17</dd>
                  <dd className="ladder-count">3 种</dd>
                </div>
                <div>
                  <dt>100</dt>
                  <dd className="ladder-sum">= 3 + 97 = 11 + 89 = …</dd>
                  <dd className="ladder-count">6 种</dd>
                </div>
                <div>
                  <dt>1,000</dt>
                  <dd className="ladder-sum">= 3 + 997 = 17 + 983 = …</dd>
                  <dd className="ladder-count">28 种</dd>
                </div>
                <div className="ladder-limit">
                  <dt>
                    ≤ 4 × 10<sup>18</sup>
                  </dt>
                  <dd>已由计算机逐一验算</dd>
                </div>
              </dl>
              <div className="story-conjecture">
                <p className="conjecture-formula">
                  ∀ 偶数 <i>n</i> ≥ 4，是否总存在素数 <i>p</i>, <i>q</i> 使 <i>n</i> = <i>p</i> + <i>q</i> ？
                </p>
                <p className="conjecture-note">
                  数值验算终有尽头——这便是自 1742 年悬而未决的强哥德巴赫猜想。
                </p>
              </div>
            </div>
          </div>
          <ol className="story-timeline">
            <li>
              <span className="timeline-date">1957–1973</span>
              <div className="timeline-body">
                <h3>从华罗庚的一本书，到陈景润的「1 + 2」</h3>
                <p>
                  华罗庚在《堆垒素数论》中研究怎样用素数及其幂的和表示整数。年轻的陈景润在厦门读这本书时，为其中的「塔内问题」写出了改进。华罗庚读到论文后推荐了他。1957
                  年，陈景润进入中国科学院数学研究所。
                </p>
                <p>
                  到了 1966 年，陈景润宣布「1 + 2」，并在 1973
                  年发表详证。每个充分大的偶数都能拆成一个素数，加上一个素数或两个素数的乘积。要从这里走到「1
                  + 1」，还得证明总能选到第二个加数本身也是素数的那种拆法。
                </p>
                <p className="story-sources">
                  <a href="https://www.cas.cn/xzfc/202507/t20250725_5077687.shtml">中科院人物史料</a>
                  <a href="https://doi.org/10.1360/za1973-3-2-111">陈景润 1973 年论文</a>
                </p>
              </div>
            </li>
            <li>
              <time className="timeline-date" dateTime="1979-10">
                1979.10
              </time>
              <div className="timeline-body">
                <h3 id="hua-birmingham">1979 年的英国讲座</h3>
                <p>
                  清华大学校史馆记载，伯明翰大学的演讲在 1979 年 10 月 8
                  日举行，题目是《为百万人的数学》。华罗庚的助手计雷在回忆文章里把英国讲座的海报题名记作《百万人的数学》。他也写到了数学怎样走进日常工作。在山西大同，团队运用统筹法，帮运煤车站解决了机车上水、除灰、加煤都要排队的问题。这样的工作做了近二十年。
                </p>
                <p className="story-sources">
                  <a href="https://xsg.tsinghua.edu.cn/info/1004/1551.htm">清华大学校史馆 · 演讲记录</a>
                  <a href="https://www.cas.cn/zt/rwzt/JNHLGSS25ZN/HLG25HY/201006/t20100610_2879385.html">
                    中科院 · 计雷《追忆华罗庚老师》
                  </a>
                </p>
              </div>
            </li>
            <li>
              <time className="timeline-date" dateTime="2026-08">
                2026.08
              </time>
              <div className="timeline-body">
                <h3>黎曼猜想帮我们把范围缩到多小？</h3>
                <p>
                  黎曼 ζ 函数的零点告诉我们，素数的实际个数能偏离预测多少。狄利克雷 L
                  函数的广义黎曼猜想（GRH）还让我们按除以某个数所得的余数，分别估计各类素数的个数。
                </p>
                <p>
                  2026 年 8 月，Chirre 和 Hagen 给出了一个具体的界。在黎曼猜想成立的条件下，对每个 x ≥ 2，区间
                  (x, x + 123(ln x)²] 里至少有一个偶数是两个素数之和。现在把手指按在区间里某个指定的偶数 N
                  上。要为它找到一对，还得证明至少有一个素数 p 使 N − p
                  也恰好是素数。这正是研究台要估计的配对数。
                </p>
                <p className="story-sources">
                  <a href="https://link.springer.com/article/10.1007/s40993-026-00767-6">
                    短区间论文 · 定理 1
                  </a>
                  <a href="#lemmas">看素数配对的研究任务</a>
                </p>
              </div>
            </li>
          </ol>
          <aside className="story-papers" aria-labelledby="story-news-title">
            <h3 className="story-news-title" id="story-news-title">
              近期进展与原文
            </h3>
            <ol className="story-news">
              <li id="stage-results-news" tabIndex="-1">
                <time dateTime="2026-12-08">2026.12.08</time>
                <div>
                  <h4>祝贺本平台完成 Corrádi–Kátai 猜想的 Lean 4 形式化证明</h4>
                  <p>
                    祝贺 Goldbach 开放数学猜想协作平台的各位贡献者！从二元 Corrádi–Kátai 猜想于 1969
                    年提出，到全整数情形的 Lean 4 证明于 2026 年合入主仓，相隔约 57 年。独立仓库中的{' '}
                    <code>AllN</code> 定理陈述与原猜想等价。这条证明链使用随附的 Dirichlet
                    广义黎曼假设（GRH）形式化，已通过独立构建和公理审计；该 GRH 形式化仍在接受数学复核。
                  </p>
                  <p>
                    <strong>猜想的意义。</strong>Corrádi–Kátai 猜想是解析数论中关于 Liouville
                    函数加法相关的经典难题。设 λ 为 Liouville 函数。对每个正整数 N，考察所有满足 a + b = N
                    的正整数对，猜想断言当 N 趋于无穷时，符号乘积 λ(a)λ(b) 的平均值趋于零。等价地，lim
                    <sub>N→∞</sub> (1/N)·|∑<sub>n=1</sub>
                    <sup>N−1</sup> λ(n)λ(N−n)| = 0。
                  </p>
                  <p>
                    难点在于抵消要对每个充分大的 N 成立。Mangerel 在 2024 年回答了 Sarnak
                    提出的较弱问题，证明对充分大的 N，这些乘积中两种符号都会出现；Krishnamoorthy 的 2026
                    年预印本进一步给出了对几乎所有 N
                    的定量抵消。完整猜想还要处理可能稀疏但无限的例外目标。这一问题与哥德巴赫猜想共享 a + b = N
                    的加法结构，研究的是这些整数对上的 Liouville 符号抵消；它也与二点 Chowla
                    猜想紧密相关，后者固定差 h，考察 λ(n)λ(n+h) 的相关性。
                  </p>
                  <p>
                    <strong>全整数证明与项目贡献。</strong>特别祝贺 @socralee：关键提交{' '}
                    <code>edfedd4e7e</code> 形式化了 Liouville 反射相关和在全整数范围内的 o(N)
                    抵消，于北京时间 2026 年 12 月 8 日 11:41:38 合入主仓。也祝贺 @saundersashley201：提交{' '}
                    <code>405c6b6aae</code> 给出了全整数 Möbius 对应结果，于同日 12:52:04
                    合入。主仓合入的两个定理都显式写有一个无零点半平面前提，证明体通过随附的 Dirichlet GRH
                    定理 <code>New.grh</code> 获得所需的零点信息，因此独立仓库的 <code>AllN</code>{' '}
                    版本可以删去这个未使用的前提；独立仓库的 Liouville 定理{' '}
                    <code>KcTargetThm15TwoLiouvilleAllN</code> 直接陈述了原猜想的全整数结论。
                  </p>
                  <p>
                    同样祝贺千早爱音（@Visio-Vanitas）：他在北京时间 12 月 4 日 22:28:45
                    的初始提交中写入项目手稿和 Lean 顶层规约，包含这些材料的公开推送可核验到当天
                    23:12:54。在统一的 Dirichlet L
                    函数无零点半平面假设下，手稿给出了偶数目标上接近一个对数幂的抵消估计，Lean
                    规约则将典型部分和例外部分的估计组合成最终上界。随后 @xilin3 和 @socralee
                    分别完成了偶数目标的 Möbius 和 Liouville 定量证明，@mapmaths
                    完成了次弧行列式组装。感谢每一位提交辅助引理、核验证明和维护工具链的贡献者。
                  </p>
                  <p className="story-sources">
                    <a
                      href="https://www.zhihu.com/question/2113745664840679634/answer/2113748591235818057"
                      target="_blank"
                      rel="noopener"
                      data-partner-id="zhihu"
                      data-placement-id="story_discussion"
                      data-destination-id="q2113745664840679634"
                    >
                      去知乎讨论 ↗
                    </a>
                    <a
                      href="https://github.com/Goldbach-Proofs/binary-goldbach-chowla"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      项目仓库 ↗
                    </a>
                    <a
                      href="https://doi.org/10.5281/zenodo.24971842"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Zenodo 归档 ↗
                    </a>
                    <a
                      href="https://arxiv.org/html/2608.13266v1#S1.SS2"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      猜想原文与历史 ↗
                    </a>
                    <a
                      href="https://academic.oup.com/imrn/article/2024/16/11865/7704606"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Mangerel 论文 ↗
                    </a>
                    <a
                      href="https://arxiv.org/html/2608.13266v1#S1.SS1"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Krishnamoorthy 定理 2 ↗
                    </a>
                    <a
                      href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/8681"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Liouville 合入记录 ↗
                    </a>
                    <a
                      href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/8701"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Möbius 合入记录 ↗
                    </a>
                    <a
                      href="https://github.com/Visio-Vanitas/goldbach-chowla/commit/6a59896"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      初始提交 ↗
                    </a>
                    <a
                      href="https://github.com/CGandGameEngineLearner/goldbach-proofs/commit/e7398f631e"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      次弧组装提交 ↗
                    </a>
                  </p>
                </div>
              </li>
              <li>
                <time dateTime="2026-12-03">2026.12.03</time>
                <div>
                  <h4>哥德巴赫猜想社区协作攻克「1+2」登上知乎热榜第一</h4>
                  <p>
                    两支华人社区队伍通过 AI
                    与公众协作推进哥德巴赫猜想形式化证明，相继攻克全体偶数「1+2」阶段目标，相关讨论登上知乎热榜第一。欢迎前往知乎阅读最新回应并参与公开讨论。
                  </p>
                  <p className="story-sources">
                    <a
                      href="https://www.zhihu.com/question/2111218798225253899"
                      target="_blank"
                      rel="noopener"
                      data-click-track="zhihu-question"
                      data-partner-id="zhihu"
                      data-placement-id="story_discussion"
                      data-destination-id="q2111218798225253899"
                    >
                      前往知乎热榜讨论 ↗
                    </a>
                  </p>
                </div>
              </li>
              <li>
                <time dateTime="2026-11-26">2026.11.26</time>
                <div>
                  <h4>千早爱音攻克哥德巴赫【1+3】阶段性成果</h4>
                  <p>
                    千早爱音（Visio-Vanitas）提交了全偶数的 1+3
                    证明稿。在狄利克雷广义黎曼猜想（GRH）下，稿件主张每个不小于 4
                    的偶数都可写成一个素数加一个至多含 3 个素因子的正整数，素因子按重数计。证明稿及 Lean
                    证书已收录，仍待独立复核。
                  </p>
                  <p className="story-sources">
                    <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs/blob/main/research/checkpoint/2026-11-27-one-plus-three/proof.md">
                      阅读证明稿
                    </a>
                    <a
                      href="https://www.bilibili.com/video/BV1Qp1TzzE6f/"
                      target="_blank"
                      rel="noopener noreferrer"
                      data-news-video=""
                    >
                      观看 B 站原视频 ↗
                    </a>
                    <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/3289">
                      查看提交与复核说明 ↗
                    </a>
                  </p>
                </div>
              </li>
              <li>
                <time dateTime="2026-11-21">2026.11.21</time>
                <div>
                  <h4>黎曼猜想的 Lean 证明通过了哪些核验？</h4>
                  <p>
                    莱文特·阿尔波格于 11 月 20 日公开了与 Claude 合作完成的形式化证明。次日，Lean 与 Mathlib
                    社区发表声明，确认所核验的命题与 Mathlib 的黎曼猜想定义一致，证明通过了多个检查器。
                  </p>
                  <p className="story-sources">
                    <a href="https://www.thepaper.cn/newsDetail_forward_34530277">澎湃新闻报道</a>
                    <a href="https://leanprover-community.github.io/blog/posts/riemann-hypothesis/">
                      社区核验声明
                    </a>
                    <a href="https://math.mit.edu/~drew/grh/">MIT 核验记录</a>
                  </p>
                </div>
              </li>
              <li>
                <time dateTime="2026-11-13">2026.11.13</time>
                <div>
                  <h4>一条通向强哥德巴赫猜想的条件性路线</h4>
                  <p>
                    山东大学公布了李嘉旻、刘建亚的论文。作者给出的条件是狄利克雷 GRH
                    成立，并且文中两种关于谱的额外假设至少有一种成立。在这些前提下，每个充分大的偶数都有素数对表示。证明其中一个额外假设，仍是这条路线上的难题。
                  </p>
                  <p className="story-sources">
                    <a href="https://mrc.sdu.edu.cn/info/1018/2193.htm">山东大学 · 中文摘要</a>
                    <a href="https://mrc.sdu.edu.cn/__local/6/14/8E/28753731EE31D7635BAF60732C2_0C644604_2CE958.pdf">
                      作者论文（PDF）
                    </a>
                  </p>
                </div>
              </li>
              <li>
                <time dateTime="2026-06-01">2026.06.01</time>
                <div>
                  <h4>从「1 + 2」细化到「1 + 1.9」</h4>
                  <p>
                    对每个充分大的偶数 N，李嘉旻、刘建亚的预印本给出分解 N = p + rq，其中 p、q 为素数，r 为 1
                    或素数。他们把较小因子的大小限制为 r ≤ q<sup>0.9</sup>。取到 r = 1
                    时，式子就成为两个素数之和。
                  </p>
                  <p className="story-sources">
                    <a href="https://arxiv.org/abs/2606.05224">arXiv 预印本</a>
                    <a href="https://math.xmu.edu.cn/info/1017/41540.htm">厦门大学讲座报道</a>
                  </p>
                </div>
              </li>
            </ol>
          </aside>
        </article>
      </section>
    </>
  ) : (
    <>
      <section className="section road-section" id="roadmap">
        <article className="goldbach-story" id="research-story" aria-labelledby="story-title">
          <div className="story-lead">
            <header className="section-heading">
              <div>
                <h2 id="story-title">Given an even number, where are its two primes?</h2>
                <p>
                  There are three ways to make 30 from two primes. They are 7 + 23, 11 + 19 and 13 + 17. Can
                  we always find at least one pair for any even number greater than 2?
                </p>
              </div>
            </header>
            <div className="story-evidence">
              <dl
                className="story-ladder"
                aria-label="Examples of even numbers written as sums of two primes"
              >
                <div>
                  <dt>4</dt>
                  <dd className="ladder-sum">= 2 + 2</dd>
                  <dd className="ladder-count">1 pair</dd>
                </div>
                <div>
                  <dt>6</dt>
                  <dd className="ladder-sum">= 3 + 3</dd>
                  <dd className="ladder-count">1 pair</dd>
                </div>
                <div>
                  <dt>8</dt>
                  <dd className="ladder-sum">= 3 + 5</dd>
                  <dd className="ladder-count">1 pair</dd>
                </div>
                <div>
                  <dt>10</dt>
                  <dd className="ladder-sum">= 3 + 7 = 5 + 5</dd>
                  <dd className="ladder-count">2 pairs</dd>
                </div>
                <div>
                  <dt>30</dt>
                  <dd className="ladder-sum">= 7 + 23 = 11 + 19 = 13 + 17</dd>
                  <dd className="ladder-count">3 pairs</dd>
                </div>
                <div>
                  <dt>100</dt>
                  <dd className="ladder-sum">= 3 + 97 = 11 + 89 = …</dd>
                  <dd className="ladder-count">6 pairs</dd>
                </div>
                <div>
                  <dt>1,000</dt>
                  <dd className="ladder-sum">= 3 + 997 = 17 + 983 = …</dd>
                  <dd className="ladder-count">28 pairs</dd>
                </div>
                <div className="ladder-limit">
                  <dt>
                    ≤ 4 × 10<sup>18</sup>
                  </dt>
                  <dd>Verified numerically</dd>
                </div>
              </dl>
              <div className="story-conjecture">
                <p className="conjecture-formula">
                  For every even <i>n</i> ≥ 4, are there primes <i>p</i>, <i>q</i> with <i>n</i> = <i>p</i> +{' '}
                  <i>q</i>?
                </p>
                <p className="conjecture-note">
                  Computation can check only finitely many cases — proving it for all even numbers is Strong
                  Goldbach (1742).
                </p>
              </div>
            </div>
          </div>
          <ol className="story-timeline">
            <li>
              <span className="timeline-date">1957–1973</span>
              <div className="timeline-body">
                <h3>From Hua Luogeng’s book to Chen Jingrun’s “1 + 2”</h3>
                <p>
                  In <cite>Additive Theory of Prime Numbers</cite>, Hua Luogeng studied how to write integers
                  as sums of primes and their powers. As a young mathematician in Xiamen, Chen Jingrun
                  improved a result in the book on Tarry’s problem. Hua read his paper and recommended him. In
                  1957 Chen joined the Institute of Mathematics at the Chinese Academy of Sciences.
                </p>
                <p>
                  Chen announced his “1 + 2” theorem in 1966 and published the full proof in 1973. Every
                  sufficiently large even number is a prime plus either a prime or a product of two primes. To
                  reach “1 + 1”, we still need to show that we can always choose a representation in which the
                  second summand is itself prime.
                </p>
                <p className="story-sources">
                  <a href="https://www.cas.cn/xzfc/202507/t20250725_5077687.shtml">
                    Academy biography (Chinese)
                  </a>
                  <a href="https://doi.org/10.1360/za1973-3-2-111">Chen’s 1973 paper (Chinese)</a>
                </p>
              </div>
            </li>
            <li>
              <time className="timeline-date" dateTime="1979-10">
                1979.10
              </time>
              <div className="timeline-body">
                <h3 id="hua-birmingham">The 1979 lecture in Britain</h3>
                <p>
                  Tsinghua University’s history museum dates the lecture to 8 October 1979 and gives its title
                  in Chinese as <span lang="zh">《为百万人的数学》</span>. Hua’s assistant Ji Lei recalled the
                  poster for a British lecture as <span lang="zh">《百万人的数学》</span>. Ji also described
                  their work in Datong, where the team helped railway workers cut queues for water, ash
                  removal and coal. Practical projects like this occupied nearly two decades.
                </p>
                <p className="story-sources">
                  <a href="https://xsg.tsinghua.edu.cn/info/1004/1551.htm">Tsinghua’s account (Chinese)</a>
                  <a href="https://www.cas.cn/zt/rwzt/JNHLGSS25ZN/HLG25HY/201006/t20100610_2879385.html">
                    Ji Lei’s recollections (Chinese)
                  </a>
                  <a href="https://doi.org/10.1017/CBO9781139013512.019">Hua’s work in factories and farms</a>
                </p>
              </div>
            </li>
            <li>
              <time className="timeline-date" dateTime="2026-08">
                2026.08
              </time>
              <div className="timeline-body">
                <h3>How far does the Riemann hypothesis narrow the search?</h3>
                <p>
                  The zeros of the Riemann zeta function tell us how far the count of primes can stray from
                  its predicted value. The generalized Riemann hypothesis (GRH) for Dirichlet L-functions
                  gives estimates even when we group primes by their remainder modulo a chosen integer.
                </p>
                <p>
                  In August 2026, Chirre and Hagen proved that, assuming RH, every interval (x, x + 123(ln
                  x)²] with x ≥ 2 contains at least one even number that is a sum of two primes. Now pick a
                  particular even number N in that interval. We still need a prime p for which N − p is also
                  prime. Our research tasks ask how to bound that pair count from below.
                </p>
                <p className="story-sources">
                  <a href="https://link.springer.com/article/10.1007/s40993-026-00767-6">
                    Short intervals paper · Theorem 1
                  </a>
                  <a href="#lemmas">Explore the prime-pair tasks</a>
                </p>
              </div>
            </li>
          </ol>
          <aside className="story-papers" aria-labelledby="story-news-title">
            <h3 className="story-news-title" id="story-news-title">
              Recent results and original sources
            </h3>
            <ol className="story-news">
              <li id="stage-results-news" tabIndex="-1">
                <time dateTime="2026-12-08">2026.12.08</time>
                <div>
                  <h4>Corrádi–Kátai conjecture formalized in Lean 4</h4>
                  <p>
                    Congratulations to the contributors of the Goldbach open conjecture platform. The binary
                    Corrádi–Kátai conjecture was posed in 1969; the all-integer Lean 4 proof was merged into
                    the main repository in 2026, about 57 years later. The <code>AllN</code> statement in the
                    standalone repository is equivalent to the original conjecture. The proof chain uses the
                    accompanying formalization of the Dirichlet generalized Riemann hypothesis (GRH), which
                    has passed an independent build and an axiom audit and is still under mathematical review.
                  </p>
                  <p>
                    <strong>Why it matters.</strong> The Corrádi–Kátai conjecture is a classical problem in
                    analytic number theory about additive correlation of the Liouville function. Let λ be the
                    Liouville function. For every positive integer N, consider all pairs of positive integers
                    with a + b = N. The conjecture asserts that the average of the sign products λ(a)λ(b)
                    tends to zero as N tends to infinity. Equivalently, lim<sub>N→∞</sub> (1/N)·|∑
                    <sub>n=1</sub>
                    <sup>N−1</sup> λ(n)λ(N−n)| = 0.
                  </p>
                  <p>
                    The difficulty is that cancellation must hold for every sufficiently large N. In 2024
                    Mangerel answered a weaker question of Sarnak by showing that both signs occur for
                    sufficiently large N, and a 2026 preprint by Krishnamoorthy gives quantitative
                    cancellation for almost all N. The full conjecture still has to handle a possibly sparse
                    but infinite set of exceptional targets. The problem shares the additive structure a + b =
                    N with Goldbach’s conjecture, and is closely related to the two-point Chowla conjecture,
                    which fixes a difference h and studies the correlation of λ(n)λ(n+h).
                  </p>
                  <p>
                    <strong>The all-integer proof.</strong> Special congratulations to @socralee: the key
                    commit <code>edfedd4e7e</code> formalizes o(N) cancellation of the Liouville reflection
                    correlation over all integers and was merged into the main repository on 8 December 2026
                    at 11:41:38 Beijing time. Congratulations also to @saundersashley201, whose commit{' '}
                    <code>405c6b6aae</code> gives the all-integer Möbius counterpart, merged the same day at
                    12:52:04. Both theorems merged into the main repository state an explicit zero-free
                    half-plane hypothesis; the proof body obtains the required zero information through the
                    accompanying Dirichlet GRH theorem <code>New.grh</code>, so the standalone{' '}
                    <code>AllN</code> version drops the unused hypothesis. The standalone Liouville theorem{' '}
                    <code>KcTargetThm15TwoLiouvilleAllN</code> states the all-integer conclusion of the
                    original conjecture directly.
                  </p>
                  <p>
                    Congratulations as well to Visio-Vanitas, whose initial commit on 4 December at 22:28:45
                    Beijing time added the project manuscript and the top-level Lean specification; the public
                    push containing them is verifiable at 23:12:54 the same day. Under the unified zero-free
                    half-plane hypothesis for Dirichlet L-functions, the manuscript gives a cancellation
                    estimate close to a power of the logarithm on even targets, and the Lean specification
                    combines the typical and exceptional estimates into the final upper bound. @xilin3 and
                    @socralee then completed the quantitative Möbius and Liouville proofs for even targets,
                    and @mapmaths completed the minor-arc determinant assembly. Thanks to everyone who
                    contributed auxiliary lemmas, verified proofs and maintained the toolchain.
                  </p>
                  <p className="story-sources">
                    <a
                      href="https://www.zhihu.com/question/2113745664840679634/answer/2113748591235818057"
                      target="_blank"
                      rel="noopener"
                      data-partner-id="zhihu"
                      data-placement-id="story_discussion"
                      data-destination-id="q2113745664840679634"
                    >
                      Join the Zhihu discussion ↗
                    </a>
                    <a
                      href="https://github.com/Goldbach-Proofs/binary-goldbach-chowla"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Project repository ↗
                    </a>
                    <a
                      href="https://doi.org/10.5281/zenodo.24971842"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Zenodo archive ↗
                    </a>
                    <a
                      href="https://arxiv.org/html/2608.13266v1#S1.SS2"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Conjecture and history ↗
                    </a>
                    <a
                      href="https://academic.oup.com/imrn/article/2024/16/11865/7704606"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Mangerel’s paper ↗
                    </a>
                    <a
                      href="https://arxiv.org/html/2608.13266v1#S1.SS1"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Krishnamoorthy’s Theorem 2 ↗
                    </a>
                    <a
                      href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/8681"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Liouville merge record ↗
                    </a>
                    <a
                      href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/8701"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Möbius merge record ↗
                    </a>
                    <a
                      href="https://github.com/Visio-Vanitas/goldbach-chowla/commit/6a59896"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Initial commit ↗
                    </a>
                    <a
                      href="https://github.com/CGandGameEngineLearner/goldbach-proofs/commit/e7398f631e"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Minor-arc assembly commit ↗
                    </a>
                  </p>
                </div>
              </li>
              <li>
                <time dateTime="2026-12-03">2026.12.03</time>
                <div>
                  <h4>Community Goldbach 1+2 progress reaches #1 on Zhihu Hot List</h4>
                  <p>
                    Two Chinese-speaking open math communities collaborating with AI and public contributors
                    have reached the all-even 1+2 milestone on Goldbach’s conjecture, sparking the #1 trending
                    discussion on Zhihu.
                  </p>
                  <p className="story-sources">
                    <a
                      href="https://www.zhihu.com/question/2111218798225253899"
                      target="_blank"
                      rel="noopener"
                      data-click-track="zhihu-question"
                      data-partner-id="zhihu"
                      data-placement-id="story_discussion"
                      data-destination-id="q2111218798225253899"
                    >
                      Join the Zhihu discussion ↗
                    </a>
                  </p>
                </div>
              </li>
              <li>
                <time dateTime="2026-11-26">2026.11.26</time>
                <div>
                  <h4>Visio-Vanitas’s Goldbach 1+3 milestone</h4>
                  <p>
                    Visio-Vanitas submitted a proof manuscript claiming that, under Dirichlet GRH, every even
                    integer at least 4 is the sum of a prime and a positive integer with at most three prime
                    factors counted with multiplicity. The manuscript and Lean certificates are available for
                    independent review.
                  </p>
                  <p className="story-sources">
                    <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs/blob/main/research/checkpoint/2026-11-27-one-plus-three/proof.md">
                      Read the manuscript
                    </a>
                    <a
                      href="https://www.bilibili.com/video/BV1Qp1TzzE6f/"
                      target="_blank"
                      rel="noopener noreferrer"
                      data-news-video=""
                    >
                      Watch the original video on Bilibili ↗
                    </a>
                    <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/3289">
                      View the submission and review notes ↗
                    </a>
                  </p>
                </div>
              </li>
              <li>
                <time dateTime="2026-11-21">21 Nov 2026</time>
                <div>
                  <h4>What did the Lean community verify?</h4>
                  <p>
                    On 20 November, Levent Alpöge released a formal proof developed with Claude. The following
                    day, the Lean and Mathlib communities confirmed that the statement matched Mathlib’s
                    Riemann hypothesis and that multiple proof checkers accepted the proof.
                  </p>
                  <p className="story-sources">
                    <a href="https://www.nature.com/articles/d41586-026-03812-7">Nature news report</a>
                    <a href="https://leanprover-community.github.io/blog/posts/riemann-hypothesis/">
                      Community verification statement
                    </a>
                    <a href="https://math.mit.edu/~drew/grh/">MIT verification record</a>
                  </p>
                </div>
              </li>
              <li>
                <time dateTime="2026-11-13">13 Nov 2026</time>
                <div>
                  <h4>A conditional route to binary Goldbach</h4>
                  <p>
                    In a manuscript posted by Shandong University, Jiamin Li and Jianya Liu derive prime-pair
                    representations for every sufficiently large even number. They assume Dirichlet GRH
                    together with either of two additional hypotheses on a spectrum. Establishing one of those
                    extra hypotheses remains a step on this route.
                  </p>
                  <p className="story-sources">
                    <a href="https://mrc.sdu.edu.cn/english/info/1018/1514.htm">
                      Shandong University abstract
                    </a>
                    <a href="https://mrc.sdu.edu.cn/__local/6/14/8E/28753731EE31D7635BAF60732C2_0C644604_2CE958.pdf">
                      Authors’ manuscript (PDF)
                    </a>
                  </p>
                </div>
              </li>
              <li>
                <time dateTime="2026-06-01">1 Jun 2026</time>
                <div>
                  <h4>Refining “1 + 2” to “1 + 1.9”</h4>
                  <p>
                    Li and Liu’s preprint gives a sharper form of Chen’s decomposition for sufficiently large
                    even N. Write N = p + rq, where p and q are primes and r is 1 or a prime. Their bound on
                    the smaller factor is r ≤ q<sup>0.9</sup>. A representation with r = 1 gives a sum of two
                    primes.
                  </p>
                  <p className="story-sources">
                    <a href="https://arxiv.org/abs/2606.05224">arXiv preprint</a>
                    <a href="https://math.xmu.edu.cn/info/1017/41540.htm">
                      Xiamen University lecture report (Chinese)
                    </a>
                  </p>
                </div>
              </li>
            </ol>
          </aside>
        </article>
      </section>
    </>
  )
}
