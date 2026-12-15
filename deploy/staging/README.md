# 预发前端

前端与 goldbach-web 分别发布到 [staging](https://staging.goldbach.tech/)。提交 PR 到 `dev` 时运行 `frontend/checks`。合入后再次检查实际提交，`staging/publish` 将这次通过测试的静态文件及 SHA-256 清单推送到专用的 `staging-dist` 分支。该分支由工作流维护，与源码无共同提交历史。不要向它提交源码或手动合回开发分支。

预发机每分钟从公开仓库读取发布清单，检查 GitHub Actions 的提交和成功状态，下载固定提交的静态资源，再次核对 `dev`。验证通过后原子切换前端目录。网关验证失败时自动切回上一版。GitHub 的 `staging/health` 检查通过公网验证预发标识、前端 SHA、页面、脚本、样式和后端 JSON。仓库不保存 SSH 或 OSS 密钥。主分支和生产部署不在此工作流内。

## 核对版本

- [前端版本](https://staging.goldbach.tech/__staging/frontend.json) 的 `frontend_revision` 应与前端 `dev` 一致，`run_id` 可用来定位 Actions 运行。
- [后端状态](https://staging.goldbach.tech/health) 的 `site_revision` 只标识 goldbach-web，原来的 [Web 版本记录](https://staging.goldbach.tech/__staging/version.json) 保留。
- 预发构建设 `VITE_WEB_FRAGMENTS=false`。版本信息中的 `cdn_base` 与 `cdn_objects` 记录前台静态文件的 CDN 地址和数量。没有这两个字段时，前台从预发源站加载。HTML、`/admin/` 和管理后台依赖始终走预发源站。API、OAuth、用户资源和动态请求沿用原代理。
- `npm run check` 在单元测试、类型检查、构建后用 Chrome 验证页面。你也可以在仓库根目录运行 `python3 -m unittest discover -s deploy/staging` 及 `python3 deploy/staging/verify.py "$(git rev-parse origin/dev)"`。

## 预发 CDN

### 哥德巴赫引理索引

官方仓库的 `dev` 推送在构建前运行 [npm run atlas:sync](../../scripts/refresh-atlas.mjs)。同步只读官网公开数据，失败时保留已发布的版本。普通开发和 PR 测试使用随源码提供的索引。预发构建通过 `cdn.py` 收集资源后，执行 `python3 deploy/staging/atlas.py check dist`，逐字节核对图结构和两个语言包都进入 CDN 清单。

从 `dev` 晋级生产时，非草稿 PR 与合入 `main` 的工作流会将 `staging-dist` 检出到独立的 `staged/` 目录。[`atlas.py restore`](atlas.py) 校验预发清单、分片序号和 SHA-256，从 JS 模块中只读取内联数据。PR 还会核对预发提交。这样即使官网目录又有变化，生产构建仍能复用经过预发验证的索引。如果预发尚未完成，等待对应 `dev` 发布成功后重跑晋级检查。

### 静态文件清单

前台 JS、CSS、动态模块、字体及样式引用的图标统一放在 `https://static.goldbach.tech/assets/site/staging/<资源清单的 SHA-256>/` 下。Vite 使用相对路径构建，发布器只重写前台 HTML 的资源入口。上传器限定桶和目录，为 [PutObject](https://help.aliyun.com/zh/oss/developer-reference/putobject) 设置 Content-MD5 和禁止覆盖请求头。预发机在切换前逐文件核对 SHA-256、MIME 和跨域响应头。校验失败会保留当前版本。

### 默认由预发机上传

GitHub 负责构建和测试。新资源随 `staging-dist` 一起交付，`release.json` 中的 `cdn_upload: "staging"` 指示预发机上传。预发发布器仅运行由运维安装的软件。它会先核对 `dev`、CI 记录、归档内容和摘要，再把列入前台清单的文件上传到固定目录。与当前版本相同的资源只做 CDN 回读。此模式无需 GitHub Actions 变量，`staging/cdn-upload` 在 Actions 中显示为跳过。

1. 将预发临时会话的授权限制为 `oss:PutObject` 到 `acs:oss:*:*:goldbach-web/assets/site/staging/*`。发布器根据 OSS 的实际响应判断能否写入，不要求特定 RAM 用户名。一次成功写入只证明能够上传这个对象，其他目录的权限由云端策略约束。不要在预发机保存生产密钥。
2. 首次安装时，从 [oss.env.example](oss.env.example) 建立 `/etc/goldbach-frontend/oss.env`，属主为 root，权限为 0600。升级时保留原文件。主机直传需要同一次临时会话的 `OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET` 和 `OSS_SESSION_TOKEN`，由凭据提供方在到期前更新。[systemd LoadCredential](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#LoadCredential=) 在每次启动时提供只读副本。
3. 直传时，先串行尝试发布清单中的实际对象，首次收到 HTTP 200 后才并发上传余下对象。409 FileAlreadyExists 只计入复用数量。401、403 或内容不一致会中止发布。相同提交出现上传或 CDN 校验失败后等待五分钟再重试，新提交不受这段等待影响。
4. 没有完整临时会话时，主机不会使用长期密钥。只有通过独立发布渠道上传的同一批文件在 CDN 上全部校验通过，才会切换版本。GitHub 健康检查若已超时，以公网版本接口确认后续结果。

### 单独验证主机写入权限

在已配置预发临时会话的服务器上执行以下检查。每次会在预发目录下新建一个带随机标识的小 SVG，只做一次写入及公网回读。测试无需删除权限，会保留测试对象。遇到已有对象、写入被拒或 CDN 回读不符均返回失败。正常发布直接使用业务资源，不额外生成测试文件。

```sh
sudo systemd-run --wait --pipe --collect -p User=goldbach-frontend \
  -p LoadCredential=oss.env:/etc/goldbach-frontend/oss.env \
  /usr/local/lib/goldbach-frontend/venv/bin/python -EsB \
  /usr/local/lib/goldbach-frontend/upload.py --check-write
```

在 Linux x86_64 主机用 Python 3.11 创建 `/usr/local/lib/goldbach-frontend/venv`，以该环境的 pip 执行 `install --only-binary=:all: --require-hashes -r requirements-host-linux-py311.txt`。上传依赖仅由该预发发布环境使用。

### 可选的发版机预上传

在仓库根目录用 `.nvmrc` 指定的 Node 构建。发版机使用 Python 3.11+，上传时需 `alibabacloud-oss-v2==1.4.2`。只在上传步骤使用发版机的 OSS 发布身份，构建和测试无需凭据。

```sh
npm ci --no-audit --no-fund
VITE_WEB_FRAGMENTS=false npm run build -- --base=./ --manifest
python3 deploy/staging/cdn.py dist
python3 deploy/staging/atlas.py check dist
python3 deploy/staging/upload.py dist
# 清单核对完成后，在发版环境执行
python3 deploy/staging/upload.py dist --upload --receipt
```

将自动生成的 `deploy/staging/published.sha256` 随变更提交到 `dev` 的 PR。已有文件可用 `--verify --receipt` 只读验证。摘要匹配时预发机只做回读，后续变更默认恢复预发机上传。

### 按需启用 GitHub Actions 自动上传

为 [GitHub OIDC](https://docs.github.com/en/actions/reference/security/oidc) 配置[阿里云角色](https://github.com/aliyun/configure-aliyun-credentials-action)，限定本仓库 `dev` 分支的完整 subject，受众为 `sts.aliyuncs.com`。角色名为 `goldbach-frontend-staging`，只授予 `oss:PutObject` 到 `acs:oss:*:*:goldbach-web/assets/site/staging/*`。回读走公开 CDN。与生产共用域名和桶时，目录约定无法代替 RAM 权限限制。

配置仓库变量 `STAGING_OSS_OIDC_PROVIDER_ARN` 和 `STAGING_OSS_ROLE_ARN` 后，将 `STAGING_CDN_ENABLED` 设为 `true`。此时只有官方仓库 `dev` 的 push 运行 `staging/cdn-upload`。独立任务使用短期身份上传通过测试的静态产物，上传或校验失败会阻止发布。成功时预发机只做回读。撤销开关可恢复默认的主机上传方式。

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
sudo systemd-run --wait --collect -p User=goldbach-frontend -p LoadCredential=oss.env:/etc/goldbach-frontend/oss.env /usr/local/lib/goldbach-frontend/venv/bin/python -EsB /usr/local/lib/goldbach-frontend/release.py resume
```

主机上的发布器更新需要将审核过的 `cdn.py`、`verify.py`、`upload.py` 和 `release.py` 依次安装至 `/usr/local/lib/goldbach-frontend/`。仅在初装或单元变动时，将两个单元文件安装至 `/etc/systemd/system/` 后执行 `systemctl daemon-reload`。只有预发 TLS 源站的 server 块引用 `/etc/goldbach-frontend/nginx.inc`。初装时先准备首个验证通过的 current 目录，检查 `nginx -t` 后重载，再启动定时器。若需彻底恢复旧版网页，停用前端定时器并仅移除预发源站的这一行 include，检查配置后重载。保留后端代理、访问控制、监控与证书设置。
