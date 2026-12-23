# 生产前台静态资源

符合条件的 dev → main PR 只准备和验证 CDN 对象。合入 main 后独立发布 www.goldbach.tech 公开页面，其他 Host、镜像、管理台和 API 仍由原服务处理。入口发布不切 Web 槽位，不重启 Web，不改 DNS。打开符合条件的 PR 就可能在生产 CDN 创建公开资源。需要提前讨论的版本请先使用草稿 PR。

## 发布条件

1. [前端 CI](../../.github/workflows/frontend.yml) 测试相对路径构建。维护者从本仓库 dev 向 main 发起非草稿 PR 时，`production/plan` 读取同一次测试的产物，核对公网预发的提交和静态资源摘要。推送到 main 也会运行计划与回读。其他 PR 只做常规检查。
2. CI 生成 `production-<PR 号或 0>-<资源 SHA-256>`。清单中的 `source_bundle` 是预发的文件名和内容摘要，`bundle` 是结合源摘要、实际使用的 MIME 类型及缓存策略计算的生产摘要。这样响应头变更也会获得新地址。不要用生产摘要拼接预发 URL。旧目录继续保留。GitHub 无需生产 OSS 凭据或服务器访问权。
3. 独立定时器每三分钟读取 Frontend 工作流最近 30 次运行，在本地筛选官方仓库、指定分支和进行中的任务。发布条件是同一提交的构建和计划成功，且同次运行的唯一有效清单已可见。回读任务仍在排队或尚未列出时，发布器也可以接收计划。已结束的任务不会触发写入。新包须匹配预发清单、实际生效的版本及通过的预发 CI。发布器从预发 CDN 逐项验证 SHA-256 和类型，在写入前复核分支、运行状态、提交和尝试次数。服务器只运行由运维安装的代码，构建产物均作为数据处理。
4. 验证后写入北京桶 `goldbach-web/assets/site/prod/<资源 SHA-256>/`。使用 Content-MD5、禁止覆盖请求头和一年不可变缓存，遇到拒绝授权时终止。只有 409 FileAlreadyExists 可以进入复用检查。已验收的同一包只做回读。未授予删除、刷新或改入口的任务。禁止覆盖头受[桶版本控制状态](https://help.aliyun.com/zh/oss/developer-reference/putobject)影响。
5. 生产机和 `production/cdn-readback` 分别以 `https://www.goldbach.tech` 为 Origin 完整回读。检查 200、禁止跳转、SHA-256、MIME、CORS 和缓存头。CI 会等待独立发布器最多约 14 分钟，成功后保留 `production-readback` 报告 30 天。

## main 入口

1. 仅 main 推送在 CDN 回读成功后执行 `production/entry`，从本次已测试的构建生成 `entry.json`，只包含入口、公开资源清单和偏好脚本。独立的 `production-dist` 分支用于传递这个小文件。Actions 归档名固定了提交和文件摘要。不要将这个分支合并到源码分支。
2. 原资源定时器看到 `production/live` 后校验运行、分支、清单和摘要，再次读取 CDN 和 Web 公开目录，生成中英文页面和同源偏好脚本。仅当 main 及运行批次仍匹配才原子更新 `current`。主机公网检查失败时恢复原指针。CI 独立确认版本、六类页面、所有公开研究台的中英文入口全文、脚本、旧版和健康状态。合并完成后以 `production/live` 通过为准。
3. 一次性在 Nginx 的 http 上下文加载 [nginx-map.conf](nginx-map.conf)，在主站 HTTPS server 的 research-changes 正则之前加载 [nginx-entry.inc](nginx-entry.inc)，配置测试通过后再平滑加载。以后的前端发版无需重载 Nginx。只拦截主站明确列出的 GET/HEAD 文档，先由原 Web 判断页面状态并保留续期响应。缺少文件、未识别的 Web 响应、维护、交接和错误路径均回原服务。后续灰度可扩展这一处选择策略，目前只用 main 和旧版两个选择。

在生产机快速退回旧版，执行 `sudo touch /var/lib/goldbach-frontend-live/hold`，再检查首页、镜像和健康状态。该标记同时阻止新入口晋级。单次查看旧版可访问 `/?entry=legacy`。排障后核对 current 及 previous 的目标和已验收的 main 版本，再用 `sudo rm /var/lib/goldbach-frontend-live/hold` 恢复 current。若 CI 已超时，重新运行 main 失败检查。保留原 Web 和历史哈希对象。不要用数据库或 Web 切槽回退前端。

## 独立部署

将审核后的 `assets.py`、`publisher.py`、`promote.py`、`entry.py`、`compose.yaml` 安装到 `/usr/local/lib/goldbach-frontend-assets/production/`，将同一次审核的 [cdn.py](../staging/cdn.py) 安装到相邻的 `staging/`。代码由 root 持有，运行用户只读。创建容器 UID/GID 持有的私有状态目录 `/var/lib/goldbach-frontend-assets` 和公开文件目录 `/var/lib/goldbach-frontend-live`（0755）。安装同目录的 service 和 timer 到 systemd，先执行容器的 `--check` 检查，再启用 timer。脚本升级和主机安装需要单独审核。

Compose 使用现有生产运行镜像和主机环境文件，仅给发布容器传递列明的 OSS 变量，支持环境变量形式的发布身份和可选会话令牌。建议给独立发布身份限定 `oss:PutObject` 到 `acs:oss:*:*:goldbach-web/assets/site/prod/*`。脚本中的路径限制无法收窄既有云端授权。容器不挂载 Web 服务目录、数据库、路由套接字或 Docker 套接字。宿主机从公共 GitHub API 获取任务，避免在故障时频繁手动重试耗尽匿名额度。

~~~sh
sudo systemctl status goldbach-frontend-assets.timer
sudo systemctl show goldbach-frontend-assets.timer -p LastTriggerUSec
sudo journalctl -u goldbach-frontend-assets.service -n 30 --no-pager
~~~

匿名 GitHub 响应可能滞后。发布器按分钟更新查询参数 `poll_minute`，避免跨轮复用旧响应。写入前的分支复核使用独立查询，轮询频率和请求数量不变。

日志中的 `Poll` 记录扫描结果和最近的发布运行号，`Run` 显示各任务状态。缺少成功的计划、清单或预发健康检查时，等待下一次自动轮询。用 `LastTriggerUSec` 和 service 启动时间核对触发方式，再按运行号查找 `Production PUT`、`CDN OK` 和 `Verified run`。同一运行及尝试次数重复出现时会复用已验证的回执。

资源回执位于独立状态目录的 `verified.json`，仅在生产机完整回读成功后原子更新。入口版本另看 `current` 和公网 HTML 的 `frontend-revision`。如果资源未齐，先核对预发版本、CI 状态和发布器日志，再重跑失败检查。暂停定时器不会改变当前入口。

## 本地只读核验

~~~sh
python3 -m unittest discover -s deploy/production
# 从 Actions 下载 production-<PR 号>-<资源 SHA-256> 中的 production.json 后
python3 deploy/production/assets.py verify production.json --output readback.json
~~~

## 公开研究台目录同步

安装更新后的发布器后，下一次通过校验的 main 发布会保存该版本的入口清单。没有活跃发布任务时，定时器读取中英文公开目录。只有生成的 HTML 发生变化、两种语言的研究台集合一致且 Web 健康时，才会用当前版本的模板和资源重新生成入口。旧发布器留下的普通目录没有清单，定时器会跳过它。存在 `hold` 或代码版本已切换时，发布器会停止同步。

`current` 和 `previous` 仍指向 `releases/<sha>-<run>-<attempt>`。只有新的 main 版本通过公网校验后，才会将 `previous` 更新为上个代码版本。每个新版本在 `releases/` 下用相对符号链接指向带页面摘要的同级目录。目录同步只原子替换这一层链接，保留两个代码版本指针。

切换后逐一回读新增和变更的中英文页面，核对 HTML 全文，并确认已移除的入口返回 404 或 410。校验超时后立即恢复该版本上次的页面，并在 `releases/.failed-<sha>-<run>-<attempt>-<摘要>` 留下时间标记。同一版本的相同内容等待 30 分钟后再试。目录内容或代码版本改变时可立即尝试。校验成功会清除对应的失败标记。

目录同步沿用现有的 `/api/frontend/problems` 和 `/health`，不会上传 CDN 对象，无需修改 Web 或 Nginx。宿主机上的发布器需要单独更新。管理台和镜像维持原有发布路径。

### 降级发布器

1. 暂停 `goldbach-frontend-assets.timer`，等待本轮 service 退出。
2. 在 `/var/lib/goldbach-frontend-live` 下用 `readlink current` 和 `readlink previous` 核对代码版本路径。首次发布可以没有 `previous`。确认每条现有链接都能访问中英文入口，保留整条链接及其目标目录。
3. 按独立部署步骤恢复同一版本的旧发布器文件，运行容器的 `--check` 后重新启用 timer。旧发布器仍可发布和回滚 main，公开目录将随下一次 main 发布更新。
