# 生产前台静态资源

本流程只发布 Vite 前台资源。生产 HTML、管理台、同源脚本、主站和镜像路由、Web 槽位、Nginx 与 DNS 仍由原服务管理。打开符合条件的 PR 就可能在生产 CDN 创建公开资源。需要提前讨论的版本请先使用草稿 PR。

## 发布条件

1. [前端 CI](../../.github/workflows/frontend.yml) 测试相对路径构建。维护者从本仓库 dev 向 main 发起非草稿 PR 时，`production/plan` 读取同一次测试的产物，核对公网预发的提交和静态资源摘要。推送到 main 也会运行计划与回读。其他 PR 只做常规检查。
2. CI 生成 `production-<PR 号或 0>-<资源 SHA-256>`。清单中的 `source_bundle` 是预发的文件名和内容摘要，`bundle` 是结合源摘要、实际使用的 MIME 类型及缓存策略计算的生产摘要。这样响应头变更也会获得新地址。不要用生产摘要拼接预发 URL。旧目录继续保留。GitHub 无需生产 OSS 凭据或服务器访问权。
3. 独立定时器每三分钟读取 Frontend 工作流最近 30 次运行，在本地筛选官方仓库、指定分支和进行中的任务。发布条件是同一提交的构建和计划成功，且同次运行的唯一有效清单已可见。回读任务仍在排队或尚未列出时，发布器也可以接收计划。已结束的任务不会触发写入。新包须匹配预发清单、实际生效的版本及通过的预发 CI。发布器从预发 CDN 逐项验证 SHA-256 和类型，在写入前复核分支、运行状态、提交和尝试次数。服务器只运行由运维安装的代码，构建产物均作为数据处理。
4. 验证后写入北京桶 `goldbach-web/assets/site/prod/<资源 SHA-256>/`。使用 Content-MD5、禁止覆盖请求头和一年不可变缓存，遇到拒绝授权时终止。只有 409 FileAlreadyExists 可以进入复用检查。已验收的同一包只做回读。未授予删除、刷新或改入口的任务。禁止覆盖头受[桶版本控制状态](https://help.aliyun.com/zh/oss/developer-reference/putobject)影响。
5. 生产机和 `production/cdn-readback` 分别以 `https://www.goldbach.tech` 为 Origin 完整回读。检查 200、禁止跳转、SHA-256、MIME、CORS 和缓存头。CI 会等待独立发布器最多约 14 分钟，成功后保留 `production-readback` 报告 30 天。

## 独立部署

将审核后的 `assets.py`、`publisher.py`、`compose.yaml` 安装到 `/usr/local/lib/goldbach-frontend-assets/production/`，将同一次审核的 [cdn.py](../staging/cdn.py) 安装到相邻的 `staging/`。代码由 root 持有，运行用户只读。创建 `/var/lib/goldbach-frontend-assets`，仅允许生产资源容器的 UID/GID 写入。安装同目录的 service 和 timer 到 systemd，先执行容器的 `--check` 检查，再启用 timer。脚本升级和主机安装需要单独审核。

Compose 使用现有生产运行镜像和主机环境文件，仅给发布容器传递列明的 OSS 变量，支持环境变量形式的发布身份和可选会话令牌。建议给独立发布身份限定 `oss:PutObject` 到 `acs:oss:*:*:goldbach-web/assets/site/prod/*`。脚本中的路径限制无法收窄既有云端授权。容器不挂载 Web 服务目录、数据库、路由套接字或 Docker 套接字。宿主机从公共 GitHub API 获取任务，避免在故障时频繁手动重试耗尽匿名额度。

~~~sh
sudo systemctl status goldbach-frontend-assets.timer
sudo systemctl show goldbach-frontend-assets.timer -p LastTriggerUSec
sudo journalctl -u goldbach-frontend-assets.service -n 30 --no-pager
~~~

匿名 GitHub 响应可能滞后。发布器按分钟更新查询参数 `poll_minute`，避免跨轮复用旧响应。写入前的分支复核使用独立查询，轮询频率和请求数量不变。

日志中的 `Poll` 记录扫描结果和最近的发布运行号，`Run` 显示各任务状态。缺少成功的计划、清单或预发健康检查时，等待下一次自动轮询。用 `LastTriggerUSec` 和 service 启动时间核对触发方式，再按运行号查找 `Production PUT`、`CDN OK` 和 `Verified run`。同一运行及尝试次数重复出现时会复用已验证的回执。

回执位于独立状态目录的 `verified.json`，仅在生产机完整回读成功后原子更新。如果资源未齐，先核对预发版本、CI 状态和发布器日志，再重跑失败检查。需要暂停时停止独立 timer 及其 service，保留已发布的哈希目录。暂停不会切换 Web 槽位。

## 本地只读核验

~~~sh
python3 -m unittest discover -s deploy/production
# 从 Actions 下载 production-<PR 号>-<资源 SHA-256> 中的 production.json 后
python3 deploy/production/assets.py verify production.json --output readback.json
~~~
