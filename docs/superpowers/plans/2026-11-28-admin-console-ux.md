# 服务端后台 UX 优化实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让管理控制台的设置页在保存失败时可见、可分组保存、能看清配置来源与重启要求，并在 5 分钟验证有效期内只要求填写审计原因。

**Architecture:** 服务端在运营设置响应里新增只读的 `sources`（`override` / `environment` / `default`）；前端把设置页拆成 5 个标签页、每组独立表单与保存；新增一个提供「未保存离开确认」的 Context；复用已有的 5 分钟 elevation 令牌。

**Tech Stack:** TypeScript、Express、better-sqlite3、React 19、Ant Design 6、react-router 7、Vitest + Testing Library。

---

## 文件结构

| 文件 | 职责 |
| --- | --- |
| `src/admin/config-sources.ts`（新建） | 纯函数：根据基础配置 / 默认配置 / 覆盖值计算每个键的来源 |
| `test/config-sources.test.ts`（新建） | 来源计算的单元测试 |
| `src/api/admin-governance-v1.ts` | GET 运营设置响应增加 `sources` |
| `web/src/api.ts` | 暴露 `adminElevationRemainingSeconds()`；在验证失效错误码上清理缓存；类型加 `sources` |
| `web/src/i18n.ts` | 新增设置页、来源、重启、未保存、错误码文案（中英各一份） |
| `web/src/components/UnsavedChangesProvider.tsx`（新建） | 守卫注册、`beforeunload`、离开确认弹窗 |
| `web/src/App.tsx` | 挂载 Provider |
| `web/src/components/AppShell.tsx` | 菜单跳转前调用 `requestLeave()` |
| `web/src/pages/admin/AdminSettingsPage.tsx` | 重写为 5 个标签页、分组保存、来源/重启标记、删除密钥、错误提示 |
| `web/src/pages/admin/AdminSettingsPage.test.tsx`（新建） | 设置页的交互测试 |
| `web/src/components/UnsavedChangesProvider.test.tsx`（新建） | 守卫与确认弹窗测试 |

---

### Task 1: 服务端配置来源

**Files:**
- Create: `src/admin/config-sources.ts`
- Create: `test/config-sources.test.ts`
- Modify: `src/api/admin-governance-v1.ts:2007-2036`
- Test: `test/admin-governance-v1.test.ts:1368-1412`

- [x] **Step 1: 写失败的单元测试**

`test/config-sources.test.ts`：

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { configSourceMap } from '../src/admin/config-sources';

test('sources distinguish overrides, environment and defaults', () => {
  const base = {
    port: 3000,
    webClientUrl: '',
    llmModel: 'env-model',
    officialSiteUrl: '',
  };
  const defaults = {
    port: 3000,
    webClientUrl: '',
    llmModel: '',
    officialSiteUrl: '',
  };
  const overrides = { webClientUrl: 'https://client.example/' };

  assert.deepEqual(configSourceMap(base, defaults, overrides), {
    port: 'default',
    webClientUrl: 'override',
    llmModel: 'environment',
    officialSiteUrl: 'default',
  });
});

test('array values compare structurally', () => {
  const base = { corsOrigins: ['https://radio.example'] };
  const defaults = { corsOrigins: [] };
  assert.equal(configSourceMap(base, defaults, {}).corsOrigins, 'environment');
  assert.equal(configSourceMap(defaults, defaults, {}).corsOrigins, 'default');
});
```

- [x] **Step 2: 运行测试确认失败**

Run: `npx tsx --test test/config-sources.test.ts`
Expected: FAIL，`Cannot find module '../src/admin/config-sources'`

- [x] **Step 3: 实现纯函数**

`src/admin/config-sources.ts`：

```ts
export type ConfigSource = 'override' | 'environment' | 'default';

/**
 * Reports where each effective value came from. Overrides win; otherwise a
 * value that differs from the built-in default came from the environment.
 * Arrays are compared structurally so `corsOrigins` is not always "environment".
 */
