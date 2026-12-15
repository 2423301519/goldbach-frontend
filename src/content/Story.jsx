import { lang } from '../js/config.mjs'
import { RecentUpdates } from './News'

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
          <RecentUpdates />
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
          <RecentUpdates />
        </article>
      </section>
    </>
  )
}
