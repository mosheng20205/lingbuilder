import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WORKBENCH_THEME_PRESETS,
  WORKBENCH_ACCENT_COLORS,
  WORKBENCH_MOTION_PREFERENCES,
  isDarkTheme,
  applyWorkbenchAppearanceToDocument
} from '../src/services/ui/workbenchTheme';
import {
  SPRING_SNAPPY,
  SPRING_MODAL,
  SPRING_TOAST,
  EASE_MICRO
} from '../src/components/ui/motionPresets';

test('workbenchTheme exports 4 theme presets with correct dark/light classification', () => {
  const ids = WORKBENCH_THEME_PRESETS.map(p => p.id);
  assert.deepEqual(ids, ['dark', 'midnight', 'graphite', 'light']);

  assert.equal(isDarkTheme('dark'), true);
  assert.equal(isDarkTheme('midnight'), true);
  assert.equal(isDarkTheme('graphite'), true);
  assert.equal(isDarkTheme('light'), false);
  assert.equal(isDarkTheme(undefined), true);
  assert.equal(isDarkTheme(null), true);
});

test('workbenchTheme exports 4 accent color presets and 3 motion preferences', () => {
  const accentIds = WORKBENCH_ACCENT_COLORS.map(a => a.id);
  assert.deepEqual(accentIds, ['cobalt', 'indigo', 'emerald', 'amber']);

  const motionIds = WORKBENCH_MOTION_PREFERENCES.map(m => m.id);
  assert.deepEqual(motionIds, ['full', 'subtle', 'reduced']);
});

test('applyWorkbenchAppearanceToDocument updates class names and data attributes on body', () => {
  const mockClassList = new Set<string>();
  const mockAttrs = new Map<string, string>();

  const fakeBody = {
    classList: {
      toggle: (name: string, force?: boolean) => {
        if (force === undefined) {
          if (mockClassList.has(name)) mockClassList.delete(name);
          else mockClassList.add(name);
        } else if (force) {
          mockClassList.add(name);
        } else {
          mockClassList.delete(name);
        }
      }
    },
    setAttribute: (name: string, value: string) => mockAttrs.set(name, value)
  };

  const originalDoc = (globalThis as any).document;
  (globalThis as any).document = {
    body: fakeBody,
    documentElement: fakeBody
  };

  try {
    applyWorkbenchAppearanceToDocument({
      theme: 'midnight',
      accent: 'emerald',
      motion: 'subtle'
    });

    assert.equal(mockClassList.has('theme-dark'), true);
    assert.equal(mockClassList.has('theme-light'), false);
    assert.equal(mockAttrs.get('data-theme-preset'), 'midnight');
    assert.equal(mockAttrs.get('data-accent'), 'emerald');
    assert.equal(mockAttrs.get('data-motion'), 'subtle');

    applyWorkbenchAppearanceToDocument({
      theme: 'light',
      accent: 'amber',
      motion: 'reduced'
    });

    assert.equal(mockClassList.has('theme-dark'), false);
    assert.equal(mockClassList.has('theme-light'), true);
    assert.equal(mockAttrs.get('data-theme-preset'), 'light');
    assert.equal(mockAttrs.get('data-accent'), 'amber');
    assert.equal(mockAttrs.get('data-motion'), 'reduced');
  } finally {
    (globalThis as any).document = originalDoc;
  }
});

test('motionPresets exports valid spring and micro ease transitions', () => {
  assert.equal(SPRING_SNAPPY.type, 'spring');
  assert.equal(SPRING_MODAL.type, 'spring');
  assert.equal(SPRING_TOAST.type, 'spring');
  assert.equal(EASE_MICRO.type, 'tween');
});