export function configSourceMap(
  base: Record<string, unknown>,
  defaults: Record<string, unknown>,
  overrides: Record<string, unknown>,
): Record<string, ConfigSource> {
  const sources: Record<string, ConfigSource> = {};
  for (const key of Object.keys(defaults)) {
    if (Object.prototype.hasOwnProperty.call(overrides, key)) {
      sources[key] = 'override';
    } else if (JSON.stringify(base[key]) !== JSON.stringify(defaults[key])) {
      sources[key] = 'environment';
    } else {
      sources[key] = 'default';
    }
  }
  return sources;
}
```

- [x] **Step 4: 运行测试确认通过**

Run: `npx tsx --test test/config-sources.test.ts`
Expected: 2 项 PASS

- [x] **Step 5: 接入运营设置响应**

在 `src/api/admin-governance-v1.ts` 的 import 区加入：

```ts
import { configSourceMap } from '../admin/config-sources';
```

在文件顶部从 `../config` 的 import 里确认 `loadConfig` 已导入；若没有则加入。

在 GET `/operational-settings` 的响应里加入 `sources`（保留原有字段）：

```ts
      const sources = configSourceMap(
        editableConfigSnapshot(baseConfig),
        editableConfigSnapshot(loadConfig({})),
        overrides,
      );
      res.json({
        effective,
        desired,
        overrides,
        sources,
        restartRequired: restartRequiredKeys.length > 0,
        restartRequiredKeys,
        readOnly: {
```

在 PATCH `/operational-settings` 的 `execute` 内、`const after = applicableConfigOverrides(...)` 之后加入同样的计算，并把 `sources` 放进 `response`：

```ts
          const after = applicableConfigOverrides(db, runtimeConfig);
          const sources = configSourceMap(
            editableConfigSnapshot(baseConfig),
            editableConfigSnapshot(loadConfig({})),
            after,
          );
          const effective = { ...editableConfigSnapshot(runtimeConfig) };
          ...
          return {
            response: {
              effective,
              desired,
              overrides: after,
              sources,
              restartRequired: restartRequiredKeys.length > 0,
              restartRequiredKeys,
            },
            before,
            after,
          };
```

这样保存后客户端不需要整页重新加载就能更新来源标签。

- [x] **Step 6: 在 HTTP 契约测试里断言来源**

在 `test/admin-governance-v1.test.ts` 的 `accepted` 断言后加入：

```ts
    assert.equal(accepted.body.sources.officialSiteUrl, 'override');
    assert.equal(accepted.body.sources.port, 'default');
```

在 `clear` 断言后加入：

```ts
    assert.equal(clear.body.sources.officialSiteUrl, 'default');
```

- [x] **Step 7: 运行服务端测试**

Run: `npx tsx --test test/config-sources.test.ts test/admin-governance-v1.test.ts`
Expected: 全部 PASS

- [x] **Step 8: 提交**

```bash
git add src/admin/config-sources.ts test/config-sources.test.ts src/api/admin-governance-v1.ts test/admin-governance-v1.test.ts
git commit -m "feat: report where each operational setting comes from"
```

---

### Task 2: 客户端验证令牌与类型

**Files:**
- Modify: `web/src/api.ts:93`、`110-140`、`633-639`、`790-802`

- [x] **Step 1: 类型增加 sources**

`web/src/api.ts` 的 `OperationalSettings` 改为：

```ts
export interface ConfigSourceMap {
  [key: string]: 'override' | 'environment' | 'default';
}

export interface OperationalSettings {
  effective: Record<string, unknown>;
  desired: Record<string, unknown>;
  overrides: Record<string, unknown>;
  sources?: ConfigSourceMap;
  restartRequired: boolean;
  restartRequiredKeys: string[];
  readOnly: Record<string, unknown>;
}
```

- [x] **Step 2: 暴露剩余时间并在失效时清理**

在 `normalizeError` 的 `error instanceof ApiError` 分支之前不可行；改为在构造后统一处理。把 `normalizeError` 的最后两处 `new ApiError` 改为经一个小函数返回：

```ts
function trackElevation(error: ApiError): ApiError {
  if (error.code === 'ADMIN_ELEVATION_REQUIRED' || error.code === 'ADMIN_ELEVATION_INVALID') {
    adminElevation = null;
  }
  return error;
}
```

`normalizeError` 内：

```ts
function normalizeError(error: unknown): ApiError {
  if (error instanceof ApiError) return trackElevation(error);
  if (axios.isAxiosError(error)) {
    ...
    return trackElevation(new ApiError(...));
  }
  return trackElevation(new ApiError(0, 'UNKNOWN_ERROR', ...));
}
```

在 `adminApi` 定义之前加入：

```ts
/** Seconds left on the in-memory administrator elevation, or 0. */
export function adminElevationRemainingSeconds(): number {
  if (!adminElevation) return 0;
  const remaining = Math.ceil((adminElevation.expiresAt - Date.now()) / 1_000);
  return remaining > 0 ? remaining : 0;
}
```

- [x] **Step 3: 类型检查**

Run: `npm run typecheck`
Expected: 通过

- [x] **Step 4: 提交**

```bash
git add web/src/api.ts
git commit -m "feat: expose the remaining admin elevation to the console"
```

---

### Task 3: 文案

**Files:**
- Modify: `web/src/i18n.ts`（`zh` 与 `en` 各加同一批键）

- [x] **Step 1: 中文键**

在 `zh` 对象的 `settings.llmUsageHint` 之后加入：

```ts
  'settings.groupConnect': '对外连接',
  'settings.groupSecurity': '安全与登录',
  'settings.groupLimits': '性能与限制',
  'settings.groupLlm': '服务端 LLM',
  'settings.groupRuntime': '运行环境',
  'settings.corsOrigins': '跨域来源',
  'settings.accessTokenTtl': '访问令牌有效期（秒）',
  'settings.refreshTokenTtl': '刷新令牌有效期（秒）',
  'settings.rateLimit': '启用限流',
  'settings.port': '端口',
  'settings.jsonBodyLimit': 'JSON 体积上限',
  'settings.sourceOverride': '后台覆盖',
  'settings.sourceEnvironment': '环境变量',
  'settings.sourceDefault': '默认',
  'settings.sourceHint': '后台覆盖优先于 .env；标记「需重启」的项保存后要重启服务才生效。',
  'settings.restartTag': '需重启',
  'settings.restartKeyPort': '端口',
  'settings.restartKeyTrustProxy': '可信代理层数',
  'settings.restartKeyJsonBodyLimit': 'JSON 体积上限',
  'settings.restartKeyRateLimit': '限流',
  'settings.runtimeEnvironment': '运行环境',
  'settings.runtimeContainer': '容器模式',
  'settings.runtimeDatabase': '数据库路径',
  'settings.runtimeSecrets': '密钥状态',
  'settings.secretJwt': 'JWT_SECRET',
  'settings.secretBootstrap': 'ADMIN_BOOTSTRAP_TOKEN',
  'settings.secretInvite': 'INVITE_HMAC_KEY',
  'settings.secretPublicShare': 'PUBLIC_SHARE_HMAC_KEY',
  'settings.configured': '已配置',
  'settings.notConfigured': '未配置',
  'settings.llmSourceDatabase': '后台保存',
  'settings.llmSourceEnvironment': '环境变量',
  'settings.llmSourceNone': '无',
  'settings.deleteLlmKey': '删除已保存的密钥',
  'settings.deleteLlmKeyHint': '删除后，Excel AI 校对将不可用，直到重新填写 API Key。',
  'settings.elevationVerified': '已验证，剩余 {minutes} 分钟。',
  'settings.elevationReverify': '重新验证',
  'settings.elevationExpired': '验证已过期，请重新输入密码。',
  'settings.urlInvalid': '请填写完整的 http(s) 地址，且不能包含账号密码、查询参数或片段。',
  'settings.unsavedTitle': '有未保存的修改',
  'settings.unsavedHint': '离开后这些修改会丢失。',
  'settings.unsavedLeave': '放弃修改并离开',
  'settings.unsavedStay': '留在本页',
  'error.VALIDATION_FAILED': '输入不符合要求，请检查后重试。',
  'error.ADMIN_ELEVATION_REQUIRED': '需要重新验证管理员密码。',
  'error.ADMIN_ELEVATION_INVALID': '验证已失效，请重新输入密码。',
```

- [x] **Step 2: 英文键**

在 `en` 对象里对应的位置加入：

```ts
  'settings.groupConnect': 'External connections',
  'settings.groupSecurity': 'Security and sign-in',
  'settings.groupLimits': 'Performance and limits',
  'settings.groupLlm': 'Server LLM',
  'settings.groupRuntime': 'Runtime',
  'settings.corsOrigins': 'CORS origins',
  'settings.accessTokenTtl': 'Access token TTL (s)',
  'settings.refreshTokenTtl': 'Refresh token TTL (s)',
  'settings.rateLimit': 'Rate limiting',
  'settings.port': 'Port',
  'settings.jsonBodyLimit': 'JSON body limit',
  'settings.sourceOverride': 'Admin override',
  'settings.sourceEnvironment': 'Environment',
  'settings.sourceDefault': 'Default',
  'settings.sourceHint': 'An admin override wins over .env. Items marked restart-only take effect after a restart.',
  'settings.restartTag': 'Restart',
  'settings.restartKeyPort': 'port',
  'settings.restartKeyTrustProxy': 'trusted proxy hops',
  'settings.restartKeyJsonBodyLimit': 'JSON body limit',
  'settings.restartKeyRateLimit': 'rate limiting',
  'settings.runtimeEnvironment': 'Environment',
  'settings.runtimeContainer': 'Container mode',
  'settings.runtimeDatabase': 'Database path',
  'settings.runtimeSecrets': 'Secrets',
  'settings.secretJwt': 'JWT_SECRET',
  'settings.secretBootstrap': 'ADMIN_BOOTSTRAP_TOKEN',
  'settings.secretInvite': 'INVITE_HMAC_KEY',
  'settings.secretPublicShare': 'PUBLIC_SHARE_HMAC_KEY',
  'settings.configured': 'Configured',
  'settings.notConfigured': 'Not configured',
  'settings.llmSourceDatabase': 'Saved in the console',
  'settings.llmSourceEnvironment': 'Environment',
  'settings.llmSourceNone': 'None',
  'settings.deleteLlmKey': 'Delete the saved key',
  'settings.deleteLlmKeyHint': 'Excel AI correction stops working until a new API key is saved.',
  'settings.elevationVerified': 'Verified, {minutes} minutes left.',
  'settings.elevationReverify': 'Verify again',
  'settings.elevationExpired': 'Verification expired. Enter your password again.',
  'settings.urlInvalid': 'Enter a full http(s) URL without credentials, a query string or a fragment.',
  'settings.unsavedTitle': 'Unsaved changes',
  'settings.unsavedHint': 'These changes will be lost if you leave.',
  'settings.unsavedLeave': 'Discard and leave',
  'settings.unsavedStay': 'Stay on this page',
  'error.VALIDATION_FAILED': 'Some input is not acceptable. Check it and retry.',
  'error.ADMIN_ELEVATION_REQUIRED': 'Re-authentication is required.',
  'error.ADMIN_ELEVATION_INVALID': 'Verification expired. Enter your password again.',
```

- [x] **Step 3: 类型检查确认中英键一致**

Run: `npm --prefix web run build`
Expected: 通过（`en` 是 `Record<Key, string>`，缺键会在这里报错）

- [x] **Step 4: 提交**

```bash
git add web/src/i18n.ts
git commit -m "feat(web): localize the admin settings and error copy"
```

---

### Task 4: 未保存离开保护

**Files:**
- Create: `web/src/components/UnsavedChangesProvider.tsx`
- Create: `web/src/components/UnsavedChangesProvider.test.tsx`
- Modify: `web/src/App.tsx:1113`（`ThemedApp` 返回处）
- Modify: `web/src/components/AppShell.tsx:58-100`

- [x] **Step 1: 写失败的 Provider 测试**

`web/src/components/UnsavedChangesProvider.test.tsx`：

```tsx
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../PreferencesContext';
import { UnsavedChangesProvider, useUnsavedChanges } from './UnsavedChangesProvider';

afterEach(cleanup);

function Harness({ dirty, onResult }: { dirty: { current: boolean }; onResult: (left: boolean) => void }) {
  const { setGuard, requestLeave } = useUnsavedChanges();
  useEffect(() => {
    setGuard(() => dirty.current);
    return () => setGuard(null);
  }, [setGuard, dirty]);
  return <button onClick={() => void requestLeave().then(onResult)}>leave</button>;
}

const mount = (dirty: { current: boolean }, onResult: (left: boolean) => void) => render(
  <PreferencesProvider>
    <UnsavedChangesProvider>
      <Harness dirty={dirty} onResult={onResult} />
    </UnsavedChangesProvider>
  </PreferencesProvider>,
);

it('leaves immediately when nothing is dirty', async () => {
  const user = userEvent.setup();
  const result = vi.fn();
  localStorage.setItem('olt.web.locale', 'zh-CN');
  mount({ current: false }, result);
  await user.click(screen.getByRole('button', { name: 'leave' }));
  await waitFor(() => expect(result).toHaveBeenCalledWith(true));
  expect(screen.queryByText('有未保存的修改')).toBeNull();
});

it('asks before leaving a dirty page and honours both answers', async () => {
  const user = userEvent.setup();
  const result = vi.fn();
  localStorage.setItem('olt.web.locale', 'zh-CN');
  mount({ current: true }, result);

  await user.click(screen.getByRole('button', { name: 'leave' }));
  expect(await screen.findByText('有未保存的修改')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: '留在本页' }));
  await waitFor(() => expect(result).toHaveBeenLastCalledWith(false));

  await user.click(screen.getByRole('button', { name: 'leave' }));
  await user.click(await screen.findByRole('button', { name: '放弃修改并离开' }));
  await waitFor(() => expect(result).toHaveBeenLastCalledWith(true));
});
```

- [x] **Step 2: 运行确认失败**

Run: `npm --prefix web test -- UnsavedChangesProvider`
Expected: FAIL，模块不存在

- [x] **Step 3: 实现 Provider**

`web/src/components/UnsavedChangesProvider.tsx`：

```tsx
import { Modal } from 'antd';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useI18n } from '../useI18n';

