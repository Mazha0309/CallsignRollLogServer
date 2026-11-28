# 服务端后台 UX 优化设计

> 状态：待评审
> 日期：2026-11-28
> 仓库：`OpenLogToolServer`
> 范围：`web/` 管理控制台的设置页与通用错误反馈；含一处只读的治理接口补充

## 1. 这是干什么的

管理控制台是协会部署后管理员每天要用的界面。现在它能用，但有几处会让人以为「系统坏了」，以及改一次配置的成本过高。这次只解决两类问题：

1. **A：看起来像故障的地方**——保存失败没有任何提示、英文错误直出、半中半英、无法删除已保存的 LLM 密钥、危险操作每次都要重输密码。
2. **B：改配置的成本**——13 个字段挤在一个表单里、一次保存全部、看不出某个值来自 `.env` 还是后台覆盖、不知道哪些字段需要重启、切页会静默丢失未保存内容。

不改配色、不改侧栏结构、不重做审计页与用户页。

## 2. 现状问题与证据

| 问题 | 位置 |
| --- | --- |
| 保存逻辑只有 `try/finally`，没有 `catch`；密码错误、URL 校验失败、后端拒绝都不会显示任何信息 | `web/src/pages/admin/AdminSettingsPage.tsx:54-88` |
| 13 个字段 + LLM 密钥共用一个表单、一个保存按钮；每次保存都弹窗要求密码 + 原因 | `:102-160`、`:166` |
| 后端已签发 5 分钟 elevation（服务端强制 TTL），前端每次仍无条件重新验证 | `src/admin/elevation.ts:7`、`web/src/api.ts:790` |
| 6 个 label 与「Read-only environment」是硬编码英文；重启提示直接列原始键名；URL 校验错误是英文原文 | `AdminSettingsPage.tsx:107-111,164`、`src/client-link.ts:5-13` |
| 运行环境用 `<pre>` 原样倒 JSON | `AdminSettingsPage.tsx:164` |
| 无法删除已保存的 LLM 密钥：`removeLlmCredential` 有 API，界面从未调用 | `web/src/api.ts:801` |
| 没有未保存离开提示；保存后表单不回填，服务端规范化过的 URL 与界面不一致 | 全局、`:39-53` |

## 3. 定下来的规则

1. **按组保存。** 一次保存只提交当前标签页的字段，不会因为改一个官网地址顺带提交端口。
2. **来源必须可见。** 每个字段显示 `后台覆盖` / `环境变量` / `默认` 三者之一。来源由服务端计算，客户端不猜。
3. **需重启必须提前知道。** 端口、可信代理层数、JSON 体积上限、限流四项在字段旁标「需重启」，不是保存后才提示。
4. **保存失败一定可见。** 任何失败都显示本地化错误，弹窗保持打开，已填内容不丢。
5. **5 分钟内免重输密码。** 仍在服务端签发的 elevation 有效期内时，弹窗只要求填审计原因，并显示剩余时间与「重新验证」入口。原因仍然强制，审计不受影响。
6. **未保存内容不能静默丢失。** 菜单跳转、关闭或刷新浏览器标签时都要确认；同一个页面内切换标签页不拦截、不丢值。
7. **表单以服务端返回值为准回填。** 保存成功后用响应里的生效值重置该组表单，并清除该组的「未保存」标记。
8. **只读区改为可读的状态描述。** 运行环境、容器模式、数据库路径、各密钥是否已配置用 `Descriptions` 展示，不再倒 JSON。
9. **旧接口保持兼容。** `sources` 是新增字段；旧客户端忽略它，现有 PATCH / 审计 / 契约不变。

## 4. 设置页结构

`AdminSettingsPage` 改为 5 个标签页（`Tabs`，`destroyOnHidden={false}`，仓库已有此用法）：

| Tab | 字段 | 提交接口 |
| --- | --- | --- |
| 对外连接 | `webClientUrl`、`officialSiteUrl`、`corsOrigins` | `PATCH /admin/operational-settings` |
| 安全与登录 | 公开注册开关（独立表单）；`accessTokenTtlSeconds`、`refreshTokenTtlSeconds` | `PATCH /admin/settings`；`PATCH /admin/operational-settings` |
| 性能与限制 | `port`、`trustProxy`、`jsonBodyLimit`、`rateLimitEnabled` | `PATCH /admin/operational-settings` |
| 服务端 LLM | `llmProvider`、`llmBaseUrl`、`llmModel`、`llmTimeoutSeconds`、`llmApiKey`、删除密钥 | `PATCH /admin/operational-settings`；`PUT/DELETE /admin/llm-credential` |
| 运行环境（只读） | `environment`、`containerMode`、`databasePath`、`secrets` 各项 | 只读 |

