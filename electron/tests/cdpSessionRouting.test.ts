import test from 'node:test';
import assert from 'node:assert/strict';

import { CDP_CLIENT_MODULE } from '../src/services/modules/cdpClientModule';
import { generateCdpClientRuntime } from '../src/services/windowDesigner/cdpClientRuntime';
import type { InstalledModule } from '../src/services/modules/types';

const cdpModule: InstalledModule = {
  manifest: CDP_CLIENT_MODULE,
  installPath: 'builtin://lingbuilder.cdp.client',
  isBuiltin: true,
  isInstalled: true,
  isEnabledForProject: true,
  diagnostics: []
};

test('连接级 Cookie/Storage 命令只路由到仍在册页面的会话（2026-11-27 修复关闭最新页面后连接级命令全失败）', () => {
  const runtime = generateCdpClientRuntime([cdpModule]);
  const start = runtime.indexOf('std::wstring RecentPageSessionForConnection(long long connectionId) const {');
  assert.ok(start > 0, '运行时缺少 RecentPageSessionForConnection');
  const body = runtime.slice(start, runtime.indexOf('void RegisterPageSessionState(', start));
  // 先在 pagesMutex_ 下拷出在册页面，再进 stage3Mutex_（两把锁不嵌套）。
  assert.ok(body.includes('std::lock_guard<std::mutex> pageLock(pagesMutex_);'), '路由前未读取在册页面');
  const pageLockAt = body.indexOf('std::lock_guard<std::mutex> pageLock(pagesMutex_);');
  const stageLockAt = body.indexOf('std::lock_guard<std::mutex> lock(stage3Mutex_);');
  assert.ok(stageLockAt > pageLockAt, 'stage3Mutex_ 必须在 pagesMutex_ 释放之后再取');
  assert.ok(body.slice(pageLockAt, stageLockAt).includes('livePageIds.push_back(pair.first);'), '未记录在册页面 ID');
  // 受管页面的会话必须仍对应在册页面；自动附加的非受管 page 会话（ownerPageId 为 0）不受此限。
  assert.ok(body.includes('session->ownerPageId != 0'), '未区分受管页面会话与非受管会话');
  assert.ok(body.includes('std::find(livePageIds.begin(), livePageIds.end(), session->ownerPageId) == livePageIds.end()) continue;'), '未跳过所属页面已释放的会话');
  // 原有的 fail-closed 口径与「最新登记优先」不变。
  assert.ok(body.includes('if (!session || !session->attached || session->connectionId != connectionId) continue;'), '原有 attached/连接过滤被改动');
  assert.ok(body.includes('if (newestSession.empty() || session->id > newestHandle) {'), '最新登记优先的选择被改动');
});