type DirtyGuard = () => boolean;

interface UnsavedChangesValue {
  setGuard: (guard: DirtyGuard | null) => void;
  requestLeave: () => Promise<boolean>;
}

const UnsavedChangesContext = createContext<UnsavedChangesValue | null>(null);

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const guardRef = useRef<DirtyGuard | null>(null);
  const resolveRef = useRef<((leave: boolean) => void) | null>(null);
  const [prompting, setPrompting] = useState(false);

  const setGuard = useCallback((guard: DirtyGuard | null) => {
    guardRef.current = guard;
  }, []);

  const requestLeave = useCallback(() => {
    if (!guardRef.current?.()) return Promise.resolve(true);
    if (resolveRef.current) return Promise.resolve(false);
    setPrompting(true);
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!guardRef.current?.()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  const settle = (leave: boolean) => {
    setPrompting(false);
    const resolve = resolveRef.current;
    resolveRef.current = null;
    resolve?.(leave);
  };

  return (
    <UnsavedChangesContext.Provider value={{ setGuard, requestLeave }}>
      {children}
      <Modal
        open={prompting}
        title={t('settings.unsavedTitle')}
        okText={t('settings.unsavedLeave')}
        cancelText={t('settings.unsavedStay')}
        onOk={() => settle(true)}
        onCancel={() => settle(false)}
        maskClosable={false}
      >
        {t('settings.unsavedHint')}
      </Modal>
    </UnsavedChangesContext.Provider>
  );
}

export function useUnsavedChanges(): UnsavedChangesValue {
  const value = useContext(UnsavedChangesContext);
  if (!value) throw new Error('useUnsavedChanges must be used within UnsavedChangesProvider');
  return value;
}
```

- [x] **Step 4: 运行确认通过**

Run: `npm --prefix web test -- UnsavedChangesProvider`
Expected: 2 项 PASS

- [x] **Step 5: 挂载 Provider**

`web/src/App.tsx`：

```tsx
import { UnsavedChangesProvider } from './components/UnsavedChangesProvider';
```

`ThemedApp` 的返回改为：

```tsx
  }}><AntApp><AuthProvider><UnsavedChangesProvider><AppRoutes /></UnsavedChangesProvider></AuthProvider></AntApp></ConfigProvider>;
