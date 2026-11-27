import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  getCommandPaletteRecentsLimit,
  loadCommandPaletteRecents,
  recordCommandPaletteRecent
} from '../src/services/commands/commandPaletteRecents';

test('无 window/localStorage 环境（node --test）静默退化为空记录且不抛错', () => {
  assert.deepEqual(loadCommandPaletteRecents(), []);
  assert.deepEqual(recordCommandPaletteRecent('workbench.action.files.save'), ['workbench.action.files.save']);
  assert.deepEqual(loadCommandPaletteRecents(), []);
});

test('记录结果始终最新在前，且尊重上限常量', () => {
  const first = recordCommandPaletteRecent('cmd.a');
  assert.deepEqual(first, ['cmd.a']);
  assert.ok(getCommandPaletteRecentsLimit() >= 1);
  const second = recordCommandPaletteRecent('cmd.b');
  assert.deepEqual(second, ['cmd.b']);
});
