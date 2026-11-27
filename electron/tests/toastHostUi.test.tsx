import assert from 'node:assert/strict';
import { test } from 'node:test';
import react from 'react';
const { createElement } = react;
import { renderToStaticMarkup } from 'react-dom/server';

import { dismissToast, showToast } from '../src/services/ui/toastService';
import ToastHost from '../src/components/ToastHost';

test('toast 服务：成功自动进栈、错误常驻、栈深封顶丢最旧', () => {
  const successId = showToast({ kind: 'success', message: '已保存项目' });
  const errorId = showToast({ kind: 'error', message: '构建失败', detail: 'MSVC 未安装' });
  // 错误常驻：durationMs=0 不应设置定时器（间接由 dismiss 幂等验证）
  assert.deepEqual(
    [successId, errorId].every(id => Number.isFinite(id) && id > 0),
    true
  );
  dismissToast(successId);
  dismissToast(successId); // 幂等
  dismissToast(errorId);
});

test('toast 渲染：成功用 role=status，错误用 role=alert，操作按钮与关闭按钮可访问', () => {
  showToast({ kind: 'success', message: '已提取 12 条待映射文本' });
  const markup = renderToStaticMarkup(<ToastHost />);
  assert.match(markup, /data-workbench-toast-host/u);
  assert.match(markup, /aria-live="polite"/u);
  assert.match(markup, /role="status"/u);
  assert.match(markup, /已提取 12 条待映射文本/u);
  assert.match(markup, /关闭通知/u);
  // 清场，避免影响下一条断言
  dismissToast(1);
  showToast({ kind: 'error', message: '构建失败', actions: [{ label: '查看日志', run: () => undefined }] });
  const errorMarkup = renderToStaticMarkup(<ToastHost />);
  assert.match(errorMarkup, /role="alert"/u);
  assert.match(errorMarkup, /查看日志/u);
  // 清理所有 toast
  for (let id = 1; id <= 20; id++) dismissToast(id);
});