```

- [x] **Step 6: 菜单跳转前询问**

`web/src/components/AppShell.tsx`：

```tsx
import { useUnsavedChanges } from './UnsavedChangesProvider';
```

在组件内加入：

```tsx
  const { requestLeave } = useUnsavedChanges();
```

把 `selectMenuItem` 改为：

```tsx
  const selectMenuItem: MenuProps['onClick'] = async ({ key }) => {
    if (key !== location.pathname && !(await requestLeave())) return;
    navigate(key);
    setDrawerOpen(false);
  };
```

- [x] **Step 7: 构建与全部前端测试**

Run: `npm --prefix web run lint && npm --prefix web test`
Expected: 通过

- [x] **Step 8: 提交**

```bash
git add web/src/components/UnsavedChangesProvider.tsx web/src/components/UnsavedChangesProvider.test.tsx web/src/App.tsx web/src/components/AppShell.tsx
git commit -m "feat(web): confirm before leaving unsaved admin settings"
```

---

### Task 5: 设置页重写

**Files:**
- Modify: `web/src/pages/admin/AdminSettingsPage.tsx`（整体替换）
- Create: `web/src/pages/admin/AdminSettingsPage.test.tsx`

- [x] **Step 1: 写失败的前端测试**

`web/src/pages/admin/AdminSettingsPage.test.tsx`：

```tsx
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../../PreferencesContext';
import AdminSettingsPage from './AdminSettingsPage';

const { api, remaining, guard, MockApiError } = vi.hoisted(() => {
  class MockApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  return {
    MockApiError,
    api: {
      settings: vi.fn(),
      updateSettings: vi.fn(),
      operationalSettings: vi.fn(),
      updateOperationalSettings: vi.fn(),
      llmCredential: vi.fn(),
      updateLlmCredential: vi.fn(),
      removeLlmCredential: vi.fn(),
      elevate: vi.fn(),
    },
    remaining: vi.fn(() => 300),
    guard: { setGuard: vi.fn(), requestLeave: vi.fn() },
  };
});

vi.mock('../../api', () => ({
  adminApi: api,
  ApiError: MockApiError,
  adminElevationRemainingSeconds: remaining,
}));
vi.mock('../../components/UnsavedChangesProvider', () => ({
  useUnsavedChanges: () => guard,
}));

const desired = {
  webClientUrl: '',
  officialSiteUrl: 'https://old.example/',
  corsOrigins: [],
  accessTokenTtlSeconds: 900,
  refreshTokenTtlSeconds: 2_592_000,
  rateLimitEnabled: true,
  port: 3000,
  trustProxy: false,
  jsonBodyLimit: '1mb',
  llmProvider: 'disabled',
  llmBaseUrl: '',
  llmModel: '',
  llmTimeoutSeconds: 90,
};

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  localStorage.setItem('olt.web.locale', 'zh-CN');
  remaining.mockReturnValue(300);
  api.settings.mockResolvedValue({ registrationEnabled: true });
  api.operationalSettings.mockResolvedValue({
    effective: desired,
    desired,
    overrides: { officialSiteUrl: 'https://old.example/' },
    sources: { officialSiteUrl: 'override', port: 'default', llmModel: 'environment' },
    restartRequired: false,
    restartRequiredKeys: [],
    readOnly: {
      environment: 'production',
      containerMode: false,
      databasePath: '/srv/openlogtool.db',
      secrets: {
        jwtConfigured: true,
        bootstrapConfigured: true,
        inviteHmacConfigured: true,
        publicShareHmacConfigured: true,
        llmApiKeyConfigured: true,
        llmApiKeySource: 'database',
      },
    },
  });
  api.llmCredential.mockResolvedValue({ configured: true, source: 'database', updatedAt: null });
  api.updateOperationalSettings.mockResolvedValue({ effective: desired, desired, overrides: {}, restartRequired: false, restartRequiredKeys: [] });
  api.updateSettings.mockResolvedValue({ registrationEnabled: true });
  api.removeLlmCredential.mockResolvedValue({ configured: false, source: 'none', updatedAt: null });
});

afterEach(cleanup);

const mount = () => render(
  <PreferencesProvider>
    <AdminSettingsPage />
  </PreferencesProvider>,
);

it('shows where values came from and saves only the current group', async () => {
  const user = userEvent.setup();
  mount();

  await user.click(await screen.findByRole('tab', { name: '对外连接' }));
  expect((await screen.findAllByText('后台覆盖')).length).toBeGreaterThan(0);

  const url = screen.getByLabelText(/协会官网地址/);
  await user.clear(url);
  await user.type(url, 'https://new.example.org/');
  await user.click(screen.getByRole('button', { name: /^保\s*存$/ }));

  expect(await screen.findByText(/已验证，剩余/)).toBeTruthy();
  await user.type(screen.getByLabelText(/操作原因/), 'update official site');
  await user.click(screen.getAllByRole('button', { name: /^保\s*存$/ }).at(-1)!);

  await waitFor(() => expect(api.updateOperationalSettings).toHaveBeenCalledWith(
    { webClientUrl: '', officialSiteUrl: 'https://new.example.org/', corsOrigins: [] },
    'update official site',
  ));
  expect(api.elevate).not.toHaveBeenCalled();
});

