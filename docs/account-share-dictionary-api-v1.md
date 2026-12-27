# Account Share Dictionary API v1

账号会话共享上的只读词库联想和呼号一键复用。设计见 [共享词库与一键复用设计](superpowers/specs/2026-10-16-account-share-dictionary-design.md)。

> 已从 WebUI 与客户端入口移除：`GET /api/v1/server-info` 不再返回 `accountShareDictionary`。以下接口仅为兼容保留。

能力位（已移除，仅历史记录）：`GET /api/v1/server-info` 的 `features` 曾含 `accountShareDictionary`。没有该能力位的服务器不接受这个字段；客户端必须省略它，不能靠试探 `422`。

两个读取接口都要求普通 Access Token，不能使用公开 Live Share token。响应 `Cache-Control: no-store`。未知 JSON 字段仍返回 `422 VALIDATION_FAILED`。

## 授权字段

`POST /api/v1/account/session-shares` 和 `PATCH /api/v1/account/session-shares/:id` 增加：

```json
{ "shareDictionary": true }
```

字段可选。省略时按 `false` 保存，不用客户端版本猜测默认值。传入时必须是布尔值。

Grant DTO 增加 `shareDictionary`。`GET /api/v1/account/session-shares` 的收件箱、发件箱和已接受列表都返回它。

存储是 `account_share_grants.share_dictionary`，`INTEGER NOT NULL DEFAULT 0`，只允许 `0` 和 `1`。迁移前已经存在的授权保持关闭。

## 读取词库

`GET /api/v1/account/session-shares/:id/dictionary`

只有该授权的接收人可以调用。授权必须是 `accepted`，且 `shareDictionary` 为 `true`。否则返回 `404 NOT_FOUND`。以下情况使用同一个 `404`，响应正文不区分原因：

- 授权不存在
- 调用人不是接收人，包括授权人本人
- 状态不是 `accepted`
- `shareDictionary` 为 `false`

成功时：

```json
{
  "grantId": "grant-id",
  "grantorUsername": "alice",
  "exists": true,
  "revision": 3,
  "items": [
    {
      "dictType": "callsign",
      "raw": "BG5AAA",
      "pinyin": null,
      "abbreviation": null
    }
  ]
}
```

`items` 只包含授权人个人词库快照中 `origin = user` 且 `state = active` 的条目。不返回内置词条，也不返回删除内置词条的覆盖记录。`dictType` 仍是 `device`、`antenna`、`callsign`、`qth`。`pinyin` 和 `abbreviation` 没有内容时为 `null`。

授权人还没有词库快照时，`exists` 为 `false`，`revision` 为 `0`，`items` 为 `[]`。`revision` 是个人词库快照的修订号，这条接口不会改变它。

## 一键复用

`GET /api/v1/account/session-shares/:id/callsign-history?callsign=BG5AAA`

鉴权、状态和开关规则与读取词库相同，失败同样是 `404 NOT_FOUND`。

`callsign` 去掉首尾空白并转成大写后，长度必须是 2 到 32。缺失、空串或超长返回 `422 VALIDATION_FAILED`。比较是规范化之后的整呼号相等。

结果最多 10 条，按记录时间从新到旧：

```json
{
  "grantId": "grant-id",
  "grantorUsername": "alice",
  "callsign": "BG5AAA",
  "items": [
    {
      "candidateId": "candidate-1",
      "callsign": "BG5AAA",
      "device": "IC-705",
      "antenna": "GP",
      "qth": "Shanghai",
      "power": "10W",
      "height": "15m"
    }
  ]
}
```

五个台站字段总会出现，没有内容时是空字符串。不返回时间、频率、信号报告、备注、操作者或其他日志字段。`candidateId` 只在这一次响应内区分行，客户端不得把它当作可回写的日志主键。

查询范围等于这条授权当前的共享会话目录。个人会话取个人云快照里未删除的记录；协作会话取服务器日志里未删除的记录。同一个记录只返回一次。个人会话已经升级成协作会话时，采用协作会话中的那份。尚未同步到个人云的本地记录不包含在内。没有匹配时 `items` 为 `[]`。

## 错误码

| Code | HTTP | 含义 |
|---|---|---|
| `NOT_FOUND` | 404 | 不能读取。不区分授权不存在、尚未接受、开关关闭或调用人不是接收人 |
| `VALIDATION_FAILED` | 422 | `shareDictionary` 不是布尔值，或 `callsign` 不合规则 |

读取接口不要求 `Idempotency-Key`。词条和复用结果不写入审计内容。
