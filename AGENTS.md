# goldbach-frontend 协作说明

- **发布规则：合并到 `dev` 分支就是预发环境，合并到 `main` 分支就是真实生产上线。** 不得把合并到 `dev` 当成仅保存代码或普通开发分支操作。
- 从最新 `dev` 创建功能分支，经 PR 合入 `dev` 验证预发，再经生产 PR 合入 `main`。跨仓库兼容改动先发布后端 API，再发布依赖它的前端。
- 前端由 GitHub Actions 测试并用 Vite 打包；合并后仍需部署机发布资源并切换入口。分别核对预发 `https://staging.goldbach.tech/__staging/frontend.json` 的 `frontend_revision`、生产 `production/live` 和实际页面。
- 提交前运行 `npm run check`；不要打印或提交任何凭据。