it('keeps the dialog open and shows the error when saving is rejected', async () => {
  const user = userEvent.setup();
  api.updateOperationalSettings.mockRejectedValue(
    new MockApiError(422, 'VALIDATION_FAILED', 'officialSiteUrl must be a URL'),
  );
  mount();

  await user.click(await screen.findByRole('tab', { name: '对外连接' }));
  await user.click(screen.getByRole('button', { name: /^保\s*存$/ }));
  await user.type(await screen.findByLabelText(/操作原因/), 'bad url');
  await user.click(screen.getAllByRole('button', { name: /^保\s*存$/ }).at(-1)!);

  expect(await screen.findByText(/输入不符合要求/)).toBeTruthy();
  expect(screen.getByLabelText(/操作原因/)).toBeTruthy();
});

it('asks for the password when the elevation is gone', async () => {
  const user = userEvent.setup();
  remaining.mockReturnValue(0);
  mount();

  await user.click(await screen.findByRole('tab', { name: '对外连接' }));
  await user.click(screen.getByRole('button', { name: /^保\s*存$/ }));
  expect(await screen.findByLabelText(/^密码$/)).toBeTruthy();
  await user.type(screen.getByLabelText(/^密码$/), 'admin-password');
  expect(api.elevate).not.toHaveBeenCalled();
});

it('deletes a stored llm key with a reason', async () => {
  const user = userEvent.setup();
  mount();

  await user.click(await screen.findByRole('tab', { name: '服务端 LLM' }));
  await user.click(await screen.findByRole('button', { name: /删除已保存的密钥/ }));
  await user.type(await screen.findByLabelText(/操作原因/), 'rotate the key');
  await user.click(screen.getAllByRole('button', { name: /^保\s*存$/ }).at(-1)!);

  await waitFor(() => expect(api.removeLlmCredential).toHaveBeenCalledWith('rotate the key'));
});

it('registers a dirty guard that flips after an edit', async () => {
  const user = userEvent.setup();
  mount();

  await screen.findByRole('tab', { name: '对外连接' });
  const registered = guard.setGuard.mock.calls.at(-1)?.[0] as () => boolean;
  expect(registered).toBeTypeOf('function');
  expect(registered()).toBe(false);

  await user.click(screen.getByRole('tab', { name: '对外连接' }));
  const url = screen.getByLabelText(/协会官网地址/);
  await user.clear(url);
  await user.type(url, 'https://dirty.example/');
  expect(registered()).toBe(true);
});
```

- [x] **Step 2: 运行确认失败**

Run: `npm --prefix web test -- AdminSettingsPage`
Expected: FAIL（当前页面没有标签页、没有来源标签、没有删除按钮）

- [x] **Step 3: 重写页面**

完整替换 `web/src/pages/admin/AdminSettingsPage.tsx`：

```tsx
import { DeleteOutlined, SaveOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { FormInstance } from 'antd';
import { ApiError, adminApi, adminElevationRemainingSeconds } from '../../api';
import { AsyncContent } from '../../components/AsyncContent';
import { PageHeader } from '../../components/PageHeader';
import { useUnsavedChanges } from '../../components/UnsavedChangesProvider';
import { useAsync } from '../../hooks/useAsync';
import type { TranslationKey } from '../../i18n';
import { useI18n } from '../../useI18n';

type GroupKey = 'connect' | 'security' | 'limits' | 'llm';

interface OperationalForm {
  webClientUrl: string;
  officialSiteUrl: string;
  corsOrigins: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  rateLimitEnabled: boolean;
  port: number;
  trustProxy: string;
  jsonBodyLimit: string;
  llmProvider: 'disabled' | 'openai-responses' | 'openai-chat' | 'anthropic';
  llmBaseUrl: string;
  llmModel: string;
  llmTimeoutSeconds: number;
  llmApiKey: string;
}

const GROUP_FIELDS: Record<GroupKey, readonly string[]> = {
  connect: ['webClientUrl', 'officialSiteUrl', 'corsOrigins'],
  security: ['accessTokenTtlSeconds', 'refreshTokenTtlSeconds'],
  limits: ['port', 'trustProxy', 'jsonBodyLimit', 'rateLimitEnabled'],
  llm: ['llmProvider', 'llmBaseUrl', 'llmModel', 'llmTimeoutSeconds'],
};

const RESTART_FIELDS = new Set(['port', 'trustProxy', 'jsonBodyLimit', 'rateLimitEnabled']);
const RESTART_LABELS: Record<string, TranslationKey> = {
  port: 'settings.restartKeyPort',
  trustProxy: 'settings.restartKeyTrustProxy',
  jsonBodyLimit: 'settings.restartKeyJsonBodyLimit',
  rateLimitEnabled: 'settings.restartKeyRateLimit',
};
const SOURCE_LABELS: Record<string, TranslationKey> = {
  override: 'settings.sourceOverride',
  environment: 'settings.sourceEnvironment',
  default: 'settings.sourceDefault',
};
const SOURCE_COLORS: Record<string, string> = {
  override: 'blue',
  environment: 'gold',
  default: 'default',
};
const KNOWN_ERRORS: Record<string, TranslationKey> = {
  VALIDATION_FAILED: 'error.VALIDATION_FAILED',
  ADMIN_ELEVATION_REQUIRED: 'error.ADMIN_ELEVATION_REQUIRED',
  ADMIN_ELEVATION_INVALID: 'error.ADMIN_ELEVATION_INVALID',
  NETWORK_ERROR: 'error.NETWORK_ERROR',
  FORBIDDEN: 'error.FORBIDDEN',
  NOT_FOUND: 'error.NOT_FOUND',
};

type Pending =
  | { kind: 'operational'; group: GroupKey; values: OperationalForm }
  | { kind: 'registration'; enabled: boolean }
  | { kind: 'deleteKey' };

function buildUpdates(group: GroupKey, values: OperationalForm): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  const source = values as unknown as Record<string, unknown>;
  for (const key of GROUP_FIELDS[group]) {
    if (key === 'corsOrigins') {
      updates[key] = String(values.corsOrigins)
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean);
    } else if (key === 'trustProxy') {
      const raw = String(values.trustProxy).trim().toLowerCase();
      updates[key] = raw === 'true' ? true : raw === 'false' ? false : Number(raw);
    } else {
      updates[key] = source[key];
    }
  }
  return updates;
}

