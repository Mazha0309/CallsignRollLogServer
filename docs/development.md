# Callsign Roll Log Server 开发指南

这份文档说明请求从哪进来、能力怎么宣告、数据库迁移和测试怎么跑。部署、环境变量和反向代理在 [README](../README.md)。给人看的页面说明在 [使用手册](user-guide.md)。某个接口的字段、错误码和分页以同目录的 `*-api-v1.md` 为准。

`docs/superpowers/` 是历史设计稿和施工记录。它和现行代码冲突时，以代码、测试和 `*-api-v1.md` 为准，不要按旧计划把已经落地的行为改回去。

## 进程里有什么

`src/index.ts` 启动时做这些事：校验配置、打开 SQLite、执行排队的数据库恢复、套用后台保存的运行参数、再挂 HTTP 和 WebSocket。没有空闲超时去结束协作或清草稿。

`src/app.ts` 挂路由。业务写在对应目录，路由文件只做解析和调用。

| 路径 | 职责 |
| --- | --- |
| `src/api/` | HTTP 路由。账户、会话、管理、公开页都从这里进。 |
| `src/auth/` | 令牌、登录会话。 |
| `src/collaboration/` | 成员、邀请、事件、公开 Live Share、草稿。 |
| `src/account-share/` | 账号会话共享。只读词库和呼号复用在 `dictionary.ts`。 |
| `src/social/` | 好友、会话邀请与申请、账号级 WebSocket。 |
| `src/personal-snapshot/`、`src/personal-dictionary-snapshot/` | 个人云。和协作会话不是一张表。 |
| `src/public-archives/` | 静态公开归档。 |
| `src/admin/` | 治理、备份、恢复。 |
| `src/db/migrations.ts` | 全部迁移。启动时按版本和 checksum 执行，不另读一份 SQL 文件。 |
| `src/ws/` | 协作和公开 WebSocket。业务写入仍走 REST。 |
| `web/` | 成员门户和管理后台（React）。 |
| `live/` | 公开 Live Share 页面，独立的小包。 |
| `test/` | `node:test`，一个文件一个主题。 |
| `web-client/` | 可选的 Flutter Web 客户端产物。安装脚本放进来，不进业务仓库的源码树。目录被 gitignore。 |

标识符故意没有随显示名改掉：JWT 的 issuer/audience、数据库文件名、容器名、`OPENLOGTOOL_*`、`X-OpenLogTool-*`、`openlogtool-logo.png`。改文案时不要改这些。

## 加一个 API 时的顺序

1. 在对应领域模块里写行为和测试，不要先在路由里堆 SQL。
2. 路由使用严格 JSON 对象。未知字段返回 `422`。客户端必须能根据能力位决定发不发新字段，否则旧服务器会拒绝整份请求。
3. 若旧数据和新数据要并存，加迁移，并把 `server-info.features` 里的能力位设成客户端能探测的名字。`src/api/server-info.ts` 的数组就是这份清单。
4. 写 `docs/<主题>-api-v1.md`，并在 README 的文档列表里挂上。使用手册只写人能做的事，不复制字段表。
5. 没有授权、授权关闭和授权不存在，对外应返回同一种 `404 NOT_FOUND`，除非该接口本来就要告诉调用者差异。共享词库就是按这个做的。

个人云、协作会话、账号共享、好友、Live Share、公开归档不要互相查询对方的表来「顺便」完成功能。

## 迁移

名单以 `src/db/migrations.ts` 为准。README 里的长说明停在较早的版本，下面是它没展开的几段：

| 版本 | 名称 | 在做什么 |
| --- | --- | --- |
| 29 | `account_session_sharing` | 账号之间的会话授权 |
| 30 | `friends_and_session_requests` | 好友、邀请和申请 |
| 31 | `friend_session_direct_join` | 好友直接加入会话 |
| 32 | `batch_session_share_permissions` | 批量选择会话，以及分开的查看/编辑/删除权限 |
| 33 | `personal_session_promotions` | 把个人会话安全地提升成协作会话 |
| 34 | `account_share_dictionary` | 授权上的 `share_dictionary`，默认 0 |

新迁移追加在数组末尾，版本号加一，checksum 覆盖版本、名字和一段稳定的意图说明。不要改已经发布的迁移正文；已有库对不上 checksum 会拒绝启动。迁移不回填猜出来的历史业务数据。

`share_dictionary` 省略时按关闭处理。更新授权时如果请求没带这个字段，保留原来的值。不要把默认改成 1，否则旧客户端的一次保存会把词库打开。

## 测试

```bash
npm run typecheck
npm test
node --test test/account-share-dictionary.test.ts
```

`npm test` 使用 `tsx --test`，并发是 1。单文件可以用上面的 `node --test` 形式，但要和仓库一样走 tsx 时，优先：

```bash
npx tsx --test test/account-share-dictionary.test.ts
```

`npm run verify` 还会构建门户、Live Share，并跑编译产物冒烟和恢复演练，时间很长。它不碰仓库里的 `data/` 生产库；本地如果有 `server.log`，那是运行日志，不要提交。

门户和 Live Share 各自有 lint 与测试：

```bash
npm --prefix web test
npm --prefix live run lint
```

## 前端改动放哪

- 成员能点的新页面：`web/`，路由在 `web/src/App.tsx`。管理页面用 `AdminRoute`。
- 公开实时大屏：`live/`。不要把成员令牌或门户状态带进这个包。
- 记录客户端：在客户端仓库构建，再用 `node scripts/install-web-client.mjs` 装到 `web-client/`。服务器仓库不保存那份 Flutter 源码。

账号共享的「共享词库」开关目前只在客户端。给门户加同一个开关时，要发送布尔值 `shareDictionary`，并且只在 `accountShareDictionary` 存在时发送。

## 运行约束

实时连接、字段租约、限流和指标都在单个 Node 进程的内存里。不要为了「能跑」而开 cluster 或多副本，除非先有共享的租约、限流和 pub/sub。

生产配置在启动时拒绝默认 JWT 密钥。空库还必须有管理员初始化令牌。邀请密钥和公开链接密钥和 JWT 密钥互相独立，短于要求的长度时，对应能力不会正常宣告。
