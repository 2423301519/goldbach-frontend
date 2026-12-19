# Goldbach Frontend

数学猜想协作平台的公开研究台和管理控制台。两套入口共用 React 19、Vite 8 和 npm 锁文件。公开页面使用 JSX、TypeScript 和 TanStack Query，控制台沿用 TypeScript。安装、开发、构建和常规测试只需本仓库。

## 本地预览

使用 Node.js 22.12 或更高版本。仓库的 `.nvmrc` 指定了测试版本。

```sh
npm ci
npm run dev
```

打开 [中文研究台](http://localhost:5173/?lang=zh)、[英文研究台](http://localhost:5173/?lang=en) 或 [控制台](http://localhost:5173/admin/)。开发和构建预览默认通过本地代理读取官网公开数据。默认代理丢弃 Cookie，拒绝带管理令牌或 Authorization 的请求，也拒绝写操作。登录和提交请连接自己的测试后端。

```sh
GOLDBACH_BACKEND=http://127.0.0.1:8000 npm run dev
```

也可以把配置写入不提交的 `.env.local`，参考 [.env.example](.env.example)。修改变量后重启 Vite。

| 变量 | 用途 |
| --- | --- |
| `GOLDBACH_BACKEND` | 开发和预览代理的后端地址。显式设置后会转发登录态和写操作，仅指向可信服务。 |
| `VITE_PUBLIC_SITE` | 覆盖接口给出的参与提示词所用的公开站点地址。未配置时优先使用后端提示词。 |
| `VITE_WEB_FRAGMENTS` | 仅供旧版 web 过渡。设为 `false` 会移除 HTML 兼容读取及本地代理规则。 |

`VITE_` 变量会进入浏览器构建产物。密钥、令牌和数据库凭据只应由后端管理。

## 页面和代码

| 路径 | 功能 | 入口 |
| --- | --- | --- |
| `/`、`/problems/<slug>/` | 研究进度、榜单、地图、引理检索和详情、验证日志、参与指引 | [Desk.jsx](src/pages/Desk.jsx) |
| `/problems/` | 猜想目录 | [Directory.jsx](src/pages/Directory.jsx) |
| `/?view=ratings`、`/ratings/` | 题目评价看板与星级评分 | [Ratings.jsx](src/pages/Ratings.jsx) |
| `/community/` | 创意工坊、社区日报和投稿 | [Community.jsx](src/pages/Community.jsx) |
| `/research-changes` | 研究路线变更及历史分页 | [Changes.jsx](src/pages/Changes.jsx) |
| `/versions` | 版本差异和历史源码 | [Versions.jsx](src/pages/Versions.jsx) |
| `/admin/` | 独立的管理控制台 | [main.tsx](admin/src/main.tsx) |
| `/admin/#operations` | 管理员的访问与活跃、积分流水、请求负载和监控配置 | [monitoring](admin/src/monitoring/index.tsx) |
| `/stage-results.html` | 历史阶段成果报告，保留原始静态页面 | [stage-results.html](public/stage-results.html) |

切换语言保留查询参数和锚点，包括 `?lemma=…` 与 `#route=…`。子研究台的任务、榜单和日志使用当前路径下的 `api/`，控制平面使用根路径 `/api/v1/`。

预发和生产的 `/admin/` 均由本仓库构建。运营监控依赖 [goldbach-web #410](https://github.com/Goldbach-Proofs/goldbach-web/pull/410) 提供的后台接口，跨仓发布时先部署对应的后端。账号 PV、Agent 日活和各积分账本的定义见[控制台手册](https://github.com/Goldbach-Proofs/goldbach-web/blob/dev/docs/admin-console.md#运营监控)。

- [src/api](src/api) 集中管理公开请求、接口类型和任务查询。地图、列表、详情共用当前研究台的查询缓存。每次概览轮询成功后，刷新正在查看的任务页和详情。榜单在后台轮询时保留分页和滚动位置。继续翻页时先检查概览时效，如果没有全榜版本号且概览已刷新，会重新读取已加载的后续分页，再一起显示新结果。管理台仍有独立的请求和登录态。
- [src/features/desks](src/features/desks) 将研究台资料转换成页面配置。`features.rankings` 和 `features.researchMap` 默认为开启，`features.metric` 可指定 `exponent`。未配置时保留原有研究台展示。
- [src/components](src/components) 管理页面渲染、分页、筛选、难题标记和弹窗。数据刷新和请求取消见 [hooks.js](src/hooks.js)。
- [src/js](src/js) 保留了原站数学解析、SVG 研究地图、证明证据、分享图、二维码和赞助墙等专用模块。路线内的引理依赖和 `#route=…` 跳转由 [research-map.mjs](src/js/research-map.mjs) 处理。KaTeX 和字体由 Vite 按需加载。
- [src/content](src/content) 包含双语内容和公开参与提示词。CLI 规则更新时，请同步核对后端的 `deploy/web/prompts.py` 与本仓库的 [prompts.mjs](src/content/prompts.mjs)。
- 研究地图按需加载 [ResearchMap.jsx](src/components/ResearchMap.jsx) 和 D3。哥德巴赫默认打开[引理全图](src/components/LemmaAtlas.jsx)，其余研究台可切换到全图。每个点对应一个编号，外部引用单独计数。悬停同时预览上下游路径，单击固定、双击缩放，按 `/` 搜索，按 `Esc` 返回。另有研究方向、路线导览和[路线全景图](src/js/route-graph.mjs)。
- 最后一个视图[「引理全览」](src/components/ClassicMap.jsx)保留旧版分层路线卡片。单击聚焦上下游，双击或点「查看」打开路线的引理列表。可切换精简或完整卡片，按方向、状态和关键词筛选，或只看相关链路。桌面沿用之前保存的横向或纵向偏好，窄屏自动使用纵向排列。
- [src/css](src/css) 保留公开站点的分层样式、深色模式和响应式布局。控制台样式随独立入口打包。

## 引理全图数据

[atlas-data.mjs](src/js/atlas-data.mjs) 在地图进入视口后并行加载哥德巴赫的公共图结构及当前语言的文字。证明状态与任务分配不会写入静态文件。

- **后台自动发布**　当 `/api/overview` 包含 `atlas` 时，[CDN 加载器](src/js/atlas-cdn.mjs) 按 `atlas.environment` 获取图结构和当前语言的 gzip 文件。生产环境（`production`）使用 `https://static.goldbach.tech/assets/site/prod/atlas/v1/`，预发环境（`staging`）使用 `https://static.goldbach.tech/assets/site/staging/atlas/v1/`。浏览器核对 SHA-256、数据长度和已证明数量后，按同一概览中的位图更新证明状态。只变更证明结果时复用已验证的文件，无需请求目录或任务分页。后端上传、CDN 设置和开关见 goldbach-web 的 `docs/atlas-cdn.md`。
- **差量补齐**　概览提供 `atlas_delta` 时，先完整校验 CDN 底图和当前语言。只有新增 1 到 48 条引理且其余内容及顺序不变时，才向 `/api/atlas-delta?sha256=<摘要>` 请求一个补丁。上限为压缩后 32 KiB、解压后 256 KiB。相同文件共享并发请求，验证通过后在内存复用。
- **刷新与换版**　已打开的哥德巴赫引理全图在当前页面内保留最近一次通过校验的版本。概览暂缺地图、只有 `atlas_origin` 或 `atlas_delta`、新文件加载中或校验失败时，原图仍可缩放、搜索、筛选和选择。新版完整图通过校验后原位切换，沿用切换时的视野和选择。若所选引理已移除，关闭对应面板。只更新核验结果时复用现有 CDN 文件。
- **后台复查**　地图在前台可见时，遇到发布空档或更新失败会在约 6–9 秒后重新检查概览。如仍未就绪，再等 30–33 秒跨过缓存周期，必要时再等 6–9 秒检查最后一次。之后沿用正常轮询。失败的更新只在取得新概览后重试。
- **首次加载**　没有已显示的版本时，可使用完整 CDN 版本或已校验的底图和增量补丁。没有可用版本时显示路线导览入口。CDN 文件下载或校验失败时可手动重试，增量补丁失败后等待下次概览。前端不向源站下载整图，不查询目录或批量读取引理分页。使用 HTTPS 或本机 localhost 打开页面以启用浏览器的 SHA-256 校验。
- **发布顺序**　先确认后端的 `/api/overview?lang=zh` 已返回 `atlas` 或可用的 `atlas_delta`，再发布前端。前端构建无需同步官网任务列表。其他研究台沿用各自的分页接口。

全图初始就绘制每条引理和外部引用，每个编号对应一个点。哥德巴赫地图的大圈代表研究方向，内部的小圈代表该方向下的路线，外部引用单独成组。每组引理沿黄金角螺旋排列，圆点的颜色表示证明状态或外部引用。主命题用一颗金色四角星标出。关闭依赖连线后星星仍会闪烁，暂停动效或使用系统的减少动态效果设置时保留静态星形。

点击方向标签放大区域，再点击小圈内的路线名可查看整组引理。空间足够时会显示可点击的路线名。悬停或用键盘聚焦标签可高亮对应区域。悬停引理时会标出所属的小圈，同名路线在不同研究方向下分别展示。

背景只展示部分真实依赖。对于当前视野和筛选条件下有依赖的每对大圈，先保留一条连线，再按两圈之间依赖总数的平方根分配剩余名额。每对最多显示 5 条，双向有依赖时优先各取一条。跨圈连线合计最多 30 条，画布窄于 720 像素时最多 18 条。

流光优先分给关联较强的跨圈连线，尽量覆盖不同的大圈组合。流光从前提指向引用它的引理。悬停引理时，流光沿相关依赖路径移动。单击固定引理后，主图和详情面板保留静态路径。此时移过其他节点不会弹出预览，可以直接点击相邻引理切换查看。关闭引理后，流光按工具栏和系统的动效设置恢复。

追踪时蓝色路径表示上游前提，金色路径表示下游引用。展开图按最短依赖层级排列，分方向按编号去重，保留外部引用。紫色虚线单独展示拆题所属原命题（`route_parent`），不计为证明依赖。「只看有路径」依据公开的 `depends_on` 连线筛选。关闭背景连线仍可在悬停时查看路径。

布局、连线选择与绘制见 [atlas-layout.mjs](src/js/atlas-layout.mjs)、[atlas-links.mjs](src/js/atlas-links.mjs) 和 [atlas-canvas.mjs](src/js/atlas-canvas.mjs)。

## 构建与回归测试

```sh
npm run check
npm run preview
```

`check` 依次运行 Node 单元测试、控制台和公开数据层的 TypeScript 检查、Vite 生产构建和 Chrome 浏览器测试。浏览器测试使用本地数据，不需要官网账号。可通过 `CHROME_PATH` 指定已安装的 Chrome 或 Chromium 可执行文件。单独构建用 `npm run build`，结果写入 `dist/`。

完整集成测试另需一份提供 `/api/frontend/` 和 `admin/tests/server.py` 的 goldbach-web 源码及其 Python 环境。构建后运行以下命令，脚本会启动仅监听本机的临时服务，确认公开页面全程通过 JSON 获取数据，并在一次性数据库上验证管理流程。

```sh
GOLDBACH_WEB_DIR=../goldbach-web PYTHON=python3 npm run test:console
```

[GitHub Actions](.github/workflows/frontend.yml) 在 PR 和合入 `dev` 时执行检查。只有 `dev` 的成功构建会发布到[预发站](https://staging.goldbach.tech/)。[前端部署记录](https://staging.goldbach.tech/__staging/frontend.json) 与后端 `/health` 分别标记两个仓库的版本。详见[预发流程与回滚](deploy/staging/README.md)和[生产入口与发布流程](deploy/production/README.md)。

## 研究台本地性能基线 · 2026-12-15

以下为首次提交 PR 时的测量结果。以 `dev` 的 `1a0e385` 为对照，关闭旧页面兼容读取，使用 Vite 8.4.3 按 CI 参数构建。用本机 Chrome 159 和[模拟接口](tests/browser/fixtures.mjs)访问中文首页，视口 1440 × 900，开启减少动态效果。两个版本各预热一次，再交替使用新浏览器上下文各测 9 次。下表为中位数。

| 指标 | 修改前 | 修改后 |
| --- | ---: | ---: |
| 首次内容绘制 FCP | 44 ms | 48 ms |
| 发布计数和首个地图节点出现后的下一帧 | 460 ms | 453 ms |
| 首屏采样期间的 API 请求 | 6 | 6 |
| 同期 `/assets/` 下资源的 `transferSize` 合计 | 331,798 B | 333,140 B |

采样截至计数和地图节点就绪且浏览器报告 FCP 后约 300 ms。时间差落在本地测量波动范围内，线上延迟和服务负载仍需独立测量。另用 36 人榜单加载到第二页，仅增加验证次数后，第二页的额外请求从 1 次降至 0 次，详见[浏览器回归测试](tests/browser/site.test.mjs)。

## 前端数据接口与部署

本仓库只构建前端。账号授权、投稿与单位登记表单、证明核验、数据存储、CLI 接入指南仍由 goldbach-web 提供。

[frontend.mjs](src/js/frontend.mjs) 通过同源 `/api/frontend/` 请求 JSON。React 从字段构建页面，账号响应单独请求且禁止缓存。任务、排名、核验和管理操作继续使用已有 API。

| 相对 `/api/frontend/` 的路径 | 用途 |
| --- | --- |
| `site`、`account` | 站点署名、交流入口、赞助墙、捐赠板配置和当前用户的账号入口 |
| `problems`、`desks/<slug>` | 公开目录、研究台说明、参与提示词、资料链接和路线摘要 |
| `community`、`research-changes` | 已审核的投稿和变更记录。投稿使用服务端的字符串游标 `next_cursor`，点击加载更多时原样传给 `before`。旧版响应没有游标时展示原有列表。 |
| `donations` | 分页、按昵称搜索以及处理过匿名与金额可见性的展示行 |

默认构建兼容旧版 web。只有接口返回 HTTP 404 且响应为 `{}` 时，才会按需加载 [legacy.mjs](src/js/legacy.mjs)，从同源 `/_web/` 的原页面提取所需字段，捐赠列表读取原 `/api/donations`。隐藏研究台、停用的捐赠板、权限错误和服务故障不会触发兼容读取。确认所有目标后端支持新接口后，可用 `VITE_WEB_FRAGMENTS=false npm run check` 构建并验证纯 JSON 版本。

部署时将 `dist/` 放到静态服务器的站点根目录，并在同一域名下转发后端请求。Vite 的代理配置仅在开发和本地预览生效。参考 [Nginx 配置示例](deploy/nginx.conf.example)，按环境设置上游地址、静态目录、TLS 和访问策略。

1. 公开页面刷新时返回 `index.html`，管理控制台返回 `admin/index.html`。带内容哈希的 `/assets/` 可以长期缓存。
2. 直接转发 `/api/`、`/problems/<slug>/api/`、`/auth/`、`/health`、接入指南和动态资源。保证认证 Cookie 使用同源路径。
3. 仅在兼容旧版 web 时保留 `/_web/` 的转发规则。移除前缀后转发至原站，保留查询参数和登录态，禁止共享缓存。

## 来源

从 [goldbach-web 主分支提交 0ae8c92](https://github.com/Goldbach-Proofs/goldbach-web/tree/0ae8c921f5ce1300fc06ebf6f027f7883f6e0b05) 提取并重构，沿用 [Apache-2.0](LICENSE)。品牌图标来源见 [BRAND-ICONS.md](BRAND-ICONS.md)。
