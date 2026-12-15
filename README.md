# Goldbach Frontend

数学猜想协作平台的公开研究台和管理控制台。两套入口共用 React 19、Vite 8 和 npm 锁文件。公开页面使用 JSX 和 TanStack Query，控制台沿用 TypeScript。安装、开发、构建和常规测试只需本仓库。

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
| `/community/` | 创意工坊、社区日报和投稿 | [Community.jsx](src/pages/Community.jsx) |
| `/research-changes` | 研究路线变更及历史分页 | [Changes.jsx](src/pages/Changes.jsx) |
| `/versions` | 版本差异和历史源码 | [Versions.jsx](src/pages/Versions.jsx) |
| `/admin/` | 独立的管理控制台 | [main.tsx](admin/src/main.tsx) |
| `/stage-results.html` | 历史阶段成果报告，保留原始静态页面 | [stage-results.html](public/stage-results.html) |

切换语言保留查询参数和锚点，包括 `?lemma=…` 与 `#route=…`。子研究台的任务、榜单和日志使用当前路径下的 `api/`，控制平面使用根路径 `/api/v1/`。

- [src/components](src/components) 管理页面渲染、分页、筛选、难题标记和弹窗。数据刷新和请求取消见 [hooks.js](src/hooks.js)。
- [src/js](src/js) 保留了原站数学解析、SVG 研究地图、证明证据、分享图、二维码和赞助墙等专用模块。路线内的引理依赖和 `#route=…` 跳转由 [research-map.mjs](src/js/research-map.mjs) 处理。KaTeX 和字体由 Vite 按需加载。
- [src/content](src/content) 包含双语内容和公开参与提示词。CLI 规则更新时，请同步核对后端的 `deploy/web/prompts.py` 与本仓库的 [prompts.mjs](src/content/prompts.mjs)。
- 研究地图按需加载 [ResearchMap.jsx](src/components/ResearchMap.jsx) 和 D3。哥德巴赫默认打开[引理全图](src/components/LemmaAtlas.jsx)，其余研究台可切换到全图。每个点对应一个编号，外部引用单独计数。悬停同时预览上下游路径，单击固定、双击缩放，按 `/` 搜索，按 `Esc` 返回。另有研究方向、路线导览和[路线全景图](src/js/route-graph.mjs)。
- [src/css](src/css) 保留公开站点的分层样式、深色模式和响应式布局。控制台样式随独立入口打包。

## 引理全图数据

[atlas-data.mjs](src/js/atlas-data.mjs) 在地图进入视口后并行加载哥德巴赫的公共图结构及当前语言的文字。证明状态与任务分配不会写入静态文件。

- **后台自动发布**　当 `/api/overview` 包含 `atlas` 时，[CDN 加载器](src/js/atlas-cdn.mjs) 按 `atlas.environment` 获取图结构和当前语言的 gzip 文件。生产环境（`production`）使用 `https://static.goldbach.tech/assets/site/prod/atlas/v1/`，预发环境（`staging`）使用 `https://static.goldbach.tech/assets/site/staging/atlas/v1/`。浏览器核对 SHA-256、数据长度和已证明数量后，按同一概览中的位图更新证明状态。只变更证明结果时复用已验证的文件，无需请求目录或任务分页。后端上传、CDN 设置和开关见 goldbach-web 的 `docs/atlas-cdn.md`。
- **同源回退**　当 `atlas.origin` 为真时，CDN 读取超时、请求失败或摘要不符会改向 `/api/atlas?sha256=<摘要>` 补取失败的文件。客户端等待 CDN 最多 3 秒，失败后 30 秒内跳过故障 CDN。概览仅提供 `atlas_origin` 时，直接请求同源文件。已验证的图层在内存中复用，同一文件的并发读取共用一次传输。源站返回 429、5xx 或超时后，界面提示稍后重试，避免继续请求目录和分页。
- **兼容路径**　旧后端、无可用地图版本、同源文件已撤下或浏览器缺少 Web Crypto 时，仍使用 [src/data](src/data) 随前端构建的按语言索引。首开时向同源 `api/catalogue-status?view=compact&known_manifest=…` 校验目录。版本一致时只需这一次动态请求。目录发生变化时，客户端按最新清单移除已撤下的条目，串行读取包含新增或命题变更的 `api/task-page`。其余研究台仍按需读取各自的分页接口。

蓝色路径表示上游前提，金色路径表示下游引用。展开图按最短依赖层级排列，分方向按编号去重，保留外部引用。紫色虚线单独展示拆题所属原命题（`route_parent`），不计为证明依赖。「只看有路径」依据公开的 `depends_on` 连线筛选。关闭背景连线仍可在悬停时查看路径。

### 更新与发布备用索引

- 使用 `npm run atlas:sync` 同步官网公开目录。可用 `npm run atlas:sync -- http://127.0.0.1:8000` 指定公开数据服务。每个变化页只读一次，同时提取两种语言。连续变动时最多尝试三轮，未能核对同一版本时会报错并保留原索引。
- 目录发布版本 `catalogue_revision` 变化时会重新读取所有页。如果仅修改了依赖、路线或译文且版本和命题哈希都没变，用 `npm run atlas:sync -- --full` 重建。普通 `npm run build`、`npm run check` 使用本地文件。
- 正式仓库推送到 `dev` 后，工作流在预发构建前同步一次。晋级生产时直接复用预发的分片，确保两次构建的 CDN 摘要一致。详见[预发流程](deploy/staging/README.md)。

布局与绘制见 [atlas-layout.mjs](src/js/atlas-layout.mjs) 和 [atlas-canvas.mjs](src/js/atlas-canvas.mjs)。

## 构建与回归测试

```sh
npm run check
npm run preview
```

`check` 依次运行 Node 单元测试、控制台 TypeScript 检查、Vite 生产构建和 Chrome 浏览器测试。浏览器测试使用本地数据，不需要官网账号。可通过 `CHROME_PATH` 指定已安装的 Chrome 或 Chromium 可执行文件。单独构建用 `npm run build`，结果写入 `dist/`。

完整集成测试另需一份提供 `/api/frontend/` 和 `admin/tests/server.py` 的 goldbach-web 源码及其 Python 环境。构建后运行以下命令，脚本会启动仅监听本机的临时服务，确认公开页面全程通过 JSON 获取数据，并在一次性数据库上验证管理流程。

```sh
GOLDBACH_WEB_DIR=../goldbach-web PYTHON=python3 npm run test:console
```

[GitHub Actions](.github/workflows/frontend.yml) 在 PR 和合入 `dev` 时执行检查。只有 `dev` 的成功构建会发布到[预发站](https://staging.goldbach.tech/)。[前端部署记录](https://staging.goldbach.tech/__staging/frontend.json) 与后端 `/health` 分别标记两个仓库的版本。详见[预发流程与回滚](deploy/staging/README.md)。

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