- 容器模式下端口字段保持禁用（现有行为）。
- 「公开注册」仍在「安全与登录」内，但使用自己的表单和保存按钮，因为它走另一个接口。
- 每个可写标签页底部各有一个保存按钮；按钮文案带组名不需要，保持「保存」。

## 5. 配置来源标记

`GET /api/v1/admin/operational-settings` 增加：

```json
{
  "sources": {
    "officialSiteUrl": "override",
    "port": "default",
    "llmModel": "environment"
  }
}
```

键集合与可编辑配置项集合一致。判定顺序：

1. 该键出现在当前生效的 `overrides` 里 → `override`。
2. 否则启动时的基础配置与该键的默认配置不同 → `environment`。
3. 否则 → `default`。

默认配置用 `loadConfig({})` 计算，不新增存储。容器模式下 `port` 的覆盖会被忽略，因此按基础配置判定。

客户端在字段 label 旁渲染小标签，悬停提示：「后台覆盖优先于 .env；需重启的项保存后要重启服务才生效」。

## 6. 保存与重新验证

- 客户端在 `web/src/api.ts` 暴露 `adminElevationRemainingSeconds()`，读取内存中的 elevation。
- 收到 `ADMIN_ELEVATION_REQUIRED` 或 `ADMIN_ELEVATION_INVALID` 时清除缓存的 elevation；其他 `403`（例如角色不足）不清除，避免误判成验证过期。
- 保存弹窗：
  - 剩余时间 > 0：隐藏密码框，显示「已验证，剩余 N 分钟」和「重新验证」链接；链接展开密码框。
  - 剩余时间 = 0：密码必填。
  - 两种情况下「操作原因」都必填（3–500 字）。
- 提交时若 token 已过期，服务端返回 `401/403`，界面提示「验证已过期，请重新验证」并展开密码框，输入内容保留。
- 删除 LLM 密钥走同一套弹窗，按钮仅在 `configured` 为真时显示。

## 7. 错误与本地化

- 新增统一的错误文案函数：已知 `ApiError.code` 用本地化文案（至少覆盖 `VALIDATION_FAILED`、`ADMIN_ELEVATION_REQUIRED`、`ADMIN_ELEVATION_INVALID`、`NETWORK_ERROR`、`FORBIDDEN`）；未知错误显示 `message` + 错误码。
- 两个 URL 字段在前端先校验：必须是绝对 `http(s)` 地址、不能带账号密码/查询参数/片段；错误文案中文/英文随界面语言。
- 补齐设置页全部硬编码文案与「需重启」键名的本地化（`port` → 端口，等）。
- 是否把审计动作码翻译成中文不在本次范围，留给后续。

## 8. 未保存保护

- 每个表单通过 `onValuesChange` 标脏；标签页切换不拦截。
- 路由离开时用 `useBlocker`（react-router 7）弹出确认：继续离开 / 留在本页。
- 浏览器关闭或刷新时注册 `beforeunload`。
- 保存成功后清除当前组的脏标记；删除密钥、刷新数据不算脏。

## 9. 测试

服务端：

- `test/admin-governance-v1.test.ts`：初始 `sources.officialSiteUrl === 'default'`；PATCH 后为 `'override'`；清除后回到 `'default'`；环境变量来源至少覆盖一个键（用测试配置构造）。

前端（新增 `web/src/pages/admin/AdminSettingsPage.test.tsx`，复用 `BackupsPage.test.tsx` 的 mock 方式）：

1. 保存被拒（422）时显示错误文案，弹窗仍打开，输入保留。
2. elevation 有效时只填原因即可提交；无 elevation 时要求密码。
3. 删除密钥调用 `removeLlmCredential`，成功后状态刷新。
4. `sources` 为 `override/environment/default` 时渲染对应标签。
5. 在某个标签页保存只提交该组字段，不包含其他组的键。
6. 标脏后尝试离开（用 `createMemoryRouter` + `RouterProvider` 渲染）会出现确认对话框。

## 10. 验收

- 输错密码、提交非法 URL、后端拒绝时都能看到错误，且不用重新填表。
- 5 分钟内连续保存两次，第二次不再要求密码，但两次都有审计原因。
- 已保存的 LLM 密钥可以在界面上删除。
- 设置页可见文案全部跟随界面语言；重启相关字段在保存前就有标记。
- 每个字段能看到来源；改后台值后来源变为「后台覆盖」。
- 修改未保存时离开页面会被询问；保存后不再询问。
- `npm run typecheck`、`npm test`、`npm run verify:web` 全绿。

## 11. 明确不做

- 配色、品牌、字号、间距改版
- 侧栏分组与导航结构
- 审计页筛选、动作码翻译、详情结构化
- 用户页角色变更与危险按钮文案
- 多管理员权限细分
- 服务端错误消息整体本地化（只做前端预校验与已知错误码）
- 把 `.env` 的值搬进数据库或做双向同步
