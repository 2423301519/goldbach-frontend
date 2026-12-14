# 预发前端

前端与 goldbach-web 分别发布到 [staging](https://staging.goldbach.tech/)。提交 PR 到 `dev` 时运行 `frontend/checks`。合入后再次检查实际提交，`staging/publish` 将这次通过测试的静态文件及 SHA-256 清单推送到专用的 `staging-dist` 分支。该分支由工作流维护，与源码无共同提交历史。不要向它提交源码或手动合回开发分支。

预发机每分钟从公开仓库读取发布清单，检查 GitHub Actions 的提交和成功状态，下载固定提交的静态资源，再次核对 `dev`。验证通过后原子切换前端目录。网关验证失败时自动切回上一版。GitHub 的 `staging/health` 检查通过公网验证预发标识、前端 SHA、页面、脚本、样式和后端 JSON。仓库不保存 SSH 或 OSS 密钥。主分支和生产部署不在此工作流内。

## 核对版本

- [前端版本](https://staging.goldbach.tech/__staging/frontend.json) 的 `frontend_revision` 应与前端 `dev` 一致，`run_id` 可用来定位 Actions 运行。
- [后端状态](https://staging.goldbach.tech/health) 的 `site_revision` 只标识 goldbach-web，原来的 [Web 版本记录](https://staging.goldbach.tech/__staging/version.json) 保留。
- 预发构建设 `VITE_WEB_FRAGMENTS=false`。页面、管理控制台和静态包均由预发源站同源提供。API、OAuth、用户资源和动态请求沿用原代理。已公开的图片仍可能使用后端返回的静态域名。
- `npm run check` 在单元测试、类型检查、构建后用 Chrome 验证页面。你也可以在仓库根目录运行 `python3 -m unittest discover -s deploy/staging` 及 `python3 deploy/staging/verify.py "$(git rev-parse origin/dev)"`。

## 预发机运维

主机预装 Python 3.11、curl、Nginx、systemd。发布程序与 Nginx 配置由维护者单独安装。普通前端更新只下载白名单内的静态文件。服务使用独立的 `goldbach-frontend` 系统用户，不能写后端运行目录。静态版本保存在 `/var/lib/goldbach-frontend/releases`，保留最近六版及当前和上一版。开放页面使用的旧哈希资源至少保留七天。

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

主机上的发布器更新需要将审核过的 `release.py`、`verify.py` 安装至 `/usr/local/lib/goldbach-frontend/`，将两个单元文件安装至 `/etc/systemd/system/` 后执行 `systemctl daemon-reload`。只有预发 TLS 源站的 server 块引用 `/etc/goldbach-frontend/nginx.inc`。初装时先准备首个验证通过的 current 目录，检查 `nginx -t` 后重载，再启动定时器。若需彻底恢复旧版网页，停用前端定时器并仅移除预发源站的这一行 include，检查配置后重载。保留后端代理、访问控制、监控与证书设置。
