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
| `VITE_PUBLIC_SITE` | 参与提示词中的公开站点地址。本机默认使用官网，部署后默认使用访问地址。 |
| `VITE_WEB_FRAGMENTS` | 设为 `false` 可关闭旧站补充内容，单独验证 JSON API。默认开启。 |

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
- [src/js](src/js) 保留了原站数学解析、SVG 研究地图、证明证据、分享图、二维码和赞助墙等专用模块。地图通过 React 组件接收筛选、搜索和弹窗回调。KaTeX 和字体由 Vite 按需加载。
- [src/content](src/content) 包含双语内容和公开参与提示词。CLI 规则更新时，请同步核对后端的 `deploy/web/prompts.py` 与本仓库的 [prompts.mjs](src/content/prompts.mjs)。
- [src/css](src/css) 保留公开站点的分层样式、深色模式和响应式布局。控制台样式随独立入口打包。

## 构建与回归测试

```sh
npm run check
npm run preview
```

`check` 依次运行 Node 单元测试、控制台 TypeScript 检查、Vite 生产构建和 Chrome 浏览器测试。浏览器测试使用本地数据，不需要官网账号。可通过 `CHROME_PATH` 指定已安装的 Chrome 或 Chromium 可执行文件。单独构建用 `npm run build`，结果写入 `dist/`。

控制台完整集成测试另需一份含 `admin/tests/server.py` 的 goldbach-web 源码和相应 Python 环境。以下命令在完成构建后运行。脚本启动仅监听本机的临时服务，用模拟账号和一次性数据库验证管理流程。

```sh
GOLDBACH_WEB_DIR=../goldbach-web PYTHON=python3 npm run test:console
```

[GitHub Actions 示例](deploy/github-actions-checks.yml.example) 在 Linux 环境执行同一套独立检查。当前示例未启用，仓库需要自动检查时可将其放入 `.github/workflows/checks.yml`。

## 与现有后端并行运行

本仓库只构建前端。账号授权、投稿与单位登记表单、证明核验、数据存储、CLI 接入指南仍由 goldbach-web 提供。当前 Web 版本未给部分页面内容提供完整的 JSON 接口。

[WebContent.jsx](src/components/WebContent.jsx) 通过同源 `/_web/` 读取原站对应的 HTML，提取研究台标题、公式、路线说明、署名、捐赠首屏、社区投稿和变更记录等。选用的标记经过 DOMPurify 清理，原页面的脚本和样式不会加载。任务、核验、排名和检索直接使用 JSON API。关闭兼容读取后，目录和子研究台会尝试使用 `/api/v1/desks` 及其详情，旧研究台的部分字段可能为空，赞助墙等内容会缺失。

部署时将 `dist/` 放到静态服务器的站点根目录，并在同一域名下转发后端请求。Vite 的代理配置仅在开发和本地预览生效。参考 [Nginx 配置示例](deploy/nginx.conf.example)，按环境设置上游地址、静态目录、TLS 和访问策略。

1. 公开页面刷新时返回 `index.html`，管理控制台返回 `admin/index.html`。带内容哈希的 `/assets/` 可以长期缓存。
2. 直接转发 `/api/`、`/problems/<slug>/api/`、`/auth/`、`/health`、接入指南和动态资源。保证认证 Cookie 使用同源路径。
3. 将 `/_web/` 下约定的页面移除前缀后转发给原来的 Web 服务，保留查询参数和登录态，禁止共享缓存。该上游必须仍能返回原始服务端页面。
4. 等后端补齐页面数据接口并验证两个站点功能一致后，才能撤下兼容读取和旧模板。本仓库不自动发布线上站点。

## 来源

从 [goldbach-web 主分支提交 0ae8c92](https://github.com/Goldbach-Proofs/goldbach-web/tree/0ae8c921f5ce1300fc06ebf6f027f7883f6e0b05) 提取并重构，沿用 [Apache-2.0](LICENSE)。品牌图标来源见 [BRAND-ICONS.md](BRAND-ICONS.md)。