function errorText(
  error: unknown,
  t: (key: TranslationKey, values?: Record<string, string | number>) => string,
): string {
  if (!(error instanceof ApiError)) return t('error.default');
  if (error.code === 'VALIDATION_FAILED') return `${t('error.VALIDATION_FAILED')} ${error.message}`;
  const key = KNOWN_ERRORS[error.code];
  return key ? t(key) : `${error.message} (${error.code})`;
}

function urlRule(message: string) {
  return {
    validator: (_: unknown, value: string | undefined) => {
      const trimmed = value?.trim() ?? '';
      if (!trimmed) return Promise.resolve();
      try {
        const url = new URL(trimmed);
        if (
          !['http:', 'https:'].includes(url.protocol) ||
          url.username ||
          url.password ||
          url.search ||
          url.hash
        ) {
          return Promise.reject(new Error(message));
        }
        return Promise.resolve();
      } catch {
        return Promise.reject(new Error(message));
      }
    },
  };
}

export default function AdminSettingsPage() {
  const { t } = useI18n();
  const basic = useAsync(adminApi.settings, []);
  const operational = useAsync(adminApi.operationalSettings, []);
  const llmCredential = useAsync(adminApi.llmCredential, []);
  const [messageApi, contextHolder] = message.useMessage();
  const { setGuard } = useUnsavedChanges();

  const [connectForm] = Form.useForm<OperationalForm>();
  const [securityForm] = Form.useForm<OperationalForm>();
  const [limitsForm] = Form.useForm<OperationalForm>();
  const [llmForm] = Form.useForm<OperationalForm>();
  const [registrationForm] = Form.useForm<{ registrationEnabled: boolean }>();
  const forms: Record<GroupKey, FormInstance<OperationalForm>> = {
    connect: connectForm,
    security: securityForm,
    limits: limitsForm,
    llm: llmForm,
  };

  const [activeTab, setActiveTab] = useState<GroupKey>('connect');
  const [dirty, setDirty] = useState<Record<GroupKey, boolean>>({
    connect: false,
    security: false,
    limits: false,
    llm: false,
  });
  const [registrationDirty, setRegistrationDirty] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reauthForm] = Form.useForm<{ password?: string; reason: string }>();

  const anyDirty = Object.values(dirty).some(Boolean) || registrationDirty;
  const dirtyRef = useRef(anyDirty);
  dirtyRef.current = anyDirty;
  useEffect(() => {
    setGuard(() => dirtyRef.current);
    return () => setGuard(null);
  }, [setGuard]);

  const effective = operational.data?.desired ?? {};
  const initial: OperationalForm = {
    webClientUrl: String(effective.webClientUrl ?? ''),
    officialSiteUrl: String(effective.officialSiteUrl ?? ''),
    corsOrigins: Array.isArray(effective.corsOrigins) ? effective.corsOrigins.join('\n') : '',
    accessTokenTtlSeconds: Number(effective.accessTokenTtlSeconds ?? 900),
    refreshTokenTtlSeconds: Number(effective.refreshTokenTtlSeconds ?? 2_592_000),
    rateLimitEnabled: Boolean(effective.rateLimitEnabled),
    port: Number(effective.port ?? 3000),
    trustProxy: String(effective.trustProxy ?? 'false'),
    jsonBodyLimit: String(effective.jsonBodyLimit ?? '1mb'),
    llmProvider: (effective.llmProvider as OperationalForm['llmProvider']) ?? 'disabled',
    llmBaseUrl: String(effective.llmBaseUrl ?? ''),
    llmModel: String(effective.llmModel ?? ''),
    llmTimeoutSeconds: Number(effective.llmTimeoutSeconds ?? 90),
    llmApiKey: '',
  };
  const sources: Record<string, 'override' | 'environment' | 'default'> = operational.data?.sources ?? {};
  const readOnly = operational.data?.readOnly ?? {};
  const secrets = (readOnly.secrets ?? {}) as Record<string, unknown>;

  const sourceTag = (key: string) => {
    const source = sources[key];
    const label = source ? SOURCE_LABELS[source] : undefined;
    return label ? (
      <Tag color={source ? SOURCE_COLORS[source] : 'default'} style={{ marginInlineStart: 8 }}>
        {t(label)}
      </Tag>
    ) : null;
  };
  const label = (key: string, text: string, restart = false): ReactNode => (
    <Space size={0} wrap>
      {text}
      {sourceTag(key)}
      {restart && <Tag color="orange" style={{ marginInlineStart: 8 }}>{t('settings.restartTag')}</Tag>}
    </Space>
  );

  const markDirty = (group: GroupKey) => {
    setDirty((value) => (value[group] ? value : { ...value, [group]: true }));
  };

  const openPending = (next: Pending) => {
    setNeedsPassword(adminElevationRemainingSeconds() <= 0);
    setPending(next);
    reauthForm.resetFields();
  };

  const applyGroupValues = (group: GroupKey, values: Record<string, unknown>) => {
    const next: Record<string, unknown> = {};
    for (const key of GROUP_FIELDS[group]) next[key] = values[key];
    if (group === 'llm') next.llmApiKey = '';
    forms[group].setFieldsValue(next as unknown as Partial<OperationalForm>);
  };

  const submit = async () => {
    if (!pending) return;
    let values: { password?: string; reason: string };
    try {
      values = await reauthForm.validateFields();
    } catch {
      return;
    }
    setSaving(true);
    try {
      if (values.password) await adminApi.elevate(values.password);
      const reason = values.reason.trim();
      if (pending.kind === 'registration') {
        await adminApi.updateSettings(pending.enabled, reason);
        setRegistrationDirty(false);
        registrationForm.setFieldsValue({ registrationEnabled: pending.enabled });
        basic.setData({ registrationEnabled: pending.enabled });
      } else if (pending.kind === 'deleteKey') {
        await adminApi.removeLlmCredential(reason);
        llmCredential.reload();
      } else {
        const result = await adminApi.updateOperationalSettings(buildUpdates(pending.group, pending.values), reason);
        if (pending.group === 'llm' && pending.values.llmApiKey.trim()) {
          await adminApi.updateLlmCredential(pending.values.llmApiKey.trim(), reason);
          llmCredential.reload();
        }
        applyGroupValues(pending.group, (result.effective ?? {}) as Record<string, unknown>);
        operational.setData((previous) => previous ? {
          ...previous,
          ...result,
          sources: result.sources ?? previous.sources,
        } : previous);
        setDirty((value) => ({ ...value, [pending.group]: false }));
      }
      messageApi.success(t('settings.applied'));
      setPending(null);
      reauthForm.resetFields();
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'ADMIN_ELEVATION_REQUIRED' || error.code === 'ADMIN_ELEVATION_INVALID')
      ) {
        setNeedsPassword(true);
        messageApi.error(t('settings.elevationExpired'));
      } else {
        messageApi.error(errorText(error, t));
      }
    } finally {
      setSaving(false);
    }
  };

  const remaining = adminElevationRemainingSeconds();
  const minutes = Math.max(1, Math.ceil(remaining / 60));
  const urlMessage = t('settings.urlInvalid');

  const operationalForm = (group: GroupKey, children: ReactNode) => (
    <Form<OperationalForm>
      form={forms[group]}
      layout="vertical"
      initialValues={initial}
      onValuesChange={() => markDirty(group)}
      onFinish={(values) => openPending({ kind: 'operational', group, values })}
    >
      {children}
      <Button type="primary" htmlType="submit" icon={<SaveOutlined />}>{t('common.save')}</Button>
    </Form>
  );

  const restartKeys = (operational.data?.restartRequiredKeys ?? [])
    .map((key) => (RESTART_LABELS[key] ? t(RESTART_LABELS[key]) : key))
    .join(', ');

  const tabs = [
    {
      key: 'connect',
      label: t('settings.groupConnect'),
      children: operationalForm('connect', <>
        <Typography.Paragraph type="secondary">{t('settings.sourceHint')}</Typography.Paragraph>
        <Form.Item name="webClientUrl" label={label('webClientUrl', t('connect.clientUrl'))} extra={t('connect.clientUrlHint')} rules={[urlRule(urlMessage)]}>
          <Input placeholder="https://log.example.com/" />
        </Form.Item>
        <Form.Item name="officialSiteUrl" label={label('officialSiteUrl', t('connect.officialSiteUrl'))} extra={t('connect.officialSiteUrlHint')} rules={[urlRule(urlMessage)]}>
          <Input placeholder="https://radio.example.org/" />
        </Form.Item>
        <Form.Item name="corsOrigins" label={label('corsOrigins', t('settings.corsOrigins'))}>
          <Input.TextArea rows={3} placeholder="https://example.com" />
        </Form.Item>
      </>),
    },
    {
      key: 'security',
      label: t('settings.groupSecurity'),
      children: <>
        <Card size="small" title={t('settings.registration')} style={{ marginBottom: 16 }}>
          <Form form={registrationForm} layout="vertical" initialValues={basic.data ?? undefined} onValuesChange={() => setRegistrationDirty(true)} onFinish={({ registrationEnabled }) => openPending({ kind: 'registration', enabled: registrationEnabled })}>
            <Form.Item name="registrationEnabled" label={t('settings.registration')} valuePropName="checked"><Switch /></Form.Item>
            <Typography.Paragraph type="secondary">{t('settings.registrationHint')}</Typography.Paragraph>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />}>{t('common.save')}</Button>
          </Form>
        </Card>
        {operationalForm('security', <>
          <Form.Item name="accessTokenTtlSeconds" label={label('accessTokenTtlSeconds', t('settings.accessTokenTtl'))} rules={[{ required: true }]}>
            <InputNumber min={60} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="refreshTokenTtlSeconds" label={label('refreshTokenTtlSeconds', t('settings.refreshTokenTtl'))} rules={[{ required: true }]}>
            <InputNumber min={60} style={{ width: '100%' }} />
          </Form.Item>
        </>)}
      </>,
    },
    {
      key: 'limits',
      label: t('settings.groupLimits'),
      children: operationalForm('limits', <>
        <Form.Item name="port" label={label('port', t('settings.port'), true)}>
          <InputNumber disabled={readOnly.containerMode === true} min={1} max={65535} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="trustProxy" label={label('trustProxy', t('settings.trustProxy'), true)} extra={t('settings.trustProxyHint')}>
          <Input placeholder="false / 1 / 2" />
        </Form.Item>
        <Form.Item name="jsonBodyLimit" label={label('jsonBodyLimit', t('settings.jsonBodyLimit'), true)}>
          <Input placeholder="1mb" />
        </Form.Item>
        <Form.Item name="rateLimitEnabled" label={label('rateLimitEnabled', t('settings.rateLimit'), true)} valuePropName="checked">
          <Switch />
        </Form.Item>
      </>),
    },
    {
      key: 'llm',
      label: t('settings.groupLlm'),
      children: operationalForm('llm', <>
        <Typography.Paragraph type="secondary">{t('settings.llmSecretHint')}</Typography.Paragraph>
        <Form.Item name="llmProvider" label={label('llmProvider', t('settings.llmProvider'))}>
          <Select options={[
            { value: 'disabled', label: t('settings.llmDisabled') },
            { value: 'openai-responses', label: t('settings.llmOpenAiResponses') },
            { value: 'openai-chat', label: t('settings.llmOpenAiChat') },
            { value: 'anthropic', label: t('settings.llmAnthropic') },
          ]} />
        </Form.Item>
        <Form.Item name="llmBaseUrl" label={label('llmBaseUrl', t('settings.llmBaseUrl'))}>
          <Input placeholder="https://api.openai.com/v1" />
        </Form.Item>
        <div className="content-grid">
          <Form.Item name="llmModel" label={label('llmModel', t('settings.llmModel'))}>
            <Input placeholder="gpt-5-mini" />
          </Form.Item>
          <Form.Item name="llmTimeoutSeconds" label={label('llmTimeoutSeconds', t('settings.llmTimeout'))}>
            <InputNumber min={10} max={300} addonAfter="s" style={{ width: '100%' }} />
          </Form.Item>
        </div>
        <Form.Item
          name="llmApiKey"
          label={label('', t('settings.llmApiKey'))}
          extra={llmCredential.data?.configured
            ? t('settings.llmApiKeyConfigured', {
              source: llmCredential.data.source === 'database'
                ? t('settings.llmSourceDatabase')
                : llmCredential.data.source === 'environment'
                  ? t('settings.llmSourceEnvironment')
                  : t('settings.llmSourceNone'),
            })
            : t('settings.llmApiKeyEmpty')}
        >
          <Input.Password autoComplete="new-password" placeholder={t('settings.llmApiKeyPlaceholder')} />
        </Form.Item>
        <Typography.Paragraph type="secondary">{t('settings.llmUsageHint')}</Typography.Paragraph>
        {llmCredential.data?.configured && (
          <Button danger icon={<DeleteOutlined />} onClick={() => openPending({ kind: 'deleteKey' })}>
            {t('settings.deleteLlmKey')}
          </Button>
        )}
      </>),
    },
    {
      key: 'runtime',
      label: t('settings.groupRuntime'),
      children: <Descriptions column={1} size="small" items={[
        { key: 'environment', label: t('settings.runtimeEnvironment'), children: String(readOnly.environment ?? '—') },
        { key: 'container', label: t('settings.runtimeContainer'), children: readOnly.containerMode === true ? t('common.yes') : t('common.no') },
        { key: 'database', label: t('settings.runtimeDatabase'), children: String(readOnly.databasePath ?? '—') },
        { key: 'jwt', label: t('settings.secretJwt'), children: secrets.jwtConfigured === true ? t('settings.configured') : t('settings.notConfigured') },
        { key: 'bootstrap', label: t('settings.secretBootstrap'), children: secrets.bootstrapConfigured === true ? t('settings.configured') : t('settings.notConfigured') },
        { key: 'invite', label: t('settings.secretInvite'), children: secrets.inviteHmacConfigured === true ? t('settings.configured') : t('settings.notConfigured') },
        { key: 'publicShare', label: t('settings.secretPublicShare'), children: secrets.publicShareHmacConfigured === true ? t('settings.configured') : t('settings.notConfigured') },
      ]} />,
    },
  ];

  return <>{contextHolder}<PageHeader title={t('admin.settings')} />
    <AsyncContent
      loading={operational.loading || basic.loading}
      error={operational.error ?? basic.error}
      onRetry={() => { operational.reload(); basic.reload(); llmCredential.reload(); }}
    >
      {operational.data && basic.data && <Card className="surface">
        {operational.data.restartRequired && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            message={t('settings.restartRequired', { keys: restartKeys })}
          />
        )}
        <Tabs activeKey={activeTab} onChange={(key) => setActiveTab(key as GroupKey)} destroyOnHidden={false} items={tabs} />
      </Card>}
    </AsyncContent>
    <Modal
      open={Boolean(pending)}
      title={t('admin.reauthenticate')}
      okText={t('common.save')}
      cancelText={t('common.cancel')}
      confirmLoading={saving}
      closable={!saving}
      maskClosable={!saving}
      keyboard={!saving}
      cancelButtonProps={{ disabled: saving }}
      onOk={() => void submit()}
      onCancel={() => { setPending(null); reauthForm.resetFields(); }}
    >
      {pending?.kind === 'deleteKey' && (
        <Alert type="warning" showIcon message={t('settings.deleteLlmKeyHint')} style={{ marginBottom: 16 }} />
      )}
      {!needsPassword && (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 16 }}
          message={t('settings.elevationVerified', { minutes })}
          action={<Button type="link" size="small" onClick={() => setNeedsPassword(true)}>{t('settings.elevationReverify')}</Button>}
        />
      )}
      <Alert type="warning" showIcon message={t('admin.reauthenticateHint')} style={{ marginBottom: 16 }} />
      <Form form={reauthForm} layout="vertical">
        {needsPassword && (
          <Form.Item name="password" label={t('auth.password')} rules={[{ required: true }]}>
            <Input.Password autoComplete="current-password" />
          </Form.Item>
        )}
        <Form.Item name="reason" label={t('admin.reason')} rules={[{ required: true }, { min: 3 }, { max: 500 }]}>
          <Input.TextArea rows={3} maxLength={500} showCount />
        </Form.Item>
      </Form>
    </Modal>
  </>;
}
```

- [x] **Step 4: 运行测试确认通过**

Run: `npm --prefix web test -- AdminSettingsPage`
Expected: 5 项 PASS

- [x] **Step 5: 类型检查与 lint**

Run: `npm --prefix web run lint && npm --prefix web run build`
Expected: 通过

- [x] **Step 6: 提交**

```bash
git add web/src/pages/admin/AdminSettingsPage.tsx web/src/pages/admin/AdminSettingsPage.test.tsx
git commit -m "feat(web): split admin settings into groups with provenance and safe saves"
```

---

### Task 6: 全量验证

- [x] **Step 1: 服务端**

Run: `npm run typecheck && npm test`
Expected: 全部通过

- [x] **Step 2: 前端**

Run: `npm run verify:web`
Expected: lint、测试、构建全部通过

- [x] **Step 3: Live 未受影响**

Run: `npm run verify:live`
Expected: 通过

- [ ] **Step 4: 手工核对**

- 后台输入错误密码 → 弹窗保持打开并显示错误。
- 两个 URL 字段输入 `javascript:alert(1)` → 保存前就报错。
- 5 分钟内连续保存 → 第二次只要求原因。
- 删除 LLM 密钥 → 状态变为未配置。
- 修改字段后点击侧栏 → 出现离开确认。
- 中英文切换 → 设置页无残留英文标签。

---

## 自查

- 规格覆盖：A1 错误提示（Task 5 `catch`）、A2 URL 预校验（Task 5 `urlRule`）、A3 删除密钥（Task 5）、A4 中文化（Task 3）、A5 elevation 复用（Task 2 + Task 5）；B 标签页（Task 5）、来源（Task 1 + 5）、需重启（Task 5）、未保存（Task 4）、回填（保存后 `reload` + 重挂载）。
- 类型一致：`sources` 在服务端与 `OperationalSettings.sources` 同名；`editableConfigSnapshot` 同时用于 base/default/overrides。
- 已知取舍：保存后不重新加载整页，而是用 PATCH 返回的 `effective` / `sources` 就地更新；这样其它标签页里未保存的修改不会被冲掉。
