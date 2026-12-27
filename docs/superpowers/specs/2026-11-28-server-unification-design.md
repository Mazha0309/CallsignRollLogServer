# 服务端统一化设计：配置清单与后台交互

> 状态：已实现
> 日期：2026-11-28
> 仓库：`OpenLogToolServer`
> 范围：配置漂移防护（A）、敏感操作重新验证弹窗统一（B1）、审计与保留期预览可读化（B2/B3）

## 1. 背景

新增一个配置项目前要同时改 10 处：`config.ts`、`config-overrides.ts`、后台白名单/校验/快照/即时生效、迁移 CHECK、`server-info`、`.env.example`、`docker-compose.yml`、`README.md`、后台表单与文案。已经出现实际漂移：

- `OFFICIAL_SITE_URL` 不在 `docker-compose.yml`，也不在 README 环境变量表；
- `WEB_CLIENT_URL` 不在 README 环境变量表；
- `CONTAINER_MODE` 在 compose 与 README，但不在 `.env.example`。

同时，敏感操作的重新验证弹窗在 5 个页面各写一份：只有设置页复用 5 分钟 elevation，错误反馈与确认按钮文案也不一致。

## 2. Part A：配置清单

新增 `src/config/registry.ts`，只做**元数据**，不改现有解析行为：

```ts
export interface ConfigField {
  key: keyof AppConfig;
  env: string[];          // loadConfig 读取的环境变量，按优先级
  docEnv?: string;        // 写进 .env.example / README / compose 的名字
  group: 'network' | 'security' | 'session' | 'client' | 'limits' | 'llm' | 'runtime';
  kind: 'string' | 'integer' | 'boolean' | 'url' | 'string-list' | 'enum' | 'secret';
  editable: boolean;         // 可经 /admin/operational-settings 修改
  restartRequired: boolean;  // 保存后需重启
  exposed: boolean;          // 出现在 /api/v1/server-info
  secret: boolean;
  surfaces?: { example?: boolean; readme?: boolean; compose?: boolean };
}
```

`surfaces` 缺省为三项都 true；`CONTAINER_MODE` 的 `example` 为 false，`NODE_ENV` 的 `compose` 为 false（Dockerfile 固定为 production）。

新增 `test/config-registry.test.ts`，锁死漂移：

1. 清单的键集合与 `Object.keys(loadConfig({}))` 完全一致；
2. 键与环境变量名不重复；
3. `.env.example`、`docker-compose.yml`、README 环境变量表覆盖清单声明要出现的名字；
4. 后台 `EDITABLE_CONFIG_KEYS` 与清单的 `editable` 集合一致；
5. 后台 `RESTART_CONFIG_KEYS` 与清单的 `restartRequired` 集合一致；
6. 迁移后的 `server_config_overrides` 接受每一个可编辑键（临时库逐插验证）。

顺手修复漂移：compose 补 `OFFICIAL_SITE_URL`，README 补 `WEB_CLIENT_URL`、`OFFICIAL_SITE_URL`、`NODE_ENV`。

**明确不做**：不在这一步把解析、校验、后台表单改成从清单生成。清单先作为唯一事实来源，由测试强制同步；真正的单点派生留到后续。

## 3. Part B1：统一重新验证弹窗

新增 `web/src/components/AdminReauthModal.tsx`：

- 有效 elevation（>0）时只显示审计原因，并显示剩余分钟与「重新验证」；
- 无有效 elevation 时显示密码框；
- 统一本地化错误；失败时弹窗保持打开；
- 支持 `danger`、动作专属 `okText`、可选的二次确认词（备份恢复的 `RESTORE`）；
- 由弹窗内部调用 `adminApi.elevate`，页面不再各自处理。

替换位置：

| 页面 | 现状 | 统一后 |
| --- | --- | --- |
| `UsersPage`（详情与列表两个弹窗） | 密码+原因，确认按钮「保存」 | 删除/禁用/撤销/重置密码各有确认文案 |
| `AdminSessionDetailPage`（危险操作） | 同上 | 同上 |
| `OperationsPage`（清理历史） | 同上 | 确认文案「清理」 |
| `BackupsPage`（备份/恢复） | 独立实现，恢复需输入 `RESTORE` | 共用弹窗，保留确认词 |
| `AdminSettingsPage` | 本次新增的实现 | 换成共用弹窗 |

新增共享错误文案函数 `web/src/pages/admin/adminErrorMessage.ts`，替换各页面的 `error.message (code)` 直出。

## 4. Part B2/B3：审计与保留期预览

**审计页**：

- 动作码转中文（覆盖 `user.*`、`session.*`、`server.*`、`database.*`、`public_share.*`、`account_share.*`、`invite.*`、`membership.*`、`ownership.*`），未知码保留原文；
- 增加动作下拉、操作者、目标三个筛选，对应现有 `action` / `actorUserId` / `targetId` 查询参数；
- 展开行改为 `Descriptions`（原因、请求 ID、变更 ID），`before/after` 收进「原始变更」折叠区。

**运行页**：保留期预览从 `<pre>{JSON}</pre>` 改为结构化统计（将清理的会话/事件数量、截止序号等），原始 JSON 折叠。

## 5. 测试与验收

- 服务端：`test/config-registry.test.ts` 全过；`npm test` 全过。
- 前端：新增 `AdminReauthModal.test.tsx`、`AdminAuditPage.test.tsx`；更新 `AdminSettingsPage.test.tsx`；`npm run verify:web` 全过。
- 手工：输错密码有提示；5 分钟内连续操作只填原因；删除/禁用按钮文案正确；审计筛选生效；保留期预览不再是裸 JSON。

## 6. 明确不做

- 数据迁移工具包与 runbook（等确定搬迁时再做）
- 配置解析/校验/后台表单的完全派生
- 侧栏结构、配色、品牌
- 用户页与审计页之外的详情页重构
