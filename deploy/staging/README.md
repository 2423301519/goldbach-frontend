# 预发前端

前端与 goldbach-web 分别发布到 [staging](https://staging.goldbach.tech/)。提交 PR 到 `dev` 时运行 `frontend/checks`。合入后再次检查实际提交，`staging/publish` 将这次通过测试的静态文件及 SHA-256 清单推送到专用的 `staging-dist` 分支。该分支由工作流维护，与源码无共同提交历史。不要向它提交源码或手动合回开发分支。

预发机每分钟从公开仓库读取发布清单，检查 GitHub Actions 的提交和成功状态，下载固定提交的静态资源，再次核对 `dev`。验证通过后原子切换前端目录。网关验证失败时自动切回上一版。GitHub 的 `staging/health` 检查通过公网验证预发标识、前端 SHA、页面、脚本、样式和后端 JSON。仓库不保存 SSH 或 OSS 密钥。主分支和生产部署不在此工作流内。

## 核对版本

- [前端版本](https://staging.goldbach.tech/__staging/frontend.json) 的 `frontend_revision` 应与前端 `dev` 一致，`run_id` 可用来定位 Actions 运行。
- [后端状态](https://staging.goldbach.tech/health) 的 `site_revision` 只标识 goldbach-web，原来的 [Web 版本记录](https://staging.goldbach.tech/__staging/version.json) 保留。
- 预发构建设 `VITE_WEB_FRAGMENTS=false`。版本信息中的 `cdn_base` 与 `cdn_objects` 记录前台静态文件的 CDN 地址和数量。没有这两个字段时，前台从预发源站加载。HTML、`/admin/` 和管理后台依赖始终走预发源站。API、OAuth、用户资源和动态请求沿用原代理。
- `npm run check` 在单元测试、类型检查、构建后用 Chrome 验证页面。你也可以在仓库根目录运行 `python3 -m unittest discover -s deploy/staging` 及 `python3 deploy/staging/verify.py "$(git rev-parse origin/dev)"`。

## 预发 CDN

前台 JS、CSS、动态模块、字体及样式引用的图标统一放在 `https://static.goldbach.tech/assets/site/staging/<资源清单的 SHA-256>/` 下。Vite 使用相对路径构建，发布器只重写前台 HTML 的资源入口。上传器禁止覆盖已有对象。预发机在切换前逐文件核对哈希、MIME 和跨域响应头。校验失败会保留当前版本。

### 从受信任的发版机预上传

在仓库根目录用 `.nvmrc` 指定的 Node 构建。发版机使用 Python 3.11+，上传时需 `alibabacloud-oss-v2==1.4.2`。只在上传步骤使用本机已配置的 OSS 发布身份。不要把凭据提供给构建、测试或预发服务器。

```sh
npm ci --no-audit --no-fund
VITE_WEB_FRAGMENTS=false npm run build -- --base=./ --manifest
python3 deploy/staging/cdn.py dist
python3 deploy/staging/upload.py dist
# 清单核对完成后，在发版环境执行
python3 deploy/staging/upload.py dist --upload --receipt
```

将自动生成的 `deploy/staging/published.sha256` 随变更提交到 `dev` 的 PR。已有文件可用 `--verify --receipt` 只读验证。若本次构建与摘要不匹配且未开启自动上传，CI 会告警并发布同源版本。更新摘要后再次合入即可切换到 CDN。

### 按需启用 GitHub Actions 自动上传

为 [GitHub OIDC](https://docs.github.com/en/actions/reference/security/oidc) 配置[阿里云角色](https://github.com/aliyun/configure-aliyun-credentials-action)，限定本仓库 `dev` 分支的完整 subject，受众为 `sts.aliyuncs.com`。角色名为 `goldbach-frontend-staging`，只授予 `oss:PutObject` 到 `acs:oss:*:*:goldbach-web/assets/site/staging/*`。回读走公开 CDN。与生产共用域名和桶时，目录约定无法代替 RAM 权限限制。

配置仓库变量 `STAGING_OSS_OIDC_PROVIDER_ARN` 和 `STAGING_OSS_ROLE_ARN` 后，将 `STAGING_CDN_ENABLED` 设为 `true`。此时只有官方仓库 `dev` 的 push 运行 `staging/cdn-upload`。独立任务使用短期身份上传通过测试的静态产物，上传或校验失败会阻止发布。撤销开关可恢复预上传模式。PR、预发机和生产环境均不参与这个上传任务。

## 预发机运维

主机预装 Python 3.11、curl、Nginx、systemd。发布程序与 Nginx 配置由维护者单独安装。普通前端更新只下载白名单内的静态文件。服务使用独立的 `goldbach-frontend` 系统用户，不能写后端运行目录。静态版本保存在 `/var/lib/goldbach-frontend/releases`，保留最近六版及当前和上一版。开放页面使用的旧哈希资源至少保留七天。

GitHub Raw 出现网络超时时，发布器会通过 [GitHub Contents API](https://docs.github.com/en/rest/repos/contents) 读取同一份公开清单。备用清单请求相隔至少三分钟。两条路径都要通过同样的提交、CI、文件和 CDN 校验。

```sh
sudo systemctl status goldbach-frontend.timer
sudo journalctl -u goldbach-frontend.service -n 30 --no-pager
sudo systemctl start goldbach-frontend.service
```

回滚只切前端，并暂停自动推广。修复后用 resume 恢复。两个操作都会加锁。

```sh
sudo -u goldbach-frontend python3 -EsB /usr/local/lib/goldbach-frontend/release.py rollback
sudo -u goldbach-frontend python3 -EsB /usr/local/lib/goldbach-frontend/release.py resume
```

主机上的发布器更新需要将审核过的 `cdn.py`、`verify.py` 和 `release.py` 依次安装至 `/usr/local/lib/goldbach-frontend/`。仅在初装或单元变动时，将两个单元文件安装至 `/etc/systemd/system/` 后执行 `systemctl daemon-reload`。只有预发 TLS 源站的 server 块引用 `/etc/goldbach-frontend/nginx.inc`。初装时先准备首个验证通过的 current 目录，检查 `nginx -t` 后重载，再启动定时器。若需彻底恢复旧版网页，停用前端定时器并仅移除预发源站的这一行 include，检查配置后重载。保留后端代理、访问控制、监控与证书设置。
