import assert from 'node:assert/strict';
import test from 'node:test';
import './dataGrid.test';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ListViewDesignerPreview from '../src/components/ListViewDesignerPreview';
import HeaderDesignerPreview from '../src/components/HeaderDesignerPreview';
import TabControlDesignerPreview from '../src/components/TabControlDesignerPreview';
import { hasLingCppEventHandler, selectControlEventTargetFile } from '../src/services/windowDesigner/controlEventTargetFile';
import { describeWindowSourceClobber } from '../src/services/windowDesigner/windowSourceClobber';
import { findLegacyWindowSourceFile } from '../src/services/windowDesigner/legacyWindowSource';
import { ensureLingCppControlEventHandler } from '../src/services/windowDesigner/controlEventCodeService';
import ListViewCollectionDialog from '../src/components/ListViewCollectionDialog';
import ToolbarButtonsDialog from '../src/components/ToolbarButtonsDialog';
import StatusBarPartsDialog from '../src/components/StatusBarPartsDialog';
import TabControlPagesDialog from '../src/components/TabControlPagesDialog';
import ImageListResourceEditor from '../src/components/ImageListResourceEditor';
import MenuBarItemsDialog from '../src/components/MenuBarItemsDialog';
import TreeViewCollectionDialog from '../src/components/TreeViewCollectionDialog';
import NewEmojiDesignerControlPreview, { toNewEmojiCssColor } from '../src/components/NewEmojiDesignerControlPreview';
import {
  CREATABLE_DESIGNER_CONTROL_TYPES,
  calculateDesignerFitScale,
  StatusBarDesignerPreview,
  TrackBarDesignerPreview,
  hasDedicatedControlPreview,
  parseStringListPropertyText
} from '../src/components/WpfDesigner';
import {
  buildControlHierarchy,
  canReparentControls,
  canReparentControl,
  getEffectiveControlState,
  getControlDescendantIds,
  normalizeControlHierarchy,
  orderControlsForDesignerPainting,
  reparentControl,
  reparentControls
} from '../src/services/windowDesigner/controlHierarchy';
import {
  createBlankWindow,
  getDesignerWindowContentOffset,
  getEventsForType,
  getPrimaryDesignerEventBinding,
  getPrimaryEventNameForType,
  getLingWindowSourceFilePath,
  getWindowDesignerAutosaveKey,
  getWindowDesignerSelectionKey,
  generateWindowXml,
  hasDesignerWindowMenu,
  normalizeWindowDesignerState,
  readWindowDesignerState,
  saveWindowDesignerSelection,
  saveWindowDesignerState
} from '../src/services/windowDesigner/windowDesignerService';
import { generateLingCppNativeWin32Project, type GenerateLingCppNativeWin32ProjectOptions } from '../src/services/windowDesigner/lingCppWin32Project';
import {
  anchorMaskToValue,
  anchorStretchPreviewRects,
  computeAnchoredRect,
  computeWindowMinimumClientSize,
  computeWindowScaledRects,
  isAnchorLayoutEnabledForProject,
  parseAnchorMask,
  ANCHOR_BOTTOM,
  ANCHOR_LEFT,
  ANCHOR_RIGHT,
  ANCHOR_TOP
} from '../src/services/windowDesigner/anchorLayout';
import { computeFlowLayoutRects, computeTableLayoutRects } from '../src/services/windowDesigner/flowTableLayout';
import { normalizeImageListResourcePath, normalizeImageListResourcePaths } from '../src/services/windowDesigner/imageListResourceModel';
import { generateNativeWin32Project } from '../src/services/windowDesigner/nativeWin32Project';
import { writeGeneratedProjectFiles } from '../src/services/windowDesigner/generatedProjectFileService';
import { LingControl, LingWindowModel, LingWindowProject } from '../src/services/windowDesigner/types';
import { WIN32_CONTROL_DEFINITIONS, createDefaultControlProperties, getCreatableWin32ControlDefinitions, getWin32ControlsForModule } from '../src/services/windowDesigner/win32ControlRegistry';
import { captureDesignerHotKey } from '../src/services/windowDesigner/hotKeyProperty';
import { findControlTagConflict, normalizeControlTagInteger, normalizeControlTagText, normalizeWindowControlTags } from '../src/services/windowDesigner/controlTagService';
import {
  createControlToolboxGroups,
  getControlToolboxModuleDisabledMessage,
  getDesignerModuleDisplayName,
  getModuleControlOwningModuleId,
  readControlToolboxExpansionState,
  resolveDesignerControlAddGate,
  saveControlToolboxExpansionState
} from '../src/services/windowDesigner/controlToolboxModel';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';

// new_emoji 真实清单在开发机仓库根 .lingbuilder/modules 下（与 newEmojiComponentCards.test.ts 同源）；
// 缺失时清单审计用例自动跳过，门禁单元用例不依赖它。
const REAL_NEW_EMOJI_MANIFEST_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.lingbuilder', 'modules', 'lingbuilder.new_emoji.ui', 'lingbuilder.module.json');
import { LIST_VIEW_ADVANCED_API } from '../src/services/modules/listViewApiCatalog';
import { EDGEVIEW_BROWSER_EVENTS } from '../src/services/modules/edgeViewBrowserEvents';
import type { InstalledModule } from '../src/services/modules/types';
import { getWindowEventHandlerName, WINDOW_EVENT_CATEGORIES, WINDOW_EVENT_DEFINITIONS } from '../src/services/windowDesigner/windowEventRegistry';
import { upgradeLegacyWindowEventHandlerSignature } from '../src/services/windowDesigner/windowEventHandlerMigration';
import {
  formatModuleDesignerEventParameters,
  upgradeLegacyModuleDesignerEventHandlerSignature
} from '../src/services/modules/moduleDesignerEventService';
import {
  getNewEmojiThemePreview,
  getNewEmojiUnsupportedControlDiagnostics,
  isNewEmojiTextInputControl
} from '../src/services/windowDesigner/newEmojiDesignerAdapter';
import {
  collectLingCppCommandCalls,
  getNativeUiBackendCommandContract,
  getUiBackendCommandDiagnostics,
  listNativeUiBackendCommandContracts,
  NEW_EMOJI_UI_BACKEND_ID,
  NEW_EMOJI_WIN32_BASIC_COMMANDS,
  NEW_EMOJI_WIN32_MENU_COMMANDS,
  registerNativeUiBackendCommandContract
} from '../src/services/windowDesigner/uiBackendCommandContract';
import { parseLingCpp } from '../src/services/lingCpp/parser';
import { getLingCppSemanticDiagnostics } from '../src/services/lingCpp/languageService';
import { createListViewPreviewModel } from '../src/services/windowDesigner/listViewPreviewModel';
import { createDesignerAssetService } from '../src/services/windowDesigner/designerAssetService';
import { createSolutionService } from '../src/services/solution/solutionService';
import {
  createWindowsExecutableIconService,
  generateWindowsExecutableResourceFile,
  getEmbeddedSiteContentType,
  getWindowEmbeddedSiteResourceSpecs,
  WINDOWS_EMBEDDED_SITE_MAX_FILE_BYTES,
  WINDOWS_EXECUTABLE_ICON_FILE,
  WINDOWS_EXECUTABLE_RESOURCE_FILE
} from '../src/services/windowDesigner/windowsExecutableIconService';
import {
  draftFromEmbeddedSite,
  embeddedSiteFromDraft,
  parseEmbeddedSiteFilesText,
  pickEmbeddedSiteEntry,
  validateEmbeddedSiteDraft
} from '../src/services/windowDesigner/embeddedSiteModel';
import { fetchDesignerImagePreviewBlob, getDesignerImagePreviewSource } from '../src/services/windowDesigner/designerAssetClient';

import {
  appendListViewColumn,
  applyListViewCellMatrix,
  moveListViewColumn,
  normalizeListViewColumns,
  normalizeListViewRows,
  parseListViewTabularText,
  removeListViewColumn,
  replaceListViewRowsFromMatrix
} from '../src/services/windowDesigner/listViewCollectionModel';
import {
  appendToolbarButton,
  duplicateToolbarButton,
  moveToolbarButton,
  normalizeToolbarButtons,
  removeToolbarButton
} from '../src/services/windowDesigner/toolbarButtonCollectionModel';
import {
  appendStatusBarPart,
  duplicateStatusBarPart,
  moveStatusBarPart,
  normalizeStatusBarParts,
  removeStatusBarPart
} from '../src/services/windowDesigner/statusBarPartCollectionModel';
import {
  appendTabControlPage,
  duplicateTabControlPage,
  getControlTabSlot,
  getTabContainerContentOffset,
  getSelectedTabPage,
  getTabControlPages,
  isControlOnSelectedTab,
  isNewEmojiTabsControl,
  isTabControlHeaderHidden,
  isTabContainerControl,
  moveTabControlPage,
  normalizeTabControlPages,
  removeTabControlPage
} from '../src/services/windowDesigner/tabControlModel';
import {
  appendTreeViewNode,
  deleteTreeViewNode,
  duplicateTreeViewNode,
  flattenTreeViewNodes,
  moveTreeViewNode,
  normalizeTreeViewNodes,
  reparentTreeViewNode,
  updateTreeViewNode
} from '../src/services/windowDesigner/treeViewCollectionModel';
import { CONTROL_FONT_FAMILY_OPTIONS, DEFAULT_CONTROL_FONT_FAMILY, getControlFontCssStyle } from '../src/services/windowDesigner/controlFont';
import {
  parseMenuBarItems,
  serializeMenuBarItems,
  validateMenuBarItems
} from '../src/services/windowDesigner/menuBarItemsModel';

test('designer fit scale remains bounded and repeatable at fractional DPI dimensions', () => {
  const first = calculateDesignerFitScale(1024.375, 768.625, 1200, 700);
  const second = calculateDesignerFitScale(1024.375, 768.625, 1200, 700);
  assert.equal(first, second);
  assert.ok(first >= 0.25 && first <= 1);
  assert.equal(calculateDesignerFitScale(200, 150, 4000, 3000), 0.25);
});

test('designer fit viewport reserves scrollbar gutter and observes content-box measurements', async () => {
  const source = await fs.readFile(path.resolve(import.meta.dirname, '../src/components/WpfDesigner.tsx'), 'utf8');
  const styles = await fs.readFile(path.resolve(import.meta.dirname, '../src/index.css'), 'utf8');
  assert.match(source, /wpf-designer-canvas-viewport/u);
  assert.match(source, /new ResizeObserver\(entries =>/u);
  assert.match(source, /contentRect\.width/u);
  assert.match(source, /lastViewportBox/u);
  assert.match(source, /getBoundingClientRect\(\)/u);
  assert.match(source, /updateFitScaleForViewport/u);
  assert.match(source, /boxSizing: 'border-box'/u);
  assert.match(styles, /\.wpf-designer-canvas-viewport[\s\S]*scrollbar-gutter:\s*stable both-edges/u);
  assert.match(styles, /\.wpf-designer-canvas-viewport[\s\S]*overflow-anchor:\s*none/u);
});

test('窗口源码路径跟随当前解决方案项目源码根目录', () => {
  assert.equal(
    getLingWindowSourceFilePath('src/datagrid-api-demo', 'Window2.xml', '自定义窗体2'),
    'src/datagrid-api-demo/自定义窗体2.lcpp'
  );
  assert.equal(
    getLingWindowSourceFilePath('examples\\demo\\src\\', 'Window3.xml', '自定义窗体3'),
    'examples/demo/src/自定义窗体3.lcpp'
  );
  assert.equal(getLingWindowSourceFilePath('.', '工具窗口.xml'), '工具窗口.lcpp');
});

test('工具栏按钮集合模型支持规范化、新增、复制、排序和删除', () => {
  const normalized = normalizeToolbarButtons([
    { id: 8, title: '保存', image: -1, style: 'button' },
    { id: '9', title: '选项', image: 2, style: 'dropdown' },
    { id: 10, title: '', image: -1, style: 'unknown' }
  ]);
  assert.deepEqual(normalized.map(button => [button.id, button.title, button.image, button.style]), [
    [8, '保存', -1, 'button'],
    [9, '选项', 2, 'dropdown'],
    [10, '', -1, 'button']
  ]);
  const appended = appendToolbarButton(normalized);
  assert.equal(appended.at(-1)?.id, 1);
  const duplicated = duplicateToolbarButton(appended, 0);
  assert.equal(duplicated[1].title, '保存 副本');
  assert.equal(new Set(duplicated.map(button => button.id)).size, duplicated.length);
  assert.equal(moveToolbarButton(duplicated, 1, 0)[0].title, '保存 副本');
  assert.equal(removeToolbarButton(duplicated, 1).length, duplicated.length - 1);
});

test('工具栏按钮弹窗显示完整字段、操作和窄屏布局', () => {
  const markup = renderToStaticMarkup(React.createElement(ToolbarButtonsDialog, {
    controlName: '主工具栏',
    value: [{ id: 1, title: '新建', image: -1, style: 'button' }],
    hasImageList: true,
    isDarkMode: true,
    onChange: () => undefined,
    onClose: () => undefined
  }));
  assert.match(markup, /编辑工具栏按钮/u);
  assert.match(markup, /新增按钮/u);
  assert.match(markup, /命令 ID/u);
  assert.match(markup, /图片编号/u);
  assert.match(markup, /普通按钮/u);
  assert.match(markup, /复制第 1 个工具栏按钮/u);
  assert.match(markup, /md:hidden/u);
  assert.match(markup, /工具栏_最后命令\(\)/u);
});

test('状态栏分区集合模型支持规范化、新增、复制、排序和删除', () => {
  const normalized = normalizeStatusBarParts([
    { title: '就绪', width: 120 },
    { label: '行 1，列 1', width: '180' }
  ]);
  assert.deepEqual(normalized, [
    { title: '就绪', width: 120 },
    { title: '行 1，列 1', width: 180 }
  ]);
  assert.deepEqual(normalizeStatusBarParts(['UTF-8']), [{ title: 'UTF-8', width: 120 }]);
  const appended = appendStatusBarPart(normalized);
  assert.equal(appended.at(-1)?.title, '分区 3');
  const duplicated = duplicateStatusBarPart(appended, 0);
  assert.equal(duplicated[1].title, '就绪 副本');
  assert.equal(moveStatusBarPart(duplicated, 1, 0)[0].title, '就绪 副本');
  assert.equal(removeStatusBarPart(duplicated, 1).length, duplicated.length - 1);
});

test('滑块和状态栏使用贴近 Win32 运行时的专用设计器预览', () => {
  const trackBar = {
    ...createControl('track-preview', undefined, 'TrackBar'),
    properties: { minimum: 0, maximum: 100, value: 50, tickFrequency: 10 }
  };
  const trackMarkup = renderToStaticMarkup(React.createElement(TrackBarDesignerPreview, { control: trackBar, isEnabled: true }));
  assert.equal(hasDedicatedControlPreview('TrackBar'), true);
  assert.match(trackMarkup, /滑块预览，当前值 50/u);
  assert.equal((trackMarkup.match(/top-\[58%\]/gu) || []).length, 11, '0 到 100、间隔 10 应显示 11 个刻度');
  assert.match(trackMarkup, /\* 0\.5/u, '滑块位置应由当前值映射到轨道中点');

  const statusBar = {
    ...createControl('status-preview', undefined, 'StatusBar'),
    foreground: '#FFFFFF',
    properties: {
      textAlign: 'center',
      parts: [{ title: '状态111', width: 120 }, { title: '状态222', width: 120 }, { title: '状态333', width: 120 }]
    }
  };
  const statusMarkup = renderToStaticMarkup(React.createElement(StatusBarDesignerPreview, { control: statusBar, isEnabled: true }));
  assert.match(statusMarkup, /状态栏预览，共 3 个分区/u);
  assert.match(statusMarkup, /flex-basis:120px/u);
  assert.match(statusMarkup, /flex-basis:0/u, 'Win32 的最后一个状态栏分区使用 -1，应填满剩余宽度而不是保留固定宽度');
  assert.match(statusMarkup, /rgba\(255, 255, 255, 0\.22\)/u, '设计器分隔线应与原生 owner-draw 的前景色混合规则一致');
});

test('状态栏分区弹窗显示完整字段、操作和窄屏布局', () => {
  const markup = renderToStaticMarkup(React.createElement(StatusBarPartsDialog, {
    controlName: '主状态栏',
    value: [{ title: '就绪', width: 120 }],
    isDarkMode: true,
    onChange: () => undefined,
    onClose: () => undefined
  }));
  assert.match(markup, /编辑状态栏分区/u);
  assert.match(markup, /新增分区/u);
  assert.match(markup, /文字/u);
  assert.match(markup, /宽度/u);
  assert.match(markup, /复制第 1 个状态栏分区/u);
  assert.match(markup, /md:hidden/u);
});

test('选项卡标签页集合模型支持规范化、新增、复制、排序和安全删除', () => {
  const normalized = normalizeTabControlPages([
    { id: 'general', title: '常规', image: -1 },
    { id: 'advanced', label: '高级', image: '2' }
  ]);
  assert.deepEqual(normalized, [
    { id: 'general', title: '常规', image: -1, icon: '', closable: true, disabled: false, pinned: false, loading: false, muted: false, alerting: false },
    { id: 'advanced', title: '高级', image: 2, icon: '', closable: true, disabled: false, pinned: false, loading: false, muted: false, alerting: false }
  ]);
  const appended = appendTabControlPage(normalized);
  assert.equal(appended.at(-1)?.id, 'page1');
  const duplicated = duplicateTabControlPage(appended, 0);
  assert.equal(duplicated[1].title, '常规 副本');
  assert.equal(new Set(duplicated.map(page => page.id)).size, duplicated.length);
  assert.equal(moveTabControlPage(duplicated, 1, 0)[0].title, '常规 副本');
  assert.equal(removeTabControlPage(duplicated, 1).length, duplicated.length - 1);
  assert.equal(removeTabControlPage([normalized[0]], 0).length, 1);
});

test('选项卡标签页弹窗显示完整字段、操作和窄屏布局', () => {
  const markup = renderToStaticMarkup(React.createElement(TabControlPagesDialog, {
    controlName: '主选项卡',
    value: [{ id: 'general', title: '常规', image: -1 }],
    hasImageList: true,
    isDarkMode: true,
    onChange: () => undefined,
    onClose: () => undefined
  }));
  assert.match(markup, /编辑标签页/u);
  assert.match(markup, /新增标签页/u);
  assert.match(markup, /页面 ID/u);
  assert.match(markup, /图片编号/u);
  assert.match(markup, /复制第 1 个标签页/u);
  assert.match(markup, /md:hidden/u);
  assert.match(markup, /至少保留一个标签页/u);
  assert.match(markup, /aria-label="删除第 1 个标签页"[^>]*disabled/u);
});

test('窗口菜单栏集合模型兼容旧的逗号存储格式', () => {
  const items = parseMenuBarItems(' 文件, 编辑,  帮助 ');
  assert.deepEqual(items, ['文件', '编辑', '帮助']);
  assert.equal(serializeMenuBarItems(items), '文件, 编辑, 帮助');
  assert.equal(validateMenuBarItems(items), null);
  assert.match(validateMenuBarItems(['文件,导入']) || '', /英文逗号/u);
});

test('窗口菜单栏只保留旧项目兼容，不再提供新增入口', () => {
  assert.equal(CREATABLE_DESIGNER_CONTROL_TYPES.map(String).includes('MenuBar'), false);
  assert.ok(CREATABLE_DESIGNER_CONTROL_TYPES.includes('ToolBar'));
});

test('控件工具箱按注册模块分为基础、高级、浏览器和 New_Emoji', () => {
  const normalGroups = createControlToolboxGroups(CREATABLE_DESIGNER_CONTROL_TYPES, false);
  assert.deepEqual(normalGroups.map(group => group.id), ['basic', 'advanced', 'browser', 'new-emoji']);
  assert.ok(normalGroups.find(group => group.id === 'basic')?.controlTypes.includes('Button'));
  assert.ok(normalGroups.find(group => group.id === 'advanced')?.controlTypes.includes('ListView'));
  assert.ok(normalGroups.find(group => group.id === 'browser')?.controlTypes.includes('EdgeBrowser'));
  assert.ok(normalGroups.find(group => group.id === 'browser')?.controlTypes.includes('CefBrowser'));
  assert.deepEqual(normalGroups.find(group => group.id === 'new-emoji')?.controlTypes, []);

  const newEmojiGroups = createControlToolboxGroups(CREATABLE_DESIGNER_CONTROL_TYPES, true);
  assert.ok(newEmojiGroups.find(group => group.id === 'new-emoji')?.controlTypes.includes('Button'));
  assert.ok(!newEmojiGroups.find(group => group.id === 'basic')?.controlTypes.includes('Button'));
  assert.ok(newEmojiGroups.find(group => group.id === 'basic')?.controlTypes.includes('ComboBox'));
});

test('CEF3无头浏览器是可在设计器创建的非可视资源，并与 CefBrowser 同落浏览器组', () => {
  assert.ok(CREATABLE_DESIGNER_CONTROL_TYPES.includes('CefHeadlessBrowser'));
  const definition = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'CefHeadlessBrowser');
  assert.ok(definition, '注册表缺少 CefHeadlessBrowser');
  assert.equal(definition!.isVisual, false);
  assert.equal(definition!.category, '非可视');
  assert.equal(definition!.moduleId, 'lingbuilder.cef3.browser');
  assert.deepEqual(definition!.events, [], '一期不派发事件，不得声明事件');
  // 持久化字段名与 EdgeView 无头组件同口径（instanceId / autoStart / proxyServer），
  // 视口宽高是 CEF OSR 专有；两个引擎的编号口径不一致会让用户在同一项目里面对两套惯例。
  assert.deepEqual(
    definition!.properties.map(item => item.key),
    ['ownerWindowId', 'instanceId', 'url', 'cacheDir', 'proxyServer', 'viewWidth', 'viewHeight', 'autoStart']
  );
  const browserGroup = createControlToolboxGroups(CREATABLE_DESIGNER_CONTROL_TYPES, false)
    .find(group => group.id === 'browser');
  assert.ok(browserGroup?.controlTypes.includes('CefBrowser'));
  assert.ok(browserGroup?.controlTypes.includes('CefHeadlessBrowser'), '无头组件必须与 CefBrowser 同组，不得新建分组');
});

test('控件工具箱的未启用提示使用中文分组名而非内部模块 ID', () => {
  assert.equal(
    getControlToolboxModuleDisabledMessage('lingbuilder.win32.common-controls'),
    '需要启用高级控件模块'
  );
  assert.equal(
    getControlToolboxModuleDisabledMessage('unknown.module'),
    '当前项目未启用此控件所需模块'
  );
});

test('控件工具箱展开状态按项目保存并安全回退默认值', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); }
  };
  const initial = readControlToolboxExpansionState('project-a', storage);
  assert.equal(initial.basic, true);
  assert.equal(initial.advanced, false);
  saveControlToolboxExpansionState('project-a', { ...initial, advanced: true }, storage);
  assert.equal(readControlToolboxExpansionState('project-a', storage).advanced, true);
  assert.equal(readControlToolboxExpansionState('project-b', storage).advanced, false);
});

test('窗口菜单栏属性使用独立集合编辑弹窗', () => {
  const markup = renderToStaticMarkup(React.createElement(MenuBarItemsDialog, {
    controlName: '窗口菜单栏',
    value: '文件, 编辑, 帮助',
    isDarkMode: true,
    onSave: () => undefined,
    onClose: () => undefined
  }));
  assert.match(markup, /编辑菜单项/u);
  assert.match(markup, /3 个菜单项/u);
  assert.match(markup, /保存修改/u);
});

test('调试输出支持英文逗号分隔的任意数量异构参数', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'variadic-debug-output',
    name: '多参数调试输出',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '', controls: [] }]
  };
  const source = `类 主窗口
    事件 创建完毕()
        调试输出("当前选择项", 控件_取选择项("列表框_tab"), 真, 3)
    结束
结束类`;
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /调试输出\(L"当前选择项", 控件_取选择项\(L"列表框_tab"\), true, 3\);/u);
  assert.match(cpp, /template <typename\.\.\. Args> void 调试输出\(const Args&\.\.\. args\)/u);
  assert.match(cpp, /if \(!first\) output \+= L", ";/u);
});

test('单精度小数型生成 C++ float 并补字面量 f 后缀，小数型/双精度小数型保持 double', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'single-precision-float-type',
    name: '单精度浮点类型',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '', controls: [] }]
  };
  const mainSource = [
    '类 主窗口',
    '    单精度小数型 成员比例 = 1.5',
    '    单精度小数型 取比例(单精度小数型 输入值)',
    '        局部 单精度小数型 局部值 = 2.5',
    '        局部 小数型 双精度值 = 3.5',
    '        局部 双精度小数型 显式双精度 = 4.5',
    '        返回 局部值 + 输入值',
    '    结束',
    '结束类'
  ].join('\n');
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSources: [
      { filePath: 'src/MainWindow.lcpp', sourceCode: mainSource },
      { filePath: 'src/项目全局变量.lcpp', sourceCode: '常量 单精度小数型 比例 = 0.5' }
    ]
  });
  assert.deepEqual(generated.blockingDiagnostics, []);
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /inline constexpr float 比例 = 0\.5f;/u);
  assert.match(cpp, /float 成员比例 = 1\.5f;/u);
  assert.match(cpp, /float 取比例\(float 输入值/u);
  assert.match(cpp, /float 局部值 = 2\.5f;/u);
  assert.match(cpp, /double 双精度值 = 3\.5;/u);
  assert.match(cpp, /double 显式双精度 = 4\.5;/u);
});

test('空窗口使用与 ControlSpec 同步的类型安全占位项', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'empty-window-control-spec',
    name: '空窗口占位测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', controls: []
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口\n结束类\n'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  const placeholder = cpp.split('\n').find(line => line.includes('{ 0, 0, L"Label", L"", L""')) || '';

  assert.match(placeholder, /12, L"Microsoft YaHei UI", false, false, false/u);
  assert.doesNotMatch(placeholder, /12, 0, 0, RGB/u);
  assert.match(cpp, /g_controls_0, 0,/u);
});

test('F5 生成文件落盘会创建嵌套的 LCPP 源码目录', async () => {
  const outputRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-generated-files-'));
  try {
    const relativePath = 'lcpp-sources/src/cef3-2/MainWindow.lcpp';
    await writeGeneratedProjectFiles(outputRoot, [{ relativePath, content: '类 主窗口\n结束类\n' }]);
    assert.equal(await fs.readFile(path.join(outputRoot, relativePath), 'utf8'), '类 主窗口\n结束类\n');
    await assert.rejects(
      writeGeneratedProjectFiles(outputRoot, [{ relativePath: '../outside.lcpp', content: '' }]),
      /生成文件路径不安全/u
    );
  } finally {
    await fs.rm(outputRoot, { recursive: true, force: true });
  }
});

test('普通空窗口不会尝试初始化未使用的 CEF3 运行时', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'empty-window-no-cef-log',
    name: '空窗口 CEF 日志测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', controls: []
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口\n结束类\n'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  const createStart = cpp.indexOf('int CEF3_创建(const wchar_t* controlName)');
  if (createStart < 0) {
    // 运行时按模块裁剪后，未启用 CEF3 的项目连浏览器族运行时都不生成，
    // 「不会初始化未使用运行时」由更强的保证（整个函数不存在）满足。
    assert.ok(!cpp.includes('CefInitialize'));
    return;
  }
  const createFunction = cpp.slice(createStart, cpp.indexOf('int CEF3_创建单个'));

  assert.ok(createFunction.indexOf('if (!hasTarget) return 0;') < createFunction.indexOf('#if LINGBUILDER_CEF3_AVAILABLE'));
  assert.match(createFunction, /IsType\(control, L"CefBrowser"\)/u);
});

test('CEF3浏览器「禁用 GPU 加速」属性在 CEF 初始化前追加开关', () => {
  const module: InstalledModule = {
    manifest: BUILTIN_MODULES.find(item => item.id === 'lingbuilder.cef3.browser')!,
    installPath: 'builtin://lingbuilder.cef3.browser',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'cef3-disable-gpu-property',
    name: 'CEF3 禁用 GPU 属性测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', controls: [{
        id: 'browser_main', type: 'CefBrowser', name: '浏览器1', content: '', x: 0, y: 0,
        width: 480, height: 320, background: '#fff', foreground: '#000',
        fontSize: 14, isEnabled: true, visibility: 'Visible',
        properties: { url: 'about:blank', disableGpu: true },
        events: {}
      }]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口\n结束类\n',
    enabledModules: [module]
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /DecodeControlRecords\(control\.data2, 6\)/u);
  assert.match(cpp, /records\[0\]\[5\] == L"1"/u);
  assert.match(cpp, /LB_CEF3_SetCommandLineSwitch\(L"", L"disable-gpu", L""\)/u);
  assert.match(cpp, /LB_CEF3_SetCommandLineSwitch\(L"", L"disable-gpu-compositing", L""\)/u);
  assert.ok(
    cpp.indexOf('LB_CEF3_SetCommandLineSwitch(L"", L"disable-gpu", L"")') < cpp.indexOf('const int bridgeResult = LB_CEF3_Initialize'),
    'GPU 开关必须在 LB_CEF3_Initialize 之前追加'
  );
});

test('CEF3浏览器未勾选禁用 GPU 时保持默认行为（按 6→5→4 槽回退解码）', () => {
  const module: InstalledModule = {
    manifest: BUILTIN_MODULES.find(item => item.id === 'lingbuilder.cef3.browser')!,
    installPath: 'builtin://lingbuilder.cef3.browser',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'cef3-gpu-default-off',
    name: 'CEF3 GPU 默认关闭测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', controls: [{
        id: 'browser_main', type: 'CefBrowser', name: '浏览器1', content: '', x: 0, y: 0,
        width: 480, height: 320, background: '#fff', foreground: '#000',
        fontSize: 14, isEnabled: true, visibility: 'Visible',
        properties: { url: 'about:blank' },
        events: {}
      }]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口\n结束类\n',
    enabledModules: [module]
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /DecodeControlRecords\(control\.data2, 6\)/u);
  assert.match(cpp, /if \(records\.empty\(\)\) records = DecodeControlRecords\(control\.data2, 5\);/u);
  assert.match(cpp, /if \(records\[0\]\.size\(\) > 5 && records\[0\]\[5\] == L"1"\) disableGpu = true;/u);
});

test('普通 Win32 运行窗口只执行一次标准显示且不切换置顶或延迟抢焦点', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'stable-window-activation',
    name: '窗口启动稳定性测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', controls: []
    }]
  };
  const lingCpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口\n结束类\n'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  const openWindow = lingCpp.slice(lingCpp.indexOf('HWND Open('), lingCpp.indexOf('void AttachPropertyPage'));
  const legacyCpp = generateNativeWin32Project(project).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(openWindow, /SetWindowPos\(hwnd_, nullptr,[\s\S]*ShowWindow\(hwnd_, showCommand\);\s*UpdateWindow\(hwnd_\);/u);
  assert.doesNotMatch(openWindow, /HWND_(?:TOPMOST|NOTOPMOST)|SetForegroundWindow|BringWindowToTop|SetFocus|SetTimer/u);
  assert.doesNotMatch(lingCpp, /0x4C42/u);
  assert.match(legacyCpp, /ShowWindow\(hwnd, showCommand\);\s*UpdateWindow\(hwnd\);\s*return hwnd;/u);
  assert.doesNotMatch(legacyCpp, /HWND_(?:TOPMOST|NOTOPMOST)|SetForegroundWindow\(hwnd\)|BringWindowToTop\(hwnd\)|SetFocus\(hwnd\)/u);
});

test('F5 后台启动的普通 Win32 启动窗口在消息循环前执行一次前台激活', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'f5-start-window-foreground',
    name: '启动窗口前台激活测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', controls: []
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口\n结束类\n'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  const winMainStart = cpp.indexOf('int WINAPI wWinMain');
  // cron 守护模式（--lingbuilder-cron-daemon）下启动窗口以 SW_HIDE 创建且不抢前台；
  // 普通启动路径仍是 OpenGeneratedWindow(...) → EnsureStartWindowForeground(...) → 消息循环 的顺序。
  const createCall = cpp.indexOf('OpenGeneratedWindow(g_startWindowIndex, g_lingbuilderCronDaemonMode ? SW_HIDE : showCommand)', winMainStart);
  const activationCall = cpp.indexOf('EnsureStartWindowForeground(startWindow, showCommand);', winMainStart);
  const messageLoop = cpp.indexOf('while (GetMessageW', winMainStart);

  assert.match(cpp, /static void EnsureStartWindowForeground\(HWND hwnd, int showCommand\)/u);
  assert.match(cpp, /AttachThreadInput\(currentThreadId, foregroundThreadId, TRUE\)/u);
  assert.match(cpp, /AttachThreadInput\(currentThreadId, foregroundThreadId, FALSE\)/u);
  assert.match(cpp, /SetWindowPos\(hwnd, HWND_TOPMOST,[\s\S]*?SetWindowPos\(hwnd, HWND_NOTOPMOST/u);
  assert.match(cpp, /SetForegroundWindow\(hwnd\);\s*SetActiveWindow\(hwnd\);\s*SetFocus\(hwnd\);/u);
  assert.ok(winMainStart >= 0 && createCall >= 0 && activationCall > createCall, '激活调用必须在启动窗口创建（含创建完毕处理器）之后');
  assert.ok(messageLoop > activationCall, '激活调用必须在进入消息循环之前完成');
  assert.ok(cpp.indexOf('EnsureStartWindowForeground(startWindow, showCommand);', activationCall + 1) < 0, '激活只允许执行一次，不得恢复延时定时器或重复抢焦点');
  assert.match(cpp, /showCommand == SW_HIDE \|\| showCommand == SW_SHOWMINIMIZED[\s\S]*?showCommand == SW_SHOWNA/u);
  const helperStart = cpp.indexOf('static void EnsureStartWindowForeground');
  const helperEnd = cpp.indexOf('int WINAPI wWinMain', helperStart);
  assert.doesNotMatch(cpp.slice(helperStart, helperEnd), /SetTimer/u);
  const openWindow = cpp.slice(cpp.indexOf('HWND Open('), cpp.indexOf('void AttachPropertyPage'));
  assert.doesNotMatch(openWindow, /EnsureStartWindowForeground|SetForegroundWindow|HWND_TOPMOST/u);
});

test('F5 启动窗口固定为项目 startupWindowId，不跟随设计器当前预览窗口', () => {
  const windows = [
    { id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '登录窗口', width: 640, height: 480, background: '#202028', description: '', controls: [] },
    { id: 'home', fileName: 'Window2.xml', className: '自定义窗体2', title: '主页窗口', width: 640, height: 480, background: '#202028', description: '', controls: [] }
  ];
  const source = `类 主窗口
    事件 创建完毕()
        打开窗口(自定义窗体2)
    结束
结束类

类 自定义窗体2 : 公开 窗体
公开:
    事件 _自定义窗体2_创建完毕()
        调试输出("主页窗口载入")
    结束
结束类`;
  const toCpp = (project: LingWindowProject, options: GenerateLingCppNativeWin32ProjectOptions) =>
    generateLingCppNativeWin32Project(project, options).files
      .reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  // 设计器活动窗口/编辑源码都是主窗口，但启动窗口定义为主页窗口：exe 必须先开主页窗口。
  const fixedProject: LingWindowProject = { schemaVersion: 2, id: 'startup-window-fixed', name: '启动窗口固定', startupWindowId: 'home', windows };
  const startupCpp = toCpp(fixedProject, { activeWindowId: 'main', lingCppSourceCode: source });
  assert.match(startupCpp, /static const int g_startWindowIndex = 1;/u);
  assert.deepEqual(generateLingCppNativeWin32Project(fixedProject, {
    activeWindowId: 'main',
    lingCppSourceCode: source
  }).blockingDiagnostics, []);

  // startupWindowId 失效（指向已删除窗口）或旧项目缺省时回退第一个窗口。
  const fallbackCpp = toCpp(
    { schemaVersion: 2, id: 'startup-window-fallback', name: '启动窗口回退', startupWindowId: 'missing', windows },
    { activeWindowId: 'main', lingCppSourceCode: source }
  );
  assert.match(fallbackCpp, /static const int g_startWindowIndex = 0;/u);
  const legacyCpp = toCpp(
    { schemaVersion: 2, id: 'startup-window-legacy', name: '旧项目无启动窗口', windows },
    { activeWindowId: 'main', lingCppSourceCode: source }
  );
  assert.match(legacyCpp, /static const int g_startWindowIndex = 0;/u);
});

test('设计器归一化为缺省或失效的启动窗口回落第一个窗口并保留有效值', () => {
  const windows = [
    { id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '登录窗口', width: 640, height: 480, background: '#202028', description: '', controls: [] },
    { id: 'home', fileName: 'Window2.xml', className: '自定义窗体2', title: '主页窗口', width: 640, height: 480, background: '#202028', description: '', controls: [] }
  ];
  const normalize = (project: LingWindowProject) => normalizeWindowDesignerState({
    project,
    activeWindowId: 'main',
    selectedControlId: null
  });

  const defaulted = normalize({ schemaVersion: 2, id: 'startup-normalize-default', name: '启动窗口缺省', windows });
  assert.equal(defaulted.project.startupWindowId, 'main');

  const invalid = normalize({ schemaVersion: 2, id: 'startup-normalize-invalid', name: '启动窗口失效', startupWindowId: 'missing', windows });
  assert.equal(invalid.project.startupWindowId, 'main');

  const kept = normalize({ schemaVersion: 2, id: 'startup-normalize-kept', name: '启动窗口有效', startupWindowId: 'home', windows });
  assert.equal(kept.project.startupWindowId, 'home');
});

function createControl(id: string, parentId?: string, type: LingControl['type'] = 'Button'): LingControl {
  return {
    id,
    parentId,
    type,
    name: id,
    content: id,
    width: 100,
    height: 30,
    x: 0,
    y: 0,
    fontSize: 12,
    background: 'transparent',
    foreground: '#ffffff',
    isEnabled: true,
    visibility: 'Visible'
  };
}

test('控件标记保持可空、文本精确匹配且整数 0 与负数有效', () => {
  assert.equal(normalizeControlTagText('  确认  '), '确认');
  assert.equal(normalizeControlTagText('   '), undefined);
  assert.equal(normalizeControlTagInteger(0), 0);
  assert.equal(normalizeControlTagInteger(-1001), -1001);
  assert.equal(normalizeControlTagInteger(2147483648), undefined);

  const first = { ...createControl('first'), name: '按钮一', tagText: '确认', tagInteger: 0 };
  const duplicate = { ...createControl('duplicate'), name: '按钮二', tagText: '确认', tagInteger: 0 };
  const otherType = { ...createControl('other', undefined, 'TextBox'), name: '编辑框一', tagText: '确认', tagInteger: 0 };
  assert.equal(findControlTagConflict([first, duplicate, otherType], duplicate.id, 'text', duplicate.tagText)?.controlId, first.id);
  assert.equal(findControlTagConflict([first, duplicate, otherType], otherType.id, 'text', otherType.tagText), undefined);
  const normalized = normalizeWindowControlTags([first, duplicate, otherType]);
  assert.equal(normalized.controls[0].tagInteger, 0);
  assert.equal(normalized.controls[1].tagText, undefined);
  assert.equal(normalized.controls[1].tagInteger, undefined);
  assert.equal(normalized.controls[2].tagText, '确认');
  assert.equal(normalized.warnings.length, 2);
});

test('设计器状态持久化标记且旧项目不升级 schema', () => {
  const tagged = { ...createControl('tagged'), tagText: '  确认  ', tagInteger: -1 };
  const legacy = createControl('legacy', undefined, 'TextBox');
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'tag-project',
    name: '标记项目',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#fff', description: '', controls: [tagged, legacy] }]
  };
  const state = normalizeWindowDesignerState({ project, activeWindowId: 'main', selectedControlId: 'tagged' });
  assert.equal(state.project.schemaVersion, 2);
  assert.equal(state.project.windows[0].controls[0].tagText, '确认');
  assert.equal(state.project.windows[0].controls[0].tagInteger, -1);
  assert.equal(Object.hasOwn(state.project.windows[0].controls[1], 'tagText'), false);
  const xml = generateWindowXml(state.project.windows[0]);
  assert.match(xml, /标记文本="确认"/u);
  assert.match(xml, /标记整数="-1"/u);
});

test('控件字体属性迁移、下拉选项、预览和 Win32 生成保持一致', () => {
  const legacyControl = createControl('legacy-label', undefined, 'Label');
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'font-project',
    name: '字体项目',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#ffffff', description: '', controls: [legacyControl]
    }]
  };
  const migrated = normalizeWindowDesignerState({ project, activeWindowId: 'main', selectedControlId: legacyControl.id });
  const migratedControl = migrated.project.windows[0].controls[0];
  assert.equal(migratedControl.fontFamily, DEFAULT_CONTROL_FONT_FAMILY);
  assert.equal(migratedControl.fontBold, false);
  assert.equal(migratedControl.fontItalic, false);
  assert.equal(migratedControl.fontUnderline, false);
  assert.ok(CONTROL_FONT_FAMILY_OPTIONS.some(option => option.value === 'Microsoft YaHei UI' && option.label === '微软雅黑 UI'));

  const styledControl: LingControl = {
    ...migratedControl,
    fontFamily: 'KaiTi',
    fontSize: 18,
    fontBold: true,
    fontItalic: true,
    fontUnderline: true
  };
  assert.deepEqual(getControlFontCssStyle(styledControl), {
    fontFamily: '"KaiTi", sans-serif', fontSize: '18px', fontWeight: 700, fontStyle: 'italic', textDecoration: 'underline'
  });
  const cpp = generateLingCppNativeWin32Project({ ...project, windows: [{ ...project.windows[0], controls: [styledControl] }] }, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /CreateControlFont\(const wchar_t\* family, int cssPx, bool bold, bool italic, bool underline/u);
  assert.match(cpp, /bold \? FW_BOLD : FW_NORMAL/u);
  assert.match(cpp, /italic \? TRUE : FALSE, underline \? TRUE : FALSE/u);
  assert.match(cpp, /L"KaiTi", true, true, true/u);
});

test('IP 地址框在设计器和原生运行时应用颜色、垂直对齐与边框', () => {
  const definition = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'IPAddress');
  assert.ok(definition);
  const properties = new Map(definition.properties.map(property => [property.key, property]));
  assert.deepEqual(properties.get('verticalAlign')?.options?.map(option => [option.value, option.label]), [
    ['top', '顶部对齐'], ['center', '居中'], ['bottom', '底部对齐']
  ]);
  assert.equal(properties.get('verticalAlign')?.defaultValue, 'center');
  assert.deepEqual(
    [properties.get('borderWidth')?.defaultValue, properties.get('borderWidth')?.min, properties.get('borderWidth')?.max],
    [1, 0, 8]
  );
  assert.equal(properties.get('borderColor')?.defaultValue, '#64748B');
  assert.deepEqual(createDefaultControlProperties('IPAddress'), {
    address: '127.0.0.1', verticalAlign: 'center', borderWidth: 1, borderColor: '#64748B', toolTip: '', toolTipDelay: 500
  });
  const ipAddress = {
    ...createControl('ip-address', undefined, 'IPAddress'),
    content: '192.168.1.8',
    background: '#123456',
    foreground: '#FEDCBA',
    properties: { address: '192.168.1.8', verticalAlign: 'bottom', borderWidth: 3, borderColor: '#0EA5E9' }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'ip-address-colors',
    name: 'IP 地址框颜色',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#ffffff', description: '', controls: [ipAddress]
    }]
  };

  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"IPAddress"[^\n]+RGB\(18, 52, 86\), false, RGB\(254, 220, 186\)/u);
  assert.match(cpp, /IsType\(\*control, L"IPAddress"\)[\s\S]+message == WM_CTLCOLOREDIT/u);
  assert.match(cpp, /SetTextColor\(hdc, control->foreground\);[\s\S]+SetBkColor\(hdc, control->background\);/u);
  assert.match(cpp, /void PaintIPAddressChrome\(HWND hwnd, HDC hdc/u);
  assert.match(cpp, /CombineRgn\(backgroundRegion, backgroundRegion, fieldRegion, RGN_DIFF\)/u);
  assert.match(cpp, /DrawTextW\(hdc, L"\.", 1, &separatorRect/u);
  assert.match(cpp, /L"IPAddress"[^\n]+3, RGB\(14, 165, 233\)[^\n]+L"bottom"/u);
  assert.match(cpp, /void LayoutIPAddressFields\(HWND hwnd/u);
  assert.match(cpp, /TextEquals\(control.option1, L"bottom"\)/u);
  assert.match(cpp, /void LayoutIPAddressControl\(const ControlSpec& control, RuntimeControl& runtime\)/u);
  assert.match(cpp, /static LRESULT CALLBACK IPAddressFrameSubclassProc/u);
  assert.match(cpp, /CreateSolidBrush\(self->ResolveBorderColor\(\*control, \*runtime\)\)/u);
  assert.match(cpp, /InflateRect\(&contentRect, -borderWidth, -borderWidth\)/u);
  assert.match(cpp, /IsType\(control, L"IPAddress"\) \? IPAddressFrameSubclassProc/u);
  assert.match(cpp, /LayoutIPAddressControl\(control, runtime\)/u);
  assert.match(cpp, /message == WM_SIZE \|\| message == WM_SETFONT/u);
  assert.match(cpp, /self->PaintIPAddressChrome\(hwnd, hdc, \*control, \*runtime\)/u);
});

test('超链接控件点击或按回车时打开已配置的链接并继续分发事件', () => {
  const hyperlink = {
    ...createControl('hyperlink', undefined, 'SysLink'),
    content: '打开官网',
    properties: { url: 'https://lingbuilder.example/docs' },
    events: { Click: '_hyperlink_被单击' }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'hyperlink-navigation',
    name: '超链接导航',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#ffffff', description: '', controls: [hyperlink]
    }]
  };

  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"SysLink"[^\n]+L"https:\/\/lingbuilder\.example\/docs"/u);
  assert.match(cpp, /header->code == NM_CLICK \|\| header->code == NM_RETURN/u);
  assert.match(cpp, /link && link->item\.szUrl\[0\] \? link->item\.szUrl : control->data/u);
  assert.match(cpp, /ShellExecuteW\(hwnd_, L"open", target, nullptr, nullptr, SW_SHOWNORMAL\);/u);
  const hyperlinkHandler = cpp.indexOf('header->code == NM_CLICK || header->code == NM_RETURN');
  assert.ok(cpp.indexOf('ShellExecuteW(hwnd_, L"open", target', hyperlinkHandler) < cpp.indexOf('DispatchLingEvent(*control, L"Click");', hyperlinkHandler));
});

test('图片选择资源复制到项目 assets 并可同步到构建与导出目录', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-designer-assets-'));
  try {
    const sourceDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-image-source-'));
    const source = path.join(sourceDirectory, '封面.png');
    const iconSource = path.join(sourceDirectory, '应用.ico');
    const animationSource = path.join(sourceDirectory, '加载动画.avi');
    await fs.writeFile(source, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    await fs.writeFile(iconSource, Buffer.from([0x00, 0x00, 0x01, 0x00]));
    await fs.writeFile(animationSource, Buffer.from('RIFF-AVI '));
    const service = createDesignerAssetService(workspace);
    const projectRef = {
      id: 'demo', name: '演示', type: 'visual-cpp' as const,
      sourceRoot: 'src/demo', configRoot: 'config/demo', designerPath: '.lingbuilder/projects/demo/window-designer.json'
    };

    const imported = await service.importImage(projectRef, source);
    assert.equal(imported.relativePath, 'assets/demo/封面.png');
    assert.deepEqual((await service.readImage(projectRef, imported.relativePath)).bytes, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const importedIcon = await service.importImage(projectRef, iconSource);
    assert.equal(importedIcon.relativePath, 'assets/demo/应用.ico');
    assert.equal((await service.readImage(projectRef, importedIcon.relativePath)).mimeType, 'image/x-icon');
    const importedAnimation = await service.importAnimation(projectRef, animationSource);
    assert.equal(importedAnimation.relativePath, 'assets/demo/加载动画.avi');
    await assert.rejects(() => service.importAnimation(projectRef, source), /仅支持 AVI/u);
    const listedImages = await service.listProjectImages(projectRef);
    assert.equal(listedImages.length, 2);
    assert.deepEqual(
      new Set(listedImages.map(image => image.relativePath)),
      new Set(['assets/demo/封面.png', 'assets/demo/应用.ico'])
    );
    assert.ok(listedImages.every(image => image.size === 4));

    const buildDir = path.join(workspace, '.lingbuilder-build', 'demo', 'bin');
    const exportDir = path.join(workspace, 'generated', 'cpp', 'demo');
    await service.copyProjectAssets(projectRef, [buildDir, exportDir]);
    assert.deepEqual(await fs.readFile(path.join(buildDir, 'assets', 'demo', '封面.png')), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    assert.deepEqual(await fs.readFile(path.join(exportDir, 'assets', 'demo', '封面.png')), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    assert.deepEqual(await fs.readFile(path.join(buildDir, 'assets', 'demo', '应用.ico')), Buffer.from([0x00, 0x00, 0x01, 0x00]));
    assert.deepEqual(await fs.readFile(path.join(buildDir, 'assets', 'demo', '加载动画.avi')), Buffer.from('RIFF-AVI '));
    assert.match(getDesignerImagePreviewSource('demo', imported.relativePath), /^\/api\/window-designer\/assets\/content\?/u);
    assert.equal(getDesignerImagePreviewSource('demo', 'https://example.com/cover.png'), 'https://example.com/cover.png');

    await fs.rm(sourceDirectory, { recursive: true, force: true });
  } finally {
    await fs.rm(workspace, { recursive: true, force: true });
  }
});

test('图片资源预览先通过受控 fetch 读取 Blob 并保留服务端错误', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });

  let requestedUrl = '';
  globalThis.fetch = (async (input: string | URL | Request) => {
    requestedUrl = String(input);
    return new Response(Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
      status: 200,
      headers: { 'Content-Type': 'image/png; charset=binary' }
    });
  }) as typeof fetch;
  const blob = await fetchDesignerImagePreviewBlob('demo', 'assets/demo/封面.png');
  assert.equal(blob.type, 'image/png;charset=binary');
  assert.equal(blob.size, 4);
  assert.match(requestedUrl, /^\/api\/window-designer\/assets\/content\?/u);

  globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'LingBuilder 本地会话无效或缺失。' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' }
  })) as typeof fetch;
  await assert.rejects(
    () => fetchDesignerImagePreviewBlob('demo', 'assets/demo/封面.png'),
    /本地会话无效或缺失/u
  );
});

test('设计器标题区偏移只在真实菜单存在时增加菜单栏高度', () => {
  const withoutMenu = { menuItems: undefined };
  const withMenu = { menuItems: '文件, 编辑' };
  const blankMenu = { menuItems: ' ,  ' };

  assert.equal(hasDesignerWindowMenu(withoutMenu), false);
  assert.equal(hasDesignerWindowMenu(blankMenu), false);
  assert.equal(getDesignerWindowContentOffset(withoutMenu), 28);
  assert.equal(getDesignerWindowContentOffset(blankMenu), 28);
  assert.equal(hasDesignerWindowMenu(withMenu), true);
  assert.equal(getDesignerWindowContentOffset(withMenu), 52);
});

test('双击默认事件保留自定义处理器且菜单项稳定使用 Select', () => {
  const window: LingWindowModel = {
    id: 'main',
    fileName: '主窗口.xml',
    className: '主窗口',
    title: '主窗口',
    width: 640,
    height: 480,
    background: '#202028',
    description: '',
    controls: [],
    menuItems: '文件',
    menuEvents: { Item_0: '_主窗口_打开自定义菜单' }
  };
  const button = {
    ...createControl('confirm'),
    name: '确认按钮',
    events: { Click: '_确认按钮_保存自定义数据' }
  };
  const menuItem = {
    ...createControl('__window_menu_item_0__'),
    type: 'MenuItem' as LingControl['type'],
    name: '文件',
    events: { Select: '_不应覆盖窗口菜单绑定' }
  };

  assert.deepEqual(getPrimaryDesignerEventBinding(button, window), {
    eventName: 'Click',
    handlerName: '_确认按钮_保存自定义数据'
  });
  assert.deepEqual(getPrimaryDesignerEventBinding(button, window, {
    type: 'Button',
    label: '按钮 Button',
    defaultProps: {},
    events: [{
      name: 'Clicked',
      aliases: ['Click'],
      label: '被点击',
      handlerPattern: '_{controlName}_被点击',
      runtimeCommand: 'EU_SetElementClickCallback'
    }]
  }), {
    eventName: 'Clicked',
    handlerName: '_确认按钮_保存自定义数据'
  });
  assert.equal(getPrimaryEventNameForType(menuItem.type), 'Select');
  assert.equal(getEventsForType(menuItem.type)[0]?.name, 'Select');
  assert.deepEqual(getPrimaryDesignerEventBinding(menuItem, window), {
    eventName: 'Select',
    handlerName: '_主窗口_打开自定义菜单',
    menuEventKey: 'Item_0'
  });
});

test('窗口事件注册表完整覆盖常用和高级事件', () => {
  assert.equal(WINDOW_EVENT_DEFINITIONS.length, 19);
  assert.equal(new Set(WINDOW_EVENT_DEFINITIONS.map(item => item.name)).size, 19);
  assert.deepEqual(WINDOW_EVENT_CATEGORIES, ['生命周期', '布局与状态', '焦点与键盘', '系统与拖放']);
  assert.equal(WINDOW_EVENT_DEFINITIONS.filter(item => item.batch === 'common').length, 8);
  assert.equal(WINDOW_EVENT_DEFINITIONS.filter(item => item.batch === 'advanced').length, 11);
  assert.equal(getWindowEventHandlerName('主窗口', 'FileDropped'), '_主窗口_文件被拖入');
});

test('窗口参数化事件统一生成强类型签名并传递 Win32 运行时参数', () => {
  const events = {
    KeyDown: '_主窗口_按键被按下',
    KeyUp: '_主窗口_按键被放开',
    TextInput: '_主窗口_字符被输入',
    DpiChanged: '_主窗口_DPI被改变',
    FileDropped: '_主窗口_文件被拖入'
  };
  const source = [
    '类 主窗口 : 公开 窗体',
    '    事件 _主窗口_按键被按下(整数型 键码，逻辑型 Ctrl键按下，逻辑型 Shift键按下，逻辑型 Alt键按下)',
    '        调试输出(键码)',
    '    结束',
    '    事件 _主窗口_按键被放开(整数型 键码，逻辑型 Ctrl键按下，逻辑型 Shift键按下，逻辑型 Alt键按下)',
    '        调试输出(键码)',
    '    结束',
    '    事件 _主窗口_字符被输入(文本型 字符)',
    '        调试输出(字符)',
    '    结束',
    '    事件 _主窗口_DPI被改变(整数型 新DPI)',
    '        调试输出(新DPI)',
    '    结束',
    '    事件 _主窗口_文件被拖入(文本型[] 文件集合)',
    '        调试输出(窗口_取拖入文件数量())',
    '    结束',
    '结束类'
  ].join('\n');
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'window-event-parameters',
    name: '窗口事件参数',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', controls: [], events
    }]
  };
  const diagnostics = getLingCppSemanticDiagnostics(source, project);
  assert.equal(diagnostics.filter(item => item.level === 'error').length, 0, diagnostics.map(item => item.message).join('\n'));
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /void 主窗口_按键被按下\(int 键码 = \{\}, bool Ctrl键按下 = \{\}, bool Shift键按下 = \{\}, bool Alt键按下 = \{\}/u);
  assert.match(cpp, /void 主窗口_按键被放开\(int 键码 = \{\}, bool Ctrl键按下 = \{\}, bool Shift键按下 = \{\}, bool Alt键按下 = \{\}/u);
  assert.match(cpp, /void 主窗口_字符被输入\(std::wstring 字符 = \{\}/u);
  assert.match(cpp, /void 主窗口_DPI被改变\(int 新DPI = \{\}/u);
  assert.match(cpp, /void 主窗口_文件被拖入\(std::vector<std::wstring> 文件集合 = \{\}/u);
  assert.match(cpp, /主窗口_按键被按下\(eventKeyCode_, eventCtrlDown_, eventShiftDown_, eventAltDown_\)/u);
  assert.match(cpp, /主窗口_按键被放开\(eventKeyCode_, eventCtrlDown_, eventShiftDown_, eventAltDown_\)/u);
  assert.match(cpp, /主窗口_字符被输入\(eventCharacter_\)/u);
  assert.match(cpp, /主窗口_DPI被改变\(static_cast<int>\(dpi_\)\)/u);
  assert.match(cpp, /主窗口_文件被拖入\(droppedFiles_\)/u);
  assert.match(cpp, /调试输出\(键码\);/u);
  assert.doesNotMatch(cpp, /调试输出\(LingCppWideArg\(键码\)\);/u);

  const mismatch = getLingCppSemanticDiagnostics([
    '类 主窗口',
    '    事件 _主窗口_按键被按下(文本型 键码)',
    '    结束',
    '结束类'
  ].join('\n'), project);
  assert.ok(mismatch.some(item => item.id.includes('lingcpp-window-event-parameters')));
});

test('从设计器打开旧无参窗口事件时升级为注册表强类型签名', () => {
  const legacy = [
    '类 MainWindow',
    '    事件 _MainWindow_按键被按下()',
    '        调试输出("按下")',
    '    结束',
    '结束类'
  ].join('\r\n');
  const upgraded = upgradeLegacyWindowEventHandlerSignature(legacy, '_MainWindow_按键被按下', 'KeyDown');
  assert.equal(upgraded.changed, true);
  assert.match(upgraded.content, /事件 _MainWindow_按键被按下\(整数型 键码，逻辑型 Ctrl键按下，逻辑型 Shift键按下，逻辑型 Alt键按下\)/u);
  assert.ok(upgraded.content.includes('\r\n'), '迁移必须保留原换行格式');

  const alreadyTyped = upgradeLegacyWindowEventHandlerSignature(upgraded.content, '_MainWindow_按键被按下', 'KeyDown');
  assert.equal(alreadyTyped.changed, false);
  assert.equal(alreadyTyped.content, upgraded.content);

  const mismatched = legacy.replace('按键被按下()', '按键被按下(文本型 自定义参数)');
  assert.equal(upgradeLegacyWindowEventHandlerSignature(mismatched, '_MainWindow_按键被按下', 'KeyDown').changed, false);
  assert.equal(upgradeLegacyWindowEventHandlerSignature(legacy, '_MainWindow_按键被按下', 'Loaded').changed, false);
});

test('模块设计器事件参数统一格式化并安全升级旧无参处理器', () => {
  const parameters = [
    { name: '行号', type: 'int' as const },
    { name: '列号', type: 'int' as const },
    { name: '文本', type: 'wideString' as const }
  ];
  assert.equal(formatModuleDesignerEventParameters(parameters), '整数型 行号，整数型 列号，文本型 文本');

  const legacy = [
    '类 MainWindow',
    '    事件 _表格1_单元格编辑()',
    '        调试输出("编辑")',
    '    结束',
    '结束类'
  ].join('\n');
  const upgraded = upgradeLegacyModuleDesignerEventHandlerSignature(legacy, '_表格1_单元格编辑', parameters);
  assert.equal(upgraded.changed, true);
  assert.match(upgraded.content, /事件 _表格1_单元格编辑\(整数型 行号，整数型 列号，文本型 文本\)/u);

  const custom = legacy.replace('单元格编辑()', '单元格编辑(整数型 自定义)');
  assert.equal(upgradeLegacyModuleDesignerEventHandlerSignature(custom, '_表格1_单元格编辑', parameters).changed, false);
});

test('布局组件树按 parentId 构建父子层级并保留原始顺序', () => {
  const controls = [
    createControl('group', undefined, 'Grid'),
    createControl('input', 'group', 'TextBox'),
    createControl('button', 'group'),
    createControl('root-button')
  ];

  const tree = buildControlHierarchy(controls);
  assert.deepEqual(tree.map(node => node.control.id), ['group', 'root-button']);
  assert.deepEqual(tree[0].children.map(node => node.control.id), ['input', 'button']);
  assert.deepEqual([...getControlDescendantIds(controls, 'group')], ['input', 'button']);
  assert.equal(normalizeControlHierarchy(controls), controls, '合法层级应保持引用稳定，避免自动保存重复通知');
});

test('设计画布始终先绘制父容器再绘制嵌套选项卡', () => {
  const controls = [
    { ...createControl('inner-tab', 'outer-tab', 'TabControl'), containerSlot: 'page1' },
    createControl('root-button'),
    createControl('outer-tab', undefined, 'TabControl'),
    createControl('inner-label', 'inner-tab', 'Label'),
    createControl('outer-label', 'outer-tab', 'Label')
  ];

  assert.deepEqual(
    orderControlsForDesignerPainting(controls).map(control => control.id),
    ['root-button', 'outer-tab', 'inner-tab', 'inner-label', 'outer-label']
  );
});

test('无效父级和循环父级会安全降级到窗口根级', () => {
  const normalized = normalizeControlHierarchy([
    createControl('first', 'second'),
    createControl('second', 'first'),
    createControl('orphan', 'missing')
  ]);

  assert.equal(normalized[0].parentId, undefined);
  assert.equal(normalized[1].parentId, undefined);
  assert.equal(normalized[2].parentId, undefined);
});

test('布局树拖拽换父级支持容器和窗口根级并拒绝循环层级', () => {
  const controls = [
    createControl('outer', undefined, 'Grid'),
    createControl('inner', 'outer', 'GroupBox'),
    createControl('scroll', 'inner', 'ScrollBar'),
    createControl('other', undefined, 'Grid')
  ];

  assert.equal(canReparentControl(controls, 'scroll', 'other'), true);
  const movedToOther = reparentControl(controls, 'scroll', 'other');
  assert.equal(movedToOther.find(control => control.id === 'scroll')?.parentId, 'other');
  assert.equal(canReparentControl(movedToOther, 'scroll'), true);
  const movedToRoot = reparentControl(movedToOther, 'scroll');
  assert.equal(movedToRoot.find(control => control.id === 'scroll')?.parentId, undefined);

  assert.equal(canReparentControl(controls, 'outer', 'inner'), false, '父控件不能拖入自己的后代');
  assert.equal(canReparentControl(controls, 'inner', 'inner'), false, '控件不能成为自己的父级');
  assert.equal(canReparentControl(controls, 'scroll', 'missing'), false, '目标父级必须存在');
  assert.equal(reparentControl(controls, 'outer', 'inner'), controls, '非法操作应保持原数组引用');
});

test('布局树批量拖拽保持多选控件的内部父子结构', () => {
  const controls = [
    createControl('source', undefined, 'Grid'),
    createControl('parent', 'source', 'GroupBox'),
    createControl('child', 'parent', 'Button'),
    createControl('sibling', 'source', 'Label'),
    createControl('target', undefined, 'Grid')
  ];

  assert.equal(canReparentControls(controls, ['parent', 'child', 'sibling'], 'target'), true);
  const moved = reparentControls(controls, ['parent', 'child', 'sibling'], 'target');
  assert.equal(moved.find(control => control.id === 'parent')?.parentId, 'target');
  assert.equal(moved.find(control => control.id === 'sibling')?.parentId, 'target');
  assert.equal(moved.find(control => control.id === 'child')?.parentId, 'parent', '选中的后代不应被打散到目标容器');

  assert.equal(canReparentControls(controls, ['parent', 'target'], 'child'), false, '批量移动必须原子拒绝循环父级');
  assert.equal(reparentControls(controls, ['parent', 'target'], 'child'), controls);
});

test('父容器的可见和启用状态由所有后代继承', () => {
  const controls = [
    { ...createControl('hidden-group', undefined, 'GroupBox'), visibility: 'Collapsed' as const },
    createControl('hidden-combo', 'hidden-group', 'ComboBox'),
    { ...createControl('disabled-group', undefined, 'GroupBox'), isEnabled: false },
    createControl('disabled-button', 'disabled-group', 'Button')
  ];

  assert.deepEqual(getEffectiveControlState(controls, 'hidden-combo'), { visible: false, enabled: true });
  assert.deepEqual(getEffectiveControlState(controls, 'disabled-button'), { visible: true, enabled: false });

  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'inherited-container-state',
    name: '父容器状态继承',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', controls
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"GroupBox", L"hidden-group"[^\n]+536870912/u);
  const inheritedHiddenChild = cpp.split('\n').find(line => line.includes('L"ComboBox", L"hidden-combo"')) || '';
  assert.ok(inheritedHiddenChild, '隐藏父容器中的子控件仍必须生成独立 HWND');
  assert.doesNotMatch(inheritedHiddenChild, /, 536870912, L"/u, '子控件应由父 HWND 继承隐藏，不能永久清除自身 WS_VISIBLE');
  assert.match(cpp, /CF_HIDDEN = 1u << 29/u);
  assert.match(cpp, /if \(control\.flags & CF_HIDDEN\) frameStyle &= ~WS_VISIBLE/u);
  assert.match(cpp, /bool 控件_设置可见\(const wchar_t\* controlName, bool visible\)/u);
  assert.match(cpp, /bool 控件_设置位置大小\(const wchar_t\* controlName, int x, int y, int width, int height\)/u);
  assert.match(cpp, /MoveWindow\(target, x, y, width, height, TRUE\)/u);
  assert.match(cpp, /ShowWindow\(runtime->frameHwnd, visible \? SW_SHOW : SW_HIDE\);\s*ShowWindow\(runtime->hwnd, visible \? SW_SHOW : SW_HIDE\)/u);
  assert.match(cpp, /L"Button", L"disabled-button"[^\n]+false/u);
});

test('布局 XML 保留父级控件标识供工程迁移和检查', () => {
  const windowModel: LingWindowModel = {
    id: 'main',
    fileName: 'MainWindow.xml',
    className: '主窗口',
    title: '主窗口',
    width: 640,
    height: 480,
    background: '#ffffff',
    description: '',
    controls: [createControl('group', undefined, 'Grid'), createControl('child', 'group')]
  };

  assert.match(generateWindowXml(windowModel), /父级控件="group"/);
});

test('Win32 控件注册表与基础/高级模块贡献保持一致', () => {
  const allRegisteredTypes = WIN32_CONTROL_DEFINITIONS.map(definition => definition.type);
  const registeredTypes = WIN32_CONTROL_DEFINITIONS
    .filter(definition => !definition.legacyOnly && (definition.moduleId === 'lingbuilder.win32.basic' || definition.moduleId === 'lingbuilder.win32.common-controls'))
    .map(definition => definition.type);
  assert.equal(new Set(allRegisteredTypes).size, allRegisteredTypes.length, '控件 type 必须唯一');
  const contributedTypes = BUILTIN_MODULES
    .filter(module => module.id === 'lingbuilder.win32.basic' || module.id === 'lingbuilder.win32.common-controls')
    .flatMap(module => module.contributes?.designerControls || [])
    .map(control => control.type);
  assert.deepEqual(new Set(contributedTypes), new Set(registeredTypes));
  WIN32_CONTROL_DEFINITIONS.forEach(definition => {
    assert.ok(definition.nativeAdapter, `${definition.type} 必须声明原生适配器`);
    assert.equal(new Set(definition.events.map(event => event.name)).size, definition.events.length, `${definition.type} 事件不能重复`);
    assert.equal(new Set(definition.properties.map(property => property.key)).size, definition.properties.length, `${definition.type} 属性不能重复`);
  });
  const legacyGrid = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'Grid');
  assert.equal(legacyGrid?.legacyOnly, true, '网格容器只允许旧项目继续读取，不能再作为模块新增控件贡献');
  assert.ok(!contributedTypes.includes('Grid'));
  const legacyPager = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'Pager');
  assert.equal(legacyPager?.legacyOnly, true, '分页容器只允许旧项目继续读取，不能再作为模块新增控件贡献');
  assert.ok(!contributedTypes.includes('Pager'));
});

test('EdgeView 模块贡献可创建、可拖动的设计器浏览器占位', () => {
  const definition = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'EdgeBrowser');
  assert.ok(definition);
  assert.equal(definition.moduleId, 'lingbuilder.edgeview');
  assert.equal(definition.nativeAdapter, 'edgeview-browser');
  assert.equal(definition.isVisual, true);
  assert.equal(hasDedicatedControlPreview('EdgeBrowser'), true);
  assert.equal(hasDedicatedControlPreview('FBroBrowser'), true);
  assert.ok(CREATABLE_DESIGNER_CONTROL_TYPES.includes('EdgeBrowser'));
  const manifest = BUILTIN_MODULES.find(module => module.id === 'lingbuilder.edgeview');
  const contribution = manifest?.contributes?.designerControls?.find(control => control.type === 'EdgeBrowser');
  assert.equal(contribution?.label, 'Edge浏览器');
  assert.equal(contribution?.events?.length, EDGEVIEW_BROWSER_EVENTS.length);
  assert.ok(contribution?.events?.some(event => event.name === 'Environment.BrowserProcessExited'));
  assert.ok(contribution?.events?.some(event => event.name === 'Frame.WebMessageReceived'));
  assert.ok(contribution?.events?.some(event => event.name === 'DevToolsProtocolEventReceived'));
});

test('动态图像控件使用项目 GIF 资源并按帧延时生成 Win32 播放运行时', () => {
  const definition = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'AnimatedImage');
  assert.ok(definition);
  assert.equal(definition.label, '动态图像控件');
  assert.equal(definition.moduleId, 'lingbuilder.win32.basic');
  assert.equal(hasDedicatedControlPreview('AnimatedImage'), true, '专属 GIF 预览存在时不得再渲染通用控件占位框');
  assert.deepEqual(
    ['gifSource', 'stretch', 'autoPlay', 'loop'].map(key => [key, definition.properties.find(property => property.key === key)?.defaultValue]),
    [['gifSource', ''], ['stretch', 'uniform'], ['autoPlay', true], ['loop', true]]
  );

  const animatedImage = {
    ...createControl('animated-logo', undefined, 'AnimatedImage'),
    name: '动态徽标',
    width: 180,
    height: 140,
    background: '#112233',
    properties: { gifSource: 'assets/demo/loading.gif', stretch: 'uniformToFill', autoPlay: true, loop: false },
    events: { Finished: '_动态徽标_播放完毕' }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'animated-image-project',
    name: 'GIF 播放测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#ffffff', description: '', controls: [animatedImage]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n事件 _动态徽标_播放完毕()\n结束\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"AnimatedImage"[^\r\n]+L"assets\/demo\/loading\.gif"/u);
  assert.match(cpp, /InitializeAnimatedImage\(const ControlSpec& control, RuntimeControl& runtime\)/u);
  assert.match(cpp, /GetPropertyItemSize\(0x5100\)/u);
  assert.match(cpp, /runtime\.animatedFrameDelays\[index\] = std::max\(20u, delays\[index\] \* 10u\)/u);
  assert.match(cpp, /AdvanceAnimatedImage\(static_cast<UINT_PTR>\(wParam\)\)/u);
  assert.match(cpp, /DispatchLingEvent\(\*control, L"Finished"\)/u);
  assert.match(cpp, /PaintAnimatedImage\(HWND hwnd, HDC hdc, const ControlSpec& control, RuntimeControl& runtime\)/u);
  assert.match(cpp, /BuildAnimatedFrames\(RuntimeControl& runtime, const ControlSpec& control\)/u);
  assert.match(cpp, /std::vector<HBITMAP> animatedFrames/u);
  assert.match(cpp, /animatedBufferBitmap = nullptr/u);
  assert.match(cpp, /FillRect\(runtime\.animatedBufferDc, &client, backgroundBrush\)/u);
});

test('项目集合编辑器允许用回车继续输入下一项', () => {
  assert.deepEqual(parseStringListPropertyText('第一项\n'), ['第一项']);
  assert.deepEqual(parseStringListPropertyText('第一项\n第二项'), ['第一项', '第二项']);
  assert.deepEqual(parseStringListPropertyText('第一项\r\n第二项'), ['第一项', '第二项']);
});

test('Win32 列表框使用设计器边框和渐变圆角选中样式', () => {
  const listBoxDefinition = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'ListBox');
  assert.ok(listBoxDefinition);
  const listBoxProperties = new Map(listBoxDefinition.properties.map(property => [property.key, property.defaultValue]));
  assert.deepEqual(
    ['itemHeight', 'itemSpacing', 'contentPadding', 'textAlign', 'scrollBarVisibility', 'scrollBarWidth', 'scrollBarTrackColor', 'scrollBarThumbColor', 'showBorder', 'borderWidth', 'borderColor', 'selectionStartColor', 'selectionEndColor', 'selectionBorderColor', 'selectionCornerRadius']
      .map(key => [key, listBoxProperties.get(key)]),
    [
      ['itemHeight', 28],
      ['itemSpacing', 0],
      ['contentPadding', 4],
      ['textAlign', 'left'],
      ['scrollBarVisibility', 'auto'],
      ['scrollBarWidth', 8],
      ['scrollBarTrackColor', '#172033'],
      ['scrollBarThumbColor', '#0E7490'],
      ['showBorder', true],
      ['borderWidth', 1],
      ['borderColor', '#334155'],
      ['selectionStartColor', '#7C3AED'],
      ['selectionEndColor', '#0891B2'],
      ['selectionBorderColor', '#38BDF8'],
      ['selectionCornerRadius', 4]
    ]
  );
  assert.deepEqual(
    listBoxDefinition.properties.find(property => property.key === 'scrollBarVisibility')?.options?.map(option => [option.value, option.label]),
    [['auto', '自动'], ['visible', '始终显示'], ['hidden', '隐藏']]
  );
  assert.deepEqual(
    listBoxDefinition.properties.find(property => property.key === 'textAlign')?.options?.map(option => [option.value, option.label]),
    [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']]
  );
  const listBox = {
    ...createControl('list-box', undefined, 'ListBox'),
    background: '#0F172A',
    foreground: '#E2E8F0',
    properties: {
      items: ['第一项', '第二项'], selectedIndex: 0, sorted: false, multiple: false, itemHeight: 32, itemSpacing: 5, contentPadding: 6,
      scrollBarVisibility: 'visible', scrollBarWidth: 12, scrollBarTrackColor: '#111827', scrollBarThumbColor: '#06B6D4',
      showBorder: true, borderWidth: 3, borderColor: '#475569', selectionStartColor: '#6D28D9',
      selectionEndColor: '#0E7490', selectionBorderColor: '#67E8F9', selectionCornerRadius: 7
    }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'list-box-colors',
    name: '列表框颜色',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#1F2937', description: '', controls: [listBox]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"ListBox"[^\n]+, 3, RGB\(71, 85, 105\), RGB\(109, 40, 217\), RGB\(14, 116, 144\), RGB\(103, 232, 249\), 7, 32, 5, 28, 6, 1, 12, RGB\(17, 24, 39\), RGB\(6, 182, 212\)[^\n]+RGB\(15, 23, 42\), (?:true|false), RGB\(226, 232, 240\)/u);
  assert.match(cpp, /LBS_OWNERDRAWFIXED \| LBS_HASSTRINGS/u);
  assert.doesNotMatch(cpp, /WS_TABSTOP \| WS_VSCROLL \| LBS_NOTIFY/u);
  assert.match(cpp, /ListBoxFrameSubclassProc/u);
  assert.match(cpp, /PaintOwnerListBox/u);
  assert.match(cpp, /Gdiplus::LinearGradientBrush selectionBrush/u);
  assert.match(cpp, /AddRoundedRectanglePath\(path, bounds, static_cast<float>\(ScaleForDpi\(control->listSelectionCornerRadius/u);
  assert.match(cpp, /case WM_CTLCOLORLISTBOX:/u);
  assert.match(cpp, /if \(message == WM_CTLCOLORLISTBOX\)[^}]+SendMessageW\(self->hwnd_, message, wParam, lParam\)/u);
  assert.match(cpp, /SetTextColor\(hdc, control->foreground\)/u);
  assert.match(cpp, /SetBkColor\(hdc, control->background\)/u);
  assert.match(cpp, /LB_SETITEMHEIGHT, 0, ScaleForDpi\(control\.listItemHeight \+ control\.listItemSpacing, dpi_\)/u);
  assert.match(cpp, /ScaleForDpi\(control->listItemSpacing, dpi_\)/u);
  assert.match(cpp, /ScaleForDpi\(control\.listContentPadding, dpi_\)/u);
  assert.match(cpp, /ShouldShowListBoxScrollBar/u);
  assert.match(cpp, /PaintListBoxScrollBar/u);
  assert.match(cpp, /ScrollListBoxByWheel/u);
  assert.match(cpp, /GET_WHEEL_DELTA_WPARAM\(wParam\)/u);
  assert.match(cpp, /SPI_GETWHEELSCROLLLINES/u);
  assert.match(cpp, /if \(topIndex == currentTopIndex\) return;/u);
  assert.match(cpp, /if \(nextTopIndex == currentTopIndex\) return;/u);
  assert.doesNotMatch(cpp, /if \(message == WM_MOUSEWHEEL\) \{\s*LRESULT result = SendMessageW\(runtime->hwnd, message/u);
  assert.match(cpp, /LB_SETTOPINDEX/u);
  assert.match(cpp, /L'\\0'/u);
  assert.equal(cpp.includes('\0'), false, '生成的 C++ 源码不能包含 NUL 字节');

  const paintOwnerListBoxBody = cpp.slice(cpp.indexOf('bool PaintOwnerListBox('));
  assert.ok(paintOwnerListBoxBody.includes('CF_ALIGN_CENTER'), '列表框自绘必须消费居中对齐标志');
  assert.ok(paintOwnerListBoxBody.includes('CF_ALIGN_RIGHT'), '列表框自绘必须消费右对齐标志');
  assert.ok(paintOwnerListBoxBody.includes('textFormat | DT_VCENTER'), '列表框表项文字必须按对齐标志选择绘制格式');
  const generateWithTextAlign = (textAlign: string, alignFlag: number) => {
    const alignCpp = generateLingCppNativeWin32Project({
      ...project,
      windows: [{ ...project.windows[0], controls: [{
        ...listBox,
        properties: { ...listBox.properties, textAlign }
      }] }]
    }, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
    const expectedFlags = alignFlag | (1 << 25);
    assert.match(alignCpp, new RegExp(`L"ListBox"[^\\n]+, ${expectedFlags}, L"`), `textAlign=${textAlign} 应产出运行时标志位 ${expectedFlags}`);
  };
  generateWithTextAlign('center', 1 << 20);
  generateWithTextAlign('right', 1 << 21);
  assert.doesNotMatch(cpp, /L"ListBox"[^\n]+, (?:1048576|2097152), L"/u, '未设置对齐时不得误带居中/右对齐标志');

  const borderlessCpp = generateLingCppNativeWin32Project({
    ...project,
    windows: [{ ...project.windows[0], controls: [{
      ...listBox,
      properties: { ...listBox.properties, showBorder: false }
    }] }]
  }, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(borderlessCpp, /L"ListBox"[^\n]+, 0, RGB\(71, 85, 105\)/u);
});

test('Win32 分组框沿用文字颜色并支持标题对齐和边框外观', () => {
  const definition = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'GroupBox');
  assert.ok(definition);
  const properties = new Map(definition.properties.map(property => [property.key, property]));
  assert.equal(properties.get('titleAlign')?.defaultValue, 'left');
  assert.deepEqual(properties.get('titleAlign')?.options?.map(option => [option.value, option.label]), [
    ['left', '居左'], ['center', '居中'], ['right', '居右']
  ]);
  assert.equal(properties.get('showBorder')?.defaultValue, true);
  assert.equal(properties.get('borderWidth')?.defaultValue, 1);
  assert.equal(properties.get('borderWidth')?.min, 0);
  assert.equal(properties.get('borderWidth')?.max, 8);
  assert.equal(properties.get('borderColor')?.defaultValue, '#64748B');

  const groupBox = {
    ...createControl('group-box', undefined, 'GroupBox'),
    content: '自定义分组',
    background: '#1F2937',
    foreground: '#F97316',
    properties: { titleAlign: 'center', showBorder: true, borderWidth: 3, borderColor: '#22D3EE' }
  } satisfies LingControl;
  const hiddenBorderGroupBox = {
    ...createControl('group-box-no-border', undefined, 'GroupBox'),
    content: '无边框分组',
    properties: { titleAlign: 'right', showBorder: false, borderWidth: 8, borderColor: '#EF4444' }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'group-box-appearance',
    name: '分组框外观',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#111827', description: '', controls: [groupBox, hiddenBorderGroupBox]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"GroupBox"[^\n]+, 3, RGB\(34, 211, 238\)[^\n]+RGB\(31, 41, 55\), false, RGB\(249, 115, 22\)/u);
  assert.match(cpp, /L"GroupBox"[^\n]+, 0, RGB\(239, 68, 68\)/u);
  assert.match(cpp, /L"GroupBox"[^\n]+L"center"/u);
  assert.match(cpp, /L"GroupBox"[^\n]+L"right"/u);
  assert.match(cpp, /void PaintGroupBox\(HWND hwnd, HDC hdc, const ControlSpec& control, RuntimeControl& runtime\)/u);
  assert.match(cpp, /SetTextColor\(hdc, IsWindowEnabled\(hwnd\) \? control\.foreground/u);
  assert.match(cpp, /CreatePen\(PS_SOLID, borderWidth, ResolveBorderColor\(control, runtime\)\)/u);
  assert.match(cpp, /const wchar_t\* titleAlign = runtime\.hasTitleAlignOverride/u);
  assert.match(cpp, /TextEquals\(titleAlign, L"center"\)/u);
  assert.match(cpp, /TextEquals\(titleAlign, L"right"\)/u);
  assert.match(cpp, /if \(IsType\(\*control, L"GroupBox"\)\)/u);
  assert.match(cpp, /IsType\(control, L"GroupBox"\)[\s\S]+className = L"STATIC";[\s\S]+style \|= SS_NOTIFY \| WS_CLIPCHILDREN \| WS_CLIPSIBLINGS;[\s\S]+exStyle \|= WS_EX_CONTROLPARENT;/u);
  assert.doesNotMatch(cpp, /style \|= BS_GROUPBOX/u);
  // 分组框是纯视觉容器：必须显式维护「创建序 = 叠放序」，并把与其矩形相交的更高
  // 控件从自绘 DC 排除，否则 STATIC(CS_PARENTDC) 的填充会盖住 TextBox/ListBox 等控件。
  assert.match(cpp, /void ExcludeOverlappingControlsFromPaintDC\(HWND container, HDC hdc, int painterOrder\)/u);
  assert.match(cpp, /void InvalidateOverlappingControls\(HWND container, int painterOrder\)/u);
  assert.match(cpp, /int RuntimeControlPaintOrder\(HWND window\) const/u);
  assert.match(cpp, /ExcludeOverlappingControlsFromPaintDC\(hwnd, hdc, RuntimeControlPaintOrder\(hwnd\)\)/u);
  assert.match(cpp, /self->InvalidateOverlappingControls\(hwnd, self->RuntimeControlPaintOrder\(hwnd\)\)/u);
  assert.match(cpp, /SetWindowPos\(control\.hwnd, HWND_TOP, 0, 0, 0, 0,\s*SWP_NOMOVE \| SWP_NOSIZE \| SWP_NOACTIVATE\)/u);
  // CS_PARENTDC 子窗口配 SetWindowRgn 会破坏可见区域计算：外框不得再设窗口区域。
  assert.doesNotMatch(cpp, /void ApplyTextBoxFrameRegion\([\s\S]{0,400}?SetWindowRgn/u);
  // 外框更新区域被容器吞掉时（BeginPaint 空裁剪），必须回退 GetDC 自绘。
  assert.match(cpp, /const bool emptyPaint = !hdc \|\| \(paint\.rcPaint\.right <= paint\.rcPaint\.left/u);
  assert.match(cpp, /drawDc = GetDC\(hwnd\);/u);
});

test('分组框转发嵌套组合框的自绘、颜色和选择消息', () => {
  const groupBox = {
    ...createControl('group-box', undefined, 'GroupBox'),
    content: '分组1',
    properties: { ...createDefaultControlProperties('GroupBox'), titleAlign: 'left' }
  } satisfies LingControl;
  const comboBox = {
    ...createControl('combo-box', 'group-box', 'ComboBox'),
    content: '选择项',
    properties: {
      ...createDefaultControlProperties('ComboBox'),
      items: ['选择项', '选项1', '选项2'],
      selectedIndex: 0,
      editable: false
    }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'nested-combo-box',
    name: '分组框嵌套组合框',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#111827', description: '', controls: [groupBox, comboBox]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /\{ 1002, 1001, L"ComboBox"/u);
  // 分组框与布局面板（FlowPanel/TablePanel）共用同一条消息反射分支（面板内 owner-draw 按钮/通知必须反射主窗口）。
  const forwardingStart = cpp.indexOf('if ((IsType(*control, L"GroupBox") || IsType(*control, L"FlowPanel") || IsType(*control, L"TablePanel")) && (');
  const forwardingEnd = cpp.indexOf(')) {', forwardingStart);
  assert.ok(forwardingStart >= 0 && forwardingEnd > forwardingStart);
  const forwardingBranch = cpp.slice(forwardingStart, forwardingEnd);
  assert.match(forwardingBranch, /message == WM_COMMAND/u);
  assert.match(forwardingBranch, /message == WM_DRAWITEM/u);
  assert.match(forwardingBranch, /message == WM_MEASUREITEM/u);
  assert.match(forwardingBranch, /message == WM_CTLCOLORLISTBOX/u);
  assert.match(cpp, /return SendMessageW\(self->hwnd_, message, wParam, lParam\);/u);
  assert.match(cpp, /PaintOwnerComboBox\(item\)/u);
});

test('Win32 组合框分离收起高度和下拉高度并使用暗色自绘', () => {
  const comboDefinition = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'ComboBox');
  assert.ok(comboDefinition);
  assert.equal(comboDefinition.defaultProps.height, 40);
  const comboProperties = new Map(comboDefinition.properties.map(property => [property.key, property.defaultValue]));
  assert.equal(comboProperties.get('dropDownHeight'), 160);
  assert.equal(comboProperties.get('itemHeight'), 28);

  const combo = {
    ...createControl('combo-box', undefined, 'ComboBox'),
    content: '选择项',
    width: 160,
    height: 40,
    background: '#1E1E24',
    foreground: '#FFFFFF',
    properties: {
      items: ['选择项', '选项1', '选项2'], selectedIndex: 0, dropDownHeight: 180, itemHeight: 30,
      sorted: false, editable: false, borderColor: '#334155', selectionStartColor: '#7C3AED',
      selectionEndColor: '#0891B2', selectionBorderColor: '#38BDF8'
    }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'combo-box-appearance',
    name: '组合框外观',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#1F2937', description: '', controls: [combo]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /style \|= \(control\.flags & CF_EDITABLE\) \? CBS_DROPDOWN : CBS_DROPDOWNLIST/u);
  assert.match(cpp, /style \|= CBS_OWNERDRAWFIXED \| CBS_HASSTRINGS/u);
  assert.match(cpp, /PaintOwnerComboBox/u);
  assert.match(cpp, /PaintCollapsedComboBox/u);
  assert.match(cpp, /if \(message == WM_ERASEBKGND\) return 1/u);
  assert.match(cpp, /if \(message == WM_NCPAINT\) return 0/u);
  assert.match(cpp, /HDC hdc = BeginPaint\(hwnd, &paint\)[^}]+PaintCollapsedComboBox\(hwnd, hdc, \*control\)/u);
  assert.match(cpp, /collapsedRect\.bottom = std::min\([\s\S]+collapsedRect\.top \+ ScaleForDpi\(control\.height, dpi_\)/u);
  assert.match(cpp, /IntersectClipRect\(hdc, collapsedRect\.left, collapsedRect\.top, collapsedRect\.right, collapsedRect\.bottom\)/u);
  assert.match(cpp, /FillRect\(hdc, &collapsedRect, surroundingBrush\)/u);
  assert.match(cpp, /if \(savedDc\) RestoreDC\(hdc, savedDc\)/u);
  assert.match(cpp, /DrawAntiAliasedRoundedRectangle\(hdc, collapsedRect, radius, background, border, true\)/u);
  assert.doesNotMatch(cpp, /DrawAntiAliasedRoundedRectangle\(hdc, clientRect, radius, background, border, true\)/u);
  assert.match(cpp, /DrawTextW\(hdc, selectedText\.c_str\(\)/u);
  assert.match(cpp, /arrowGraphics\.SetSmoothingMode\(Gdiplus::SmoothingModeAntiAlias\)/u);
  assert.match(cpp, /arrowGraphics\.DrawLines\(&arrowPen, arrowPoints, 3\)/u);
  assert.match(cpp, /childHeight = controlHeight \+ ScaleForDpi\(dropDownHeight, dpi_\)/u);
  assert.match(cpp, /CB_SETITEMHEIGHT, static_cast<WPARAM>\(-1\)/u);
  assert.match(cpp, /CB_SETITEMHEIGHT, 0, ScaleForDpi\(control\.listItemHeight, dpi_\)/u);
  assert.match(cpp, /L"ComboBox"[^\n]+L"", L"180", 0, 100/u);
});

test('Win32 增强组合框应用模型颜色并允许设置下拉列表高度', () => {
  const definition = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'ComboBoxEx');
  assert.ok(definition);
  const properties = new Map(definition.properties.map(property => [property.key, property]));
  assert.equal(properties.get('dropDownHeight')?.defaultValue, 160);
  assert.equal(properties.get('dropDownHeight')?.min, 40);
  assert.equal(properties.get('dropDownHeight')?.max, 600);

  const legacyCombo = {
    ...createControl('legacy-enhanced-combo', undefined, 'ComboBoxEx'),
    properties: { items: ['旧项目'], selectedIndex: 0, imageListId: '' }
  } satisfies LingControl;
  const migrated = normalizeWindowDesignerState({
    project: {
      schemaVersion: 2,
      id: 'legacy-enhanced-combo',
      name: '旧增强组合框',
      windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#1F2937', description: '', controls: [legacyCombo] }]
    },
    activeWindowId: 'main'
  });
  assert.equal(migrated.project.windows[0].controls[0].properties?.dropDownHeight, 160);

  const combo = {
    ...createControl('enhanced-combo', undefined, 'ComboBoxEx'),
    background: '#112233',
    foreground: '#DDEEFF',
    properties: {
      ...createDefaultControlProperties('ComboBoxEx'),
      items: ['第一项', '第二项'],
      selectedIndex: 1,
      dropDownHeight: 260
    }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'enhanced-combo-appearance',
    name: '增强组合框外观',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#1F2937', description: '', controls: [combo]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"ComboBoxEx"[^\n]+RGB\(17, 34, 51\), false, RGB\(221, 238, 255\)[^\n]+L"", L"260"/u);
  assert.match(cpp, /IsType\(control, L"ComboBox"\) \|\| IsType\(control, L"ComboBoxEx"\)/u);
  assert.match(cpp, /PaintOwnerComboBoxEx/u);
  assert.match(cpp, /CBEM_GETCOMBOCONTROL/u);
  assert.match(cpp, /CBEM_GETIMAGELIST/u);
  assert.match(cpp, /message == WM_CTLCOLORLISTBOX \|\| message == WM_CTLCOLOREDIT \|\| message == WM_CTLCOLORSTATIC/u);
  assert.match(cpp, /SetTextColor\(hdc, control->foreground\)/u);
  assert.match(cpp, /SetBkColor\(hdc, control->background\)/u);
});

test('启用 new_emoji 后设计器模型生成真实原生窗口和基础控件', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-project',
    name: 'new_emoji 项目',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: 'new_emoji 主窗口',
      width: 720, height: 480, background: '#111827', description: '',
      controls: [
        { ...createControl('container', undefined, 'Grid'), x: 20, y: 20, width: 500, height: 300, isEnabled: false },
        { ...createControl('label', 'container', 'Label'), name: '说明文本', content: '欢迎使用 👋', x: 40, y: 45, fontFamily: 'KaiTi', fontSize: 18, fontBold: true },
        { ...createControl('radio', 'container', 'RadioButton'), name: '主题选项', content: '深色主题', x: 40, y: 90, properties: { checked: true } },
        { ...createControl('list', 'container', 'ListBox'), name: '功能列表', content: '功能', x: 40, y: 130, properties: { items: ['新建项目', '打开项目'], selectedIndex: 1 } },
        { ...createControl('image', 'container', 'Image'), name: '封面图', content: '项目封面', x: 260, y: 130, properties: { imageSource: 'assets/cover.png', stretch: 'uniformToFill' } },
        { ...createControl('upload', 'container', 'Upload'), name: '文件上传', content: '上传附件', x: 40, y: 190, properties: { tip: '选择资料', initialFiles: ['readme.txt'], multiple: false, autoUpload: true, styleMode: '6', showFileList: true, showTip: true, showActions: true, dropEnabled: false, limit: 2, maxSizeKb: 2048, accept: '.txt' }, events: { FilesSelected: '_文件上传_文件已选择', UploadAction: '_文件上传_上传操作' } },
        { ...createControl('drag-upload', 'container', 'DragUpload'), name: '拖拽上传', content: '拖入图片', x: 260, y: 190, properties: { tip: '拖入图片文件', initialFiles: [], multiple: true, styleMode: '5', dropEnabled: true, accept: '.png;.jpg' } },
        { ...createControl('unsupported', undefined, 'ComboBox'), name: '旧下拉框', x: 40, y: 140 },
        { ...createControl('hidden-container', undefined, 'Grid'), visibility: 'Collapsed' },
        { ...createControl('hidden-label', 'hidden-container', 'Label'), content: '不应生成的隐藏子控件' },
        { ...createControl('editor', undefined, 'TextBox'), name: '主输入框', designerType: 'lingbuilder.new_emoji.ui/EditBox', content: '', x: 40, y: 360 }
      ]
    }]
  };
  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2, id: 'lingbuilder.new_emoji.ui', name: 'new_emoji 原生界面库', version: '1.0.0',
      category: '界面', description: '测试模块',
      targets: [
        { id: 'windows-msvc-win32', platform: 'windows', arch: 'win32', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/Win32/new_emoji.lib'] },
        { id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/x64/new_emoji.lib'] }
      ]
    },
    installPath: 'C:/modules/lingbuilder.new_emoji.ui', isInstalled: true, isEnabledForProject: true, diagnostics: []
  };
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 MainWindow\n    事件 创建完毕()\n        主输入框.内容 = "new_emoji 已创建"\n        调试输出(主输入框.内容)\n    结束\n    事件 _文件上传_文件已选择()\n        调试输出(NE_取最近上传选择文件())\n    结束\n    事件 _文件上传_上传操作()\n        调试输出("上传动作")\n    结束\n结束类',
    enabledModules: [newEmojiModule]
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /#include "new_emoji_bridge\.h"/);
  assert.match(cpp, /#ifndef DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2/u);
  assert.match(cpp, /static void EnableNewEmojiDpiAwareness\(\)/u);
  assert.match(cpp, /GetProcAddress\(user32, "SetProcessDpiAwarenessContext"\)/u);
  assert.match(cpp, /GetProcAddress\(user32, "SetProcessDPIAware"\)/u);
  assert.doesNotMatch(cpp, /SetProcessDPIAware\(\);/u);
  assert.ok(
    cpp.indexOf('EnableNewEmojiDpiAwareness();') >= 0
      && cpp.indexOf('EnableNewEmojiDpiAwareness();') < cpp.indexOf('CoInitializeEx'),
    'new_emoji 必须在 COM 和窗口创建前启用每显示器 DPI 感知'
  );
  assert.match(cpp, /NE_创建深色窗口\(L"new_emoji 主窗口"/);
  // new_emoji 自绘标题栏的图标状态只能由 EU_SetWindowIcon 填充（同时覆盖任务栏），
  // 不得退回裸 WM_SETICON：那只更新任务栏，标题栏不画图标。
  assert.match(cpp, /LB_NE_ToUtf8\(L"lingbuilder-newemoji-window\.ico"\)/u);
  assert.match(cpp, /EU_SetWindowIcon\(g_newEmojiWindow, reinterpret_cast<const unsigned char\*>\(lbWindowIconUtf8\.data\(\)\), static_cast<int>\(lbWindowIconUtf8\.size\(\)\)\);/u);
  assert.doesNotMatch(cpp, /LoadImageW\(nullptr, L"lingbuilder-newemoji-window\.ico"/u);
  assert.match(cpp, /NE_创建容器\(/);
  assert.match(cpp, /NE_创建文本\([^\n]+欢迎使用 👋/);
  assert.match(cpp, /NE_设置元素字体\(g_newEmojiWindow, ne_element_2, L"KaiTi", 18\)/u);
  assert.match(cpp, /LB_NE_RegisterElement\(ne_element_10, L"EditBox", L"EditBox", 0, L"主输入框"/u);
  assert.match(cpp, /static std::wstring 控件_取文本\(const wchar_t\* controlName\)/u);
  assert.match(cpp, /EU_GetElementText\(g_newEmojiWindow, element->id, nullptr, 0\)/u);
  assert.match(cpp, /static bool 控件_设置文本\(const wchar_t\* controlName, const std::wstring& text\)/u);
  assert.match(cpp, /EU_SetElementText\(g_newEmojiWindow, element->id,/u);
  assert.match(cpp, /控件_设置文本\(L"主输入框", L"new_emoji 已创建"\);/u);
  assert.match(cpp, /调试输出\(控件_取文本\(L"主输入框"\)\);/u);
  assert.match(cpp, /NE_设置元素状态\(g_newEmojiWindow, ne_element_2, 1, 0/u);
  assert.match(cpp, /NE_创建单选框\([^\n]+L"深色主题", 1/);
  assert.match(cpp, /NE_创建列表框\([^\n]+L"功能", L"新建项目\|打开项目", 1/);
  assert.match(cpp, /NE_创建图片\([^\n]+L"assets\/cover\.png", L"项目封面", 1/);
  assert.match(cpp, /NE_创建上传\([^\n]+L"上传附件", L"选择资料", L"readme\.txt"/u);
  assert.match(cpp, /NE_设置上传选项\([^\n]+, 0, 1, 6, 1, 1, 1, 0, 2, 2048, L"\.txt"/u);
  assert.match(cpp, /NE_设置上传选项\([^\n]+, 1, 0, 5, 1, 1, 1, 1/u);
  assert.match(cpp, /static void __stdcall LB_UploadSelect_/u);
  assert.match(cpp, /NE_设置上传事件\([^\n]+LB_UploadSelect_[^\n]+LB_UploadAction_/u);
  assert.match(cpp, /NE_显示并激活窗口\(g_newEmojiWindow\);/u);
  assert.match(cpp, /NE_运行消息循环\(\)/);
  assert.match(cpp, /std::string output\(static_cast<size_t>\(size\), '\\0'\);/u);
  assert.equal(cpp.includes('\0'), false, 'new_emoji 生成的 C++ 源码不能包含 NUL 字节');
  assert.match(cpp, /#if defined\(_WIN64\)\s+#pragma comment\(lib, "modules\/lingbuilder\.new_emoji\.ui\/lib\/x64\/new_emoji\.lib"\)\s+#else\s+#pragma comment\(lib, "modules\/lingbuilder\.new_emoji\.ui\/lib\/Win32\/new_emoji\.lib"\)\s+#endif/u);
  assert.match(cpp, /不应生成的隐藏子控件/u);
  assert.match(cpp, /NE_设置元素状态\(g_newEmojiWindow, ne_element_8, 0,/u);
  assert.match(cpp, /if \(ne_element_10 > 0\) NE_设置元素焦点\(g_newEmojiWindow, ne_element_10\);/u);
  assert.ok(cpp.indexOf('NE_设置元素焦点') < cpp.indexOf('new_emoji 已创建'), '初始焦点应在创建完毕处理器之前设置，处理器仍可覆盖焦点');
  assert.ok(cpp.indexOf('new_emoji 已创建') < cpp.indexOf('NE_显示并激活窗口'), '创建完毕处理器执行完成后才应显示并激活窗口');
  assert.ok(cpp.indexOf('NE_显示并激活窗口') < cpp.indexOf('NE_运行消息循环'), '窗口必须在进入消息循环前显示并激活');
  // 窗口外观字段必须经主题令牌下发：NE_创建窗口/深色窗口 不接收颜色参数，
  // 且随包引擎 EU_CreateWindow 从不设置浅色主题（WindowState 默认 DARK）。
  assert.ok(
    cpp.indexOf('NE_创建深色窗口') < cpp.indexOf('EU_SetThemeMode(g_newEmojiWindow, 1);'),
    '主题模式应在窗口创建成功并判空之后设置'
  );
  assert.match(cpp, /lbSetWindowThemeToken\("panel_bg", 0xFF111827u\);/u);
  assert.match(cpp, /lbSetWindowThemeToken\("titlebar_bg", 0xFF2D2D30u\);/u);
  assert.match(cpp, /lbSetWindowThemeToken\("titlebar_text", 0xFFCBD5E1u\);/u);
  assert.ok(
    cpp.indexOf('lbSetWindowThemeToken("panel_bg"') < cpp.indexOf('ne_element_1'),
    '主题令牌应在创建控件之前下发，控件创建即读到最终配色'
  );
  assert.doesNotMatch(cpp, /class LingWindowBase/);
  assert.ok(generated.diagnostics.some(item => item.includes('旧下拉框') && item.includes('暂不支持')));
  assert.ok(generated.diagnostics.some(item => item.includes('说明文本') && item.includes('仅支持字体名称和字号')));
});

test('new_emoji + fbro 窗口项目生成的 FBro 运行时预处理条件必须配平', () => {
  // 2026-10-01 实锤：FBro缓冲_转十六进制 的 #else 回退分支缺 #endif，
  // 任何启用 fbro 的 new_emoji 窗口项目 F5 编译都会以 C1004（意外的文件尾）失败。
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-fbro-project',
    name: 'new_emoji fbro 项目',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: 'fbro 主窗口',
      width: 720, height: 480, background: '#111827', description: '',
      controls: []
    }]
  };
  const modules: InstalledModule[] = [
    {
      manifest: {
        schemaVersion: 2, id: 'lingbuilder.new_emoji.ui', name: 'new_emoji 原生界面库', version: '1.0.0',
        category: '界面', description: '测试模块',
        targets: [
          { id: 'windows-msvc-win32', platform: 'windows', arch: 'win32', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/Win32/new_emoji.lib'] },
          { id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/x64/new_emoji.lib'] }
        ]
      },
      installPath: 'C:/modules/lingbuilder.new_emoji.ui', isInstalled: true, isEnabledForProject: true, diagnostics: []
    },
    {
      manifest: {
        schemaVersion: 2, id: 'lingbuilder.fbro.browser', name: 'FBro 浏览器', version: '1.0.0',
        category: '界面', description: '测试模块',
        targets: [
          { id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/x64/LingBuilderFbroBridge.lib'] }
        ]
      },
      installPath: 'C:/modules/lingbuilder.fbro.browser', isInstalled: true, isEnabledForProject: true, diagnostics: []
    }
  ];
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 MainWindow\n    事件 创建完毕()\n        调试输出("fbro 可用")\n    结束\n结束类',
    enabledModules: modules
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  const shimStart = cpp.indexOf('static std::wstring FBro缓冲_转十六进制(long long buffer)');
  assert.ok(shimStart >= 0, '启用 fbro 的 new_emoji 项目必须生成 FBro 缓冲运行时');
  assert.match(
    cpp.slice(shimStart),
    /#else\s*\(void\)buffer;\s*return L"";\s*#endif\s*\}/u,
    'FBro缓冲_转十六进制 的 #else 回退分支必须以 #endif 收尾再闭函数'
  );
  const openConditionals = (cpp.match(/^[ \t]*#[ \t]*(?:if|ifdef|ifndef)\b/gm) ?? []).length;
  const endIfs = (cpp.match(/^[ \t]*#[ \t]*endif\b/gm) ?? []).length;
  assert.equal(openConditionals, endIfs, '生成的源码预处理条件必须配平（缺 #endif 会以 C1004 意外文件尾爆发）');
});

test('new_emoji 浅色窗口显式切浅色主题并逐字下发外观颜色令牌', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-light-project',
    name: 'new_emoji 浅色项目',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '浅色主窗口',
      width: 720, height: 480, background: '#EFEAFC', description: '',
      titleBarBackground: '#FFFFFF', titleBarForeground: '#0F172A',
      controls: [
        { ...createControl('label', undefined, 'Label'), name: '说明文本', content: '浅色窗口', x: 40, y: 40 }
      ]
    }]
  };
  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2, id: 'lingbuilder.new_emoji.ui', name: 'new_emoji 原生界面库', version: '1.0.0',
      category: '界面', description: '测试模块',
      targets: [
        { id: 'windows-msvc-win32', platform: 'windows', arch: 'win32', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/Win32/new_emoji.lib'] },
        { id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/x64/new_emoji.lib'] }
      ]
    },
    installPath: 'C:/modules/lingbuilder.new_emoji.ui', isInstalled: true, isEnabledForProject: true, diagnostics: []
  };
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 MainWindow\n    事件 创建完毕()\n        调试输出("就绪")\n    结束\n结束类',
    enabledModules: [newEmojiModule]
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  // 浅色背景必须走 NE_创建窗口 并显式 EU_SetThemeMode(LIGHT)：
  // 随包引擎的浅色创建路径从不设置主题，缺这行运行窗口永远深色。
  assert.match(cpp, /NE_创建窗口\(L"浅色主窗口"/u);
  assert.doesNotMatch(cpp, /NE_创建深色窗口/);
  assert.match(cpp, /EU_SetThemeMode\(g_newEmojiWindow, 0\);/u);
  assert.match(cpp, /lbSetWindowThemeToken\("panel_bg", 0xFFEFEAFCu\);/u);
  assert.match(cpp, /lbSetWindowThemeToken\("titlebar_bg", 0xFFFFFFFFu\);/u);
  assert.match(cpp, /lbSetWindowThemeToken\("titlebar_text", 0xFF0F172Au\);/u);
});

test('new_emoji 目录编辑框在创建后应用设计器显示内容', () => {
  const buildModule = (applyContentCommand?: string): InstalledModule => ({
    manifest: {
      schemaVersion: 2, id: 'lingbuilder.new_emoji.ui', name: 'new_emoji 原生界面库', version: '1.0.0',
      category: '界面', description: '测试模块',
      targets: [
        { id: 'windows-msvc-win32', platform: 'windows', arch: 'win32', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/Win32/new_emoji.lib'] },
        { id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/x64/new_emoji.lib'] }
      ],
      contributes: {
        designerControls: [{
          type: 'EditBox',
          namespacedType: 'lingbuilder.new_emoji.ui/EditBox',
          label: '编辑框 EditBox',
          defaultProps: {},
          isVisual: true,
          properties: [],
          events: [],
          runtime: {
            createCommand: 'EU_CreateEditBox',
            createReturnType: 'int',
            createParameters: [
              { name: 'hwnd', type: 'HWND' },
              { name: 'parent_id', type: 'int' },
              { name: 'x', type: 'int' },
              { name: 'y', type: 'int' },
              { name: 'w', type: 'int' },
              { name: 'h', type: 'int' }
            ],
            ...(applyContentCommand ? { applyContentCommand } : {})
          }
        }]
      }
    },
    installPath: 'C:/modules/lingbuilder.new_emoji.ui', isInstalled: true, isEnabledForProject: true, diagnostics: []
  });
  const buildProject = (content: string, enabledModules: InstalledModule[]) => {
    const project: LingWindowProject = {
      schemaVersion: 2,
      id: 'new-emoji-editbox-content',
      name: '编辑框显示内容',
      windows: [{
        id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '编辑框显示内容',
        width: 720, height: 480, background: '#111827', description: '', designerBackend: 'new-emoji',
        controls: [{
          ...createControl('editor', undefined, 'TextBox'),
          name: '编辑框1', designerType: 'lingbuilder.new_emoji.ui/EditBox', content, x: 220, y: 55, width: 260, height: 42
        }]
      }]
    };
    return generateLingCppNativeWin32Project(project, {
      enabledModules,
      lingCppSourceCode: '类 MainWindow\n结束类'
    }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  };
  const applyLine = 'EU_SetElementText(g_newEmojiWindow, ne_element_1, reinterpret_cast<const unsigned char*>(ne_element_1_utf8_content.data()), static_cast<int>(ne_element_1_utf8_content.size()));';

  const withContent = buildProject('我是编辑框内容❤️😍', [buildModule('EU_SetElementText')]);
  assert.match(withContent, /std::string ne_element_1_utf8_content = LB_NE_ToUtf8\(L"我是编辑框内容❤️😍"\);/u);
  assert.ok(withContent.includes(applyLine), '声明 applyContentCommand 后必须在创建后应用显示内容');
  assert.ok(
    withContent.indexOf('int ne_element_1 = EU_CreateEditBox(') >= 0
      && withContent.indexOf(applyLine) > withContent.indexOf('int ne_element_1 = EU_CreateEditBox('),
    '显示内容应用必须发生在编辑框创建之后'
  );

  const withEmptyContent = buildProject('', [buildModule('EU_SetElementText')]);
  assert.doesNotMatch(withEmptyContent, /_utf8_content/u);

  const withoutDeclaration = buildProject('我是编辑框内容❤️😍', [buildModule(undefined)]);
  assert.doesNotMatch(withoutDeclaration, /_utf8_content/u);
});

test('new_emoji 93 项目录生成类型化运行时创建和标记查找 C++', async () => {
  const moduleRoot = path.resolve('..', '.lingbuilder', 'module-build', 'lingbuilder.new_emoji.ui');
  const manifest = JSON.parse(await fs.readFile(path.join(moduleRoot, 'lingbuilder.module.json'), 'utf8')) as InstalledModule['manifest'];
  const newEmojiModule: InstalledModule = {
    manifest,
    installPath: moduleRoot,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-runtime-control-project',
    name: 'new_emoji 运行时控件',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '运行时控件',
      width: 640, height: 420, background: '#ffffff', description: '', designerBackend: 'new-emoji',
      controls: [{
        ...createControl('button', undefined, 'Button'),
        name: '静态按钮',
        designerType: 'lingbuilder.new_emoji.ui/Button',
        content: '静态',
        tagText: '静态确认',
        tagInteger: 0
      }, {
        ...createControl('editor', undefined, 'TextBox'),
        name: '内容编辑框',
        designerType: 'lingbuilder.new_emoji.ui/EditBox',
        content: '设计器初始内容',
        x: 40, y: 120, width: 260, height: 42
      }]
    }]
  };
  const generated = generateLingCppNativeWin32Project(project, {
    enabledModules: [newEmojiModule],
    lingCppSourceCode: [
      '类 MainWindow',
      '    事件 创建完毕()',
      '        局部 NE按钮 动态按钮 = 控件_创建NE按钮(当前窗口, 20, 20, 120, 36, "确定", "确认", -7)',
      '        局部 NE按钮 查找按钮 = 通过标记文本获取NE按钮("确认")',
      '        动态按钮.内容 = "动态确认"',
      '        调试输出(动态按钮.内容)',
      '        控件_设置启用(动态按钮, 真)',
      '        NE按钮_绑定被点击(动态按钮, &动态按钮被点击)',
      '        控件_是否有效(查找按钮)',
      '    结束',
      '    事件 动态按钮被点击()',
      '        调试输出("new_emoji 动态点击")',
      '    结束',
      '结束类'
    ].join('\n')
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.deepEqual(generated.blockingDiagnostics, []);
  assert.equal((cpp.match(/static LingControlRef 控件_创建NE/gu) || []).length, 93);
  assert.equal((cpp.match(/static LingControlRef 通过标记文本获取NE/gu) || []).length, 93);
  assert.equal((cpp.match(/static LingControlRef 通过标记整数获取NE/gu) || []).length, 93);
  assert.match(cpp, /LB_NE_RegisterElement\(ne_element_1, L"Button", L"NE按钮", 0, L"静态按钮", L"静态确认", 0, false\)/u);
  assert.match(cpp, /std::string ne_element_2_utf8_content = LB_NE_ToUtf8\(L"设计器初始内容"\);/u);
  assert.match(cpp, /EU_SetElementText\(g_newEmojiWindow, ne_element_2, reinterpret_cast<const unsigned char\*>\(ne_element_2_utf8_content\.data\(\)\), static_cast<int>\(ne_element_2_utf8_content\.size\(\)\)\)/u);
  assert.match(cpp, /LingControlRef 动态按钮 = 控件_创建NE按钮\(0, 20, 20, 120, 36, L"确定", L"确认", -7\)/u);
  assert.match(cpp, /LingControlRef 查找按钮 = 通过标记文本获取NE按钮\(L"确认"\)/u);
  assert.match(cpp, /控件_设置文本\(LingCppControlWideName\(动态按钮\), L"动态确认"\);/u);
  assert.match(cpp, /调试输出\(控件_取文本\(LingCppControlWideName\(动态按钮\)\)\);/u);
  assert.match(cpp, /控件_设置启用\(LingCppControlWideName\(动态按钮\), true\);/u);
  assert.match(cpp, /NE按钮_绑定被点击\(LingCppControlStableId\(动态按钮\), L"动态按钮被点击"\);/u);
  assert.match(cpp, /LB_NE_SetRuntimeEventHandler\(elementId, L"NE按钮", L"Clicked", handlerName\)/u);
  assert.match(cpp, /EU_SetElementClickCallback\(g_newEmojiWindow, elementId, LB_NE_RuntimeEvent_/u);
  assert.match(cpp, /if \(lb_handler == L"动态按钮被点击"\)[\s\S]*调试输出\(L"new_emoji 动态点击"\)/u);
  assert.match(cpp, /控件_是否有效\(LingCppControlStableId\(查找按钮\)\);/u);
  assert.match(cpp, /LB_NE_ValidateCreateParent\(parentId\)/u);
  assert.match(cpp, /LB_NE_CanRegister\(L"NE按钮", tagText, tagInteger\)/u);
  assert.match(cpp, /return LB_NE_RegisterElement\(elementId, L"Button", L"NE按钮"/u);
  assert.match(cpp, /static void LB_NE_InvalidateControls\(\)/u);
});

test('new_emoji 命名空间列表框保留静态项目并跳过会清空数据的空可选 setter', () => {
  const textSetter = (command: string, propertyKey: string) => ({
    command,
    parameters: [
      { name: 'hwnd', type: 'HWND' },
      { name: 'element_id', type: 'int' },
      { name: 'items_bytes', type: 'const unsigned char*', propertyKey },
      { name: 'items_len', type: 'int', lengthOf: propertyKey }
    ],
    propertyKeys: [propertyKey]
  });
  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2,
      id: 'lingbuilder.new_emoji.ui',
      name: 'new_emoji 原生界面库',
      version: '1.0.0',
      category: '界面',
      description: '列表框生成测试模块',
      contributes: {
        designerControls: [{
          type: 'ListBox',
          namespacedType: 'lingbuilder.new_emoji.ui/ListBox',
          label: '列表框 ListBox',
          defaultProps: {},
          runtime: {
            createCommand: 'EU_CreateListBox',
            createParameters: [
              { name: 'hwnd', type: 'HWND' },
              { name: 'parent_id', type: 'int' },
              { name: 'title_bytes', type: 'const unsigned char*' },
              { name: 'title_len', type: 'int' },
              { name: 'items_bytes', type: 'const unsigned char*' },
              { name: 'items_len', type: 'int' },
              { name: 'x', type: 'int' },
              { name: 'y', type: 'int' },
              { name: 'w', type: 'int' },
              { name: 'h', type: 'int' }
            ],
            propertySetters: [
              textSetter('EU_SetListBoxItems', 'items'),
              textSetter('EU_SetListBoxItemsEx', 'listBoxItemsEx'),
              {
                command: 'EU_SetListBoxSelectedIndex',
                parameters: [
                  { name: 'hwnd', type: 'HWND' },
                  { name: 'element_id', type: 'int' },
                  { name: 'index', type: 'int', propertyKey: 'selectedIndex' }
                ],
                propertyKeys: ['selectedIndex']
              },
              textSetter('EU_SetListBoxSelectedKeys', 'selectedKeys'),
              {
                command: 'EU_SetListBoxVirtualItemCount',
                parameters: [
                  { name: 'hwnd', type: 'HWND' },
                  { name: 'element_id', type: 'int' },
                  { name: 'count', type: 'int', propertyKey: 'virtualItemCount' }
                ],
                propertyKeys: ['virtualItemCount']
              }
            ]
          }
        }]
      }
    },
    installPath: 'C:/modules/lingbuilder.new_emoji.ui',
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const listBox = {
    ...createControl('catalog-listbox', undefined, 'ListBox'),
    name: '任务列表',
    content: '列表框',
    designerType: 'lingbuilder.new_emoji.ui/ListBox',
    properties: {
      title: '任务列表 📋',
      items: ['整理需求 📋', '设计界面 🎨', '导出项目 🚀'],
      listBoxItemsEx: [],
      selectedIndex: 0,
      selectedKeys: [],
      virtualItemCount: 0
    }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-listbox-project',
    name: 'new_emoji 列表框',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '列表框测试',
      width: 640, height: 420, background: '#111827', description: '', designerBackend: 'new-emoji', controls: [listBox]
    }]
  };

  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 MainWindow\n结束类',
    enabledModules: [newEmojiModule]
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /LB_NE_ToUtf8\(L"整理需求 📋\|设计界面 🎨\|导出项目 🚀"\)/u);
  assert.match(cpp, /EU_CreateListBox\(/u);
  assert.match(cpp, /EU_SetListBoxItems\(/u);
  assert.match(cpp, /EU_SetListBoxSelectedIndex\([^\n]+, 0\);/u);
  assert.doesNotMatch(cpp, /EU_SetListBoxItemsEx\(/u);
  assert.doesNotMatch(cpp, /EU_SetListBoxSelectedKeys\(/u);
  assert.doesNotMatch(cpp, /EU_SetListBoxVirtualItemCount\(/u);
});

test('new_emoji 图标设计器百分比按 valueScale 转换为原生倍率', () => {
  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2,
      id: 'lingbuilder.new_emoji.ui',
      name: 'new_emoji 原生界面库',
      version: '1.0.0',
      category: '界面',
      description: '图标缩放单位测试模块',
      contributes: {
        designerControls: [{
          type: 'Icon',
          namespacedType: 'lingbuilder.new_emoji.ui/Icon',
          label: '图标 Icon',
          defaultProps: { content: '图标', scale: 100, rotation: 0 },
          runtime: {
            createCommand: 'EU_CreateIcon',
            createParameters: [
              { name: 'hwnd', type: 'HWND' },
              { name: 'parent_id', type: 'int' },
              { name: 'text_bytes', type: 'const unsigned char*' },
              { name: 'text_len', type: 'int' },
              { name: 'x', type: 'int' },
              { name: 'y', type: 'int' },
              { name: 'w', type: 'int' },
              { name: 'h', type: 'int' }
            ],
            propertySetters: [{
              command: 'EU_SetIconOptions',
              parameters: [
                { name: 'hwnd', type: 'HWND' },
                { name: 'element_id', type: 'int' },
                { name: 'scale', type: 'float', propertyKey: 'scale', valueScale: 0.01 },
                { name: 'rotation_degrees', type: 'float', propertyKey: 'rotation' }
              ],
              propertyKeys: ['scale', 'rotation']
            }]
          }
        }]
      },
      targets: [{ id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc' }]
    },
    installPath: 'C:/modules/lingbuilder.new_emoji.ui',
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const icon = {
    ...createControl('icon', undefined, 'Label'),
    name: '图标',
    content: '图标内容',
    designerType: 'lingbuilder.new_emoji.ui/Icon',
    properties: { scale: 100, rotation: 0 }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-icon-scale-project',
    name: 'new_emoji 图标缩放',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '图标缩放测试',
      width: 640, height: 420, background: '#111827', description: '', designerBackend: 'new-emoji', controls: [icon]
    }]
  };

  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 MainWindow\n结束类',
    enabledModules: [newEmojiModule]
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /EU_SetIconOptions\(g_newEmojiWindow, ne_element_1, 1, 0\);/u);
  assert.doesNotMatch(cpp, /EU_SetIconOptions\([^\n]+, 100, 0\);/u);
});

test('new_emoji 隐藏的 Notification、Message 和 MessageBox 不在窗口初始化阶段创建或显示', () => {
  const notificationCreateParameters = [
    { name: 'hwnd', type: 'HWND' },
    { name: 'parent_id', type: 'int' },
    { name: 'title_bytes', type: 'const unsigned char*' },
    { name: 'title_len', type: 'int' },
    { name: 'body_bytes', type: 'const unsigned char*' },
    { name: 'body_len', type: 'int' },
    { name: 'notify_type', type: 'int', propertyKey: 'messageType' },
    { name: 'closable', type: 'int' },
    { name: 'x', type: 'int' },
    { name: 'y', type: 'int' },
    { name: 'w', type: 'int' },
    { name: 'h', type: 'int' }
  ];
  const messageCreateParameters = [
    { name: 'hwnd', type: 'HWND' },
    { name: 'text_bytes', type: 'const unsigned char*' },
    { name: 'text_len', type: 'int' },
    { name: 'message_type', type: 'int', propertyKey: 'messageType' },
    { name: 'closable', type: 'int' },
    { name: 'center', type: 'int' },
    { name: 'rich', type: 'int' },
    { name: 'duration_ms', type: 'int', propertyKey: 'duration' },
    { name: 'offset', type: 'int' }
  ];
  const messageBoxCreateParameters = [
    { name: 'hwnd', type: 'HWND' },
    { name: 'title_bytes', type: 'const unsigned char*' },
    { name: 'title_len', type: 'int' },
    { name: 'text_bytes', type: 'const unsigned char*', propertyKey: 'body' },
    { name: 'text_len', type: 'int', propertyKey: 'body' },
    { name: 'confirm_bytes', type: 'const unsigned char*' },
    { name: 'confirm_len', type: 'int' },
    { name: 'cancel_bytes', type: 'const unsigned char*' },
    { name: 'cancel_len', type: 'int' },
    { name: 'box_type', type: 'int', propertyKey: 'messageType' },
    { name: 'show_cancel', type: 'int' },
    { name: 'center', type: 'int' },
    { name: 'rich', type: 'int' },
    { name: 'distinguish_cancel_and_close', type: 'int' },
    { name: 'cb', type: 'MessageBoxExCallback' }
  ];
  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2,
      id: 'lingbuilder.new_emoji.ui',
      name: 'new_emoji 原生界面库',
      version: '1.0.0',
      category: '界面',
      description: '瞬时弹层生成测试模块',
      contributes: {
        designerControls: [{
          type: 'Notification',
          namespacedType: 'lingbuilder.new_emoji.ui/Notification',
          label: '通知 Notification',
          defaultProps: {},
          runtime: { createCommand: 'EU_CreateNotification', createParameters: notificationCreateParameters }
        }, {
          type: 'Message',
          namespacedType: 'lingbuilder.new_emoji.ui/Message',
          label: '消息提示 Message',
          defaultProps: {},
          runtime: { createCommand: 'EU_ShowMessage', createParameters: messageCreateParameters }
        }, {
          type: 'MessageBox',
          namespacedType: 'lingbuilder.new_emoji.ui/MessageBox',
          label: '消息框 MessageBox',
          defaultProps: {},
          runtime: { createCommand: 'EU_ShowMessageBoxEx', createParameters: messageBoxCreateParameters }
        }]
      },
      targets: [{ id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc' }]
    },
    installPath: 'C:/modules/lingbuilder.new_emoji.ui',
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const startupMessage = {
    ...createControl('startup-message', undefined, 'Label'),
    name: '启动消息',
    content: '启动时显示',
    designerType: 'lingbuilder.new_emoji.ui/Message',
    properties: { messageType: 0, closable: false, center: false, rich: false, duration: 3000, offset: 20 }
  } satisfies LingControl;
  const deferredMessage = {
    ...startupMessage,
    id: 'deferred-message',
    name: '点击消息',
    content: '点击后显示',
    visibility: 'Collapsed' as const
  } satisfies LingControl;
  const deferredNotification = {
    ...createControl('deferred-notification', undefined, 'Label'),
    name: '点击通知',
    content: '点击后通知',
    designerType: 'lingbuilder.new_emoji.ui/Notification',
    visibility: 'Collapsed' as const,
    properties: { title: '通知', body: ['操作已完成'], messageType: 0, closable: true, duration: 3000 }
  } satisfies LingControl;
  const deferredMessageBox = {
    ...createControl('deferred-message-box', undefined, 'Label'),
    name: '点击消息框',
    content: '点击后确认',
    designerType: 'lingbuilder.new_emoji.ui/MessageBox',
    visibility: 'Collapsed' as const,
    properties: { title: '确认', body: ['是否继续'], confirm: '确定', cancel: '取消', messageType: 0, showCancel: true, center: false, rich: false, distinguishCancelAndClose: false }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-deferred-popup-project',
    name: 'new_emoji 延迟弹层',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '延迟弹层测试',
      width: 640, height: 420, background: '#111827', description: '', designerBackend: 'new-emoji',
      controls: [startupMessage, deferredNotification, deferredMessage, deferredMessageBox]
    }]
  };

  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 MainWindow\n结束类',
    enabledModules: [newEmojiModule]
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.equal((cpp.match(/EU_ShowMessage\(/gu) || []).length, 1);
  assert.doesNotMatch(cpp, /EU_CreateNotification\(/u);
  assert.doesNotMatch(cpp, /EU_ShowMessageBoxEx\(/u);
  assert.match(cpp, /LB_NE_RegisterElement\([^\n]+L"启动消息"/u);
  assert.doesNotMatch(cpp, /LB_NE_RegisterElement\([^\n]+L"点击通知"/u);
  assert.doesNotMatch(cpp, /LB_NE_RegisterElement\([^\n]+L"点击消息"/u);
  assert.doesNotMatch(cpp, /LB_NE_RegisterElement\([^\n]+L"点击消息框"/u);
});

test('new_emoji 09–16 标签页为六类浮层和消息组件提供同页按钮', async () => {
  const project = JSON.parse(await fs.readFile(
    new URL('../../.lingbuilder/projects/new-emoji-92-tabs-validation/window-designer.json', import.meta.url),
    'utf8'
  )) as LingWindowProject;
  const source = await fs.readFile(
    new URL('../../src/new-emoji-92-tabs-validation/MainWindow.lcpp', import.meta.url),
    'utf8'
  );
  const controls = project.windows[0]?.controls || [];
  const expectedButtons = new Map([
    ['演示弹窗按钮', '_按钮03_被点击'],
    ['演示抽屉按钮', '_图标按钮90_被点击'],
    ['演示通知按钮', '_演示通知按钮_被点击'],
    ['演示消息提示按钮', '_演示消息提示按钮_被点击'],
    ['演示消息框按钮', '_演示消息框按钮_被点击'],
    ['演示信息框按钮', '_演示信息框按钮_被点击']
  ]);

  for (const [name, handler] of expectedButtons) {
    const control = controls.find(item => item.name === name);
    assert.ok(control, `缺少 09–16 演示按钮：${name}`);
    assert.equal(control.designerType, 'lingbuilder.new_emoji.ui/Button');
    assert.equal(control.parentId, 'ne92-tabs-root');
    assert.equal(control.containerSlot, 'validation-page-02');
    assert.equal(control.events?.Clicked, handler);
    assert.match(source, new RegExp(`事件 ${handler.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\(\\)`, 'u'));
  }

  for (const name of ['通知13', '消息提示14', '消息框15']) {
    assert.equal(controls.find(item => item.name === name)?.visibility, 'Collapsed');
  }
});

test('new_emoji Table 示例绑定鼠标进入和参数化单元格动作并输出到 IDE 日志', async t => {
  const moduleRoot = path.resolve('..', '.lingbuilder', 'modules', 'lingbuilder.new_emoji.ui');
  let manifest: InstalledModule['manifest'];
  try {
    manifest = JSON.parse(await fs.readFile(path.join(moduleRoot, 'lingbuilder.module.json'), 'utf8')) as InstalledModule['manifest'];
  } catch {
    t.skip('当前环境未安装 new_emoji 模块，跳过 Table 事件生成回归测试。');
    return;
  }
  const basicModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.win32.basic')!,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const installed: InstalledModule = {
    manifest,
    installPath: moduleRoot,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const project = JSON.parse(await fs.readFile(
    new URL('../../.lingbuilder/projects/new-emoji-92-tabs-validation/window-designer.json', import.meta.url),
    'utf8'
  )) as LingWindowProject;
  const source = await fs.readFile(
    new URL('../../src/new-emoji-92-tabs-validation/MainWindow.lcpp', import.meta.url),
    'utf8'
  );
  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: project.windows[0]?.id,
    enabledModules: [basicModule, installed],
    lingCppSourceCode: source
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /case 1:[\s\S]*调试输出\(L"表格06鼠标移入"\)/u);
  assert.match(cpp, /EU_SetElementMouseCallback\(g_newEmojiWindow, ne_element_7, LB_NE_Event_/u);
  assert.match(cpp, /int 行号 = lb_row;\s+int 列号 = lb_col;\s+int 动作 = lb_action;\s+int 值 = lb_value;/u);
  assert.match(cpp, /EU_SetTableCellActionCallback\(g_newEmojiWindow, ne_element_7, LB_NE_Event_/u);
  assert.match(cpp, /std::printf\("\[调试输出\] %s\\n", utf8\.data\(\)\);/u);
  assert.doesNotMatch(cpp, /^#include "new_emoji_bridge\.h"$/mu);
  assert.match(cpp, /#include "modules\/lingbuilder\.new_emoji\.ui\/include\/new_emoji_bridge\.h"/u);
});

test('new_emoji ListBox 所有事件生成真实参数并映射原生回调 ABI', async t => {
  const moduleRoot = path.resolve('..', '.lingbuilder', 'modules', 'lingbuilder.new_emoji.ui');
  let manifest: InstalledModule['manifest'];
  try {
    manifest = JSON.parse(await fs.readFile(path.join(moduleRoot, 'lingbuilder.module.json'), 'utf8')) as InstalledModule['manifest'];
  } catch {
    t.skip('当前环境未安装 new_emoji 模块，跳过 ListBox 事件参数生成回归测试。');
    return;
  }
  const listBox = manifest.contributes?.designerControls?.find(control => control.type === 'ListBox');
  assert.ok(listBox);
  const basicModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.win32.basic')!,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const installed: InstalledModule = {
    manifest,
    installPath: moduleRoot,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-listbox-events',
    name: 'NewEmoji 列表框事件参数',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '列表框事件',
      width: 640, height: 480, background: '#202028', description: '', designerBackend: 'new-emoji',
      controls: [{
        id: 'listbox', type: listBox.previewType as LingControl['type'], designerType: listBox.namespacedType, name: '列表框1', content: '列表框',
        x: 20, y: 20, width: 360, height: 260, fontSize: 14, background: '#202028', foreground: '#FFFFFF',
        isEnabled: true, visibility: 'Visible', properties: { ...listBox.defaultProps } as LingControl['properties'],
        events: {
          SelectionChanged: '_列表框1_选择变化',
          ItemClicked: '_列表框1_项目点击',
          ItemDoubleClicked: '_列表框1_项目双击',
          Edit: '_列表框1_项目编辑',
          Reorder: '_列表框1_项目重排',
          ContextMenu: '_列表框1_项目右键菜单',
          MouseDown: '_列表框1_鼠标按下',
          GotFocus: '_列表框1_获得焦点'
        }
      }]
    }]
  };
  const source = [
    '类 MainWindow : 公开 窗体',
    '  事件 _列表框1_选择变化(文本型 选中键列表)',
    '  结束',
    '  事件 _列表框1_项目点击(整数型 项目索引, 整数型 起始位置, 整数型 结束位置)',
    '  结束',
    '  事件 _列表框1_项目双击(整数型 项目索引, 整数型 触发方式, 整数型 附加值)',
    '  结束',
    '  事件 _列表框1_项目编辑(整数型 项目索引, 整数型 编辑字段, 整数型 动作, 文本型 文本)',
    '  结束',
    '  事件 _列表框1_项目重排(整数型 原索引, 整数型 新索引, 整数型 数量)',
    '  结束',
    '  事件 _列表框1_项目右键菜单(整数型 项目索引, 整数型 横坐标, 整数型 纵坐标)',
    '  结束',
    '  事件 _列表框1_鼠标按下(整数型 横坐标, 整数型 纵坐标, 整数型 鼠标按钮)',
    '  结束',
    '  事件 _列表框1_获得焦点()',
    '  结束',
    '结束类'
  ].join('\n');
  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main',
    enabledModules: [basicModule, installed],
    lingCppSourceCode: source
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /std::wstring 选中键列表 = LB_NE_FromUtf8\(lb_utf8, lb_utf8_length\);/u);
  assert.match(cpp, /int 项目索引 = lb_value;\s+int 起始位置 = lb_range_start;\s+int 结束位置 = lb_range_end;/u);
  assert.match(cpp, /int 项目索引 = lb_value;\s+int 触发方式 = lb_range_start;\s+int 附加值 = lb_range_end;/u);
  assert.match(cpp, /int 项目索引 = lb_index;\s+int 编辑字段 = lb_field;\s+int 动作 = lb_action;\s+std::wstring 文本 = LB_NE_FromUtf8\(lb_utf8, lb_utf8_length\);/u);
  assert.match(cpp, /int 原索引 = lb_from_index;\s+int 新索引 = lb_to_index;\s+int 数量 = lb_count;/u);
  assert.match(cpp, /int 项目索引 = lb_value;\s+int 横坐标 = lb_range_start;\s+int 纵坐标 = lb_range_end;/u);
  assert.match(cpp, /EU_SetListBoxChangeCallback\(g_newEmojiWindow, ne_element_1, LB_NE_Event_/u);
  assert.match(cpp, /EU_SetListBoxItemClickCallback\(g_newEmojiWindow, ne_element_1, LB_NE_Event_/u);
  assert.match(cpp, /EU_SetListBoxItemDoubleClickCallback\(g_newEmojiWindow, ne_element_1, LB_NE_Event_/u);
  assert.match(cpp, /EU_SetListBoxEditCallback\(g_newEmojiWindow, ne_element_1, LB_NE_Event_/u);
  assert.match(cpp, /EU_SetListBoxReorderCallback\(g_newEmojiWindow, ne_element_1, LB_NE_Event_/u);
  assert.match(cpp, /EU_SetListBoxContextMenuCallback\(g_newEmojiWindow, ne_element_1, LB_NE_Event_/u);
});

test('new_emoji Tabs 选择变化事件生成真实参数并映射原生回调 ABI', async t => {
  const moduleRoot = path.resolve('..', '.lingbuilder', 'modules', 'lingbuilder.new_emoji.ui');
  let manifest: InstalledModule['manifest'];
  try {
    manifest = JSON.parse(await fs.readFile(path.join(moduleRoot, 'lingbuilder.module.json'), 'utf8')) as InstalledModule['manifest'];
  } catch {
    t.skip('当前环境未安装 new_emoji 模块，跳过 Tabs 事件参数生成回归测试。');
    return;
  }
  const tabs = manifest.contributes?.designerControls?.find(control => control.type === 'Tabs');
  assert.ok(tabs);
  const selectionChanged = tabs.events?.find(event => event.name === 'SelectionChanged');
  assert.deepEqual(
    selectionChanged?.parameters?.map(parameter => [parameter.name, parameter.type]),
    [['选中索引', 'int'], ['项目数量', 'int'], ['动作', 'int']]
  );
  const basicModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.win32.basic')!,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const installed: InstalledModule = {
    manifest,
    installPath: moduleRoot,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-tabs-events',
    name: 'NewEmoji 标签页事件参数',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '标签页事件参数',
      width: 640, height: 480, background: '#202028', description: '', designerBackend: 'new-emoji',
      controls: [{
        id: 'tabs', type: tabs.previewType as LingControl['type'], designerType: tabs.namespacedType, name: '标签页1', content: '标签页',
        x: 20, y: 20, width: 420, height: 220, fontSize: 14, background: '#202028', foreground: '#FFFFFF',
        isEnabled: true, visibility: 'Visible', properties: { ...tabs.defaultProps } as LingControl['properties'],
        events: { SelectionChanged: '_标签页1_选择变化' }
      }]
    }]
  };
  const source = [
    '类 MainWindow : 公开 窗体',
    '  事件 _标签页1_选择变化(整数型 选中索引, 整数型 项目数量, 整数型 动作)',
    '    调试输出(选中索引)',
    '  结束',
    '结束类'
  ].join('\n');
  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main',
    enabledModules: [basicModule, installed],
    lingCppSourceCode: source
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.equal(generated.blockingDiagnostics.length, 0);
  assert.match(cpp, /int 选中索引 = lb_value;\s+int 项目数量 = lb_range_start;\s+int 动作 = lb_range_end;/u);
  assert.match(cpp, /EU_SetTabsChangeCallback\(g_newEmojiWindow, ne_element_1, LB_NE_Event_/u);
});

test('new_emoji tabs defer page binding until page controls are created', async t => {
  const moduleRoot = path.resolve('..', '.lingbuilder', 'modules', 'lingbuilder.new_emoji.ui');
  let manifest: unknown;
  try {
    manifest = JSON.parse(await fs.readFile(path.join(moduleRoot, 'lingbuilder.module.json'), 'utf8'));
  } catch {
    t.skip('当前环境未安装 new_emoji 模块，跳过标签页原生生成回归测试。');
    return;
  }

  const project = JSON.parse(await fs.readFile(
    new URL('../../.lingbuilder/projects/new-emoji-92-tabs-validation/window-designer.json', import.meta.url),
    'utf8'
  )) as LingWindowProject;
  const source = await fs.readFile(
    new URL('../../src/new-emoji-92-tabs-validation/MainWindow.lcpp', import.meta.url),
    'utf8'
  );
  const basicModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.win32.basic')!,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const newEmojiModule: InstalledModule = {
    manifest: manifest as InstalledModule['manifest'],
    installPath: moduleRoot,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: source,
    enabledModules: [basicModule, newEmojiModule]
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  const controls = project.windows[0]?.controls || [];
  const tabs = controls.find(control => control.designerType === 'lingbuilder.new_emoji.ui/Tabs');
  assert.ok(tabs, '验证项目必须包含主 Tabs 控件');
  const tabsMarker = cpp.split('\n').find(line => line.includes(`LB_NE_RegisterElement(`) && line.includes(`L"${tabs.name}"`));
  const tabsVariable = tabsMarker?.match(/LB_NE_RegisterElement\((ne_element_\d+),/u)?.[1];
  assert.ok(tabsVariable, '生成代码必须登记主 Tabs 控件变量');
  assert.match(cpp, new RegExp(`EU_SetTabsHeaderVisible\\(g_newEmojiWindow, ${tabsVariable}, 1\\)`));

  const page3Children = controls.filter(control => control.containerSlot === 'validation-page-03');
  const lastGeneratedPage3Child = [...page3Children].reverse().find(control =>
    cpp.split('\n').some(line => line.includes('LB_NE_RegisterElement(') && line.includes(`L"${control.name}"`))
  );
  assert.ok(lastGeneratedPage3Child, '17-24 页面至少应生成一个子控件');
  const lastChildMarker = cpp.split('\n').find(line => line.includes('LB_NE_RegisterElement(') && line.includes(`L"${lastGeneratedPage3Child.name}"`))!;
  const lastChildIndex = cpp.indexOf(lastChildMarker);
  const pageBindingIndex = cpp.indexOf(`EU_SetTabsPageElements(g_newEmojiWindow, ${tabsVariable},`);
  assert.ok(lastChildIndex >= 0 && pageBindingIndex > lastChildIndex, '标签页绑定必须晚于 17-24 页子控件创建');
  const configuredActiveIndex = Number(tabs.properties?.activeIndex ?? tabs.properties?.selectedIndex ?? 0);
  if (configuredActiveIndex > 0) {
    assert.match(cpp, new RegExp(`EU_SetTabsActive\\(g_newEmojiWindow, ${tabsVariable}, ${configuredActiveIndex}\\)`));
  } else {
    assert.doesNotMatch(cpp, new RegExp(`EU_SetTabsActive\\(g_newEmojiWindow, ${tabsVariable}, 2\\)`));
  }

  const container = controls.find(control =>
    control.containerSlot === 'validation-page-03' && control.designerType === 'lingbuilder.new_emoji.ui/Container'
  );
  assert.ok(container, '17-24 页面必须包含 Container 控件');
  const containerMarker = cpp.split('\n').find(line => line.includes('LB_NE_RegisterElement(') && line.includes(`L"${container.name}"`))!;
  const containerMarkerIndex = cpp.indexOf(containerMarker);
  const containerLayoutIndex = cpp.indexOf(`EU_SetPanelLayout(g_newEmojiWindow,`, containerMarkerIndex);
  assert.ok(containerMarkerIndex >= 0 && containerLayoutIndex > containerMarkerIndex, 'Container 创建后必须显式关闭 fill_parent 布局');
  assert.match(cpp.slice(containerLayoutIndex, containerLayoutIndex + 90), /EU_SetPanelLayout\(g_newEmojiWindow, ne_element_\d+, 0, 0\);/u);

  const byName = new Map(controls.map(control => [control.name, control]));
  assert.equal(byName.get('容器20')?.parentId, 'tabs-ne92-23-main');
  assert.equal(byName.get('链接17')?.parentId, 'tabs-ne92-20-container');
  assert.equal(byName.get('图标18')?.parentId, 'tabs-ne92-20-container');
  assert.equal(byName.get('间距19')?.parentId, 'tabs-ne92-20-container');
  const transparentLayout = byName.get('布局25');
  assert.equal(transparentLayout?.properties?.backgroundColor, 'transparent');
  const transparentLayoutMarker = transparentLayout
    ? cpp.indexOf(cpp.split('\n').find(line => line.includes('LB_NE_RegisterElement(') && line.includes(`L"${transparentLayout.name}"`)) || '')
    : -1;
  assert.ok(transparentLayoutMarker >= 0, '透明 Layout 必须进入生成的元素注册表');
  assert.match(cpp.slice(transparentLayoutMarker, transparentLayoutMarker + 700), /EU_SetElementColor\(g_newEmojiWindow, ne_element_\d+, 0x00000000u, 0xFFF8FAFCu\);/u);
  assert.deepEqual(
    ['页眉21', '侧边栏22', '主要区域23', '页脚24'].map(name => byName.get(name)?.properties?.backgroundColor),
    ['#FF151B2A', '#FF172033', '#FF111827', '#FF151B2A']
  );
  assert.match(cpp, /EU_CreateMain\(g_newEmojiWindow, ne_tab_page_1_3,[^\n]+259, 96, 897, 350\);/u);
  assert.match(cpp, /EU_CreateContainer\(g_newEmojiWindow, ne_element_\d+, 381, 32, 480, 250\);/u);
  assert.match(cpp, /EU_SetContainerLayout\(g_newEmojiWindow, ne_element_\d+, 1, 2, 12\);/u);
  assert.match(cpp, /EU_CreateLink\(g_newEmojiWindow, ne_element_\d+, [^\n]+, 0, 0, 480, 44\);/u);
  assert.match(cpp, /EU_CreateIcon\(g_newEmojiWindow, ne_element_\d+, [^\n]+, 0, 56, 480, 146\);/u);
  assert.match(cpp, /EU_CreateSpace\(g_newEmojiWindow, ne_element_\d+, 0, 214, 480, 16\);/u);
});

test('UI 后端命令契约可注册扩展并准确扫描源码调用', () => {
  const backendId = 'test-ui-backend-contract';
  registerNativeUiBackendCommandContract({
    backendId,
    displayName: '测试 UI 后端',
    supportsCommand: ({ commandName }) => commandName === '信息框',
    formatUnsupportedDiagnostic: (call, context) => `${context.commandName}@${call.line}`
  });

  assert.equal(getNativeUiBackendCommandContract(backendId)?.displayName, '测试 UI 后端');
  assert.ok(listNativeUiBackendCommandContracts().some(contract => contract.backendId === NEW_EMOJI_UI_BACKEND_ID));

  const source = [
    '类 MainWindow',
    '    事件 创建完毕()',
    '        调试输出("字符串内的 窗口_取消关闭() 不应识别")',
    '        // 窗口_取消关闭()',
    '        信息框("正常调用", 64, "提示")',
    '        窗口_取消关闭()',
    '    结束',
    '结束类'
  ].join('\n');
  assert.deepEqual(
    collectLingCppCommandCalls(parseLingCpp(source).program, ['信息框', '窗口_取消关闭']),
    [{ name: '信息框', line: 5 }, { name: '窗口_取消关闭', line: 6 }]
  );
  assert.match(
    getUiBackendCommandDiagnostics('missing-ui-backend', parseLingCpp(source).program, [])[0]!,
    /未注册 UI 后端.*已阻止/u
  );

  const unknownBackendProject: LingWindowProject = {
    schemaVersion: 2,
    id: 'unknown-backend-project',
    name: '未知后端',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '未知后端',
      width: 640, height: 420, background: '#202020', description: '', designerBackend: 'future-ui', controls: []
    }]
  };
  const unknownBackend = generateLingCppNativeWin32Project(unknownBackendProject, { lingCppSourceCode: '类 MainWindow\n结束类' });
  assert.ok(unknownBackend.blockingDiagnostics.some(item => item.includes('未注册 UI 后端')));
  assert.ok(unknownBackend.blockingDiagnostics.some(item => item.includes('尚未注册原生 C++ 布局生成器')));
});

test('new_emoji 契约覆盖可移植 Win32 基础命令和完整窗口事件上下文', () => {
  const basicManifest = BUILTIN_MODULES.find(module => module.id === 'lingbuilder.win32.basic')!;
  const basicModule: InstalledModule = {
    manifest: basicManifest,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2,
      id: 'lingbuilder.new_emoji.ui',
      name: 'new_emoji 原生界面库',
      version: '1.0.0',
      category: '界面',
      description: '测试模块',
      targets: [{ id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc' }]
    },
    installPath: 'C:/modules/lingbuilder.new_emoji.ui',
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const supportedSource = '类 MainWindow\n    事件 创建完毕()\n        调试输出(控件_取文本("编辑框1"))\n    结束\n结束类';
  const closingSource = '类 MainWindow\n    事件 关闭前()\n        窗口_取消关闭()\n    结束\n结束类';

  assert.deepEqual(
    getUiBackendCommandDiagnostics(NEW_EMOJI_UI_BACKEND_ID, parseLingCpp(supportedSource).program, [basicModule]),
    []
  );
  assert.deepEqual(
    getUiBackendCommandDiagnostics(NEW_EMOJI_UI_BACKEND_ID, parseLingCpp(closingSource).program, [basicModule]),
    []
  );

  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-contract-project',
    name: 'new_emoji 命令契约',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '契约测试',
      width: 640, height: 420, background: '#111827', description: '', designerBackend: 'new-emoji', controls: []
    }]
  };
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 MainWindow\n结束类',
    enabledModules: [basicModule, newEmojiModule]
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  const bindingNames = new Set((basicManifest.bindings?.commands || []).map(binding => binding.command));
  for (const commandName of NEW_EMOJI_WIN32_BASIC_COMMANDS) {
    assert.ok(bindingNames.has(commandName), `契约命令必须存在于 Win32 基础模块 binding：${commandName}`);
    assert.ok(cpp.includes(`${commandName}(`), `new_emoji 运行时必须实现契约命令：${commandName}`);
  }
  // 窗口_关闭自身：双后端都必须是「标准关闭流程」（PostMessage WM_CLOSE），不是 结束() 的直接销毁——
  // Win32 靠窗口计数保证最后一窗才退出，NE 靠 WM_CLOSE 子类化派发 Closing/可取消。
  // 本用例是 new_emoji 后端模型，断言 NE 形态；Win32 形态（hwnd_ 变体）由
  // scripts/smoke-win32-close-self.ts 双平台冒烟与 win32-basic 文档表钉住。
  assert.ok(cpp.includes('bool 窗口_关闭自身()'), 'new_emoji 运行时必须实现 窗口_关闭自身');
  assert.ok(cpp.includes('if (!g_newEmojiWindow) return false;\n    PostMessageW(g_newEmojiWindow, WM_CLOSE, 0, 0);'), 'NE 后端 窗口_关闭自身 必须走标准 WM_CLOSE 流程');

  // 延迟调用：new_emoji 后端没有窗口类与可截获的 WM_TIMER（引擎窗口过程会消费主窗口
  // 定时器消息），改为 message-only 宿主窗口承载一次性计时器 + 生成器侧处理器 trampoline。
  // 处理器写成「事件」形态验证 trampoline 覆盖：事件块本身不会作为 C++ 函数自动发射。
  const delayed = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 MainWindow\n    空 触发()\n        延迟调用(3000, &_加载完成)\n    结束\n    事件 _加载完成()\n        调试输出("延迟完成")\n    结束\n结束类',
    enabledModules: [basicModule, newEmojiModule]
  });
  assert.deepEqual(delayed.blockingDiagnostics, []);
  const delayedCpp = delayed.files.reduce((acc, file) => file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(delayedCpp, /延迟调用\(3000, L"_加载完成"\);/u);
  assert.match(delayedCpp, /static void LB_NE_DelayedCall_1_加载完成\(\) \{/u);
  assert.match(delayedCpp, /if \(std::wcscmp\(handlerName, L"_加载完成"\) == 0\) return LB_NE_DelayedCall_1_加载完成;/u);
  assert.match(delayedCpp, /static bool 延迟调用\(int milliseconds, const wchar_t\* handlerName\)/u);
  assert.match(delayedCpp, /LB_NE_InitializeDelayedCallHost\(\);/u);
  assert.match(delayedCpp, /CreateWindowExW\(0, L"LingBuilderNEDelayedCallHost"[\s\S]*?HWND_MESSAGE/u);
  // 主窗口销毁后未到期回调一律丢弃，保证「窗口销毁后不再触发」。
  assert.match(delayedCpp, /if \(callback && g_newEmojiWindow && IsWindow\(g_newEmojiWindow\)\) callback\(\);/u);

  const textModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.std.text')!,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const portable = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 MainWindow\n    事件 创建完毕()\n        调试输出(文本_取长度("abc"))\n    结束\n结束类',
    enabledModules: [basicModule, textModule, newEmojiModule]
  });
  const portableCpp = portable.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.doesNotMatch(portable.blockingDiagnostics.join('\n'), /文本_取长度/u);
  assert.match(portableCpp, /int 文本_取长度\(const wchar_t\* text\)/u);
  assert.match(portableCpp, /调试输出\(文本_取长度\(L"abc"\)\);/u);

  const commonControlsModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.win32.common-controls')!,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const blocked = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 MainWindow\n    事件 创建完毕()\n        列表视图_添加行("列表1", "名称\\t状态")\n    结束\n结束类',
    enabledModules: [basicModule, commonControlsModule, newEmojiModule]
  });
  assert.ok(blocked.blockingDiagnostics.some(item => item.includes('列表视图_添加行') && item.includes('生成 C++ 前阻止构建')));

  const menuProject: LingWindowProject = {
    ...project,
    resources: [{
      id: 'instance-menu', type: 'PopupMenu', name: '实例菜单', ownerWindowId: 'main', targetControlId: 'main',
      items: [{ id: 'open', label: '打开', selectedHandler: '_菜单_打开' }]
    }]
  };
  const menuSource = [
    '类 MainWindow',
    '    事件 创建完毕()',
    '        弹出菜单_显示(实例菜单)',
    '    结束',
    '    事件 _菜单_打开()',
    '        调试输出("打开")',
    '    结束',
    '结束类'
  ].join('\n');
  const menuGenerated = generateLingCppNativeWin32Project(menuProject, {
    lingCppSourceCode: menuSource,
    enabledModules: [basicModule, commonControlsModule, newEmojiModule]
  });
  const menuCpp = menuGenerated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.deepEqual(menuGenerated.blockingDiagnostics, []);
  assert.deepEqual([...NEW_EMOJI_WIN32_MENU_COMMANDS], ['上下文菜单_显示', '弹出菜单_显示', '弹出菜单_在坐标显示', '菜单_取最后项目']);
  assert.match(menuCpp, /TrackPopupMenuEx\(menu, TPM_RETURNCMD \| TPM_RIGHTBUTTON/u);
  assert.match(menuCpp, /弹出菜单_显示\(L"实例菜单"\)/u);
  assert.match(menuCpp, /if \(handler == L"_菜单_打开"\)[\s\S]*调试输出\(L"打开"\)/u);
});

test('new_emoji 原生 EU binding 均衔接到导出头文件', async t => {
  const moduleRoot = path.resolve('..', '.lingbuilder', 'modules', 'lingbuilder.new_emoji.ui');
  try {
    await fs.access(path.join(moduleRoot, 'lingbuilder.module.json'));
  } catch {
    t.skip('当前环境未安装 new_emoji 模块，跳过本机模块包完整性审计。');
    return;
  }
  const manifest = JSON.parse(await fs.readFile(path.join(moduleRoot, 'lingbuilder.module.json'), 'utf8')) as {
    contributes?: { commands?: Array<{ name: string; visibility?: string }> };
    bindings?: { commands?: Array<{ command: string; runtimeName: string }> };
  };
  const headers = await Promise.all([
    fs.readFile(path.join(moduleRoot, 'include', 'new_emoji_bridge.h'), 'utf8'),
    fs.readFile(path.join(moduleRoot, 'include', 'exports.h'), 'utf8')
  ]);
  const declarations = headers.join('\n');
  const bindings = manifest.bindings?.commands || [];
  assert.ok(bindings.length > 1500, `应审计全量 new_emoji 命令，当前仅 ${bindings.length} 条`);
  const nativeCommandNames = new Set((manifest.contributes?.commands || [])
    .filter(command => command.visibility === 'advanced')
    .map(command => command.name));
  const nativeBindings = bindings.filter(binding => nativeCommandNames.has(binding.command));
  // ⑧A 直调改名后 advanced 绑定共 1623 条（取项矩形/取项矩形2/取标签条内容宽/两条直调）。
  assert.equal(nativeBindings.length, 1623);
  const missing = nativeBindings.filter(binding => !declarations.includes(`${binding.runtimeName}(`));
  assert.deepEqual(missing, [], `以下 binding 未在模块头文件声明：${missing.map(item => item.command).join('、')}`);
});

test('new_emoji 设计器预览使用与原生库一致的明暗主题令牌', () => {
  const dark = getNewEmojiThemePreview('#111827');
  assert.equal(dark.mode, 'dark');
  assert.equal(dark.panelBackground, '#1E1E2E');
  assert.equal(dark.buttonBackground, '#45475A');
  assert.equal(dark.editBackground, '#313244');
  assert.equal(dark.focusBorder, '#89B4FA');

  const light = getNewEmojiThemePreview('#FFFFFF');
  assert.equal(light.mode, 'light');
  assert.equal(light.panelBackground, '#EFF1F5');
  assert.equal(light.buttonBackground, '#CCD0DA');
  assert.equal(light.editBackground, '#E6E9EF');
  assert.equal(light.focusBorder, '#1E66F5');

  assert.equal(isNewEmojiTextInputControl({ ...createControl('input', undefined, 'TextBox'), designerType: 'lingbuilder.new_emoji.ui/Input' }), true);
  assert.equal(isNewEmojiTextInputControl({ ...createControl('edit', undefined, 'TextBox'), designerType: 'lingbuilder.new_emoji.ui/EditBox' }), true);
  assert.equal(isNewEmojiTextInputControl(createControl('button', undefined, 'Button')), false);
});

test('new_emoji 模块贡献控件不会因兼容 Win32 类型产生不支持误报', () => {
  const namespacedTabs = {
    ...createControl('模块标签页', undefined, 'TabControl'),
    designerType: 'lingbuilder.new_emoji.ui/Tabs'
  };
  const unsupportedLegacy = createControl('未知旧控件', undefined, 'TabControl');
  const windowModel: LingWindowModel = {
    id: 'main',
    fileName: 'MainWindow.xml',
    className: '主窗口',
    title: '主窗口',
    width: 640,
    height: 480,
    background: '#1E1E2E',
    description: '',
    controls: [namespacedTabs, unsupportedLegacy]
  };

  assert.deepEqual(getNewEmojiUnsupportedControlDiagnostics(windowModel), [
    'new_emoji 设计器暂不支持控件“未知旧控件”(TabControl)；该控件不会被伪装成 Win32 控件生成。'
  ]);
});

test('Win32 工具箱移除上传外观控件并注册非可视文件对话框', () => {
  const upload = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'Upload');
  const dragUpload = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'DragUpload');
  const fileDialog = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'FileDialog');
  assert.equal(upload, undefined);
  assert.equal(dragUpload, undefined);
  assert.ok(fileDialog);
  assert.equal(fileDialog.isVisual, false);
  assert.equal(fileDialog.moduleId, 'lingbuilder.win32.common-controls');
  assert.equal(fileDialog.nativeAdapter, 'file-dialog-resource');
  assert.deepEqual(fileDialog.events.map(event => event.name), ['FilesSelected', 'FilesDropped', 'Cancelled']);
  assert.ok(fileDialog.properties.some(property => property.key === 'multiple'));
  assert.ok(fileDialog.properties.some(property => property.key === 'allowDrop'));
});

test('Rebar 从新建入口移除但保留旧项目兼容定义', () => {
  const legacyRebar = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'ReBar');
  assert.ok(legacyRebar);
  assert.equal(legacyRebar.legacyOnly, true);
  assert.equal(legacyRebar.isContainer, true);
  assert.equal(getCreatableWin32ControlDefinitions().some(definition => definition.type === 'ReBar'), false);
  assert.equal(getWin32ControlsForModule('lingbuilder.win32.common-controls').some(definition => definition.type === 'ReBar'), false);
});

test('非可视文件对话框绑定按钮和拖放目标并生成统一结果事件', () => {
  const button = { ...createControl('choose', undefined, 'Button'), name: '选择附件按钮', events: { Click: '选择附件按钮_被单击' } };
  const picture = { ...createControl('picture', undefined, 'Image'), name: '附件图片框' };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'file-dialog-resource',
    name: '文件对话框资源',
    resources: [{
      id: 'file-dialog-1', type: 'FileDialog', name: '文件对话框1', ownerWindowId: 'main',
      triggerControlId: 'choose', dropTargetId: 'picture', title: '选择附件', filter: '图片|*.png;*.jpg|所有文件|*.*',
      multiple: true, allowDrop: true, filesSelectedHandler: '文件对话框1_文件已选择',
      filesDroppedHandler: '文件对话框1_文件被拖入', cancelledHandler: '文件对话框1_选择被取消'
    }],
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '文件选择', width: 640, height: 420, background: '#202028', description: '', controls: [button, picture] }]
  };
  const enabledModules = ['lingbuilder.win32.basic', 'lingbuilder.win32.common-controls'].map(id => ({ manifest: BUILTIN_MODULES.find(module => module.id === id)!, installPath: 'builtin', isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] }));
  const source = `类 主窗口 : 公开 窗体
    事件 文件对话框1_文件已选择()
        调试输出(文件对话框_取文件(文件对话框1, 0))
    结束
    事件 文件对话框1_文件被拖入()
        调试输出(文件对话框_取文件数量(文件对话框1))
    结束
    事件 文件对话框1_选择被取消()
        调试输出("已取消")
    结束
结束类`;
  const generated = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source, enabledModules });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /FileDialogSpec g_fileDialogs/);
  assert.match(cpp, /L"file-dialog-1", L"文件对话框1", 0, 1001, 1002, true, true/u);
  assert.match(cpp, /HandleFileDialogTrigger\(control->id\)/);
  assert.match(cpp, /HandleFileDialogDrop\(dropPoint, droppedFiles_\)/);
  assert.match(cpp, /PtInRect\(&bounds, dropPoint\)/);
  assert.match(cpp, /UpdateFileDialogImageTarget\(dialog, accepted\)/);
  assert.match(cpp, /UpdateFileDialogImageTarget\(spec, files\)/);
  assert.match(cpp, /FOS_ALLOWMULTISELECT/);
  assert.match(cpp, /FilesSelected/);
  assert.match(cpp, /FilesDropped/);
  assert.match(cpp, /文件对话框_取文件\(L"文件对话框1", 0\)/u);
  assert.ok(!generated.diagnostics.some(diagnostic => diagnostic.includes('文件对话框')));
});

test('上下文菜单与弹出菜单作为非可视资源生成右键绑定、主动显示命令和项目事件', () => {
  const button = { ...createControl('menu-target', undefined, 'Button'), name: '菜单按钮' };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'menu-resource-project',
    name: '菜单资源项目',
    resources: [
      {
        id: 'context-menu-1', type: 'ContextMenu', name: '上下文菜单1', ownerWindowId: 'main', targetControlId: 'menu-target',
        items: [
          { id: 'open', label: '打开', enabled: true, selectedHandler: '上下文菜单1_打开被选择' },
          { id: 'separator-1', label: '', separator: true },
          { id: 'locked', label: '锁定', enabled: false, checked: true }
        ]
      },
      {
        id: 'popup-menu-1', type: 'PopupMenu', name: '弹出菜单1', ownerWindowId: 'main', targetControlId: '',
        items: [{ id: 'refresh', label: '刷新', enabled: true, selectedHandler: '弹出菜单1_刷新被选择' }]
      }
    ],
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '菜单', width: 640, height: 420, background: '#202028', description: '', controls: [button] }]
  };
  const enabledModules = ['lingbuilder.win32.basic', 'lingbuilder.win32.common-controls'].map(id => ({ manifest: BUILTIN_MODULES.find(module => module.id === id)!, installPath: 'builtin', isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] }));
  const source = `类 主窗口 : 公开 窗体
    事件 上下文菜单1_打开被选择()
        调试输出(菜单_取最后项目("上下文菜单1"))
    结束
    事件 弹出菜单1_刷新被选择()
        弹出菜单_在坐标显示("弹出菜单1", 取鼠标水平位置(), 取鼠标垂直位置())
    结束
结束类`;
  const generated = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source, enabledModules });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /MenuResourceSpec g_menuResources/);
  assert.match(cpp, /L"context-menu-1", L"上下文菜单1", 0, 1001, true/u);
  assert.match(cpp, /L"popup-menu-1", L"弹出菜单1", 0, 0, false/u);
  assert.match(cpp, /case WM_CONTEXTMENU/);
  assert.match(cpp, /message == WM_CONTEXTMENU && self->HandleContextMenu\(hwnd, lParam\)/);
  assert.match(cpp, /WM_CTLCOLORSCROLLBAR \|\| message == WM_CONTEXTMENU/);
  assert.match(cpp, /TrackPopupMenuEx\(menu, TPM_RETURNCMD \| TPM_RIGHTBUTTON/);
  assert.match(cpp, /AppendMenuW\(menu, MF_SEPARATOR/);
  assert.match(cpp, /上下文菜单_显示/);
  assert.match(cpp, /int 取鼠标水平位置\(\) const/u);
  assert.match(cpp, /int 取鼠标垂直位置\(\) const/u);
  assert.match(cpp, /弹出菜单_在坐标显示\(L"弹出菜单1", 取鼠标水平位置\(\), 取鼠标垂直位置\(\)\)/u);
  assert.match(cpp, /POINT point = \{ x, y \};\s+return ShowMenuResource\(\*menu, point\);/u);
  assert.doesNotMatch(cpp, /POINT point = \{ x, y \}; ClientToScreen\(hwnd_, &point\);/u);
  assert.match(cpp, /菜单_取最后项目\(L"上下文菜单1"\)/u);
  assert.match(cpp, /TextEquals\(eventName, L"open"\).*上下文菜单1_打开被选择/u);
  assert.ok(!generated.diagnostics.some(diagnostic => diagnostic.includes('菜单“')));
});

test('视频播放器注册 Media Foundation 属性、命令和原生播放生命周期', () => {
  const definition = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'VideoPlayer');
  assert.ok(definition);
  assert.equal(definition.nativeAdapter, 'media-foundation-video');
  assert.deepEqual(definition.events.map(event => event.name), ['MediaOpened', 'PlaybackEnded', 'Error']);
  assert.deepEqual(definition.requiredLibraries, ['mfplat.lib', 'mfplay.lib', 'mfuuid.lib']);
  assert.equal(createDefaultControlProperties('VideoPlayer').volume, 100);

  const video = {
    ...createControl('video', undefined, 'VideoPlayer'),
    name: '视频播放器1',
    properties: { videoSource: 'assets/demo.mp4', autoPlay: true, loop: true, volume: 72 },
    events: { MediaOpened: '视频播放器1_媒体已打开', PlaybackEnded: '视频播放器1_播放完毕', Error: '视频播放器1_播放错误' }
  };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'video-player-project',
    name: '视频播放器项目',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '视频播放', width: 760, height: 520, background: '#202028', description: '', controls: [video] }]
  };
  const enabledModules = ['lingbuilder.win32.basic', 'lingbuilder.win32.common-controls'].map(id => ({ manifest: BUILTIN_MODULES.find(module => module.id === id)!, installPath: 'builtin', isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] }));
  const source = `类 主窗口 : 公开 窗体
    事件 视频播放器1_媒体已打开()
        视频播放器_设置音量("视频播放器1", 80)
    结束
    事件 视频播放器1_播放完毕()
        调试输出("播放完毕")
    结束
    事件 视频播放器1_播放错误()
        调试输出("视频播放失败")
    结束
结束类`;
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source, enabledModules }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /#include <mfplay\.h>/);
  assert.match(cpp, /#pragma comment\(lib, "mfplay\.lib"\)/);
  assert.match(cpp, /MFPCreateMediaPlayer\(mediaUrl/);
  assert.match(cpp, /L"assets\/demo\.mp4"/);
  assert.match(cpp, /视频播放器_设置音量\(L"视频播放器1", 80\)/u);
  assert.match(cpp, /DispatchLingEvent\(\*control, L"PlaybackEnded"\)/);
  assert.match(cpp, /MFStartup\(MF_VERSION\)/);
  assert.match(cpp, /MFShutdown\(\)/);
});

test('动画控件使用 Media Foundation 播放现代编码 AVI 并保留完成与循环语义', () => {
  const definition = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'Animation');
  assert.ok(definition);
  assert.equal(definition.nativeAdapter, 'media-foundation-animation');
  assert.equal(definition.nativeClass, 'STATIC');
  assert.deepEqual(definition.requiredLibraries, ['mfplat.lib', 'mfplay.lib', 'mfuuid.lib']);

  const animation = {
    ...createControl('animation', undefined, 'Animation'),
    name: '动画控件1',
    properties: { aviSource: 'assets/demo-h264.avi', autoPlay: true, loop: true },
    events: { Finished: '动画控件1_播放完毕' }
  };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'animation-project',
    name: '动画项目',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '动画播放', width: 640, height: 480, background: '#202028', description: '', controls: [animation] }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n    事件 动画控件1_播放完毕()\n        调试输出("播放完毕")\n    结束\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"Animation"[^\n]+L"assets\/demo-h264\.avi"[^\n]+24576/u);
  assert.match(cpp, /IsType\(control, L"Animation"\) \|\| IsType\(control, L"VideoPlayer"\)/u);
  assert.match(cpp, /InitializeVideoPlayer\(runtimeControls_\.back\(\), control, control\.data/u);
  assert.doesNotMatch(cpp, /Animate_Open\(child, control\.data\)/u);
  assert.match(cpp, /if \(animation\) DispatchLingEvent\(\*control, L"Finished"\)/u);
  assert.match(cpp, /SetPosition\(MFP_POSITIONTYPE_100NS/u);
  assert.match(cpp, /AVI 播放失败/u);
  assert.match(cpp, /OutputDebugStringW\(L"LingBuilder：动画控件无法播放 AVI，请检查文件是否损坏或系统是否具备对应解码器。\\n"\);/u);
  assert.doesNotMatch(cpp, /OutputDebugStringW\(L"[^"\r\n]*[\r\n]+[^"\r\n]*"\);/u);
});

test('原生 Win32 上传控件生成文件选择、格式过滤、文件列表和拖放处理且不依赖 new_emoji', () => {
  const upload = { ...createControl('upload', undefined, 'Upload'), name: '附件上传', width: 360, height: 220, properties: { multiple: true, accept: '.pdf,.doc,.xls,.zip,.png,.jpg,.jgp', showFileList: true, showTip: true, showActions: true, limit: 12, maxSizeKb: 20480 }, events: { FilesSelected: '附件上传_文件已选择', UploadAction: '附件上传_上传操作' } };
  const dragUpload = { ...createControl('drag-upload', undefined, 'DragUpload'), name: '拖拽附件', x: 380, width: 360, height: 220, properties: { multiple: true, accept: '.pdf,.doc,.xls,.zip,.png,.jpg,.jgp', showFileList: true, showTip: true, showActions: true, dropEnabled: true }, events: { FilesSelected: '拖拽附件_文件已选择', UploadAction: '拖拽附件_上传操作' } };
  const project: LingWindowProject = { schemaVersion: 2, id: 'native-upload', name: '原生上传', windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '原生上传', width: 780, height: 520, background: '#202028', description: '', controls: [upload, dragUpload] }] };
  const enabledModules = ['lingbuilder.win32.basic', 'lingbuilder.win32.common-controls'].map(id => ({ manifest: BUILTIN_MODULES.find(module => module.id === id)!, installPath: 'builtin', isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] }));
  const source = `类 主窗口 : 公开 窗体
    事件 附件上传_文件已选择()
        调试输出(上传_取文件("附件上传", 0))
        上传_打开("附件上传")
    结束
    事件 附件上传_上传操作()
        调试输出("开始上传")
    结束
结束类`;
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source, enabledModules }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /CLSID_FileOpenDialog/);
  assert.match(cpp, /FOS_ALLOWMULTISELECT/);
  assert.match(cpp, /WM_DROPFILES/);
  assert.match(cpp, /IsUploadControl/);
  assert.match(cpp, /上传_取文件\(L"附件上传", 0\)/u);
  assert.match(cpp, /上传_打开文件选择\(L"附件上传"\)/u);
  assert.doesNotMatch(cpp, /上传_打开\(L"附件上传"\)/u);
  assert.match(cpp, /L"\.pdf,\.doc,\.xls,\.zip,\.png,\.jpg,\.jgp"/u);
  assert.doesNotMatch(cpp, /new_emoji_bridge|NE_创建上传|new_emoji\.dll/u);
});

test('编辑框垂直对齐默认居中并提供顶部、居中、底部选项', () => {
  const textBox = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'TextBox');
  assert.ok(textBox);
  const verticalAlign = textBox.properties.find(property => property.key === 'verticalAlign');
  assert.ok(verticalAlign);
  assert.equal(verticalAlign.type, 'enum');
  assert.equal(verticalAlign.defaultValue, 'center');
  assert.deepEqual(verticalAlign.options?.map(option => option.value), ['top', 'center', 'bottom']);
  assert.equal(createDefaultControlProperties('TextBox').verticalAlign, 'center');

  const textAlign = textBox.properties.find(property => property.key === 'textAlign');
  assert.ok(textAlign);
  assert.deepEqual(textAlign.options, [
    { value: 'left', label: '左对齐' },
    { value: 'center', label: '居中' },
    { value: 'right', label: '右对齐' }
  ]);

  const scrollBars = textBox.properties.find(property => property.key === 'scrollBars');
  assert.deepEqual(scrollBars?.options, [
    { value: 'none', label: '无' },
    { value: 'horizontal', label: '水平' },
    { value: 'vertical', label: '垂直' },
    { value: 'both', label: '水平和垂直' }
  ]);
});

test('按钮圆角属性允许输入 0 到 100，并默认使用 6 像素', () => {
  const button = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'Button');
  assert.ok(button);
  const cornerRadius = button.properties.find(property => property.key === 'cornerRadius');
  assert.ok(cornerRadius);
  assert.equal(cornerRadius.type, 'number');
  assert.equal(cornerRadius.label, '圆角大小');
  assert.equal(cornerRadius.defaultValue, 6);
  assert.equal(cornerRadius.min, 0);
  assert.equal(cornerRadius.max, 100);
  assert.equal(createDefaultControlProperties('Button').cornerRadius, 6);
});

test('圆角按钮使用实际父容器背景清理四角而不是固定使用主窗口背景', () => {
  const tab = {
    ...createControl('tabs', undefined, 'TabControl'),
    properties: { tabs: [{ id: 'page1', title: '标签页1' }], selectedIndex: 0, imageListId: '' }
  } satisfies LingControl;
  const button = {
    ...createControl('rounded-button', 'tabs', 'Button'),
    containerSlot: 'page1',
    background: '#0E84D4',
    properties: { ...createDefaultControlProperties('Button'), cornerRadius: 12 }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'rounded-button-tab-page',
    name: '选项卡圆角按钮',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#2B3139', description: '', controls: [tab, button]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /COLORREF ResolveControlSurroundingColor\(const ControlSpec& control, HWND controlHwnd\) const/u);
  assert.match(cpp, /return tabControl \? ResolveTabBackground\(\*tabControl\) : GetSysColor\(COLOR_WINDOW\);/u);
  assert.match(cpp, /COLORREF surrounding = ResolveControlSurroundingColor\(\*control, item->hwndItem\);/u);
  assert.match(cpp, /HBRUSH cornerBrush = CreateSolidBrush\(surrounding\);/u);
  assert.doesNotMatch(cpp, /HBRUSH cornerBrush = CreateSolidBrush\(spec_\.background\);/u);
});

test('ListView 设计器预览实时消费列、行、模式和网格线属性', () => {
  const listView = {
    ...createControl('records', undefined, 'ListView'),
    properties: {
      columns: [
        { title: '序号', width: 80, image: -1, alignment: 'center' },
        { title: '名称', width: 160, image: 2, alignment: 'right' }
      ],
      items: [
        { id: '1', cells: ['1', 'LingBuilder'], image: 3 },
        { id: '2', cells: ['2', '中文 IDE'], image: -1 }
      ],
      view: 'details',
      gridLines: true,
      multiple: true,
      borderColor: '#123456',
      borderWidth: 3,
      headerHeight: 34,
      itemHeight: 32
    }
  } satisfies LingControl;

  assert.deepEqual(createListViewPreviewModel(listView), {
    mode: 'details',
    gridLines: true,
    multiple: true,
    borderColor: '#123456',
    borderWidth: 3,
    headerHeight: 34,
    itemHeight: 32,
    columns: [
      { title: '序号', width: 80, image: -1, alignment: 'center' },
      { title: '名称', width: 160, image: 2, alignment: 'right' }
    ],
    rows: [
      { id: '1', cells: ['1', 'LingBuilder'], image: 3 },
      { id: '2', cells: ['2', '中文 IDE'], image: -1 }
    ]
  });

  const markup = renderToStaticMarkup(React.createElement(ListViewDesignerPreview, { control: listView }));
  assert.match(markup, /data-list-view-preview="details"/u);
  assert.match(markup, />序号</u);
  assert.match(markup, />名称</u);
  assert.match(markup, />LingBuilder</u);
  assert.match(markup, />中文 IDE</u);
  assert.match(markup, /border:3px solid #123456/u);
  assert.match(markup, /height:34px/u);
  assert.match(markup, /height:32px/u);
});

test('Header 每列文字对齐同步到设计器预览', () => {
  const header = {
    ...createControl('header-preview', undefined, 'Header'),
    properties: {
      columns: [
        { title: '左列', width: 80, image: -1, alignment: 'left' },
        { title: '中列', width: 90, image: -1, alignment: 'center' },
        { title: '右列', width: 100, image: -1, alignment: 'right' }
      ],
      imageListId: ''
    }
  } satisfies LingControl;
  const markup = renderToStaticMarkup(React.createElement(HeaderDesignerPreview, { control: header }));
  assert.match(markup, /justify-start text-left/u);
  assert.match(markup, /justify-center text-center/u);
  assert.match(markup, /justify-end text-right/u);
});

test('选项卡设计器预览使用控件文字颜色和背景颜色', () => {
  const tabControl = {
    ...createControl('tabs', undefined, 'TabControl'),
    width: 360,
    height: 240,
    background: '#1e1e24',
    foreground: '#ffffff',
    properties: {
      tabs: [
        { id: 'general', title: '常规' },
        { id: 'advanced', title: '高级' }
      ],
      selectedIndex: 1
    }
  } satisfies LingControl;

  const markup = renderToStaticMarkup(React.createElement(TabControlDesignerPreview, { control: tabControl }));
  assert.match(markup, /data-tab-control-preview="win32"/u);
  assert.match(markup, />常规</u);
  assert.match(markup, /aria-selected="true"[^>]*>.*高级/u);
  assert.match(markup, /role="tabpanel" aria-label="高级"/u);
  assert.match(markup, /background-color:#1e1e24/u);
  assert.match(markup, /color:#ffffff/u);
  assert.match(markup, /inset 0 -2px #f59e0b/u);
  assert.match(markup, /max-w-\[220px\]/u);
  assert.doesNotMatch(markup, /bg-white/u);

  const hiddenMarkup = renderToStaticMarkup(React.createElement(TabControlDesignerPreview, {
    control: { ...tabControl, properties: { ...tabControl.properties, hideHeader: true } }
  }));
  assert.match(hiddenMarkup, /data-tab-header-hidden="true"/u);
  assert.match(hiddenMarkup, /data-tab-header-hidden="true" class="min-h-0 flex-1"/u);
  assert.doesNotMatch(hiddenMarkup, /data-tab-header-hidden="true" class="[^"]*\bborder\b/u);
  assert.doesNotMatch(hiddenMarkup, /role="tablist"/u);
  assert.doesNotMatch(hiddenMarkup, />常规</u);
});

test('Win32 选项卡画布预览按图像列表绘制页签图标，与运行结果一致', () => {
  const tabControl = {
    ...createControl('tabs', undefined, 'TabControl'),
    width: 360,
    height: 240,
    properties: {
      imageListId: 'images-1',
      tabs: [
        { id: 'page1', title: '控制台', image: 0 },
        { id: 'page2', title: '设置', image: -1 }
      ]
    }
  } satisfies LingControl;
  const imageList = { id: 'images-1', images: ['assets/icons/a.png', 'assets/icons/b.png'], imageWidth: 16, imageHeight: 16 };

  const markup = renderToStaticMarkup(React.createElement(TabControlDesignerPreview, { control: tabControl, projectId: 'demo', imageList }));
  assert.match(markup, /<img src="[^"]*\/api\/window-designer\/assets\/content\?[^"]*path=assets%2Ficons%2Fa\.png/u);
  assert.match(markup, /width="16"/u);
  assert.match(markup, /height="16"/u);
  assert.equal((markup.match(/<img /gu) || []).length, 1);

  const oversizedMarkup = renderToStaticMarkup(React.createElement(TabControlDesignerPreview, {
    control: tabControl,
    projectId: 'demo',
    imageList: { ...imageList, imageWidth: 24, imageHeight: 20 }
  }));
  assert.match(oversizedMarkup, /width="24"/u);
  assert.match(oversizedMarkup, /height="20"/u);

  const bareMarkup = renderToStaticMarkup(React.createElement(TabControlDesignerPreview, { control: tabControl }));
  assert.doesNotMatch(bareMarkup, /assets\/content/u);
});

test('图像列表资源编辑器提供图库选择、本机导入与手动路径三种入口', async () => {
  const source = await fs.readFile(path.resolve(import.meta.dirname, '../src/components/ImageListResourceEditor.tsx'), 'utf8');
  assert.match(source, /从项目图库添加/u);
  assert.match(source, /导入本机图片…/u);
  assert.match(source, /手动输入路径/u);
  assert.match(source, /listDesignerImageResources/u);
  assert.match(source, /selectAndImportDesignerImage/u);
  assert.match(source, /normalizeImageListResourcePaths/u);
  // 手动模式必须 blur 才提交：受控即时过滤会吃掉行尾空行，导致回车无法换行（2026-10-07 根治）。
  assert.match(source, /onBlur=\{event => commitManualImages/u);
  assert.doesNotMatch(source, /value=\{resource\.images\.join/u);

  const markup = renderToStaticMarkup(React.createElement(ImageListResourceEditor, {
    projectId: 'demo',
    resources: [{ id: 'images-1', type: 'ImageList', name: '图像列表 1', imageWidth: 16, imageHeight: 16, images: ['assets/a.png'] }],
    isDarkMode: true,
    onChange: () => undefined,
    revealResourceId: null,
    registerNavigationTarget: () => () => undefined,
    initiallyOpen: true
  }));
  assert.match(markup, /从项目图库添加/u);
  assert.match(markup, /导入本机图片…/u);
  assert.match(markup, /手动输入路径/u);
  assert.match(markup, /title="图片编号 0"/u);
  assert.match(markup, /\/api\/window-designer\/assets\/content\?/u);
});

test('new_emoji Tabs 兼容旧 Grid 预览并提供稳定的独立页面槽位', () => {
  const validationPageTitles = ['01–08', '09–16', '17–24', '25–32', '33–40', '41–48', '49–56', '57–64', '65–72', '73–80', '81–88', '89–92'];
  const tabs = {
    ...createControl('new-emoji-tabs', undefined, 'Grid'),
    designerType: 'lingbuilder.new_emoji.ui/Tabs',
    width: 360,
    height: 160,
    background: 'transparent',
    foreground: '#F8FAFC',
    properties: {
      items: validationPageTitles,
      activeIndex: 1,
      headerAlign: '1',
      headerVisible: true,
      contentVisible: false
    }
  } satisfies LingControl;
  const firstPageChild = { ...createControl('page-one', tabs.id, 'Button'), containerSlot: 'page1' };
  const secondPageChild = { ...createControl('page-two', tabs.id, 'Button'), containerSlot: 'page2' };

  assert.equal(isNewEmojiTabsControl(tabs), true);
  assert.equal(isTabContainerControl(tabs), true);
  assert.deepEqual(getTabControlPages(tabs).map(page => page.title), validationPageTitles);
  assert.equal(getSelectedTabPage(tabs)?.id, 'page2');
  assert.equal(isControlOnSelectedTab([tabs, firstPageChild, secondPageChild], firstPageChild.id), false);
  assert.equal(isControlOnSelectedTab([tabs, firstPageChild, secondPageChild], secondPageChild.id), true);

  const markup = renderToStaticMarkup(React.createElement(TabControlDesignerPreview, { control: tabs }));
  assert.match(markup, /data-tab-control-preview="new-emoji"/u);
  assert.match(markup, />01–08</u);
  assert.match(markup, /aria-selected="true"[^>]*>.*09–16/u);
  assert.match(markup, />89–92</u);
  assert.match(markup, /data-tab-header-align="1"/u);
  assert.match(markup, /width:72px/u);
  assert.match(markup, /justify-content:center/u);
  assert.match(markup, /data-tab-content-container="true"/u);
  assert.match(markup, /background-color:#242941/u);

  const hiddenTabs = { ...tabs, properties: { ...tabs.properties, headerVisible: false } };
  const hiddenMarkup = renderToStaticMarkup(React.createElement(TabControlDesignerPreview, { control: hiddenTabs }));
  assert.equal(isTabControlHeaderHidden(hiddenTabs), true);
  assert.deepEqual(getTabContainerContentOffset(hiddenTabs), { x: 0, y: 0 });
  assert.match(hiddenMarkup, /data-tab-header-hidden="true"/u);
  assert.doesNotMatch(hiddenMarkup, /role="tablist"/u);
  assert.doesNotMatch(hiddenMarkup, />01–08</u);
});

test('new_emoji 17–24 预览按原生属性渲染而不伪造示意内容', () => {
  const theme = getNewEmojiThemePreview('#242941');
  const renderPreview = (kind: string, overrides: Partial<LingControl> = {}) => renderToStaticMarkup(React.createElement(NewEmojiDesignerControlPreview, {
    control: {
      ...createControl(`preview-${kind}`, undefined, 'Label'),
      designerType: `lingbuilder.new_emoji.ui/${kind}`,
      ...overrides
    },
    isEnabled: true,
    theme
  }));

  assert.equal(toNewEmojiCssColor('#80FF0000', 'transparent'), 'rgba(255, 0, 0, 0.502)');
  const linkMarkup = renderPreview('Link', { content: '链接', foreground: '#FFF8FAFC', properties: { suffixIcon: '' } });
  assert.match(linkMarkup, />链接</u);
  assert.doesNotMatch(linkMarkup, /↗/u);

  const iconMarkup = renderPreview('Icon', { content: '图标', foreground: '#FFF8FAFC', properties: { rotation: 12 } });
  assert.match(iconMarkup, />图标</u);
  assert.doesNotMatch(iconMarkup, /✦/u);

  const spaceMarkup = renderToStaticMarkup(React.createElement(NewEmojiDesignerControlPreview, {
    control: { ...createControl('preview-space'), designerType: 'lingbuilder.new_emoji.ui/Space', content: '间距' },
    isEnabled: true,
    isSelected: false,
    theme
  }));
  assert.match(spaceMarkup, /data-new-emoji-space-helper="hidden"/u);
  assert.doesNotMatch(spaceMarkup, /16px|运行时不可见/u);

  const selectedSpaceMarkup = renderToStaticMarkup(React.createElement(NewEmojiDesignerControlPreview, {
    control: { ...createControl('preview-space-selected'), designerType: 'lingbuilder.new_emoji.ui/Space', content: '间距' },
    isEnabled: true,
    isSelected: true,
    theme
  }));
  assert.match(selectedSpaceMarkup, /间距 · 运行时不可见/u);

  const containerMarkup = renderPreview('Container', {
    background: 'transparent',
    foreground: '#FFF8FAFC',
    properties: { backgroundColor: '#FFF8FAFC', borderColor: '#FFE2E8F0' }
  });
  assert.match(containerMarkup, /background-color:#F8FAFC/u);
  assert.match(containerMarkup, /border:1px solid #E2E8F0/u);
  assert.doesNotMatch(containerMarkup, /Container · 内容承载区|bg-violet|bg-cyan/u);

  const transparentLayoutMarkup = renderPreview('Layout', {
    background: 'transparent',
    foreground: '#FFF8FAFC',
    properties: { backgroundColor: 'transparent', orientation: '0', gap: 12, stretch: false, align: '0', wrap: false }
  });
  assert.match(transparentLayoutMarkup, /background-color:transparent/u);

  const whiteLayoutMarkup = renderPreview('Layout', {
    background: 'transparent',
    foreground: '#FFF8FAFC',
    properties: { backgroundColor: '#FFFFFFFF', orientation: '0', gap: 12, stretch: false, align: '0', wrap: false }
  });
  assert.match(whiteLayoutMarkup, /background-color:#FFFFFF/u);

  const headerMarkup = renderPreview('Header', {
    content: '页眉',
    foreground: '#FFF8FAFC',
    properties: { title: '页眉区域 ⬆️', align: '1', backgroundColor: '#FFB3C0D1' }
  });
  assert.match(headerMarkup, />页眉区域 ⬆️</u);
  assert.match(headerMarkup, /background-color:#B3C0D1/u);
  assert.doesNotMatch(headerMarkup, /首页|文档|关于/u);

  for (const kind of ['Aside', 'Main', 'Footer']) {
    const markup = renderPreview(kind, {
      content: kind,
      foreground: '#FFF8FAFC',
      properties: { title: `${kind} 标题`, align: '0', backgroundColor: '#FFE9EEF3' }
    });
    assert.match(markup, new RegExp(`>${kind} 标题<`, 'u'));
    assert.doesNotMatch(markup, /导航一|导航二|导航三|© LingBuilder|帮助 · 隐私 · 关于/u);
  }

  const richListMarkup = renderPreview('RichList', {
    content: '富列表',
    properties: {
      title: '构建任务',
      itemsJson: ['{"items":[{"key":"build","data":{"title":"编译 IDE"}},{"key":"test","data":{"title":"运行测试"}}]}']
    }
  });
  assert.match(richListMarkup, />构建任务</u);
  assert.match(richListMarkup, />2 项</u);
  assert.match(richListMarkup, />编译 IDE</u);
  assert.match(richListMarkup, />运行测试</u);
  assert.match(richListMarkup, />打开</u);
  assert.doesNotMatch(richListMarkup, /富列表项目/u);
});

test('new_emoji Select/Input 预览消费 options/content/字号且不伪造键盘图标（对齐引擎绘制）', () => {
  const theme = getNewEmojiThemePreview('#242941');
  const renderPreview = (kind: string, overrides: Partial<LingControl> = {}) => renderToStaticMarkup(React.createElement(NewEmojiDesignerControlPreview, {
    control: {
      ...createControl(`preview-${kind}`, undefined, 'Label'),
      designerType: `lingbuilder.new_emoji.ui/${kind}`,
      ...overrides
    },
    isEnabled: true,
    theme
  }));

  // 历史缺陷：Select 只渲染 items[0]（本控件的选项在 options，缺失时兜底「选项一」），
  // content 标签与 selectedIndex 完全不消费；引擎实际绘制 = content 灰标签 + 选中项 + 箭头。
  const selectMarkup = renderPreview('Select', {
    content: '选择代理类型', width: 300, fontSize: 14,
    properties: { options: ['0（SOCKS5 代理）', '1（HTTP 代理）'], selectedIndex: 0 }
  });
  assert.match(selectMarkup, /选择代理类型/u);
  assert.match(selectMarkup, /0（SOCKS5 代理）/u);
  assert.doesNotMatch(selectMarkup, /选项一/u);
  assert.match(selectMarkup, /font-size:14px/u);

  const selectEmptyMarkup = renderPreview('Select', { properties: {} });
  assert.match(selectEmptyMarkup, /请选择/u);

  // 历史缺陷：Input 写死 text-[11px] 且伪造 ⌨ 键盘图标；引擎无此图标，字号应跟随控件。
  const inputMarkup = renderPreview('Input', {
    content: '', fontSize: 14, properties: { placeholder: 'chrome.exe，纯数字按 PID' }
  });
  assert.match(inputMarkup, /chrome\.exe，纯数字按 PID/u);
  assert.doesNotMatch(inputMarkup, /⌨/u);
  assert.match(inputMarkup, /color:var\(--ne-muted\)/u);

  const inputValueMarkup = renderPreview('Input', {
    content: '127.0.0.1:7890', properties: { placeholder: 'IP:端口' }
  });
  assert.match(inputValueMarkup, />127\.0\.0\.1:7890</u);
});

test('new_emoji 按钮预览按 variant/plain/显式背景镜像 NE 引擎默认态绘制', () => {
  let sequence = 0;
  const renderButton = (mode: 'dark' | 'light', overrides: Partial<LingControl> = {}, properties: Record<string, unknown> = {}) => {
    sequence += 1;
    return renderToStaticMarkup(React.createElement(NewEmojiDesignerControlPreview, {
      control: {
        ...createControl(`preview-button-${sequence}`, undefined, 'Button'),
        designerType: 'lingbuilder.new_emoji.ui/Button',
        width: 264,
        height: 48,
        ...overrides
      },
      isEnabled: true,
      theme: mode === 'dark' ? getNewEmojiThemePreview('#242941') : getNewEmojiThemePreview('#EFF1F5')
    }));
  };

  // 进程代理工作台三键（查本机IP/开启代理/停止代理 = variant 6/2/4）逐值对齐 theme.cpp。
  assert.match(renderButton('dark', { properties: { variant: '6' } }), /background-color:#0EA5E9/u);
  assert.match(renderButton('dark', { properties: { variant: '2' } }), /background-color:#16A34A/u);
  assert.match(renderButton('dark', { properties: { variant: '4' } }), /background-color:#DC2626/u);
  // variant 0 走默认底；显式背景只在 variant=0 生效，variant>=1 一律主题色实底。
  assert.match(renderButton('dark', { properties: { variant: '0' } }), /background-color:#45475A/u);
  assert.match(renderButton('dark', { background: '#FF123456', properties: { variant: '0' } }), /background-color:#123456/u);
  assert.match(renderButton('dark', { background: '#FF123456', properties: { variant: '2' } }), /background-color:#16A34A/u);
  assert.doesNotMatch(renderButton('dark', { properties: { variant: '2' } }), /var\(--ne-button\)/u);
  // 警告态文字用深色；亮色主题主要键用亮色 accent。
  assert.match(renderButton('dark', { properties: { variant: '3' } }), /color:#1F2937/u);
  assert.match(renderButton('light', { properties: { variant: '1' } }), /background-color:#1E66F5/u);
  // plain：同色低透明底 + 同色字（暗色 alpha 0x2A）；variant=5 纯文本透明底、未显式设前景走 accent。
  assert.match(renderButton('dark', { properties: { variant: '2', plain: true } }), /background-color:rgba\(22, 163, 74, 0\.165\)/u);
  assert.match(renderButton('dark', { properties: { variant: '2', plain: true } }), /color:#16A34A/u);
  const textMarkup = renderButton('dark', { foreground: 'transparent', properties: { variant: '5' } });
  assert.match(textMarkup, /background-color:transparent/u);
  assert.match(textMarkup, /color:#89B4FA/u);
  // round/circle 圆角与引擎半径公式一致（round=h*0.45、circle=min(w,h)/2）；size 2/3 按引擎比例缩字号。
  assert.match(renderButton('dark', { properties: { variant: '2', round: true } }), /border-radius:21\.6px/u);
  assert.match(renderButton('dark', { properties: { variant: '2', circle: true } }), /border-radius:24px/u);
  assert.match(renderButton('dark', { properties: { variant: '0', size: '2' } }), /font-size:11\.142857/u);
});

test('选项卡注册隐藏表头属性且默认保持显示', () => {
  const tabControl = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'TabControl');
  const hideHeader = tabControl?.properties.find(property => property.key === 'hideHeader');
  assert.ok(hideHeader);
  assert.equal(hideHeader.label, '隐藏表头');
  assert.equal(hideHeader.type, 'boolean');
  assert.equal(hideHeader.defaultValue, false);
  assert.equal(createDefaultControlProperties('TabControl').hideHeader, false);
});

test('选项卡页面槽位决定设计器子控件可见性并兼容旧的无槽位控件', () => {
  const tab = {
    ...createControl('tabs', undefined, 'TabControl'),
    properties: {
      tabs: [{ id: 'page1', title: '标签页 1' }, { id: 'page2', title: '标签页 2' }],
      selectedIndex: 1
    }
  } satisfies LingControl;
  const legacyChild = createControl('legacy', 'tabs', 'Label');
  const pageTwoChild = { ...createControl('page-two', 'tabs', 'Button'), containerSlot: 'page2' };
  const nestedChild = createControl('nested', 'page-two', 'Label');
  const controls = [tab, legacyChild, pageTwoChild, nestedChild];

  assert.deepEqual(getTabControlPages(tab).map(page => page.title), ['标签页 1', '标签页 2']);
  assert.equal(getSelectedTabPage(tab)?.id, 'page2');
  assert.equal(getControlTabSlot(legacyChild, tab), 'page1');
  assert.equal(isControlOnSelectedTab(controls, 'legacy'), false);
  assert.equal(isControlOnSelectedTab(controls, 'page-two'), true);
  assert.equal(isControlOnSelectedTab(controls, 'nested'), true);

  const moved = reparentControl(controls, 'legacy', 'tabs', 'page2');
  assert.equal(moved.find(control => control.id === 'legacy')?.containerSlot, 'page2');
  assert.equal(isControlOnSelectedTab(moved, 'legacy'), true);
});

test('ListView 集合编辑模型保持列和每行单元格同步', () => {
  const columns = normalizeListViewColumns([
    { title: '序号', width: 80, image: -1, alignment: 'center' },
    { title: '标题', width: 160, image: -1, alignment: 'right' }
  ]);
  assert.deepEqual(columns.map(column => column.alignment), ['center', 'right']);
  const rows = normalizeListViewRows([
    { id: 'row1', cells: ['1', '第一条'], image: -1 },
    { id: 'row2', cells: ['2', '第二条'], image: -1 }
  ]);

  const appended = appendListViewColumn(columns, rows);
  assert.deepEqual(appended.columns.map(column => column.title), ['序号', '标题', '列 3']);
  assert.deepEqual(appended.rows.map(row => row.cells), [['1', '第一条', ''], ['2', '第二条', '']]);

  const moved = moveListViewColumn(appended.columns, appended.rows, 2, 0);
  assert.deepEqual(moved.columns.map(column => column.title), ['列 3', '序号', '标题']);
  assert.deepEqual(moved.columns.map(column => column.alignment), ['left', 'center', 'right']);
  assert.deepEqual(moved.rows.map(row => row.cells), [['', '1', '第一条'], ['', '2', '第二条']]);

  const removed = removeListViewColumn(moved.columns, moved.rows, 1);
  assert.deepEqual(removed.columns.map(column => column.title), ['列 3', '标题']);
  assert.deepEqual(removed.columns.map(column => column.alignment), ['left', 'right']);
  assert.deepEqual(removed.rows.map(row => row.cells), [['', '第一条'], ['', '第二条']]);

  const legacyShortRows = normalizeListViewRows([{ id: 'row1', cells: ['唯一值'], image: -1 }]);
  const movedLegacy = moveListViewColumn(columns, legacyShortRows, 1, 0);
  assert.deepEqual(movedLegacy.rows[0].cells, ['', '唯一值'], '旧项目缺少的单元格应先补空再移动列');
});

test('TreeView 集合编辑模型支持子树增删复制、排序和换父级', () => {
  let nodes = normalizeTreeViewNodes([
    { id: 'root', title: '根节点', expanded: true, children: [{ id: 'child', title: '子节点' }] },
    { id: 'second', title: '第二根节点' }
  ]);
  assert.deepEqual(flattenTreeViewNodes(nodes).map(item => [item.node.id, item.parentId, item.depth]), [
    ['root', undefined, 0], ['child', 'root', 1], ['second', undefined, 0]
  ]);
  assert.equal(nodes[0].expanded, true);
  assert.equal(nodes[0].children[0].expanded, false, '旧节点未声明展开状态时应默认折叠');

  const appended = appendTreeViewNode(nodes, 'child');
  nodes = updateTreeViewNode(appended.nodes, appended.nodeId, { title: '孙节点' });
  assert.equal(flattenTreeViewNodes(nodes).find(item => item.node.id === appended.nodeId)?.node.title, '孙节点');

  const duplicate = duplicateTreeViewNode(nodes, 'root');
  nodes = duplicate.nodes;
  assert.ok(duplicate.nodeId);
  assert.equal(flattenTreeViewNodes(nodes).filter(item => item.node.title === '子节点').length, 2);
  assert.equal(new Set(flattenTreeViewNodes(nodes).map(item => item.node.id)).size, flattenTreeViewNodes(nodes).length);

  nodes = moveTreeViewNode(nodes, 'second', -1);
  assert.equal(nodes[1].id, 'second', '同级上移一次应越过前一个兄弟节点');
  nodes = reparentTreeViewNode(nodes, 'second', 'child');
  assert.equal(flattenTreeViewNodes(nodes).find(item => item.node.id === 'second')?.parentId, 'child');
  assert.deepEqual(reparentTreeViewNode(nodes, 'root', appended.nodeId), nodes, '不能把父节点移动到自己的后代中');

  nodes = deleteTreeViewNode(nodes, 'root');
  assert.equal(flattenTreeViewNodes(nodes).some(item => item.node.id === 'child'), false, '删除父节点必须同时删除整棵子树');
});

test('TreeView 节点编辑器显示并恢复默认展开属性', () => {
  const markup = renderToStaticMarkup(React.createElement(TreeViewCollectionDialog, {
    controlName: '树形视图1',
    value: [{ id: 'root', title: '根节点', expanded: true, children: [{ id: 'child', title: '子节点' }] }],
    showImages: false,
    isDarkMode: true,
    onChange: () => undefined,
    onClose: () => undefined
  }));
  assert.match(markup, />默认展开节点</u);
  assert.match(markup, /type="checkbox"[^>]*checked=""/u);
});

test('TreeView 注册边框与节点间距属性并提供稳定默认值', () => {
  const treeView = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'TreeView');
  const properties = Object.fromEntries((treeView?.properties || []).map(property => [property.key, property]));
  assert.deepEqual(
    ['borderWidth', 'borderColor', 'nodeSpacing', 'nodePadding'].map(key => properties[key]?.defaultValue),
    [1, '#64748B', 2, 3]
  );
  assert.deepEqual([properties.borderWidth?.min, properties.borderWidth?.max], [0, 8]);
  assert.deepEqual([properties.nodeSpacing?.min, properties.nodeSpacing?.max], [0, 24]);
  assert.deepEqual([properties.nodePadding?.min, properties.nodePadding?.max], [0, 24]);
});

test('ListView 视图模式使用中文标签并保留稳定的原生枚举值', () => {
  const listView = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'ListView');
  const view = listView?.properties.find(property => property.key === 'view');
  assert.deepEqual(view?.options, [
    { value: 'icon', label: '大图标' },
    { value: 'smallIcon', label: '小图标' },
    { value: 'list', label: '列表' },
    { value: 'details', label: '详细信息' }
  ]);
  const properties = new Map(listView?.properties.map(property => [property.key, property]));
  assert.equal(properties.get('borderColor')?.defaultValue, '#64748B');
  assert.deepEqual(
    ['borderWidth', 'headerHeight', 'itemHeight'].map(key => {
      const property = properties.get(key);
      return [key, property?.defaultValue, property?.min, property?.max];
    }),
    [
      ['borderWidth', 1, 0, 8],
      ['headerHeight', 28, 16, 96],
      ['itemHeight', 28, 16, 96]
    ]
  );
});

test('ListView 表格粘贴支持 Excel TSV、追加行和替换数据', () => {
  const matrix = parseListViewTabularText('1\t第一条\r\n2\t第二条\r\n');
  assert.deepEqual(matrix, [['1', '第一条'], ['2', '第二条']]);
  assert.deepEqual(parseListViewTabularText('3,\"标题,包含逗号\"\r\n'), [['3', '标题,包含逗号']]);

  const existing = normalizeListViewRows([{ id: 'row1', cells: ['', ''], image: -1 }]);
  const pasted = applyListViewCellMatrix(existing, 2, 0, 0, matrix);
  assert.deepEqual(pasted.map(row => row.cells), [['1', '第一条'], ['2', '第二条']]);
  assert.equal(new Set(pasted.map(row => row.id)).size, 2);

  const replaced = replaceListViewRowsFromMatrix(pasted, 2, [['3', '第三条']]);
  assert.deepEqual(replaced.map(row => row.cells), [['3', '第三条']]);
  assert.equal(replaced[0].id, 'row1', '替换数据时应尽量保留已有内部行标识');
});

test('ListView 数据编辑窗口按真实列生成单元格且隐藏行 ID 输入', () => {
  const markup = renderToStaticMarkup(React.createElement(ListViewCollectionDialog, {
    kind: 'rows',
    controlName: '数据列表',
    columnsValue: [{ title: '序号', width: 80, image: -1 }, { title: '标题', width: 160, image: -1 }],
    rowsValue: [{ id: 'internal-row-1', cells: ['1', '第一条'], image: -1 }],
    showImages: false,
    isDarkMode: true,
    onChange: () => undefined,
    onClose: () => undefined
  }));

  assert.match(markup, /编辑 ListView 数据/u);
  assert.match(markup, /批量粘贴/u);
  assert.match(markup, /第 1 行，序号/u);
  assert.match(markup, /第 1 行，标题/u);
  assert.match(markup, /value="第一条"/u);
  assert.doesNotMatch(markup, /internal-row-1/u);

  const columnMarkup = renderToStaticMarkup(React.createElement(ListViewCollectionDialog, {
    kind: 'columns',
    controlName: '数据列表',
    columnsValue: [
      { title: '序号', width: 80, image: -1, alignment: 'center' },
      { title: '金额', width: 160, image: -1, alignment: 'right' }
    ],
    rowsValue: [],
    showImages: false,
    isDarkMode: true,
    onChange: () => undefined,
    onClose: () => undefined
  }));
  assert.match(columnMarkup, /第 1 列对齐方式/u);
  assert.match(columnMarkup, /第 2 列对齐方式/u);
  assert.match(columnMarkup, /<option value="center" selected="">居中<\/option>/u);
  assert.match(columnMarkup, /<option value="right" selected="">右对齐<\/option>/u);
  assert.doesNotMatch(columnMarkup, /第 1 列对齐方式" disabled/u);

  const headerColumnMarkup = renderToStaticMarkup(React.createElement(ListViewCollectionDialog, {
    kind: 'columns',
    columnOwner: 'header',
    controlName: '主表头',
    columnsValue: [{ title: '标题', width: 120, image: -1, alignment: 'left' }],
    rowsValue: [],
    showImages: false,
    isDarkMode: true,
    onChange: () => undefined,
    onClose: () => undefined
  }));
  assert.match(headerColumnMarkup, /编辑表头列/u);
  assert.match(headerColumnMarkup, /主表头/u);
  assert.match(headerColumnMarkup, />1 列</u);
  assert.doesNotMatch(headerColumnMarkup, /1 列 · 0 行/u);
});

test('无版本设计器项目迁移为 v2 并保留旧字段', () => {
  const legacyProject: LingWindowProject = {
    id: 'legacy', name: '旧项目', windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#ffffff', description: '', controls: [{ ...createControl('progress', undefined, 'ProgressBar'), content: '38' }]
    }]
  };
  const state = normalizeWindowDesignerState({ project: legacyProject, activeWindowId: 'main', selectedControlId: 'progress' });
  assert.equal(state.project.schemaVersion, 2);
  assert.equal(state.project.windows[0].controls[0].content, '38');
  assert.equal(state.project.windows[0].controls[0].properties?.value, 38);
  assert.equal(state.project.windows[0].titleBarBackground, '#2D2D30');
  assert.equal(state.project.windows[0].titleBarForeground, '#CBD5E1');
  assert.equal(state.project.windows[0].menuBackground, '#ffffff');
  assert.equal(state.project.windows[0].menuForeground, '#000000');
  assert.equal(state.project.windows[0].menuFontFamily, 'Microsoft YaHei UI');
  assert.equal(state.project.windows[0].menuFontSize, 11);
  assert.equal(state.project.windows[0].menuFontBold, false);
  assert.equal(state.project.windows[0].cornerStyle, 'rounded');
  assert.equal(state.project.windows[0].iconStyle, 'lingbuilder');
  assert.equal(state.project.windows[0].resizable, true);
  assert.equal(state.project.windows[0].maximizable, true);
  assert.match(generateWindowXml(state.project.windows[0]), /标题栏颜色="#2D2D30"/u);
  assert.match(generateWindowXml(state.project.windows[0]), /窗口圆角="rounded"/u);
  assert.match(generateWindowXml(state.project.windows[0]), /禁止拖拽调整大小="否"/u);
  assert.match(generateWindowXml(state.project.windows[0]), /禁止窗口最大化="否"/u);
});

test('new_emoji 命名空间控件迁移时补齐窗口设计后端', () => {
  const project: LingWindowProject = {
    id: 'legacy-new-emoji', name: '旧 new_emoji 项目', windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#1f2937', description: '', controls: [{
        ...createControl('editor', undefined, 'TextBox'),
        designerType: 'lingbuilder.new_emoji.ui/EditBox'
      }]
    }]
  };
  const state = normalizeWindowDesignerState({ project, activeWindowId: 'main', selectedControlId: null });
  assert.equal(state.project.windows[0].designerBackend, 'new-emoji');
});

test('窗口设计器自动保存缓存按 projectId 隔离并兼容旧键迁移', () => {
  const values = new Map<string, string>();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); }
      },
      dispatchEvent: () => true
    }
  });
  try {
    const createProject = (id: string, controlId: string): LingWindowProject => ({
      schemaVersion: 2,
      id,
      name: id,
      resources: [],
      windows: [{
        id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: id, width: 640, height: 480,
        background: '#1f2937', description: '', controls: [createControl(controlId, undefined, 'Button')]
      }]
    });
    const first = createProject('project-a', 'button-a');
    const second = createProject('project-b', 'button-b');
    saveWindowDesignerState({ project: first, activeWindowId: 'main', selectedControlId: 'button-a' });
    saveWindowDesignerState({ project: second, activeWindowId: 'main', selectedControlId: 'button-b' });

    assert.equal(readWindowDesignerState('project-a').project.windows[0].controls[0].id, 'button-a');
    assert.equal(readWindowDesignerState('project-b').project.windows[0].controls[0].id, 'button-b');
    assert.ok(values.has(getWindowDesignerAutosaveKey('project-a')));
    assert.ok(values.has(getWindowDesignerAutosaveKey('project-b')));
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('窗口设计器选择缓存只保存轻量游标，不广播项目更新并按活动窗口隔离', () => {
  const values = new Map<string, string>();
  let projectUpdateEvents = 0;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); }
      },
      dispatchEvent: () => {
        projectUpdateEvents += 1;
        return true;
      }
    }
  });
  try {
    const project: LingWindowProject = {
      schemaVersion: 2,
      id: 'selection-cache-project',
      name: '选择缓存项目',
      resources: [],
      windows: [
        {
          id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
          background: '#1f2937', description: '', controls: [createControl('button-a', undefined, 'Button')]
        },
        {
          id: 'secondary', fileName: 'SecondaryWindow.xml', className: '辅助窗口', title: '辅助窗口', width: 640, height: 480,
          background: '#1f2937', description: '', controls: [createControl('button-b', undefined, 'Button')]
        }
      ]
    };
    saveWindowDesignerState({ project, activeWindowId: 'main', selectedControlId: null });
    const eventsAfterProjectSave = projectUpdateEvents;

    saveWindowDesignerSelection(project.id, 'main', 'button-a');
    assert.equal(projectUpdateEvents, eventsAfterProjectSave, '选择变化不应广播完整项目更新');
    assert.ok(values.has(getWindowDesignerSelectionKey(project.id)));
    assert.equal(readWindowDesignerState(project.id).selectedControlId, 'button-a');

    // A selection saved for another window must not overwrite the current window cursor.
    saveWindowDesignerSelection(project.id, 'secondary', 'button-b');
    assert.equal(readWindowDesignerState(project.id).selectedControlId, null);

    // Selection keys are project-scoped and cannot affect another project.
    saveWindowDesignerSelection('another-project', 'main', null);
    assert.equal(readWindowDesignerState(project.id).selectedControlId, null);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('窗口大小与最大化限制进入布局 XML 和 Win32 样式', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'fixed-window',
    name: '固定窗口',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '固定窗口', width: 640, height: 480,
      background: '#202028', description: '', resizable: false, maximizable: false, controls: []
    }]
  };
  const window = project.windows[0];
  const xml = generateWindowXml(window);
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(xml, /禁止拖拽调整大小="是"/u);
  assert.match(xml, /禁止窗口最大化="是"/u);
  // resizable=false 无 borderStyle 的旧项目由生成器迁移为 normal-fixed(2)，样式计算统一走边框辅助函数
  assert.match(cpp, /DWORD windowStyle = LB_WindowBorderStyleToDwStyle\(spec_\.borderStyle, spec_\.maximizable\) \| WS_CLIPCHILDREN \| WS_CLIPSIBLINGS;/u);
  assert.match(cpp, /if \(borderStyle != 0 && !maximizable\) style &= ~WS_MAXIMIZEBOX;/u);
  assert.match(cpp, /CW_USEDEFAULT, CW_USEDEFAULT, false, false, 2, false, g_controls_0/u);
});

test('窗口外观与 ListView 深色配色进入同一份 Win32 生成结果', () => {
  const listView = {
    ...createControl('list', undefined, 'ListView'),
    background: 'transparent',
    foreground: '#E2E8F0',
    properties: {
      columns: [{ title: '名称', width: 160, image: -1, alignment: 'left' }],
      items: [{ id: 'row1', cells: ['LingBuilder'], image: -1 }],
      view: 'details',
      gridLines: true,
      multiple: false,
      imageListId: ''
    }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'window-appearance',
    name: '窗口外观',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '外观窗口', width: 640, height: 480,
      background: '#1F2937', titleBarBackground: '#123456', titleBarForeground: '#FEDCBA', menuBackground: '#4a148c', menuForeground: '#E2E8F0',
      cornerStyle: 'small-rounded', iconStyle: 'lingbuilder', description: '', controls: [listView]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /DwmSetWindowAttributeFunction/u);
  assert.match(cpp, /const DWORD captionColor = 35/u);
  assert.match(cpp, /const DWORD textColor = 36/u);
  assert.doesNotMatch(cpp, /ApplyFallbackWindowRegion/u);
  assert.doesNotMatch(cpp, /usesFallbackWindowRegion_/u);
  assert.match(cpp, /CreateLingBuilderWindowIcon/u);
  assert.match(cpp, /WM_SETICON/u);
  assert.match(cpp, /RGB\(18, 52, 86\), RGB\(254, 220, 186\), 3, L"lingbuilder"/u);
  assert.match(cpp, /MIM_BACKGROUND/u);
  assert.match(cpp, /MF_POPUP \| MF_OWNERDRAW/u);
  assert.match(cpp, /SetTextColor\(item->hDC, spec_\.menuForeground\)/u);
  assert.match(cpp, /MF_OWNERDRAW, 50000 \+ index/u);
  assert.match(cpp, /case WM_NCPAINT/u);
  assert.match(cpp, /PaintMenuBarBackground/u);
  assert.match(cpp, /ClientToScreen\(hwnd_, &clientOrigin\)/u);
  assert.match(cpp, /barRect\.bottom = std::max\(barRect\.bottom, clientOrigin\.y - windowRect\.top\)/u);
  assert.match(cpp, /L"", RGB\(74, 20, 140\), RGB\(226, 232, 240\), L"Microsoft YaHei UI", 11, false, false, false, L""/u);
  assert.match(cpp, /SelectObject\(item->hDC, menuFont_\)/u);
  assert.match(cpp, /SelectObject\(hdc, menuFont_\)/u);
  assert.match(cpp, /L"ListView"[^\n]+RGB\(15, 23, 42\), true, RGB\(226, 232, 240\)/u);
  assert.match(cpp, /ListView_SetBkColor\(child, control\.background\)/u);
  assert.match(cpp, /ListView_SetTextBkColor\(child, control\.background\)/u);
  assert.match(cpp, /ListView_SetTextColor\(child, control\.foreground\)/u);
  assert.match(cpp, /PaintListViewHeader/u);
  assert.match(cpp, /CDRF_NOTIFYPOSTPAINT/u);
  assert.match(cpp, /Header_GetItemRect/u);
  assert.match(cpp, /CDRF_SKIPDEFAULT/u);
});

test('自定义 ICO 路径进入设计器结构与 Win32 大小图标加载链路', () => {
  const window: LingWindowModel = {
    id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '自定义图标窗口', width: 640, height: 480,
    background: '#1F2937', iconStyle: 'custom', iconPath: 'assets/demo/应用.ico', description: '', controls: []
  };
  const project: LingWindowProject = { schemaVersion: 2, id: 'demo', name: '图标项目', windows: [window] };
  const result = generateLingCppNativeWin32Project(project, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' });
  const cpp = result.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  const resource = result.files.find(file => file.relativePath === WINDOWS_EXECUTABLE_RESOURCE_FILE)?.content || '';

  assert.equal(result.diagnostics.some(message => message.includes('自定义图标必须')), false);
  assert.match(generateWindowXml(window), /窗口图标="custom" 窗口图标文件="assets\/demo\/应用\.ico"/u);
  assert.match(cpp, /L"custom", L"assets\/demo\/应用\.ico"/u);
  assert.match(cpp, /LoadImageW\(nullptr, spec_\.iconPath, IMAGE_ICON/u);
  assert.match(cpp, /SM_CXICON/u);
  assert.match(cpp, /SM_CXSMICON/u);
  assert.match(resource, /IDI_LINGBUILDER_APP ICON "resources\/lingbuilder-app\.ico"/u);

  const unsafeResult = generateLingCppNativeWin32Project({
    ...project,
    windows: [{ ...window, iconPath: 'C:\\Users\\demo\\应用.ico' }]
  }, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' });
  assert.ok(unsafeResult.diagnostics.some(message => message.includes('assets 目录内的相对 ICO 路径')));
  assert.ok(unsafeResult.blockingDiagnostics.some(message => message.includes('assets 目录内的相对 ICO 路径')));
  assert.equal(unsafeResult.files.some(file => file.relativePath === WINDOWS_EXECUTABLE_RESOURCE_FILE), false);
  assert.doesNotMatch(unsafeResult.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, ''), /C:\\\\Users/u);
});

test('LingBuilder 默认窗口图标生成 EXE 资源并物化为可移植 ICO', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-exe-icon-'));
  const bundledIcon = fileURLToPath(new URL('../../image/lingbuilder-ide-icon-v2.ico', import.meta.url));
  const projectRef = {
    id: 'demo', name: '图标项目', type: 'visual-cpp' as const, sourceRoot: 'src/demo', configRoot: 'config/demo',
    designerPath: '.lingbuilder/projects/demo/window-designer.json', isDefault: false
  };
  const window: LingWindowModel = {
    id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '默认图标窗口', width: 640, height: 480,
    background: '#1F2937', iconStyle: 'lingbuilder', description: '', controls: []
  };
  const generated = generateLingCppNativeWin32Project(
    { schemaVersion: 2, id: projectRef.id, name: projectRef.name, windows: [window] },
    { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' }
  );
  const resource = generated.files.find(file => file.relativePath === WINDOWS_EXECUTABLE_RESOURCE_FILE);
  assert.ok(resource);

  const outputRoot = path.join(root, 'generated');
  const service = createWindowsExecutableIconService(root, createDesignerAssetService(root), bundledIcon);
  const materialized = await service.materialize(projectRef, generated.selectedWindow, [outputRoot]);
  const target = path.join(outputRoot, WINDOWS_EXECUTABLE_ICON_FILE);
  assert.equal(materialized.source, 'lingbuilder');
  assert.equal(materialized.fingerprint.length, 64);
  assert.deepEqual(await fs.readFile(target), await fs.readFile(bundledIcon));

  const customIconPath = path.join(root, 'assets', 'demo', '应用.ico');
  await fs.mkdir(path.dirname(customIconPath), { recursive: true });
  await fs.copyFile(bundledIcon, customIconPath);
  const customOutputRoot = path.join(root, 'custom-generated');
  const customIcon = await service.materialize(projectRef, {
    ...window,
    iconStyle: 'custom',
    iconPath: 'assets/demo/应用.ico'
  }, [customOutputRoot]);
  assert.equal(customIcon.source, 'custom');
  assert.deepEqual(
    await fs.readFile(path.join(customOutputRoot, WINDOWS_EXECUTABLE_ICON_FILE)),
    await fs.readFile(customIconPath)
  );

  const noIcon = await service.materialize(projectRef, { ...window, iconStyle: 'none' }, [outputRoot]);
  assert.equal(noIcon.source, 'none');
  await assert.rejects(() => fs.stat(target), /ENOENT/u);
});

test('内嵌站点模型解析为 RCDATA 清单并解除 rc 生成对图标样式的依赖', () => {
  const baseWindow = {
    id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '内嵌站点窗口', width: 800, height: 600,
    background: '#FFFFFF', description: '', controls: []
  };
  const specs = getWindowEmbeddedSiteResourceSpecs({
    ...baseWindow,
    embeddedSite: { files: ['www/assets/b.js', 'www/index.html', 'www/assets/a.css'] }
  } as LingWindowModel);
  assert.deepEqual(specs.map(spec => [spec.sitePath, spec.resourceId]), [
    ['index.html', 2101],
    ['assets/a.css', 2102],
    ['assets/b.js', 2103]
  ]);
  assert.equal(specs[1].contentType, 'text/css; charset=utf-8');

  assert.throws(
    () => getWindowEmbeddedSiteResourceSpecs({ ...baseWindow, embeddedSite: { files: ['www/index.html', 'www/index.html'] } } as LingWindowModel),
    /重复/u
  );
  assert.throws(
    () => getWindowEmbeddedSiteResourceSpecs({ ...baseWindow, embeddedSite: { files: ['www/index.html'], entry: 'www/missing.html' } } as LingWindowModel),
    /不在文件清单/u
  );
  assert.throws(
    () => getWindowEmbeddedSiteResourceSpecs({ ...baseWindow, embeddedSite: { files: ['www/index.html', 'other/x.js'] } } as LingWindowModel),
    /必须位于入口文件/u
  );
  assert.throws(
    () => getWindowEmbeddedSiteResourceSpecs({ ...baseWindow, embeddedSite: { files: ['www/index.html'], host: 'bad host' } } as LingWindowModel),
    /主机名不合法/u
  );

  const resource = generateWindowsExecutableResourceFile({
    ...baseWindow,
    iconStyle: 'none',
    embeddedSite: { files: ['www/index.html', 'www/assets/a.css'] }
  } as LingWindowModel);
  assert.ok(resource);
  assert.doesNotMatch(resource.content, /\bICON\s+"/u);
  assert.match(resource.content, /ID_RCDATA_LINGBUILDER_SITE_2101 RCDATA "resources\/lbsite-1\.bin"/u);
  assert.match(resource.content, /ID_RCDATA_LINGBUILDER_SITE_2102 RCDATA "resources\/lbsite-2\.bin"/u);

  assert.equal(getEmbeddedSiteContentType('assets/index.JS'), 'text/javascript; charset=utf-8');
  assert.equal(getEmbeddedSiteContentType('fonts/x.woff2'), 'font/woff2');
  assert.equal(getEmbeddedSiteContentType('data.bin'), 'application/octet-stream');
});

test('内嵌站点生成零释放内存服务运行时并要求启用 EdgeView 模块', () => {
  const window = {
    id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '内嵌站点窗口', width: 800, height: 600,
    background: '#FFFFFF', description: '', controls: [],
    embeddedSite: { files: ['www/index.html', 'www/assets/app.js'], host: 'demo.local', entry: 'www/index.html' }
  } as LingWindowModel;
  const project = { schemaVersion: 2 as const, id: 'site-demo', name: '内嵌站点', windows: [window] };
  const source = '类 主窗口 : 公开 窗体\n结束类';

  const withoutModule = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source });
  assert.ok(withoutModule.blockingDiagnostics.some(item => item.includes('未启用任何受支持的浏览器模块')));
  assert.ok(withoutModule.diagnostics.some(item => item.includes('未启用任何受支持的浏览器模块')));

  const edgeviewModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.edgeview')!,
    installPath: 'builtin://lingbuilder.edgeview',
    isBuiltin: true,
    isInstalled: true,
    diagnostics: []
  };
  const withModule = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source, enabledModules: [edgeviewModule] });
  assert.equal(withModule.blockingDiagnostics.length, 0);
  const cpp = withModule.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /void LingBuilderEmbeddedSite_注册\(EdgeViewInstance& instance\)/u);
  assert.match(cpp, /LingBuilderEmbeddedSite_注册\(instance\);/u);
  assert.match(cpp, /static const wchar_t\* const kHost = L"demo\.local";/u);
  assert.match(cpp, /static const wchar_t\* const kEntry = L"index\.html";/u);
  assert.match(cpp, /\{ L"index\.html", 2101, L"text\/html; charset=utf-8" \}/u);
  assert.match(cpp, /\{ L"assets\/app\.js", 2102, L"text\/javascript; charset=utf-8" \}/u);
  // 零释放：内嵌站点不得生成任何“释放到磁盘”的代码路径。
  assert.doesNotMatch(cpp, /LingBuilderEmbeddedSite.*释放/u);

  // 静态链接：运行时直接调用 Loader 入口，不再声明 DLL 句柄成员。
  assert.match(cpp, /auto createEnvironment = &CreateCoreWebView2EnvironmentWithOptions;/u);
  assert.doesNotMatch(cpp, /HMODULE edgeViewLoader_/u);
});

test('内嵌站点在仅有 CEF3 模块时给出暂不支持诊断', () => {
  const window = {
    id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '内嵌站点窗口', width: 800, height: 600,
    background: '#FFFFFF', description: '', controls: [],
    embeddedSite: { files: ['www/index.html'], host: 'cef3.local', entry: 'www/index.html' }
  } as LingWindowModel;
  const cef3Module: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.cef3.browser')!,
    installPath: 'builtin://lingbuilder.cef3.browser',
    isBuiltin: true,
    isInstalled: true,
    diagnostics: []
  };
  const result = generateLingCppNativeWin32Project(
    { schemaVersion: 2, id: 'site-cef3', name: '内嵌站点CEF3', windows: [window] },
    { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类', enabledModules: [cef3Module] }
  );
  assert.ok(result.blockingDiagnostics.some(item => item.includes('CEF3 浏览器模块暂不支持内嵌站点')));
});
test('内嵌站点在 FBro 生成创建后注册流程并阻断独立进程模式', () => {
  const fbroModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.fbro.browser')!,
    installPath: 'builtin://lingbuilder.fbro.browser',
    isBuiltin: true,
    isInstalled: true,
    diagnostics: []
  };
  const makeWindow = (properties: Record<string, unknown>) => ({
    id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '内嵌站点窗口', width: 800, height: 600,
    background: '#FFFFFF', description: '',
    controls: [{
      id: 'fbro-1', type: 'FBroBrowser', name: '浏览器控件', content: 'FBro 浏览器',
      x: 0, y: 0, width: 800, height: 600, fontSize: 12, background: '#FFFFFF', foreground: '#1F2329',
      isEnabled: true, visibility: 'Visible' as const, properties
    }],
    embeddedSite: { files: ['www/index.html'], host: 'fbro.local', entry: 'www/index.html' }
  } as unknown as LingWindowModel);
  const source = '类 主窗口 : 公开 窗体\n结束类';

  const inProcess = generateLingCppNativeWin32Project(
    { schemaVersion: 2, id: 'site-fbro', name: '内嵌站点FBro', windows: [makeWindow({ processMode: 'in-process' })] },
    { lingCppSourceCode: source, enabledModules: [fbroModule] }
  );
  assert.equal(inProcess.blockingDiagnostics.length, 0);
  const cpp = inProcess.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /#define LINGBUILDER_FBRO_EMBEDDED_SITE 1/u);
  assert.match(cpp, /int FBro_内嵌站点_注册规则\(long long handle\)/u);
  assert.match(cpp, /FBroHsVIPControl_AddResourceHandlerChangeData/u);
  assert.match(cpp, /instance->url = L"about:blank";/u);
  assert.match(cpp, /FBro_内嵌站点_注册规则\(static_cast<long long>\(reinterpret_cast<uintptr_t>\(instance->handle\)\)\)/u);

  const processMode = generateLingCppNativeWin32Project(
    { schemaVersion: 2, id: 'site-fbro2', name: '内嵌站点FBro独立进程', windows: [makeWindow({ processMode: '独立进程嵌入', url: 'http://fbro.local/index.html' })] },
    { lingCppSourceCode: source, enabledModules: [fbroModule] }
  );
  assert.ok(processMode.blockingDiagnostics.some(item => item.includes('独立进程') && item.includes('内嵌站点')));
  // 2304cd4 收窄口径：URL 指向外部地址的独立进程槽位（如 Cloak 指纹浏览器）与内嵌站点无关，不再阻断。
  const externalSlot = generateLingCppNativeWin32Project(
    { schemaVersion: 2, id: 'site-fbro3', name: '内嵌站点FBro外部槽位', windows: [makeWindow({ processMode: '独立进程嵌入', url: 'https://www.example.com/' })] },
    { lingCppSourceCode: source, enabledModules: [fbroModule] }
  );
  assert.ok(!externalSlot.blockingDiagnostics.some(item => item.includes('独立进程') && item.includes('内嵌站点')));
});

test('内嵌站点物化写入 resources 且不影响图标语义', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-embedded-site-'));
  const bundledIcon = fileURLToPath(new URL('../../image/lingbuilder-ide-icon-v2.ico', import.meta.url));
  await fs.mkdir(path.join(root, 'www', 'assets'), { recursive: true });
  await fs.writeFile(path.join(root, 'www', 'index.html'), '<html><body>站点</body></html>', 'utf8');
  await fs.writeFile(path.join(root, 'www', 'assets', 'app.js'), 'console.log(1);', 'utf8');
  const projectRef = {
    id: 'site-demo', name: '内嵌站点', type: 'visual-cpp' as const, sourceRoot: 'src/site', configRoot: 'config/site',
    designerPath: '.lingbuilder/projects/site/window-designer.json', isDefault: false
  };
  const service = createWindowsExecutableIconService(root, createDesignerAssetService(root), bundledIcon);
  const outputRoot = path.join(root, 'generated');
  const window = {
    id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '内嵌站点窗口', width: 800, height: 600,
    background: '#FFFFFF', description: '', controls: [], iconStyle: 'none' as const,
    embeddedSite: { files: ['www/index.html', 'www/assets/app.js'] }
  } as LingWindowModel;

  const materialized = await service.materialize(projectRef, window, [outputRoot]);
  assert.equal(materialized.source, 'none');
  assert.deepEqual(await fs.readFile(path.join(outputRoot, 'resources', 'lbsite-1.bin')), Buffer.from('<html><body>站点</body></html>', 'utf8'));
  assert.deepEqual(await fs.readFile(path.join(outputRoot, 'resources', 'lbsite-2.bin')), Buffer.from('console.log(1);', 'utf8'));
  await assert.rejects(() => fs.stat(path.join(outputRoot, WINDOWS_EXECUTABLE_ICON_FILE)), /ENOENT/u);

  await assert.rejects(
    () => service.materialize(projectRef, {
      ...window,
      embeddedSite: { files: ['www/index.html', 'www/assets/missing.js'] }
    } as LingWindowModel, [outputRoot]),
    /内嵌站点文件不存在/u
  );
  const hugePath = path.join(root, 'www', 'huge.js');
  await fs.writeFile(hugePath, Buffer.alloc(WINDOWS_EMBEDDED_SITE_MAX_FILE_BYTES + 1));
  await assert.rejects(
    () => service.materialize(projectRef, {
      ...window,
      embeddedSite: { files: ['www/huge.js'] }
    } as LingWindowModel, [outputRoot]),
    /内嵌站点文件超过 32MB 上限/u
  );
});

test('内嵌站点面板草稿与扫描目录的纯模型行为', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-site-scan-'));
  const service = createWindowsExecutableIconService(root, createDesignerAssetService(root));
  await fs.mkdir(path.join(root, 'www', 'assets'), { recursive: true });
  await fs.writeFile(path.join(root, 'www', 'index.html'), '<html></html>', 'utf8');
  await fs.writeFile(path.join(root, 'www', 'assets', 'app.js'), 'console.log(1);', 'utf8');
  await fs.symlink(path.join(root, 'www', 'index.html'), path.join(root, 'www', 'link.html')).catch(() => undefined);

  const files = await service.scanEmbeddedSiteDirectory('www');
  assert.deepEqual(files, ['www/assets/app.js', 'www/index.html']);
  await assert.rejects(() => service.scanEmbeddedSiteDirectory('missing-dir'), /站点目录不存在/u);
  await assert.rejects(() => service.scanEmbeddedSiteDirectory('..'), /站点目录不安全/u);
  await assert.rejects(() => service.scanEmbeddedSiteDirectory(''), /请填写要扫描的站点目录/u);

  // 草稿解析：换行、反斜杠、空行、去重。
  assert.deepEqual(parseEmbeddedSiteFilesText('www/index.html\n\nwww\\a.js\nwww/index.html'), ['www/index.html', 'www/a.js']);
  assert.deepEqual(
    embeddedSiteFromDraft({ host: ' APP.LOCAL ', entry: ' www/index.html ', filesText: 'www/index.html' }),
    { files: ['www/index.html'], entry: 'www/index.html', host: 'app.local' }
  );
  assert.deepEqual(draftFromEmbeddedSite({ files: ['www/index.html'], entry: 'www/index.html', host: 'app.local' }),
    { host: 'app.local', entry: 'www/index.html', filesText: 'www/index.html' });

  // 校验：与生成器门禁同口径。
  assert.deepEqual(validateEmbeddedSiteDraft({ host: '', entry: '', filesText: '' }), ['尚未添加文件：填写站点目录后点击「扫描目录」，或每行一个工作区相对路径。']);
  const okDraft = { host: 'app.local', entry: 'www/index.html', filesText: 'www/index.html\nwww/assets/app.js' };
  assert.deepEqual(validateEmbeddedSiteDraft(okDraft), []);
  assert.match(
    validateEmbeddedSiteDraft({ ...okDraft, entry: 'www/missing.html' }).join(''),
    /入口文件 www\/missing\.html 不在文件清单内/u
  );
  assert.match(
    validateEmbeddedSiteDraft({ ...okDraft, entry: 'www/index.html', filesText: 'www/index.html\nother/x.js' }).join(''),
    /文件 other\/x\.js 必须位于入口文件/u
  );
  assert.match(validateEmbeddedSiteDraft({ ...okDraft, host: 'bad host' }).join(''), /主机名仅限字母、数字、点、连字符/u);
  assert.equal(pickEmbeddedSiteEntry(['www/assets/app.js', 'www/index.html']), 'www/index.html');
});

test('标签页中的透明标签在 Win32 运行时继承实际父容器背景', () => {
  const tabControl = {
    ...createControl('tabs', undefined, 'TabControl'),
    name: '选项卡1',
    width: 360,
    height: 240,
    background: 'transparent',
    properties: { tabs: [{ id: 'page1', title: '标签页 1' }], selectedIndex: 0 }
  } satisfies LingControl;
  const label = {
    ...createControl('label', 'tabs', 'Label'),
    name: '标签2',
    content: '新文本标签',
    x: 24,
    y: 52,
    width: 180,
    height: 32,
    background: 'transparent',
    foreground: '#000000',
    containerSlot: 'page1'
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'transparent-label',
    name: '透明标签',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '透明标签', width: 640, height: 480,
      background: '#1E1E24', description: '', controls: [tabControl, label]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /bool backgroundTransparent;/u);
  // ControlSpec 行自 6ae729c 起在 foreground 与 enabled 之间新增 selectedColor/selectedMarkColor 两个颜色字段；
  // 断言语义不变：background=父容器解析色 RGB(30,30,36)、backgroundTransparent、foreground=RGB(0,0,0)、enabled。
  assert.match(cpp, /L"Label", L"标签2", L"新文本标签"[^\n]+RGB\(30, 30, 36\), true, RGB\(0, 0, 0\), RGB\(\d+, \d+, \d+\), RGB\(\d+, \d+, \d+\), true/u);
  assert.match(cpp, /HBRUSH ResolveControlSurroundingBrush\(const ControlSpec& control, HWND controlHwnd\) const/u);
  assert.match(cpp, /const RuntimeControl\* FindRuntimeControl\(int id\) const/u);
  assert.match(cpp, /const RuntimeControl\* parent = FindRuntimeControl\(control\.parentId\);/u);
  assert.match(cpp, /if \(!tabControl \|\| tabControl->backgroundTransparent\) return GetSysColorBrush\(COLOR_WINDOW\);/u);
  assert.match(cpp, /return tabControl \? ResolveTabBackground\(\*tabControl\) : GetSysColor\(COLOR_WINDOW\);/u);
  assert.match(cpp, /message == WM_CTLCOLORSTATIC && control->backgroundTransparent/u);
  assert.match(cpp, /IsType\(\*control, L"Label"\) \|\| IsType\(\*control, L"SysLink"\)/u);
  assert.match(cpp, /SetBkMode\(hdc, TRANSPARENT\);/u);
  assert.match(cpp, /ResolveControlSurroundingBrush\(\*control, child\)/u);
});

test('副窗口和嵌套容器中的透明超链接跟随实际父级背景', () => {
  const rootLink = {
    ...createControl('root-link', undefined, 'SysLink'),
    name: '副窗口链接',
    content: '打开帮助',
    background: 'transparent',
    properties: { url: 'https://lingbuilder.example/help' }
  } satisfies LingControl;
  const container = {
    ...createControl('container', undefined, 'Grid'),
    name: '链接容器',
    background: '#334455'
  } satisfies LingControl;
  const nestedLink = {
    ...createControl('nested-link', 'container', 'SysLink'),
    name: '容器链接',
    content: '容器链接',
    background: 'transparent',
    properties: { url: 'https://lingbuilder.example/container' }
  } satisfies LingControl;
  const tabs = {
    ...createControl('tabs', undefined, 'TabControl'),
    name: '链接选项卡',
    background: '#112233',
    properties: { tabs: [{ id: 'page1', title: '链接页' }], selectedIndex: 0 }
  } satisfies LingControl;
  const tabLink = {
    ...createControl('tab-link', 'tabs', 'SysLink'),
    name: '选项卡链接',
    content: '选项卡链接',
    background: 'transparent',
    containerSlot: 'page1',
    properties: { url: 'https://lingbuilder.example/tab' }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'transparent-syslink',
    name: '透明超链接',
    windows: [
      { id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#1E1E24', description: '', controls: [] },
      { id: 'secondary', fileName: 'SecondaryWindow.xml', className: '副窗口', title: '副窗口', width: 560, height: 420, background: '#556677', description: '', controls: [rootLink, container, nestedLink, tabs, tabLink] }
    ]
  };

  const cpp = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'secondary',
    lingCppSourceCode: '类 副窗口 : 公开 窗体\n结束类',
    lingCppSourceFilePath: 'src/SecondaryWindow.lcpp'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"SysLink", L"副窗口链接", L"打开帮助"[^\n]+RGB\(85, 102, 119\), true/u);
  assert.match(cpp, /if \(control\.backgroundTransparent\) style \|= LWS_TRANSPARENT;/u);
  assert.match(cpp, /void PaintTransparentSysLink\(HWND hwnd, HDC hdc, const ControlSpec& control, RuntimeControl& runtime\)/u);
  assert.match(cpp, /FillRect\(hdc, &clientRect, ResolveControlSurroundingBrush\(control, hwnd\)\);/u);
  assert.match(cpp, /IsType\(\*control, L"SysLink"\) && control->backgroundTransparent/u);
  assert.match(cpp, /self->PaintTransparentSysLink\(hwnd, hdc, \*control, \*runtime\);/u);
  assert.match(cpp, /self->PaintTransparentSysLink\(hwnd, reinterpret_cast<HDC>\(wParam\), \*control, \*runtime\);/u);
  assert.match(cpp, /IsType\(\*control, L"Label"\) \|\| IsType\(\*control, L"SysLink"\)/u);
  assert.match(cpp, /return spec_\.background;/u);
  assert.match(cpp, /if \(!parent->backgroundTransparent\) return parent->background;/u);
  assert.match(cpp, /return tabControl \? ResolveTabBackground\(\*tabControl\) : GetSysColor\(COLOR_WINDOW\);/u);
  assert.match(cpp, /ResolveControlSurroundingBrush\(\*control, child\)/u);
});

test('透明复选框和单选框的 Win32 自绘背景继承实际父容器', () => {
  const tabControl = {
    ...createControl('tabs', undefined, 'TabControl'),
    name: '选项卡1',
    width: 360,
    height: 240,
    background: '#112233',
    properties: { tabs: [{ id: 'page1', title: '标签页 1' }], selectedIndex: 0 }
  } satisfies LingControl;
  const transparentCheckBox = {
    ...createControl('check', 'tabs', 'CheckBox'),
    name: '透明复选框',
    content: '透明复选框',
    background: 'transparent',
    containerSlot: 'page1'
  } satisfies LingControl;
  const transparentRadioButton = {
    ...createControl('radio', 'tabs', 'RadioButton'),
    name: '透明单选框',
    content: '透明单选框',
    background: 'transparent',
    containerSlot: 'page1'
  } satisfies LingControl;
  const solidCheckBox = {
    ...createControl('solid-check', 'tabs', 'CheckBox'),
    name: '实色复选框',
    content: '实色复选框',
    background: '#445566',
    containerSlot: 'page1'
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'transparent-selection-controls',
    name: '透明选择控件',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '透明选择控件', width: 640, height: 480,
      background: '#1E1E24', description: '', controls: [tabControl, transparentCheckBox, transparentRadioButton, solidCheckBox]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"CheckBox", L"透明复选框", L"透明复选框"[^\n]+true, RGB/u);
  assert.match(cpp, /L"RadioButton", L"透明单选框", L"透明单选框"[^\n]+true, RGB/u);
  assert.match(cpp, /L"CheckBox", L"实色复选框", L"实色复选框"[^\n]+RGB\(68, 85, 102\), false, RGB/u);
  assert.match(cpp, /COLORREF rowBackground = control->backgroundTransparent \? surrounding : control->background;/u);
  assert.match(cpp, /if \(!control->backgroundTransparent\) rowBackground = background;/u);
  assert.match(cpp, /return ResolveControlSurroundingColor\(\*parent, parentRuntime \? parentRuntime->hwnd : nullptr\);/u);
  assert.match(cpp, /return ResolveControlSurroundingBrush\(\*parentSpec, parent \? parent->hwnd : nullptr\);/u);
});

test('复选框和单选框生成独立的选中颜色与标记颜色', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'selection-colors',
    name: '选中颜色',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '选中颜色', width: 420, height: 320,
      background: '#FFFFFF', description: '', controls: [
        { ...createControl('check', undefined, 'CheckBox'), properties: { checked: true, selectedColor: '#2563EB', selectedMarkColor: '#FFFFFF' } },
        { ...createControl('radio', undefined, 'RadioButton'), properties: { checked: false, selectedColor: '#16A34A', selectedMarkColor: '#FFFFFF' } }
      ]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /COLORREF selectedColor;/u);
  assert.match(cpp, /COLORREF selectedMarkColor;/u);
  assert.match(cpp, /RGB\(37, 99, 235\), RGB\(255, 255, 255\)/u);
  assert.match(cpp, /RGB\(22, 163, 74\), RGB\(255, 255, 255\)/u);
  assert.match(cpp, /checkState != BST_UNCHECKED \? selectedColor : rowBackground/u);
});

test('窗口本身的空选择和虚拟菜单选择在规范化后保持不变', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'selection',
    name: '选择测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#ffffff', description: '', controls: [createControl('first')]
    }]
  };

  assert.equal(normalizeWindowDesignerState({ project, activeWindowId: 'main', selectedControlId: null }).selectedControlId, null);
  assert.equal(normalizeWindowDesignerState({ project, activeWindowId: 'main', selectedControlId: '__window_menu_bar__' }).selectedControlId, '__window_menu_bar__');
  assert.equal(normalizeWindowDesignerState({ project, activeWindowId: 'main', selectedControlId: 'missing' }).selectedControlId, 'first');
});

test('高级控件生成真实 Win32 类、专属数据和多事件通知', () => {
  const controls: LingControl[] = [
    { ...createControl('list', undefined, 'ListView'), properties: { columns: [{ title: '名称', width: 160, alignment: 'center' }, { title: '状态', width: 90, alignment: 'right' }], items: [{ id: 'row1', cells: ['服务', '运行中'], image: 0 }], view: 'details', gridLines: true, multiple: false, borderColor: '#123456', borderWidth: 3, headerHeight: 34, itemHeight: 32, imageListId: 'main-icons' }, events: { SelectionChanged: '_列表_选择项被改变', DoubleClick: '_列表_被双击' } },
    { ...createControl('tree', undefined, 'TreeView'), properties: { nodes: [{ id: 'root', title: '根节点', expanded: true, children: [{ id: 'child', title: '子节点' }] }], borderWidth: 3, borderColor: '#123456', nodeSpacing: 7, nodePadding: 5, showLines: true, checkBoxes: true, imageListId: 'main-icons' }, events: { Expanded: '_树_节点被展开' } },
    { ...createControl('header', undefined, 'Header'), background: '#111111', foreground: '#FFFFFF', properties: { columns: [{ title: '编号', width: 120, image: -1, alignment: 'left' }, { title: '名称', width: 160, image: -1, alignment: 'center' }, { title: '状态', width: 100, image: -1, alignment: 'right' }], imageListId: '' } },
    { ...createControl('date', undefined, 'DateTimePicker'), background: '#123456', foreground: '#FEDCBA', properties: createDefaultControlProperties('DateTimePicker') },
    { ...createControl('calendar', undefined, 'MonthCalendar'), background: '#102030', foreground: '#E0D0C0', properties: createDefaultControlProperties('MonthCalendar') }
  ];
  const project: LingWindowProject = {
    schemaVersion: 2, id: 'advanced', name: '高级控件', resources: [{ id: 'main-icons', type: 'ImageList', name: '主图标', imageWidth: 20, imageHeight: 20, images: ['assets/ok.png'] }], windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 800, height: 600,
      background: '#202028', description: '', controls, menuItems: ''
    }]
  };
  const generated = generateLingCppNativeWin32Project(project, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /WC_LISTVIEWW/);
  assert.match(cpp, /WC_TREEVIEWW/);
  assert.match(cpp, /DATETIMEPICK_CLASSW/);
  assert.match(cpp, /MONTHCAL_CLASSW/);
  assert.match(cpp, /HDS_BUTTONS \| HDS_HOTTRACK \| HDS_HORZ \| CCS_NOPARENTALIGN \| CCS_NOMOVEY \| CCS_NORESIZE/u);
  assert.match(cpp, /L"Header"[^\n]+RGB\(17, 17, 17\), false, RGB\(255, 255, 255\)/u);
  assert.match(cpp, /DecodeControlRecords\(control.data, 4\)/u);
  assert.match(cpp, /rows\[index\]\[3\] == L"center" \? HDF_CENTER : rows\[index\]\[3\] == L"right" \? HDF_RIGHT : HDF_LEFT/u);
  assert.match(cpp, /6:center/u);
  assert.match(cpp, /5:right/u);
  assert.match(cpp, /LRESULT PaintStandaloneHeader/u);
  assert.match(cpp, /PaintHeader\(control, draw, false\)/u);
  assert.match(cpp, /IsType\(\*control, L"Header"\) && header->code == NM_CUSTOMDRAW/u);
  assert.match(cpp, /draw->uItemState & CDIS_SELECTED/u);
  assert.match(cpp, /draw->uItemState & CDIS_HOT/u);
  assert.match(cpp, /OffsetRect\(&textRect, ScaleForDpi\(1, dpi_\), ScaleForDpi\(1, dpi_\)\)/u);
  assert.match(cpp, /SetTextColor\(draw->hdc, textColor\)/u);
  assert.match(cpp, /L"DateTimePicker"[^\n]+RGB\(18, 52, 86\), false, RGB\(254, 220, 186\)/u);
  assert.match(cpp, /L"MonthCalendar"[^\n]+RGB\(16, 32, 48\), false, RGB\(224, 208, 192\)/u);
  assert.match(cpp, /void ApplyMonthCalendarColors\(HWND calendar, const ControlSpec& control\)/u);
  assert.match(cpp, /SetWindowTheme\(calendar, L"", L""\)/u);
  assert.match(cpp, /MCM_SETCOLOR, MCSC_MONTHBK, static_cast<LPARAM>\(control.background\)/u);
  assert.match(cpp, /MCM_SETCOLOR, MCSC_TITLETEXT, static_cast<LPARAM>\(control.foreground\)/u);
  assert.match(cpp, /void PaintDateTimePicker\(HWND hwnd, HDC hdc, const ControlSpec& control, RuntimeControl& runtime\)/u);
  assert.match(cpp, /DrawTextW\(hdc, text, -1, &textRect, DT_LEFT \| DT_VCENTER \| DT_SINGLELINE \| DT_END_ELLIPSIS \| DT_NOPREFIX\)/u);
  assert.match(cpp, /IsType\(\*control, L"DateTimePicker"\) && header->code == DTN_DROPDOWN/u);
  assert.match(cpp, /ApplyDateTimePickerCalendarAppearance\(header->hwndFrom, \*control\)/u);
  assert.match(cpp, /PostMessageW\(hwnd_, WM_LINGBUILDER_LAYOUT_DATE_PICKER, static_cast<WPARAM>\(control->id\), 0\)/u);
  assert.match(cpp, /MCM_GETMINREQRECT/u);
  assert.match(cpp, /MCM_GETMAXTODAYWIDTH/u);
  assert.match(cpp, /HWND dropDown = GetParent\(calendar\)/u);
  assert.match(cpp, /GetWindowInfo\(dropDown, &dropDownInfo\)/u);
  assert.match(cpp, /AdjustWindowRectEx\(&requiredDropDown, dropDownInfo\.dwStyle, FALSE, dropDownInfo\.dwExStyle\)/u);
  assert.match(cpp, /std::clamp\(\s*static_cast<int>\(dropDownRect\.left\)/u);
  assert.match(cpp, /SetWindowPos\(dropDown, HWND_TOP, x, y, dropDownWidth, dropDownHeight,/u);
  assert.match(cpp, /SetWindowPos\(calendar, nullptr, padding, padding, calendarWidth, calendarHeight,/u);
  assert.match(cpp, /SelectionChanged=_列表_选择项被改变\\nDoubleClick=_列表_被双击/);
  assert.match(cpp, /case WM_NOTIFY/);
  assert.match(cpp, /DecodeControlRecords/);
  assert.match(cpp, /ListView_InsertColumn/);
  assert.match(cpp, /ListView_SetItemText/);
  assert.match(cpp, /LVCF_FMT/);
  assert.match(cpp, /LVCFMT_CENTER/);
  assert.match(cpp, /LVCFMT_RIGHT/);
  assert.match(cpp, /6:center/);
  assert.match(cpp, /5:right/);
  assert.match(cpp, /L"ListView"[^\n]+, 3, RGB\(18, 52, 86\)[^\n]+, 32, 0, 34, 4[^\n]+RGB\(15, 23, 42\), true, RGB/u);
  assert.match(cpp, /ListViewFrameSubclassProc/u);
  assert.match(cpp, /LayoutListViewControl/u);
  assert.match(cpp, /ListViewHeaderHeightSubclassProc/u);
  assert.match(cpp, /message == HDM_LAYOUT/u);
  assert.match(cpp, /CreateListViewSizingImageList/u);
  assert.match(cpp, /ImageList_Create\(std::max\(1, width\), std::max\(1, height\)/u);
  assert.match(cpp, /bool alignFirstColumn/u);
  assert.match(cpp, /ListView_DeleteColumn\(child, 0\)/u);
  assert.match(cpp, /TreeView_InsertItem/);
  assert.match(cpp, /insertedItems\[row\[0\]\]/);
  assert.match(cpp, /TreeView_Expand\(child, inserted->second, TVE_EXPAND\)/);
  assert.match(cpp, /4:root0:3:\u6839\u8282\u70b92:-11:1/u);
  assert.match(cpp, /TVM_SETBKCOLOR/);
  assert.match(cpp, /TVM_SETTEXTCOLOR/);
  assert.match(cpp, /TVM_SETLINECOLOR/);
  assert.match(cpp, /TreeViewFrameSubclassProc/);
  assert.match(cpp, /LayoutTreeViewControl/);
  assert.match(cpp, /TVM_SETITEMHEIGHT/);
  assert.match(cpp, /TVM_SETINDENT/);
  assert.match(cpp, /L"TreeView"[^\n]+3, RGB\(18, 52, 86\), 7, 5/u);
  assert.doesNotMatch(cpp, /TVS_HASBUTTONS \| WS_BORDER/u);
  assert.doesNotMatch(cpp, /className = WC_TREEVIEWW;[\s\S]{0,240}WS_EX_CLIENTEDGE/u);
  assert.match(cpp, /ImageList_Create/);
  assert.match(cpp, /ImageList_Add/);
  assert.match(cpp, /L"main-icons"/);
  assert.match(cpp, /L"13:assets\/ok\.png"/);
  assert.match(cpp, /BS_OWNERDRAW/);
  assert.match(cpp, /PBM_SETBARCOLOR/);
  assert.doesNotMatch(cpp, /0x4C42/);
  assert.doesNotMatch(cpp, /关于太空冒险客户端, 太空冒险安全账户登录, 关联设计文件/);
  assert.ok(generated.diagnostics.some(diagnostic => diagnostic.includes('lingbuilder.win32.common-controls') && diagnostic.includes('未静默降级')));
});

test('日期选择器和月历提供不会裁切内容的可调高度', () => {
  const picker = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'DateTimePicker');
  const calendar = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'MonthCalendar');
  assert.ok(picker);
  assert.ok(calendar);
  assert.equal(picker.defaultProps.height, 40);
  assert.equal(calendar.defaultProps.width, 300);
  assert.equal(calendar.defaultProps.height, 300);
  const calendarHeight = picker.properties.find(property => property.key === 'calendarHeight');
  assert.equal(calendarHeight?.label, '下拉月历高度');
  assert.equal(calendarHeight?.defaultValue, 300);
  assert.equal(calendarHeight?.min, 200);
  assert.equal(calendarHeight?.max, undefined);

  const date = {
    ...createControl('date-height', undefined, 'DateTimePicker'),
    properties: { ...createDefaultControlProperties('DateTimePicker'), calendarHeight: 1200 }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'date-height',
    name: '日期高度',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#1F2937', description: '', controls: [date]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /L"DateTimePicker"[^\n]+L"1200"/u);
  assert.match(cpp, /requestedHeight = ScaleForDpi\(std::max\(200, _wtoi\(control\.data2\)\), dpi_\)/u);
  assert.match(cpp, /case WM_LINGBUILDER_LAYOUT_DATE_PICKER/u);
  assert.match(cpp, /ApplyDateTimePickerCalendarAppearance\(runtime->hwnd, \*control\)/u);

  const legacyState = normalizeWindowDesignerState({
    project: {
      schemaVersion: 2,
      id: 'legacy-date-size',
      name: '旧日期尺寸',
      windows: [{
        id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
        background: '#1F2937', description: '', controls: [
          { ...createControl('legacy-picker', undefined, 'DateTimePicker'), width: 180, height: 30, properties: { value: '', format: 'shortDate', customFormat: '' } },
          { ...createControl('legacy-calendar', undefined, 'MonthCalendar'), width: 250, height: 190, properties: { value: '', multiSelect: false } }
        ]
      }]
    },
    activeWindowId: 'main'
  });
  const [migratedPicker, migratedCalendar] = legacyState.project.windows[0].controls;
  assert.equal(migratedPicker.height, 40);
  assert.equal(migratedPicker.properties?.calendarHeight, 300);
  assert.deepEqual([migratedCalendar.width, migratedCalendar.height], [300, 300]);
});

test('选项卡容器槽位、隐藏表头、Rebar、Pager 和 UpDown 生成真实父子控件联动', () => {
  const tab = { ...createControl('tabs', undefined, 'TabControl'), background: '#123456', foreground: '#fedcba', properties: { tabs: [{ id: 'general', title: '常规' }, { id: 'advanced', title: '高级' }], selectedIndex: 0, hideHeader: true } };
  const tabChild = { ...createControl('tab-child', 'tabs', 'Button'), containerSlot: 'advanced' };
  const rebar = { ...createControl('rebar', undefined, 'ReBar'), properties: { autoBindChildren: true, locked: true, showGrippers: false, fixedHeight: true, showBandBorders: true, bands: [{ id: 'main-band', title: '主工具栏', childControl: 'toolbar', width: 260, minWidth: 80, height: 30, breakLine: true, resizable: false }] }, events: { BandDragStarted: '_Rebar_带区开始拖动', BandDragEnded: '_Rebar_带区结束拖动', HeightChanged: '_Rebar_高度被改变', LayoutChanged: '_Rebar_布局被改变' } };
  const toolbar = { ...createControl('toolbar', 'rebar', 'ToolBar'), properties: { buttons: [{ id: 101, title: '新建', style: 'button' }] } };
  const pager = createControl('pager', undefined, 'Pager');
  const pagerChild = createControl('pager-child', 'pager', 'Button');
  const edit = createControl('number-edit', undefined, 'TextBox');
  const upDown = { ...createControl('spinner', undefined, 'UpDown'), properties: { minimum: 0, maximum: 10, value: 2, buddyControl: 'number-edit' } };
  const project: LingWindowProject = {
    schemaVersion: 2, id: 'containers', name: '容器联动', resources: [], windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 800, height: 600,
      background: '#202028', description: '', controls: [tab, tabChild, rebar, toolbar, pager, pagerChild, edit, upDown], menuItems: ''
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /UpdateTabChildren/);
  assert.match(cpp, /struct RuntimeTabPage/u);
  assert.match(cpp, /if \(!runtimeControls_\.back\(\)\.hideTabHeader\) TabCtrl_AdjustRect\(child, FALSE, &pageRect\)/u);
  assert.match(cpp, /WS_EX_CONTROLPARENT/u);
  assert.match(cpp, /FindTabPage\(parentSpec->id, control\.containerSlot\)/u);
  assert.match(cpp, /RuntimeTabPage\* activePage = nullptr/u);
  assert.match(cpp, /else ShowWindow\(page\.hwnd, SW_HIDE\)/u);
  assert.match(cpp, /SetWindowPos\(activePage->hwnd, HWND_TOP/u);
  assert.match(cpp, /RDW_INVALIDATE \| RDW_ERASE \| RDW_FRAME \| RDW_ALLCHILDREN \| RDW_UPDATENOW/u);
  assert.match(cpp, /TBSTYLE_FLAT \| TBSTYLE_TOOLTIPS \| (?:CCS_NODIVIDER \| )?CCS_NOPARENTALIGN \| CCS_NOMOVEY \| CCS_NORESIZE/u);
  assert.match(cpp, /style \|= CCS_NODIVIDER \| CCS_NOPARENTALIGN \| CCS_NOMOVEY \| CCS_NORESIZE/u);
  assert.match(cpp, /if \(!fixedHeight\) style \|= RBS_VARHEIGHT/u);
  assert.match(cpp, /TB_AUTOSIZE[\s\S]{0,180}SetWindowPos\(child, nullptr, childX, childY, childWidth, childHeight/u);
  assert.match(cpp, /message == WM_DRAWITEM \|\| message == WM_MEASUREITEM/u);
  assert.match(cpp, /SendMessageW\(self->hwnd_, message, wParam, lParam\)/u);
  assert.match(cpp, /PaintTabControl/u);
  assert.match(cpp, /CF_HIDE_TAB_HEADER = 1u << 28/u);
  assert.match(cpp, /if \(runtime\.hideTabHeader\)/u);
  assert.match(cpp, /ResolveTabBackground/u);
  assert.match(cpp, /PaintTabPage/u);
  assert.match(cpp, /if \(control && \(!tabRuntime \|\| !tabRuntime->hideTabHeader\)\)/u);
  assert.match(cpp, /COLORREF accent = RGB\(245, 158, 11\);/u);
  assert.match(cpp, /TCM_SETPADDING/u);
  assert.match(cpp, /UpdateTabHeaderMinimumWidth/u);
  assert.match(cpp, /GetTextExtentPoint32W/u);
  assert.match(cpp, /TCM_SETMINTABWIDTH/u);
  assert.match(cpp, /textSize\.cx \+ TabHeaderHorizontalPadding\(\) \* 2/u);
  assert.match(cpp, /if \(inserted >= 0\) UpdateTabHeaderMinimumWidth\(\*control, \*runtime\)/u);
  // 2026-12-05 修复钉子（悬停闪烁 + MouseMove 重复派发）：
  // 1) 子类化分支原先每条 WM_MOUSEMOVE 都无条件 InvalidateRect 整面失效；改为热表头索引变化才失效一次。
  // 2) PaintTabControl 原先直接往屏幕 DC「整面填底色→再画表头」，中间态被 DWM 扫出即闪烁；改为双缓冲。
  // 3) 分支内自带 L"MouseMove" 派发后又落到通用分支再派发一次（每次移动触发两遍）；现由通用分支唯一派发。
  assert.match(cpp, /int hotTabIndex = -1;/u);
  assert.match(cpp, /if \(hotIndex != runtime->hotTabIndex\)/u);
  assert.match(cpp, /BeginTabPaintBuffer/u);
  assert.match(cpp, /EndTabPaintBuffer/u);
  // 无条件整面失效在生成代码里必须彻底消失（模板中唯一一处就在该分支）。
  assert.doesNotMatch(cpp, /if \(message == WM_MOUSEMOVE \|\| message == WM_MOUSELEAVE\) InvalidateRect\(hwnd, nullptr, FALSE\);/u);
  // TabControl 子类化分支内不得再自带 MouseMove 派发（lastIndexOf 定位最后一次出现＝ControlSubclassProc 内的分支）。
  const tabBranchStart = cpp.lastIndexOf('if (IsType(*control, L"TabControl")) {');
  const tabBranchEnd = cpp.indexOf('if (IsType(*control, L"ComboBox")', tabBranchStart);
  assert.ok(tabBranchStart > 0 && tabBranchEnd > tabBranchStart, 'TabControl 子类化分支锚点必须能定位');
  const tabBranch = cpp.slice(tabBranchStart, tabBranchEnd);
  assert.ok(tabBranch.includes('WM_PRINTCLIENT'), '提取的必须是 ControlSubclassProc 的 TabControl 分支（防锚点取偏到事件辅助函数）');
  assert.ok(!tabBranch.includes('L"MouseMove"'), 'TabControl 分支不得自带 MouseMove 派发，交给通用分支唯一派发');
  // 2026-12-05 修复钉子（选中最后表头后回不到第一签）：溢出判定不再按文字宽度估算——自然宽放得下、
  // 等宽撑宽后才溢出时，comctl 按 0 滚动范围连箭头都不建。必须先恢复自然宽让 comctl 按真实布局回答，
  // 放得下才撑宽，撑宽后溢出再退回；且 WM_SIZE 后重判。判据是「箭头已显示」或「末签右缘超出客户区」。
  assert.doesNotMatch(cpp, /tabsOverflow/u);
  assert.match(cpp, /static bool TabHeaderNeedsScroll\(HWND hwnd\)/u);
  assert.match(cpp, /if \(upDown && \(GetWindowLongPtrW\(upDown, GWL_STYLE\) & WS_VISIBLE\)\) return true;/u);
  assert.match(cpp, /return lastRect\.right > clientRect\.right;/u);
  assert.match(cpp, /SendMessageW\(runtime\.hwnd, TCM_SETMINTABWIDTH, 0, static_cast<LPARAM>\(-1\)\);\s*if \(!TabHeaderNeedsScroll\(runtime\.hwnd\)\) \{\s*SendMessageW\(runtime\.hwnd, TCM_SETMINTABWIDTH, 0, static_cast<LPARAM>\(minimumWidth\)\);\s*if \(TabHeaderNeedsScroll\(runtime\.hwnd\)\) \{\s*SendMessageW\(runtime\.hwnd, TCM_SETMINTABWIDTH, 0, static_cast<LPARAM>\(-1\)\);/u);
  assert.match(tabBranch, /if \(message == WM_SIZE\) \{\s*LRESULT sized = DefSubclassProc\(hwnd, message, wParam, lParam\);[\s\S]*?self->UpdateTabHeaderMinimumWidth\(\*control, \*runtime\);\s*return sized;/u);
  // 2026-12-05 补钉：comctl 只在真实 WM_SIZE 里才建 UpDown 箭头窗口，创建序列没有 WM_SIZE；
  // 页签行只超出一截时会一直没箭头。判定要滚动而箭头窗口不存在时必须主动逼 comctl 重算布局。
  assert.match(cpp, /static void EnsureTabScrollArrows\(HWND hwnd\)/u);
  assert.match(cpp, /if \(TabHeaderNeedsScroll\(runtime\.hwnd\)\) EnsureTabScrollArrows\(runtime\.hwnd\);/u);
  assert.match(cpp, /SendMessageW\(hwnd, WM_SIZE, SIZE_RESTORED, MAKELPARAM\(clientRect\.right, clientRect\.bottom\)\);/u);
  assert.match(cpp, /static bool syncing = false;/u);
  // 2026-12-05 再补钉：UpDown 窗口建过就常驻、靠自身 WS_VISIBLE 显隐——「存在但隐藏」不算就绪，
  // 选项卡被拉宽后放得下时 comctl 只清位不销窗，再次溢出时必须重新显示而不是被旧判定放行。
  assert.match(cpp, /return upDown != nullptr && \(GetWindowLongPtrW\(upDown, GWL_STYLE\) & WS_VISIBLE\) != 0;/u);
  // 2026-12-05 补钉：运行时加页必须先恢复自然宽再插入，否则 comctl 按撑宽后的宽度做插入时布局，
  // 自然宽放得下时也会亮箭头，而复验退回自然宽后它不会立刻收掉。
  assert.match(cpp, /SendMessageW\(runtime->hwnd, TCM_SETMINTABWIDTH, 0, static_cast<LPARAM>\(-1\)\);\s*int inserted = TabCtrl_InsertItem\(runtime->hwnd, index, &item\);/u);
  // 页内控件 y 是含页签头的客户区坐标，换算后落在页签头覆盖区内的必须保底 6 逻辑像素显示边距。
  assert.match(cpp, /if \(parentIsTabPage\) \{[\s\S]*?controlY = std::max\(controlY, ScaleForDpi\(6, dpi_\)\);/u);
  // 2026-10-08 补全钉子：多行 EDIT 不支持 EM_SETCUEBANNER，占位提示在控件为空时自绘灰字
  // （只读结果框/日志框的空态），写入或清空文本后随重绘自动消失/出现。
  assert.match(
    cpp,
    /IsType\(\*control, L"TextBox"\) && \(control->flags & CF_MULTILINE\)[\s\S]{0,600}?GetWindowTextLengthW\(hwnd\) == 0[\s\S]{0,300}?PaintMultilinePlaceholder/u,
    '多行 TextBox 占位自绘必须挂在 ControlSubclassProc 的绘制消息且仅空文本时绘制'
  );
  assert.match(cpp, /void PaintMultilinePlaceholder\(HWND hwnd, const ControlSpec& control, const RuntimeControl& runtime, HDC targetDc = nullptr\)/u);
  assert.ok(
    cpp.indexOf('TCM_SETPADDING') < cpp.indexOf('TabCtrl_InsertItem(child, index, &item)'),
    '应先应用 DPI 内边距，再插入标签并测量最终最小宽度'
  );
  assert.doesNotMatch(cpp, /TCS_OWNERDRAWFIXED/u);
  assert.doesNotMatch(cpp, /TCM_SETITEMSIZE/u);
  assert.doesNotMatch(cpp, /PaintOwnerTab/u);
  assert.doesNotMatch(cpp, /dividerPen/u, '标签页之间不应绘制竖向分隔线');
  assert.match(cpp, /WS_CHILD \| WS_CLIPCHILDREN \| WS_CLIPSIBLINGS \| SS_NOTIFY/u);
  assert.match(cpp, /L"TabControl"[^\n]+RGB\(18, 52, 86\), false, RGB\(254, 220, 186\)/u);
  assert.match(cpp, /L"TabControl"[^\n]+268435456/u);
  assert.match(cpp, /L"advanced"/);
  assert.match(cpp, /RB_INSERTBANDW/);
  assert.match(cpp, /RBBS_NOGRIPPER/u);
  assert.match(cpp, /RBBS_BREAK/u);
  assert.match(cpp, /RBBS_FIXEDSIZE/u);
  assert.match(cpp, /RBS_FIXEDORDER/u);
  assert.match(cpp, /RBS_BANDBORDERS/u);
  assert.match(cpp, /RBN_BEGINDRAG/u);
  assert.match(cpp, /RBN_ENDDRAG/u);
  assert.match(cpp, /RBN_HEIGHTCHANGE/u);
  assert.match(cpp, /RBN_LAYOUTCHANGED/u);
  assert.match(cpp, /BandDragStarted=_Rebar_带区开始拖动/u);
  assert.match(cpp, /PGM_SETCHILD/);
  assert.match(cpp, /UDM_SETBUDDY/);
});

test('旧项目分页容器不再允许新增但保留中文属性和原生生成兼容', () => {
  const pagerDefinition = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'Pager');
  assert.ok(pagerDefinition);
  assert.equal(pagerDefinition.legacyOnly, true);
  const orientation = pagerDefinition.properties.find(property => property.key === 'orientation');
  assert.deepEqual(orientation?.options, [
    { value: 'horizontal', label: '水平' },
    { value: 'vertical', label: '垂直' }
  ]);
  assert.equal(createDefaultControlProperties('Pager').orientation, 'horizontal');

  const verticalPager = {
    ...createControl('vertical-pager', undefined, 'Pager'),
    properties: { orientation: 'vertical' }
  } satisfies LingControl;
  const child = { ...createControl('pager-child', 'vertical-pager', 'Button'), height: 320 };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'vertical-pager',
    name: '垂直分页容器',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', controls: [verticalPager, child]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /L"Pager"[^\n]+L"vertical"/u);
  assert.match(cpp, /if \(TextEquals\(control\.option1, L"vertical"\)\) style \|= PGS_VERT/u);
  assert.match(cpp, /PGM_SETCHILD/u);
  assert.match(cpp, /PGN_CALCSIZE/u);
  assert.match(cpp, /PGN_SCROLL/u);
});

test('UpDown 在设计器中使用可识别的上下按钮预览', async () => {
  assert.equal(hasDedicatedControlPreview('UpDown'), true);
  const source = await fs.readFile(path.resolve(import.meta.dirname, '../src/components/UpDownDesignerPreview.tsx'), 'utf8');
  assert.match(source, /aria-label="数值调节器预览"/u);
  assert.match(source, /M1 5 5 1l4 4Z/u);
  assert.match(source, /m1 1 4 4 4-4Z/u);
});

test('图像列表资源拒绝重复 ID、不安全路径和失效控件引用', () => {
  const list = { ...createControl('list', undefined, 'ListView'), properties: { imageListId: 'missing', columns: [], items: [] } };
  const project: LingWindowProject = {
    schemaVersion: 2, id: 'invalid-resources', name: '失效资源', resources: [
      { id: 'icons', type: 'ImageList', name: '图标一', imageWidth: 16, imageHeight: 16, images: ['../secret.png'] },
      { id: 'icons', type: 'ImageList', name: '图标二', imageWidth: 0, imageHeight: 16, images: ['C:/outside.png'] }
    ], windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '', controls: [list] }]
  };
  const diagnostics = generateLingCppNativeWin32Project(project, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' }).diagnostics.join('\n');
  assert.match(diagnostics, /资源 ID“icons”重复/u);
  assert.match(diagnostics, /不安全资源路径/u);
  assert.match(diagnostics, /图片尺寸必须大于 0/u);
  assert.match(diagnostics, /不存在的图像列表“missing”/u);
});

test('图像列表根相对路径归一化为工作区相对路径，盘符与 UNC 仍拒绝', () => {
  assert.equal(normalizeImageListResourcePath('  \\assets\\icons\\a.png '), 'assets\\icons\\a.png');
  assert.equal(normalizeImageListResourcePath('/assets/b.png'), 'assets/b.png');
  assert.equal(normalizeImageListResourcePath('C:/outside.png'), 'C:/outside.png');
  assert.deepEqual(normalizeImageListResourcePaths(['', '   ', '\\a.png', '/b.png', 'c.png']), ['a.png', 'b.png', 'c.png']);
  const project: LingWindowProject = {
    schemaVersion: 2, id: 'image-list-paths', name: '图像列表路径', resources: [
      { id: 'images-1', type: 'ImageList', name: '图标一', imageWidth: 16, imageHeight: 16, images: ['\\assets\\icons\\a.png', '/assets/b.png', '\\..\\secret.png', 'C:\\outside.png', '\\\\server\\share\\c.png'] }
    ], windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '', controls: [] }]
  };
  const result = generateLingCppNativeWin32Project(project, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' });
  const diagnostics = result.diagnostics.join('\n');
  assert.doesNotMatch(diagnostics, /不安全资源路径“\\assets|不安全资源路径“\/assets/u);
  assert.match(diagnostics, /不安全资源路径“\\\.\.\\secret\.png”/u);
  assert.match(diagnostics, /不安全资源路径“C:\\outside\.png”/u);
  assert.match(diagnostics, /不安全资源路径“\\\\server\\share\\c\.png”/u);
  const cpp = result.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /assets\\\\icons\\\\a\.png/u);
  assert.match(cpp, /assets\/b\.png/u);
  assert.match(cpp, /根相对路径/u);
  assert.match(cpp, /加载失败：请在设计器里改用工作区内相对路径/u);
});

test('系统对话框、查找替换、工具栏命令和真实文本打印保留可读取结果', () => {
  const project: LingWindowProject = {
    schemaVersion: 2, id: 'dialogs', name: '系统对话框', resources: [], windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '', controls: [] }]
  };
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /SetFileTypes/);
  assert.match(cpp, /ERROR_CANCELLED/);
  assert.match(cpp, /系统对话框_状态/u);
  assert.match(cpp, /RegisterWindowMessageW\(FINDMSGSTRINGW\)/);
  assert.match(cpp, /查找替换_动作/u);
  assert.match(cpp, /工具栏_最后命令/u);
  assert.match(cpp, /StartDocW/);
  assert.match(cpp, /StartPage/);
  assert.match(cpp, /DrawTextW/);
  assert.match(cpp, /页面设置_左边距/u);
});

test('外壳控件使用独立工具栏命令、可着色对齐状态栏分区、Pager 尺寸和 RichEdit RTF 流', () => {
  const toolbar = { ...createControl('toolbar', undefined, 'ToolBar'), background: '#111111', foreground: '#FFFFFF', properties: { buttons: [{ id: 701, title: '保存', style: 'button', image: -1 }] } };
  const richDefinition = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'RichEdit');
  assert.deepEqual(richDefinition?.properties.find(property => property.key === 'scrollBars')?.options, [
    { value: 'none', label: '无' },
    { value: 'horizontal', label: '水平' },
    { value: 'vertical', label: '垂直' },
    { value: 'both', label: '水平和垂直' }
  ]);
  const statusDefinition = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'StatusBar');
  assert.ok(statusDefinition);
  const statusTextAlign = statusDefinition.properties.find(property => property.key === 'textAlign');
  assert.deepEqual(statusTextAlign, {
    key: 'textAlign',
    label: '文字对齐方式',
    type: 'enum',
    defaultValue: 'left',
    options: [
      { value: 'left', label: '居左' },
      { value: 'center', label: '居中' },
      { value: 'right', label: '居右' }
    ]
  });
  const status = { ...createControl('status', undefined, 'StatusBar'), background: 'transparent', foreground: '#AABBCC', properties: { textAlign: 'center', parts: [{ title: '就绪', width: 120 }, { title: 'UTF-8', width: 80 }] } };
  const pager = createControl('pager', undefined, 'Pager');
  const pagerChild = createControl('pager-child', 'pager', 'Button');
  const rich = { ...createControl('rich', undefined, 'RichEdit'), background: 'transparent', foreground: '#12AB34', properties: { multiline: true, wordWrap: true, readOnly: false, scrollBars: 'vertical', rtfText: '{\\rtf1\\ansi\\b 加粗\\b0}', toolTip: '富文本提示', toolTipDelay: 250 } };
  const project: LingWindowProject = { schemaVersion: 2, id: 'shell-controls', name: '外壳控件', resources: [], windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 800, height: 600, background: '#202028', description: '', controls: [toolbar, status, pager, pagerChild, rich] }] };
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类' }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /toolbarCommandOwners_/);
  assert.match(cpp, /toolbarCommandValues_/);
  assert.match(cpp, /TBSTYLE_FLAT \| TBSTYLE_TOOLTIPS \| CCS_NODIVIDER \| CCS_NOPARENTALIGN \| CCS_NOMOVEY \| CCS_NORESIZE/u);
  assert.match(cpp, /SetWindowTheme\(child, L"", L""\);[\s\S]{0,220}CCM_SETBKCOLOR[\s\S]{0,180}control\.background/u);
  assert.doesNotMatch(cpp, /TB_SETBKCOLOR|TB_SETTEXTCOLOR/u);
  assert.match(cpp, /LRESULT PaintToolBar\([\s\S]+NMTBCUSTOMDRAW[\s\S]+TBCDRF_USECDCOLORS/u);
  assert.match(cpp, /IsType\(\*control, L"ToolBar"\) && header->code == NM_CUSTOMDRAW[\s\S]+PaintToolBar/u);
  assert.match(cpp, /L"ToolBar", L"toolbar"[^\n]+RGB\(17, 17, 17\), false, RGB\(255, 255, 255\)/u);
  assert.match(cpp, /状态栏_最后分区/u);
  assert.match(cpp, /NMMOUSE/);
  assert.match(cpp, /SB_SETBKCOLOR/);
  assert.match(cpp, /SBT_OWNERDRAW/);
  assert.match(cpp, /PaintOwnerStatusBar/);
  assert.match(cpp, /RGB\(170, 187, 204\)/);
  assert.match(cpp, /ResolveControlSurroundingColor\(control, child\)/);
  assert.match(cpp, /\(control->flags & CF_ALIGN_CENTER\) \? DT_CENTER/);
  assert.match(cpp, /L"StatusBar", L"status".*1048576/u);
  assert.match(cpp, /PGN_CALCSIZE/);
  assert.match(cpp, /EM_STREAMIN/);
  assert.match(cpp, /StreamRichEditData/);
  assert.match(cpp, /EM_SETBKGNDCOLOR/);
  assert.match(cpp, /control\.backgroundTransparent[\s\S]{0,120}ResolveControlSurroundingColor\(control, child\)/);
  assert.match(cpp, /CHARFORMAT2W richEditFormat/);
  assert.match(cpp, /EM_SETCHARFORMAT, SCF_ALL/);
  assert.match(cpp, /EM_SETCHARFORMAT, SCF_DEFAULT/);
  assert.match(cpp, /L"RichEdit", L"rich"[^\n]+RGB\(18, 171, 52\)/u);
  assert.match(cpp, /TTM_SETDELAYTIME/);
  assert.match(cpp, /L"\{\\\\rtf1/u);
});

test('ToolTip 与 PropertySheet 作为非可视资源生成附加行为和顶层属性页窗口', () => {
  const button = createControl('target-button', undefined, 'Button');
  const pageButton = { ...createControl('page-button', undefined, 'Button'), name: '属性页按钮', content: '页面按钮' };
  const project: LingWindowProject = {
    schemaVersion: 2, id: 'nonvisual', name: '非可视资源', resources: [
      { id: 'tip-1', type: 'ToolTip', name: '按钮提示', targetControlId: 'target-button', text: '点击保存', initialDelay: 180 },
      { id: 'sheet-1', type: 'PropertySheet', name: '设置属性页', title: '应用设置', appliedHandler: '_设置属性页_属性被应用', pages: [{ id: 'general', title: '常规', content: '常规设置内容', sourceWindowId: 'page-template' }, { id: 'advanced', title: '高级', content: '高级设置内容' }] }
    ], windows: [
      { id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '', controls: [button] },
      { id: 'page-template', fileName: 'PropertyPage.xml', className: '属性页模板', title: '属性页模板', width: 420, height: 280, background: '#202028', description: '', controls: [pageButton] }
    ]
  };
  const generated = generateLingCppNativeWin32Project(project, { lingCppSourceCode: '类 主窗口 : 公开 窗体\n    事件 _设置属性页_属性被应用()\n        调试输出("已应用")\n    结束\n结束类' });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /L"点击保存", 180/);
  assert.match(cpp, /PropertySheetSpec/);
  assert.match(cpp, /BuildPropertySheetTemplate/);
  assert.match(cpp, /GeneratedPropertySheetPageProc/);
  assert.match(cpp, /PropertySheetW/);
  assert.match(cpp, /AttachPropertyPage/);
  assert.match(cpp, /CreateWindowObject\(sourceWindowIndex\)/);
  assert.match(cpp, /属性页_显示/u);
  assert.match(cpp, /DispatchDesignerResourceEvent/);
  assert.match(cpp, /设置属性页_属性被应用/u);
  assert.match(cpp, /L"sheet-1"/);
  assert.equal(generated.diagnostics.length > 0 && generated.diagnostics.some(item => item.includes('属性页资源不存在')), false);
});

test('.lcpp 控件属性读写和集合命令通过模块 binding 确定性生成', () => {
  const button = { ...createControl('save-button', undefined, 'Button'), name: '保存按钮' };
  const pageIndexInput = { ...createControl('page-index', undefined, 'TextBox'), name: '编辑框_表头', content: '0' };
  const list = { ...createControl('data-list', undefined, 'ListView'), name: '数据列表', properties: { columns: [{ title: '名称' }, { title: '状态' }], items: [] } };
  const tree = { ...createControl('data-tree', undefined, 'TreeView'), name: '数据树', properties: { nodes: [] } };
  const tab = { ...createControl('pages', undefined, 'TabControl'), name: '页面选项卡', properties: { tabs: [] } };
  const project: LingWindowProject = { schemaVersion: 2, id: 'runtime-api', name: '运行属性 API', resources: [], windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '', events: { Loaded: '_主窗口_创建完毕' }, controls: [button, pageIndexInput, list, tree, tab] }] };
  const enabledModules = ['lingbuilder.win32.basic', 'lingbuilder.win32.common-controls'].map(id => ({ manifest: BUILTIN_MODULES.find(module => module.id === id)!, installPath: 'builtin', isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] }));
  const source = `类 主窗口 : 公开 窗体
    事件 _主窗口_创建完毕()
        控件_设置文本("保存按钮", "立即保存")
        控件_设置文本("保存按钮", 到文本(123))
  assert.match(cpp, /控件_设置文本\(L"保存按钮", LingCppWideArg\(格式化文本\(L"姓名：\{\}，年龄：\{\}，状态：\{\}", L"小林", 18, true\)\)\)/u);
        调试输出(格式化文本("花括号：{{}}，缺少：{} {}", "已替换"))
        编辑框_表头.内容 = "1"
        控件_设置启用("保存按钮", 真)
        页面选项卡.设置选择项(到整数(编辑框_表头.内容))
        列表视图_添加行("数据列表", "服务\\t运行")
        树形框_添加节点("数据树", "", "根节点")
        选项卡_添加页("页面选项卡", "新增页")
        选项卡_设置隐藏表头("页面选项卡", 真)
        选项卡_取隐藏表头("页面选项卡")
    结束
结束类`;
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source, enabledModules }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /控件_设置文本\(L"保存按钮", L"立即保存"\)/u);
  assert.match(cpp, /控件_设置文本\(L"保存按钮", LingCppWideArg\(到文本\(123\)\)\)/u);
  assert.match(cpp, /std::wstring 到文本\(int value\) const/u);
  assert.match(cpp, /std::wstring 到文本\(bool value\) const/u);
  assert.match(cpp, /控件_设置文本\(L"保存按钮", LingCppWideArg\(格式化文本\(L"姓名：\{\}，年龄：\{\}，状态：\{\}", L"小林", 18, true\)\)\)/u);
  assert.match(cpp, /调试输出\(格式化文本\(L"花括号：\{\{\}\}，缺少：\{\} \{\}", L"已替换"\)\)/u);
  assert.match(cpp, /template <typename\.\.\. Args> LingCppTextValue 格式化文本\(const std::wstring& format, const Args&\.\.\. args\) const/u);
  assert.match(cpp, /else output \+= L"\{\}"/u);
  assert.match(cpp, /控件_设置文本\(L"编辑框_表头", L"1"\)/u);
  assert.match(cpp, /控件_设置启用\(L"保存按钮", true\)/u);
  assert.match(cpp, /控件_设置选择项\(L"页面选项卡", 到整数\(LingCppWideArg\(控件_取文本\(L"编辑框_表头"\)\)\)\)/u);
  assert.match(cpp, /int 到整数\(const std::wstring& value\) const/u);
  assert.match(cpp, /列表视图_添加行\(L"数据列表", L"服务/u);
  assert.match(cpp, /树形框_添加节点\(L"数据树", L"", L"根节点"\)/u);
  assert.match(cpp, /选项卡_添加页\(L"页面选项卡", L"新增页"\)/u);
  assert.match(cpp, /选项卡_设置隐藏表头\(L"页面选项卡", true\)/u);
  assert.match(cpp, /选项卡_取隐藏表头\(L"页面选项卡"\)/u);
  assert.match(cpp, /runtime->hideTabHeader = hidden/u);
  assert.match(cpp, /TabCtrl_AdjustRect\(runtime->hwnd, FALSE, &pageRect\)/u);
  assert.match(cpp, /const wchar_t\* name;/);
  assert.match(cpp, /return DefWindowProcW\(hwnd, message, wParam, lParam\);/);
});

test('文本类型转换命令族在 Win32 与 new_emoji 两后端确定性生成真实 C++', () => {
  const basicModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.win32.basic')!,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const textBox = (id: string, name: string, y: number): LingControl => ({
    id,
    type: 'TextBox',
    name,
    content: '',
    width: 100,
    height: 24,
    x: 10,
    y,
    fontSize: 12,
    background: 'transparent',
    foreground: '#ffffff',
    isEnabled: true,
    visibility: 'Visible'
  });
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'type-conversion',
    name: '类型转换',
    resources: [],
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', events: { Loaded: '_主窗口_创建完毕' },
      controls: [textBox('size-input', '编辑框_大小', 10), textBox('ratio-input', '编辑框_比率', 40), textBox('enabled-input', '编辑框_启用', 70)]
    }]
  };
  const source = [
    '类 主窗口',
    '    事件 _主窗口_创建完毕()',
    '        局部 长整数型 大小 = 到长整数(编辑框_大小.内容)',
    '        局部 小数型 折扣 = 到小数(" 0.85 ")',
    '        局部 单精度小数型 比率 = 到单精度小数(编辑框_比率.内容)',
    '        局部 逻辑型 启用 = 到逻辑(编辑框_启用.内容)',
    '        调试输出(大小, 折扣, 比率, 启用)',
    '    结束',
    '结束类'
  ].join('\n');
  // 四条命令必须与 到整数 同级：类型推断、设计器控件属性读写与生成链路全绿。
  assert.deepEqual(getLingCppSemanticDiagnostics(source, project), []);

  const win32 = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source, enabledModules: [basicModule] });
  assert.deepEqual(win32.blockingDiagnostics, []);
  const win32Cpp = win32.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  // 控件属性表达式按控件名确定性翻译，字面量走 L"..."；非文本实参不会被自动补 到文本（与 到整数 一致）。
  assert.match(win32Cpp, /long long 大小 = 到长整数\(LingCppWideArg\(控件_取文本\(L"编辑框_大小"\)\)\);/u);
  assert.match(win32Cpp, /double 折扣 = 到小数\(L" 0\.85 "\);/u);
  assert.match(win32Cpp, /float 比率 = 到单精度小数\(LingCppWideArg\(控件_取文本\(L"编辑框_比率"\)\)\);/u);
  assert.match(win32Cpp, /bool 启用 = 到逻辑\(LingCppWideArg\(控件_取文本\(L"编辑框_启用"\)\)\);/u);
  // 普通 Win32 运行时的类成员实现：返回值与 到整数 的降级语义必须逐条落在代码里。
  assert.match(win32Cpp, /static std::wstring TrimConversionText\(const std::wstring& value\) \{/u);
  assert.match(win32Cpp, /while \(start < end && iswspace\(value\[start\]\)\) \+\+start;/u);
  assert.match(win32Cpp, /long long 到长整数\(const std::wstring& value\) const \{\r?\n        if \(value\.empty\(\)\) return 0;\r?\n        wchar_t\* end = nullptr;\r?\n        const long long converted = std::wcstoll\(value\.c_str\(\), &end, 10\);\r?\n        return end == value\.c_str\(\) \? 0 : converted;/u);
  assert.match(win32Cpp, /double 到小数\(const std::wstring& value\) const \{\r?\n        const std::wstring trimmed = TrimConversionText\(value\);\r?\n        if \(trimmed\.empty\(\)\) return 0;\r?\n        wchar_t\* end = nullptr;\r?\n        const double converted = std::wcstod\(trimmed\.c_str\(\), &end\);\r?\n        return end == trimmed\.c_str\(\) \? 0 : converted;/u);
  assert.match(win32Cpp, /float 到单精度小数\(const std::wstring& value\) const \{\r?\n        const std::wstring trimmed = TrimConversionText\(value\);\r?\n        if \(trimmed\.empty\(\)\) return 0;\r?\n        wchar_t\* end = nullptr;\r?\n        const float converted = std::wcstof\(trimmed\.c_str\(\), &end\);\r?\n        return end == trimmed\.c_str\(\) \? 0 : converted;/u);
  assert.match(win32Cpp, /bool 到逻辑\(const std::wstring& value\) const \{\r?\n        const std::wstring trimmed = TrimConversionText\(value\);\r?\n        if \(trimmed\.empty\(\)\) return false;\r?\n        if \(trimmed == L"假"\) return false;\r?\n        if \(trimmed == L"真"\) return true;\r?\n        wchar_t\* end = nullptr;\r?\n        const double converted = std::wcstod\(trimmed\.c_str\(\), &end\);\r?\n        return end == trimmed\.c_str\(\) \? true : converted != 0;/u);

  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2, id: 'lingbuilder.new_emoji.ui', name: 'new_emoji 原生界面库', version: '1.0.0',
      category: '界面', description: '测试模块',
      targets: [{ id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc' }]
    },
    installPath: 'C:/modules/lingbuilder.new_emoji.ui',
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  // new_emoji 是独立窗口后端，用另一套自由函数运行时；缺这一处另一条生成路径就是假成功。
  const newEmoji = generateLingCppNativeWin32Project(
    { ...project, windows: [{ ...project.windows[0]!, designerBackend: 'new-emoji' }] },
    { lingCppSourceCode: source, enabledModules: [basicModule, newEmojiModule] }
  );
  assert.deepEqual(newEmoji.blockingDiagnostics, []);
  const newEmojiCpp = newEmoji.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(newEmojiCpp, /static long long 到长整数\(const std::wstring& text\) \{/u);
  assert.match(newEmojiCpp, /static double 到小数\(const std::wstring& text\) \{/u);
  assert.match(newEmojiCpp, /static float 到单精度小数\(const std::wstring& text\) \{/u);
  assert.match(newEmojiCpp, /static bool 到逻辑\(const std::wstring& text\) \{/u);
  assert.match(newEmojiCpp, /static std::wstring LB_NE_TrimConversionText\(const std::wstring& text\) \{/u);
  assert.match(newEmojiCpp, /long long 大小 = 到长整数\(LingCppWideArg\(控件_取文本\(L"编辑框_大小"\)\)\);/u);
  assert.match(newEmojiCpp, /bool 启用 = 到逻辑\(LingCppWideArg\(控件_取文本\(L"编辑框_启用"\)\)\);/u);

  // 后端契约：四条命令必须同时进 new_emoji 白名单，否则生成前就被中文阻断诊断拦下。
  for (const commandName of ['到长整数', '到小数', '到单精度小数', '到逻辑']) {
    assert.ok(NEW_EMOJI_WIN32_BASIC_COMMANDS.has(commandName), `new_emoji 契约缺少 ${commandName}`);
  }
});

test('SunnyNet 网络中间件命令族在 new_emoji 后端放行并携带消息窗口运行时', () => {
  const sunnyNetModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.sunnynet')!,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2,
      id: 'lingbuilder.new_emoji.ui',
      name: 'new_emoji 原生界面库',
      version: '2.0.0',
      category: '界面',
      description: '测试模块',
      targets: [{ id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc' }]
    },
    installPath: 'C:/modules/lingbuilder.new_emoji.ui',
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const source = '类 MainWindow\n    事件 创建完毕()\n        局部 网络中间件 中间件\n        中间件 = 网络中间件_创建()\n        调试输出(网络中间件_取版本())\n    结束\n结束类';
  assert.deepEqual(
    getUiBackendCommandDiagnostics(NEW_EMOJI_UI_BACKEND_ID, parseLingCpp(source).program, [sunnyNetModule, newEmojiModule]),
    []
  );

  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-sunnynet-project',
    name: 'new_emoji 网络中间件契约',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '契约测试',
      width: 640, height: 420, background: '#111827', description: '', designerBackend: 'new-emoji', controls: []
    }]
  };
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: source,
    enabledModules: [sunnyNetModule, newEmojiModule]
  });
  assert.deepEqual(generated.blockingDiagnostics, []);
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /WM_LINGBUILDER_NE_SUNNYNET_EVENT/u);
  assert.match(cpp, /网络中间件_创建\(/u);

  // 网页访问（WinHTTP）族未接入 new_emoji 后端：必须生成前阻断，并直接给出 HTTP 客户端替代指引。
  const webHttpModule: InstalledModule = {
    manifest: BUILTIN_MODULES.find(module => module.id === 'lingbuilder.web.http')!,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const webHttpDiagnostics = getUiBackendCommandDiagnostics(
    NEW_EMOJI_UI_BACKEND_ID,
    parseLingCpp('类 MainWindow\n    事件 创建完毕()\n        网页_异步访问("https://example.com", 0, &访问完成)\n    结束\n结束类').program,
    [webHttpModule, newEmojiModule]
  );
  assert.equal(webHttpDiagnostics.length, 1);
  assert.match(webHttpDiagnostics[0], /new_emoji 后端暂未接入“网页_异步访问”/u);
  assert.match(webHttpDiagnostics[0], /HTTP客户端_GET异步/u);
});

test('ListView 完整数据接口、批量更新和 OWNERDATA 虚拟模式确定性生成', () => {
  const normalList = {
    ...createControl('normal-list', undefined, 'ListView'),
    name: '普通列表',
    properties: { columns: [{ title: '序号' }, { title: '名称' }, { title: '长度' }, { title: '项数' }], items: [], virtualMode: false }
  };
  const virtualList = {
    ...createControl('virtual-list', undefined, 'ListView'),
    name: '虚拟列表',
    properties: { columns: [{ title: '序号' }, { title: '名称' }, { title: '长度' }, { title: '项数' }], items: [], virtualMode: true }
  };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'listview-api-demo',
    name: 'ListView 完整接口',
    resources: [],
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: 'ListView 完整接口', width: 900, height: 620, background: '#202028', description: '', controls: [normalList, virtualList] }]
  };
  const enabledModules = ['lingbuilder.win32.basic', 'lingbuilder.win32.common-controls'].map(id => ({ manifest: BUILTIN_MODULES.find(module => module.id === id)!, installPath: 'builtin', isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] }));
  const commonControlsManifest = BUILTIN_MODULES.find(module => module.id === 'lingbuilder.win32.common-controls')!;
  const listViewCommands = [
    '列表视图_创建行', '列表视图_创建行集合', '列表视图_添加行', '列表视图_插入行', '列表视图_删除行', '列表视图_设置单元格', '列表视图_取单元格',
    '列表视图_取行数', '列表视图_批量添加行', '列表视图_开始批量更新', '列表视图_结束批量更新', '列表视图_排序',
    '列表视图_取最后单击列', '列表视图_取虚拟模式', '列表视图_设置虚拟行数', '列表视图_设置虚拟行'
  ];
  for (const commandName of listViewCommands) {
    assert.ok(commonControlsManifest.contributes?.commands?.some(command => command.name === commandName), `${commandName} 必须提供补全贡献`);
    assert.ok(commonControlsManifest.bindings?.commands?.some(command => command.command === commandName), `${commandName} 必须提供确定性 C++ binding`);
  }
  for (const advanced of LIST_VIEW_ADVANCED_API) {
    assert.ok(commonControlsManifest.contributes?.commands?.some(command => command.name === advanced.name), `${advanced.name} 必须提供补全贡献`);
    assert.ok(commonControlsManifest.bindings?.commands?.some(command => command.command === advanced.name), `${advanced.name} 必须提供确定性 C++ binding`);
  }
  const listViewRowType = commonControlsManifest.contributes?.types?.find(type => type.name === '列表视图行');
  const listViewRowsType = commonControlsManifest.contributes?.types?.find(type => type.name === '列表视图行集合');
  assert.deepEqual([listViewRowType?.kind, listViewRowType?.elementType], ['array', '文本型']);
  assert.deepEqual([listViewRowsType?.kind, listViewRowsType?.elementType], ['array', '列表视图行']);
  assert.match(
    commonControlsManifest.contributes?.commands?.find(command => command.name === '列表视图_添加行')?.insertText || '',
    /列表视图_创建行/u
  );
  const virtualMode = WIN32_CONTROL_DEFINITIONS.find(definition => definition.type === 'ListView')?.properties.find(property => property.key === 'virtualMode');
  assert.equal(virtualMode?.defaultValue, false);
  const source = `类 MainWindow : 公开 窗体
    事件 _MainWindow_创建完毕()
        局部 整数型 i = 1
        局部 文本型 文本序号 = ""
        局部 列表视图行 类型化行 = 列表视图_创建行("3", "丙", 3, 真)
        局部 列表视图行集合 类型化行集合 = 列表视图_创建行集合(列表视图_创建行("4", "丁", 4, 假), 列表视图_创建行("5", "戊", 5, 真))
        文本序号 = 到文本(i)
        控件_清空项目("普通列表")
        列表视图_添加行("普通列表", 文本序号+"\\t代码段\\t128\\t5")
        列表视图_添加行("普通列表", 类型化行)
        列表视图_插入行("普通列表", 0, "0\\t表头\\t0\\t0")
        列表视图_插入行("普通列表", 1, 列表视图_创建行("插入", "结构化", 0, 真))
        列表视图_设置单元格("普通列表", 0, 1, "已修改")
        列表视图_取单元格("普通列表", 0, 1)
        列表视图_取行数("普通列表")
        列表视图_删除行("普通列表", 0)
        列表视图_开始批量更新("普通列表")
        列表视图_批量添加行("普通列表", "1\\t甲\\t1\\t1\\n2\\t乙\\t2\\t2")
        列表视图_批量添加行("普通列表", 类型化行集合)
        列表视图_结束批量更新("普通列表")
        列表视图_排序("普通列表", 1, 真)
        列表视图_取最后单击列("普通列表")
        列表视图_取虚拟模式("虚拟列表")
        列表视图_设置虚拟行数("虚拟列表", 15000)
        列表视图_设置虚拟行("虚拟列表", 0, "1\\t代码段\\t128\\t5")
        列表视图_设置虚拟行("虚拟列表", 1, 列表视图_创建行("2", "数组行", 64, 真))
    结束
结束类`;
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source, enabledModules }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /LVS_OWNERDATA/u);
  assert.match(cpp, /LVN_GETDISPINFOW/u);
  assert.match(cpp, /ListView_SetItemCountEx/u);
  assert.match(cpp, /WM_SETREDRAW/u);
  assert.match(cpp, /列表视图_设置单元格\(L"普通列表", 0, 1, L"已修改"\)/u);
  assert.match(cpp, /列表视图_设置虚拟行数\(L"虚拟列表", 15000\)/u);
  assert.match(cpp, /列表视图_设置虚拟行\(L"虚拟列表", 0, L"1\\t代码段\\t128\\t5"\)/u);
  assert.match(cpp, /std::vector<std::wstring> 类型化行 = 列表视图_创建行\(L"3", L"丙", 3, true\);/u);
  assert.match(cpp, /std::vector<std::vector<std::wstring>> 类型化行集合 = 列表视图_创建行集合/u);
  assert.match(cpp, /列表视图_添加行\(L"普通列表", 类型化行\)/u);
  assert.match(cpp, /列表视图_插入行\(L"普通列表", 1, 列表视图_创建行\(L"插入", L"结构化", 0, true\)\)/u);
  assert.match(cpp, /列表视图_批量添加行\(L"普通列表", 类型化行集合\)/u);
  assert.match(cpp, /列表视图_设置虚拟行\(L"虚拟列表", 1, 列表视图_创建行\(L"2", L"数组行", 64, true\)\)/u);
  assert.match(cpp, /列表视图_添加行\(const wchar_t\* controlName, const std::vector<std::wstring>& cells\)/u);
  assert.match(cpp, /列表视图_批量添加行\(const wchar_t\* controlName, const std::vector<std::vector<std::wstring>>& rows\)/u);
  assert.match(cpp, /using LingCppTextValue = std::wstring;/u);
  assert.match(cpp, /列表视图_添加行\(const wchar_t\* controlName, const std::wstring& tabSeparatedCells\)/u);
  assert.match(cpp, /列表视图_添加行\(L"普通列表", 文本序号\+L"\\t代码段\\t128\\t5"\)/u);
  for (const advanced of LIST_VIEW_ADVANCED_API) assert.ok(cpp.includes(`${advanced.name}(`), `运行时缺少 ${advanced.name}`);
});

test('工作区 ListView 全方法示例可直接生成并用于源码包分享', async () => {
  const project = JSON.parse(await fs.readFile(path.resolve('..', '.lingbuilder', 'projects', 'listview-api-demo', 'window-designer.json'), 'utf8')) as LingWindowProject;
  const source = await fs.readFile(path.resolve('..', 'src', 'listview-api-demo', 'MainWindow.lcpp'), 'utf8');
  const enabledModules = ['lingbuilder.win32.basic', 'lingbuilder.win32.common-controls'].map(id => ({ manifest: BUILTIN_MODULES.find(module => module.id === id)!, installPath: 'builtin', isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] }));
  const generated = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source, enabledModules });
  assert.deepEqual(generated.blockingDiagnostics, []);
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /std::vector<std::wstring> 行数据\{\};/u);
  assert.match(cpp, /std::vector<std::vector<std::wstring>> 导入行 = 列表视图_创建行集合/u);
  assert.match(cpp, /行数据\s*=\s*列表视图_创建行\(文本序号, L"代码段", 128, 5\)/u);
  assert.match(cpp, /列表视图_添加行\(L"普通列表", 行数据\)/u);
  assert.match(cpp, /列表视图_批量添加行\(L"普通列表", 导入行\)/u);
  assert.match(cpp, /列表视图_设置虚拟行数\(L"虚拟列表", 15000\)/u);
  assert.match(cpp, /列表视图_设置虚拟行\(L"虚拟列表", i-1, 列表视图_创建行\(文本序号, L"代码段", 128, 5\)\)/u);
  assert.match(cpp, /LVS_OWNERDATA/u);
  assert.ok(project.windows[0].controls.some(control => control.name === '读取单元格按钮'));
  assert.match(source, /_读取单元格按钮_被单击\(\)/u);
  assert.match(source, /列表视图_取单元格\(普通列表, 选中行, 1\)/u);
  // 拼接链按现行生成器口径防御性包 LingCppWideArg（宽字符拼接归一），语义与旧直拼等价。
  assert.match(cpp, /信息框\(LingCppWideArg\(\(std::wstring\(LingCppWideArg\(L"第 "\)\) \+ LingCppWideArg\(到文本\(选中行\+1\)\)\)\+L" 行、第 2 列的值："\+单元格内容\), 64, L"读取单元格"\)/u);
  assert.ok(project.windows[0].controls.some(control => control.name === '读取选中行按钮'));
  assert.equal(project.windows[0].controls.find(control => control.name === '普通列表')?.properties?.multiple, true);
  assert.match(source, /选中行 = 控件_取选择项\(普通列表\)/u);
  assert.match(source, /选中行数 = 列表视图_取选中行数\(普通列表\)/u);
  assert.match(source, /首个选中行 = 列表视图_取下一个选中行\(普通列表, -1\)/u);
  assert.match(cpp, /选中行文本\s*=\s*到文本\(选中行\)/u);
  assert.match(cpp, /选中行数文本\s*=\s*到文本\(选中行数\)/u);
  assert.match(cpp, /首个选中行文本\s*=\s*到文本\(首个选中行\)/u);
  assert.match(cpp, /信息框\(LingCppWideArg\(L"控件_取选择项："\+选中行文本/u);
  assert.match(cpp, /int 信息框\(const std::wstring& text, UINT flags, const std::wstring& title\)/u);
  assert.match(cpp, /int 信息框\(const std::wstring& text, UINT flags, const wchar_t\* title\)/u);
  for (const advanced of LIST_VIEW_ADVANCED_API) assert.ok(source.includes(`${advanced.name}(`), `示例源码缺少 ${advanced.name}`);
});

test('.lcpp 图片框设置图片方法确定性生成 Win32 运行时调用', () => {
  const image = { ...createControl('preview-image', undefined, 'Image'), name: '图片框1', properties: { imageSource: '', stretch: 'uniform' } };
  const project: LingWindowProject = {
    schemaVersion: 2, id: 'runtime-image-api', name: '图片运行时 API', resources: [],
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '', events: { Loaded: '_主窗口_创建完毕' }, controls: [image] }]
  };
  const enabledModules = ['lingbuilder.win32.basic'].map(id => ({ manifest: BUILTIN_MODULES.find(module => module.id === id)!, installPath: 'builtin', isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] }));
  const source = `类 主窗口 : 公开 窗体
    事件 _主窗口_创建完毕()
        图片框1.设置图片("assets/示例.png")
    结束
结束类`;
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source, enabledModules }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /控件_设置图片\(L"图片框1", L"assets\/示例\.png"\)/u);
  assert.match(cpp, /bool 控件_设置图片\(const wchar_t\* controlName, const std::wstring& imagePath\)/u);
  assert.match(cpp, /LoadWicBitmap\(imagePath\.c_str\(\)/u);
  assert.match(cpp, /STM_SETIMAGE, IMAGE_BITMAP/u);
  assert.match(cpp, /style \|= SS_BITMAP \| SS_CENTERIMAGE \| SS_NOTIFY;/u);
  assert.match(cpp, /if \(!control\.data \|\| !control\.data\[0\]\) style \|= WS_BORDER;/u);
  assert.doesNotMatch(cpp, /style \|= control\.data && control\.data\[0\] \? \(SS_BITMAP/u);
});

test('窗口创建完毕事件支持自定义处理器绑定并进入生成结果', () => {
  const project: LingWindowProject = {
    schemaVersion: 2, id: 'window-event', name: '窗口事件', windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#ffffff', description: '', controls: [], events: { Loaded: '_主窗口_初始化界面' }
    }]
  };
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n    事件 _主窗口_初始化界面()\n        调试输出("初始化")\n    结束\n结束类'
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /主窗口_初始化界面\(\);/u);
});

test('窗口第一批和第二批事件生成统一 Win32 分发与上下文运行时', () => {
  const events = Object.fromEntries(WINDOW_EVENT_DEFINITIONS.map(definition => [
    definition.name,
    getWindowEventHandlerName('主窗口', definition.name)
  ]));
  const sourceEvents = WINDOW_EVENT_DEFINITIONS.map(definition => [
    `    事件 ${events[definition.name]}()`,
    `        调试输出("${definition.label}")`,
    '    结束'
  ].join('\n')).join('\n');
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'window-events-complete',
    name: '完整窗口事件',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '', controls: [], events
    }]
  };
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: `类 主窗口 : 公开 窗体\n${sourceEvents}\n结束类`
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /const wchar_t\* events;/u);
  assert.match(cpp, /Closing=_主窗口_关闭前/u);
  assert.match(cpp, /DispatchWindowEvent\(L"Closing"\)/u);
  assert.match(cpp, /DispatchWindowEvent\(L"SizeChanged"\)/u);
  assert.match(cpp, /DispatchWindowEvent\(L"SizeChanged"\);[\s\S]{0,180}RedrawWindow\(hwnd_, nullptr, nullptr,[\s\S]{0,120}RDW_INVALIDATE \| RDW_ERASE \| RDW_ALLCHILDREN \| RDW_UPDATENOW/u);
  assert.match(cpp, /DispatchWindowEvent\(nextState == 1 \? L"Minimized" : nextState == 2 \? L"Maximized" : L"Restored"\)/u);
  assert.match(cpp, /PreTranslateKeyboardMessage/u);
  assert.match(cpp, /messageOwner->PreTranslateKeyboardMessage\(message\)/u);
  assert.match(cpp, /case WM_DPICHANGED/u);
  assert.match(cpp, /case WM_DROPFILES/u);
  assert.match(cpp, /DragAcceptFiles\(hwnd_, TRUE\)/u);
  assert.match(cpp, /bool 窗口_取消关闭\(\)/u);
  assert.match(cpp, /const wchar_t\* 窗口_取拖入文件\(int index\) const/u);
  assert.match(cpp, /void 主窗口_文件被拖入\(\)/u);
});

test('new_emoji FBro browser shell template generates one real HWND host per tab with shared status dispatch', async t => {
  const moduleRoot = path.resolve('..', '.lingbuilder', 'modules', 'lingbuilder.new_emoji.ui');
  let newEmojiManifest: InstalledModule['manifest'];
  try {
    newEmojiManifest = JSON.parse(await fs.readFile(path.join(moduleRoot, 'lingbuilder.module.json'), 'utf8')) as InstalledModule['manifest'];
  } catch {
    t.skip('当前环境未安装 new_emoji 模块，跳过浏览器外壳生成回归测试。');
    return;
  }
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-browser-shell-'));
  const preview = await createSolutionService(root).previewCreateProject({
    name: '浏览器外壳', projectId: 'browser-shell', templateId: 'new-emoji-fbro-browser-shell'
  });
  const source = preview.files.find(file => file.relativePath.endsWith('.lcpp'))?.content || '';
  const builtinIds = new Set([
    'lingbuilder.win32.basic',
    'lingbuilder.fbro.browser',
    'lingbuilder.fbro.sdk',
    'lingbuilder.new_emoji.fbro-shell'
  ]);
  const enabledModules: InstalledModule[] = BUILTIN_MODULES
    .filter(module => builtinIds.has(module.id))
    .map(manifest => ({ manifest, installPath: `builtin://${manifest.id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] }));
  enabledModules.push({ manifest: newEmojiManifest, installPath: moduleRoot, isInstalled: true, isEnabledForProject: true, diagnostics: [] });

  const generated = generateLingCppNativeWin32Project(preview.designerProject, {
    activeWindowId: 'main-window',
    enabledModules,
    lingCppSourceFilePath: 'src/browser-shell/MainWindow.lcpp',
    lingCppSourceCode: source
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.deepEqual(generated.blockingDiagnostics, []);
  assert.doesNotMatch(generated.diagnostics.join('\n'), /需要启用模块 lingbuilder\.win32\.common-controls/u);
  assert.match(cpp, /NE_创建自定义框架窗口\([^;]+, 63\)/u);
  assert.match(cpp, /EU_SetChromeThemePreset\(g_newEmojiWindow, 1\)/u);
  assert.match(cpp, /EU_SetThemeToken\(g_newEmojiWindow, reinterpret_cast<const unsigned char\*>\(token\)/u);
  assert.match(cpp, /EU_SetTabsChromeMetrics\(g_newEmojiWindow, ne_element_[0-9]+, 96, 220, 46, 32, 0\)/u);
  assert.match(cpp, /EU_SetContainerLayout\(g_newEmojiWindow, ne_element_[0-9]+, 0, 0, 0\)/u);
  assert.match(cpp, /EU_SetElementPopup\(g_newEmojiWindow, ne_element_[0-9]+, ne_element_[0-9]+, 1\)/u);
  assert.match(cpp, /static void LB_NE_UpdateBrowserShellHitRegions\(\)/u);
  assert.match(cpp, /struct LB_NE_FbroShellState/u);
  assert.match(cpp, /EU_SetTabsCloseCallback\([^;]+LB_NE_BrowserShellTabsClosed\)/u);
  assert.match(cpp, /EU_SetTabsAddCallback\([^;]+LB_NE_BrowserShellTabsAdded\)/u);
  assert.match(cpp, /EU_SetTabsReorderCallback\([^;]+LB_NE_BrowserShellTabsReordered\)/u);
  assert.match(cpp, /LB_FBro_CreateEx\(browser\.host/u);
  assert.match(cpp, /static bool LB_NE_GetElementWindowBounds\(int elementId, int\* x, int\* y, int\* width, int\* height\)/u);
  assert.match(cpp, /LB_NE_GetElementWindowBounds\(g_newEmojiFbroShell\.viewportElementId/u);
  assert.match(cpp, /LB_NE_RegisterElement\(ne_tab_page_[0-9]+_[0-9]+, L"TabsPage", L"TabsPage"/u);
  assert.match(cpp, /LB_NE_CreateBrowserShellCompanionHost/u);
  assert.match(cpp, /CreateWindowExW\(\s*WS_EX_TOOLWINDOW,[\s\S]*?WS_POPUP \| WS_CLIPCHILDREN \| WS_CLIPSIBLINGS/u);
  assert.match(cpp, /ClientToScreen\(g_newEmojiWindow, &origin\)/u);
  assert.match(cpp, /syncBrowserShellBoundsAfterMessage = message == WM_MOVE \|\| message == WM_SIZE\s*\|\| message == WM_DPICHANGED/u);
  assert.match(cpp, /LB_NE_HasOpenBrowserShellOverlay/u);
  assert.match(cpp, /EU_GetPopupOpen\(g_newEmojiWindow, element->id\) > 0/u);
  assert.match(cpp, /LB_NE_BROWSER_SHELL_DEFAULT_URL\[\] = L"https:\/\/www\.baidu\.com"/u);
  assert.match(cpp, /浏览器外壳_新建标签页\(stableId, LB_NE_BROWSER_SHELL_DEFAULT_URL, L"新标签页"\)/u);
  assert.match(cpp, /PostMessageW\(g_newEmojiWindow, WM_LINGBUILDER_NE_BROWSER_SHELL_LAYOUT, 0, 0\)/u);
  assert.match(cpp, /case WM_LINGBUILDER_NE_BROWSER_SHELL_LAYOUT:[\s\S]*?LB_NE_UpdateBrowserShellHitRegions\(\);[\s\S]*?return 0;/u);
  assert.match(cpp, /case WM_NCHITTEST:[\s\S]*?originalHit != HTCLIENT[\s\S]*?LB_NE_IsBrowserShellDragPoint\(clientPoint\) \? HTCAPTION : originalHit/u);
  assert.match(cpp, /EU_GetElementBounds\(g_newEmojiWindow, lbHitControl[0-9]+->id[\s\S]*?return false;/u);
  assert.match(cpp, /IsWindowVisible\(g_newEmojiWindow\) && !IsIconic\(g_newEmojiWindow\)/u);
  assert.match(cpp, /browser\.shellManaged && LB_NE_IsBrowserShellStateEvent\(packet->eventCode\)/u);
  assert.doesNotMatch(cpp, /HWND host = CreateWindowExW\(0, L"STATIC", L"", WS_CHILD[\s\S]{0,250}browser\.shellManaged = true/u);
  assert.match(cpp, /static HWND LB_NE_CreateBrowserShellCompanionHost[\s\S]*?POINT origin\{scale\(x\), scale\(y\)\}/u);
  assert.match(cpp, /static void LB_NE_BrowserShellStatus_1\(int lb_tab_index, const std::wstring& lb_address, const std::wstring& lb_title, bool lb_loading\)/u);
  assert.match(cpp, /int 标签索引 = lb_tab_index;\s+std::wstring 地址 = lb_address;\s+std::wstring 标题 = lb_title;\s+bool 加载中 = lb_loading;/u);
  assert.match(cpp, /static void 重排浏览器布局\(\);/u);
  assert.match(cpp, /static void 重排浏览器布局\(\) \{[\s\S]*窗口_取事件宽度\(\)/u);
  // ⑧B 起模板撤掉「chromeMaxWidth 按 DPI 反推」猜测公式，改 DLL 读回值定位标签条与新建按钮。
  // 断言按生成器实际输出形态：控件参数 L"..."、byRef 出参 &(…)、行内空格剥离。
  assert.match(cpp, /内容宽 = NE标签页_取标签条内容宽\(L?"浏览器标签页"\);[\s\S]*?读回 = NE标签页_取项矩形2\(L?"浏览器标签页", 标签数量 ?- ?1, &\(末签横\), &\(末签纵\), &\(末签宽\), &\(末签高\)\);[\s\S]*?标签控件宽度 = 内容宽 ?\+ ?12;[\s\S]*?标签栏右边 = 16 ?\+ ?末签横 ?\+ ?末签宽;[\s\S]*?控件_设置位置大小\(L?"浏览器标签页", 16, 4, 标签控件宽度, 34\)/u);
  assert.doesNotMatch(cpp, /标签宽度 ?= ?\d+ ?\* ?96/u);
  assert.doesNotMatch(cpp, /LB_NE_FbroDynamicHandler_/u);
  assert.equal((cpp.match(/static bool 窗口_取是否激活\(\)/gu) || []).length, 1);
  assert.match(cpp, /int 键码 = g_neWindowEventKeyCode;\s+bool Ctrl键按下 = g_neWindowEventCtrl;/u);
  assert.match(cpp, /EU_SetBrowserViewportPlaceholder/u);
  assert.match(cpp, /static bool 浏览器外壳_新建独立实例/u);
  assert.match(cpp, /browser\.processMode = LING_FBRO_PROCESS_EMBEDDED/u);
  assert.match(cpp, /#include <LingBuilderFbroProcessRuntime\.hpp>/u);
  assert.match(cpp, /const int fbroHostExitCode = LB_FBroProcess_RunHostIfRequested\(instance\);/u);
  assert.match(cpp, /LingFbroProcessController::Instance\(\)\.Start\(config, false\)/u);
  assert.match(cpp, /LingFbroProcessController::Instance\(\)\.Notify\(browser->processInstanceId, method, payload\)/u);
  assert.doesNotMatch(cpp, /LB_NE_FbroProcessRequest\(&browser, visible \? L"show" : L"hide"/u);
  assert.match(cpp, /static bool 浏览器外壳_绑定实例列表/u);
  assert.match(cpp, /EU_SetRichListItems\(g_newEmojiWindow, g_newEmojiFbroShell\.richListElementId/u);
  assert.match(cpp, /static bool 浏览器外壳_选择列表键/u);
  assert.match(cpp, /static bool 浏览器外壳_按配置重建当前/u);
  assert.match(cpp, /LB_NE_FbroProcessText\(browser, L"getCookies"/u);
});

test('new_emoji 系统窗口预设的圆角配置照常下发 NE_设置窗口圆角（历史缺陷：只对自定义框架生效）', async t => {
  const moduleRoot = path.resolve('..', '.lingbuilder', 'modules', 'lingbuilder.new_emoji.ui');
  let newEmojiManifest: InstalledModule['manifest'];
  try {
    newEmojiManifest = JSON.parse(await fs.readFile(path.join(moduleRoot, 'lingbuilder.module.json'), 'utf8')) as InstalledModule['manifest'];
  } catch {
    t.skip('当前环境未安装 new_emoji 模块，跳过系统窗口圆角生成回归测试。');
    return;
  }
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'rounded-system-window',
    name: '系统窗口圆角',
    windows: [{
      id: 'main-window', fileName: 'MainWindow.xml', className: '程序',
      title: '系统窗口圆角', width: 600, height: 860, background: '#0B1220',
      description: '', designerBackend: 'new-emoji', controls: [],
      cornerStyle: 'rounded', borderStyle: 'normal-resizable',
      windowFrame: { preset: 'system', flags: 0, resizeBorder: { left: 6, top: 6, right: 6, bottom: 6 }, cornerRadius: 10 }
    }]
  };
  const source = '类 程序\n公开\n  整数型 启动()\n    返回 (0)\n  结束\n结束类';
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: source,
    enabledModules: [{ manifest: newEmojiManifest, installPath: moduleRoot, isInstalled: true, isEnabledForProject: true, diagnostics: [] }]
  });
  assert.deepEqual(generated.blockingDiagnostics, []);
  const cpp = generated.files.find(file => file.relativePath === 'main.cpp')?.content || '';
  assert.match(cpp, /NE_创建深色窗口\(L"系统窗口圆角"/u);
  assert.match(cpp, /NE_设置窗口圆角\(g_newEmojiWindow, 1, 10\);/u);
  // 系统预设不由项目代码下发缩放边框（引擎自绘标题栏与缩放边）。
  assert.doesNotMatch(cpp, /NE_设置窗口缩放边框/u);
});

test('原生生成优先按当前源码文件选择窗口并忽略过期设计器活动窗口', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'multi-window-source-selection',
    name: '多窗口源码选择',
    windows: [
      {
        id: 'main',
        fileName: 'MainWindow.xml',
        className: '主窗口',
        title: '主窗口',
        width: 640,
        height: 480,
        background: '#202028',
        description: '',
        controls: []
      },
      {
        id: 'settings',
        fileName: 'SettingsWindow.xml',
        className: '设置窗口',
        title: '设置窗口',
        width: 520,
        height: 360,
        background: '#202028',
        description: '',
        controls: []
      }
    ]
  };

  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main',
    lingCppSourceFilePath: 'src/设置窗口.lcpp',
    lingCppSourceCode: '类 设置窗口 : 公开 窗体\n结束类'
  });

  assert.equal(generated.selectedWindow.id, 'settings');
  assert.ok(generated.diagnostics.some(item => /忽略过期的设计器窗口“主窗口”/u.test(item)));
});

test('未启用 FBro 模块时生成浏览器管理器安全回退，避免发行 SDK 条件不一致导致未声明调用', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'no-fbro-module',
    name: '无浏览器模块项目',
    windows: [{
      id: 'main',
      fileName: 'MainWindow.xml',
      className: '主窗口',
      title: '主窗口',
      width: 640,
      height: 480,
      background: '#202028',
      description: '',
      controls: []
    }]
  };

  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类',
    enabledModules: []
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /void 浏览器管理器_调整页面\(\) \{\}/u);
  assert.match(cpp, /bool 浏览器管理器_是否全部关闭\(\) const \{ return true; \}/u);
  assert.match(cpp, /template<typename TPacket>\s+bool 浏览器管理器_处理进程事件\(TPacket&\) \{ return false; \}/u);
  assert.doesNotMatch(cpp, /struct BrowserManagerState/u);
});

test('原生生成明确报告当前源码与设计器窗口类不一致', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'source-class-mismatch',
    name: '源码类校验',
    windows: [{
      id: 'main',
      fileName: 'MainWindow.xml',
      className: '主窗口',
      title: '主窗口',
      width: 640,
      height: 480,
      background: '#202028',
      description: '',
      controls: []
    }]
  };

  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main',
    lingCppSourceFilePath: 'src/其他窗口.lcpp',
    lingCppSourceCode: '类 其他窗口 : 公开 窗体\n结束类'
  });

  assert.ok(generated.diagnostics.some(item =>
    /当前源码未定义设计器窗口类“主窗口”/u.test(item)
  ));
});

test('热键属性捕获与 Win32 默认热键格式保持一致', () => {
  const hotKeyDefinition = WIN32_CONTROL_DEFINITIONS
    .find(definition => definition.type === 'HotKey')
    ?.properties.find(property => property.key === 'hotKey');
  assert.equal(hotKeyDefinition?.type, 'hotkey');

  assert.deepEqual(captureDesignerHotKey({
    key: 'K', code: 'KeyK', ctrlKey: true, altKey: true, shiftKey: true, metaKey: false
  }), { kind: 'capture', value: 'Ctrl+Alt+Shift+K' });
  assert.deepEqual(captureDesignerHotKey({
    key: 'F12', code: 'F12', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false
  }), { kind: 'capture', value: 'F12' });
  assert.deepEqual(captureDesignerHotKey({
    key: '!', code: 'Digit1', ctrlKey: true, altKey: false, shiftKey: true, metaKey: false
  }), { kind: 'capture', value: 'Ctrl+Shift+1' });
  assert.deepEqual(captureDesignerHotKey({
    key: 'Delete', code: 'Delete', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false
  }), { kind: 'clear' });
  assert.equal(captureDesignerHotKey({
    key: 'Enter', code: 'Enter', ctrlKey: true, altKey: false, shiftKey: false, metaKey: false
  }).kind, 'unsupported');
});

test('热键输入框的文字色和透明背景进入 Win32 父容器绘制链路', () => {
  const group = { ...createControl('group', undefined, 'GroupBox'), background: '#445566' };
  const hotKey = {
    ...createControl('hotkey', 'group', 'HotKey'),
    foreground: '#12AB34',
    background: 'transparent',
    properties: { hotKey: 'Ctrl+K' }
  };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'transparent-hotkey',
    name: '透明热键',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口',
      width: 640, height: 480, background: '#202028', description: '', controls: [group, hotKey]
    }]
  };

  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: '类 主窗口 : 公开 窗体\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"HotKey"[^\n]+true, RGB\(18, 171, 52\)/u);
  assert.match(cpp, /\(message == WM_CTLCOLOREDIT \|\| message == WM_CTLCOLORSTATIC\) && IsType\(\*control, L"HotKey"\)/u);
  assert.match(cpp, /SetTextColor\(hdc, control->foreground\)/u);
  assert.match(cpp, /SetBkColor\(hdc, ResolveControlSurroundingColor\(\*control, child\)\)/u);
  assert.match(cpp, /ResolveControlSurroundingBrush\(\*control, child\)/u);
  assert.match(cpp, /std::wstring FormatHotKeyDisplay\(HWND hwnd\) const/u);
  assert.match(cpp, /SendMessageW\(hwnd, HKM_GETHOTKEY, 0, 0\)/u);
  assert.match(cpp, /void PaintHotKeyControl\(HWND hwnd, HDC providedHdc/u);
  assert.match(cpp, /control\.backgroundTransparent\s*\? ResolveControlSurroundingColor\(control, hwnd\)/u);
  assert.match(cpp, /SetTextColor\(hdc, foreground\)/u);
  assert.match(cpp, /std::max\(0, static_cast<int>\(rect\.bottom - rect\.top - metrics\.tmHeight\) \/ 2\)/u);
  assert.match(cpp, /IsType\(\*control, L"HotKey"\)[\s\S]+message == WM_PAINT[\s\S]+PaintHotKeyControl/u);
});

test('颜色选择器支持可视入口和隐藏后由其他事件按名称打开', () => {
  const definition = WIN32_CONTROL_DEFINITIONS.find(item => item.type === 'ColorPicker');
  assert.ok(definition);
  assert.equal(definition.moduleId, 'lingbuilder.win32.common-controls');
  assert.equal(definition.isVisual, true);
  assert.equal(definition.properties.find(property => property.key === 'currentColor')?.type, 'color');
  assert.deepEqual(definition.events.map(event => event.name), ['ColorChanged', 'Opened', 'Confirmed', 'Cancelled', 'Closed']);
  assert.equal(hasDedicatedControlPreview('ColorPicker'), true);

  const picker = {
    ...createControl('颜色选择器1', undefined, 'ColorPicker'),
    visibility: 'Collapsed' as const,
    properties: {
      ...createDefaultControlProperties('ColorPicker'),
      currentColor: '#3366CC',
      dialogTitle: '选择主题颜色',
      showColorText: true,
    },
    events: { ColorChanged: '_颜色选择器1_颜色被改变' }
  } satisfies LingControl;
  const button = {
    ...createControl('选择颜色按钮', undefined, 'Button'),
    events: { Click: '_选择颜色按钮_被单击' }
  } satisfies LingControl;
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'color-picker',
    name: '颜色选择器测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口',
      width: 640, height: 480, background: '#202028', description: '', controls: [picker, button]
    }]
  };
  const source = `类 主窗口 : 公开 窗体
    事件 _选择颜色按钮_被单击()
        颜色选择器_打开("颜色选择器1")
    结束
    事件 _颜色选择器1_颜色被改变()
        调试输出(颜色选择器_取颜色("颜色选择器1"))
    结束
结束类`;
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source })
    .files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /L"ColorPicker", L"颜色选择器1"/u);
  assert.match(cpp, /L"选择主题颜色"/u);
  assert.match(cpp, /CF_HIDDEN = 1u << 29/u);
  assert.match(cpp, /DWORD style = WS_CHILD \| WS_VISIBLE;[\s\S]{0,100}if \(control\.flags & CF_HIDDEN\) style &= ~WS_VISIBLE/u);
  assert.match(cpp, /bool 颜色选择器_打开\(const wchar_t\* controlName\)/u);
  assert.match(cpp, /ShowModernColorPickerDialog\(hwnd_, control->option1, runtime->colorValue, selected\)/u);
  assert.match(cpp, /ModernPaintColorPicker/u);
  assert.match(cpp, /case WM_ERASEBKGND:\s*return 1;/u);
  assert.match(cpp, /CreateCompatibleBitmap\(hdc,[\s\S]{0,300}BitBlt\(hdc,/u);
  assert.match(cpp, /ModernCenterHexEdit\(\*state\)/u);
  assert.match(cpp, /WS_POPUP \| WS_CAPTION \| WS_SYSMENU \| WS_CLIPCHILDREN/u);
  assert.match(cpp, /DispatchLingEvent\(\*control, L"ColorChanged"\)/u);
  assert.match(cpp, /颜色选择器_打开\(L"颜色选择器1"\);/u);
  assert.match(cpp, /调试输出\(颜色选择器_取颜色\(L"颜色选择器1"\)\);/u);

  const row = cpp.split('\n').find(line => line.includes('L"ColorPicker", L"颜色选择器1"')) || '';
  assert.match(row, /, 1610612736, L"", false, 0, L"ColorChanged=/u);
});

test('格式化文本完整能力演示项目覆盖四组选项卡并可生成原生工程', async () => {
  const source = await fs.readFile(new URL('../../src/format-text-api-demo/MainWindow.lcpp', import.meta.url), 'utf8');
  const project = JSON.parse(
    await fs.readFile(new URL('../../.lingbuilder/projects/format-text-api-demo/window-designer.json', import.meta.url), 'utf8')
  ) as LingWindowProject;
  const enabledModules = ['lingbuilder.win32.basic', 'lingbuilder.win32.common-controls'].map(id => ({
    manifest: BUILTIN_MODULES.find(module => module.id === id)!,
    installPath: 'builtin',
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  }));

  const tabControl = project.windows[0]?.controls.find(control => control.type === 'TabControl');
  const tabs = tabControl?.properties?.tabs;
  assert.ok(tabControl);
  assert.equal(Array.isArray(tabs) ? tabs.length : 0, 4);
  assert.deepEqual(
    project.windows[0]?.controls
      .filter(control => control.parentId === tabControl.id)
      .reduce<Record<string, number>>((counts, control) => {
        const slot = control.containerSlot || '';
        counts[slot] = (counts[slot] || 0) + 1;
        return counts;
      }, {}),
    { 'page-basic': 8, 'page-types': 4, 'page-edge': 9, 'page-app': 10 }
  );

  assert.match(source, /格式化文本\("你好，\{\}！你今年 \{\} 岁/u);
  assert.match(source, /文本=\{\} \| 整数=\{\} \| 长整数=\{\} \| 小数=\{\} \| 双精度=\{\} \| 真值=\{\} \| 假值=\{\}/u);
  assert.match(source, /对象外观：\{\{/u);
  assert.match(source, /不足：\{\} \/ \{\} \/ \{\}/u);
  assert.match(source, /多余：\{\}/u);
  assert.match(source, /这段模板没有占位符，会保持原样/u);
  assert.match(source, /外层消息：\[\{\}\]/u);
  assert.match(source, /信息框\(格式化文本/u);
  assert.match(source, /调试输出\(格式化文本/u);

  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: source,
    lingCppSourceFilePath: 'src/format-text-api-demo/MainWindow.lcpp',
    enabledModules
  });
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.deepEqual(generated.blockingDiagnostics, []);
  assert.match(cpp, /WC_TABCONTROL/u);
  assert.match(cpp, /template <typename\.\.\. Args> LingCppTextValue 格式化文本/u);
  // 信息框首参是通用型：嵌套 格式化文本(...) 表达式按现行生成器口径包 LingCppWideArg（匹配 wstring 重载）。
  assert.match(cpp, /信息框\(LingCppWideArg\(格式化文本\(L"当前订单摘要/u);
  assert.match(cpp, /调试输出\(格式化文本\(L"\[格式化日志\]/u);
});

test('multiline TextBox text updates keep the latest log line visible', () => {
  const multiline = {
    ...createControl('log-box', undefined, 'TextBox'),
    name: 'log-box',
    properties: { multiline: true, readOnly: true, scrollBars: 'vertical' }
  };
  const singleLine = {
    ...createControl('single-line', undefined, 'TextBox'),
    name: 'single-line',
    properties: { multiline: false, readOnly: false, scrollBars: 'none' }
  };
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'multiline-text-setter',
    name: 'multiline text setter',
    resources: [],
    windows: [{
      id: 'main',
      fileName: 'MainWindow.xml',
      className: 'MainWindow',
      title: 'multiline text setter',
      width: 640,
      height: 480,
      background: '#202028',
      description: '',
      controls: [multiline, singleLine]
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    lingCppSourceCode: 'class MainWindow: public window\nend class'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  assert.match(cpp, /const ControlSpec\* control = FindControl\(runtime->id\);[\s\S]+?if \(updated && control && IsType\(\*control, L"TextBox"\) && \(control->flags & CF_MULTILINE\)\)/u);
  assert.match(cpp, /SendMessageW\(runtime->hwnd, EM_SETSEL, static_cast<WPARAM>\(-1\), static_cast<LPARAM>\(-1\)\);/u);
  assert.match(cpp, /SendMessageW\(runtime->hwnd, EM_SCROLLCARET, 0, 0\);/u);
  assert.equal((cpp.match(/EM_SCROLLCARET/g) || []).length, 1);
  assert.match(cpp, /L"TextBox", L"log-box"[^\n]+4/u);
  assert.match(cpp, /L"TextBox", L"single-line"[^\n]+0/u);
});

test('窗口边框样式：旧项目按 resizable 迁移并可派生', () => {
  // createBlankWindow 新建窗口默认携带 borderStyle，旧项目模拟对象需显式清除该字段才能命中迁移路径
  const legacyFixedWindow: LingWindowModel = {
    ...createBlankWindow(0),
    borderStyle: undefined,
    resizable: false
  };
  const legacyResizableWindow: LingWindowModel = {
    ...createBlankWindow(1),
    borderStyle: undefined,
    resizable: true
  };
  const migratedFixed = normalizeWindowDesignerState({ project: { id: 'p1', name: 'P1', windows: [legacyFixedWindow] }, activeWindowId: legacyFixedWindow.id, selectedControlId: null });
  const migratedResizable = normalizeWindowDesignerState({ project: { id: 'p2', name: 'P2', windows: [legacyResizableWindow] }, activeWindowId: legacyResizableWindow.id, selectedControlId: null });
  assert.equal(migratedFixed.project.windows[0].borderStyle, 'normal-fixed');
  assert.equal(migratedFixed.project.windows[0].resizable, false);
  assert.equal(migratedResizable.project.windows[0].borderStyle, 'normal-resizable');
  assert.equal(migratedResizable.project.windows[0].resizable, true);

  const migratedNone = normalizeWindowDesignerState({ project: { id: 'p3', name: 'P3', windows: [{ ...createBlankWindow(0), borderStyle: 'none', borderlessDraggable: true }] }, activeWindowId: '', selectedControlId: null });
  assert.equal(migratedNone.project.windows[0].borderStyle, 'none');
  assert.equal(migratedNone.project.windows[0].borderlessDraggable, true);
  assert.equal(migratedNone.project.windows[0].resizable, false);

  // p4：先构造已规范化窗口再注入矛盾 resizable，二次 normalize 时唯一能触发回填的就是 resizable 派生检测
  const normalizedOnce = normalizeWindowDesignerState({ project: { id: 'p4a', name: 'P4A', windows: [{ ...createBlankWindow(0), borderStyle: 'thin-title-fixed' }] }, activeWindowId: '', selectedControlId: null });
  const normalizedWindow = normalizedOnce.project.windows[0];
  const migratedThinFixed = normalizeWindowDesignerState({ project: { id: 'p4', name: 'P4', windows: [{ ...normalizedWindow, resizable: true }] }, activeWindowId: '', selectedControlId: null });
  assert.equal(migratedThinFixed.project.windows[0].resizable, false);
});

test('窗口边框样式：新建窗口默认普通可调边框，无边框时画布内容偏移不含标题栏', () => {
  const blank = createBlankWindow(0);
  assert.equal(blank.borderStyle, 'normal-resizable');
  assert.equal(blank.borderlessDraggable, false);
  assert.ok(getDesignerWindowContentOffset({ ...blank, menuItems: '' }) >= 28);
  assert.equal(getDesignerWindowContentOffset({ ...blank, borderStyle: 'none', menuItems: '' }), 0);
  assert.ok(getDesignerWindowContentOffset({ ...blank, borderStyle: 'none', menuItems: '文件, 编辑' }) > 0);
});

test('画布内容偏移：窄标题边框按窄标题栏高度计算', () => {
  const blank = createBlankWindow(0);
  assert.equal(getDesignerWindowContentOffset({ ...blank, borderStyle: 'thin-title-fixed', menuItems: '' }), 20);
  assert.equal(getDesignerWindowContentOffset({ ...blank, borderStyle: 'thin-title-resizable', menuItems: '' }), 20);
});

test('lingCpp 生成器：边框样式进入 WindowSpec 与 C++ 样式辅助函数', () => {
  const baseWindow: LingWindowModel = {
    ...createBlankWindow(0),
    controls: []
  };
  const projectOf = (window: LingWindowModel): LingWindowProject => ({ id: 'bp', name: '边框项目', windows: [window] });
  const result = generateLingCppNativeWin32Project(projectOf({ ...baseWindow, borderStyle: 'none', borderlessDraggable: true }));
  const mainCpp = { content: result.files.filter(file => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp').map(file => file.content).join('\n') };
  assert.ok(mainCpp.content.includes('LB_WindowBorderStyleToDwStyle'));
  assert.ok(mainCpp.content.includes('LB_WindowBorderStyleToDwExStyle'));
  assert.ok(mainCpp.content.includes('WS_POPUP | WS_SYSMENU | WS_MINIMIZEBOX'));
  assert.ok(mainCpp.content.includes('WM_NCLBUTTONDOWN, HTCAPTION'));
  assert.ok(mainCpp.content.includes('if (spec_.borderStyle != 0)'));
  // Issue 1：Open() 内两处 AdjustWindowRectForDpiValue 均需传 windowExStyle（与 WM_DPICHANGED 路径一致）
  assert.equal((mainCpp.content.match(/AdjustWindowRectForDpiValue\(&\w+, windowStyle, hasMenu, windowExStyle, dpi_\);/g) || []).length, 2);
  // Issue 2：无边框 + 默认位置的级联回落块存在（CW_USEDEFAULT 对 WS_POPUP 无效会坍缩到 (0,0)）
  assert.ok(mainCpp.content.includes('spec_.borderStyle == 0 && (windowX == CW_USEDEFAULT'));
  // Minor 2：resizable 由 borderStyle 派生（none → false）
  assert.ok(mainCpp.content.includes('false, true, 0, true, g_controls_'));
});

test('lingCpp 生成器：固定/窄标题边框映射与序列化字段', () => {
  const baseWindow: LingWindowModel = {
    ...createBlankWindow(0),
    controls: []
  };
  const projectOf = (window: LingWindowModel): LingWindowProject => ({ id: 'bp2', name: '边框项目2', windows: [window] });
  const fixedResult = generateLingCppNativeWin32Project(projectOf({ ...baseWindow, borderStyle: 'normal-fixed' }));
  const fixedCpp = { content: fixedResult.files.filter(file => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp').map(file => file.content).join('\n') };
  assert.ok(fixedCpp.content.includes('WS_OVERLAPPEDWINDOW & ~WS_THICKFRAME'));

  const thinResult = generateLingCppNativeWin32Project(projectOf({ ...baseWindow, borderStyle: 'thin-title-fixed' }));
  const thinCpp = thinResult.files.filter(file => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp').map(file => file.content).join('\n');
  assert.ok(thinCpp.includes('WS_EX_TOOLWINDOW'));
  // WindowSpec 序列化：resizable 由 thin-title-fixed 派生为 false，边框编号 4，拖动布尔默认 false
  assert.ok(thinCpp.includes('false, true, 4, false, g_controls_'));
});

test('normalize 规范化 borderlessDraggable 残留值', () => {
  const firstPass = normalizeWindowDesignerState({ project: { id: 'pd1', name: 'PD1', windows: [{ ...createBlankWindow(0), borderStyle: 'none' }] }, activeWindowId: '', selectedControlId: null });
  assert.equal(firstPass.project.windows[0].borderlessDraggable, false);
  const staleTrue = normalizeWindowDesignerState({ project: { id: 'pd2', name: 'PD2', windows: [{ ...firstPass.project.windows[0], borderStyle: 'normal-fixed', borderlessDraggable: true }] }, activeWindowId: '', selectedControlId: null });
  assert.equal(staleTrue.project.windows[0].borderlessDraggable, false);
});

test('native 生成器：边框样式映射到窗口样式、拖动与序列化', () => {
  const baseWindow: LingWindowModel = { ...createBlankWindow(0), controls: [] };
  const projectOf = (window: LingWindowModel): LingWindowProject => ({ id: 'np', name: '边框项目', windows: [window] });
  const result = generateNativeWin32Project(projectOf({ ...baseWindow, borderStyle: 'none', borderlessDraggable: true }));
  const cpp = result.files.find(file => file.relativePath.endsWith('.cpp'))!.content;
  assert.ok(cpp.includes('LB_WindowBorderStyleToDwStyle'));
  assert.ok(cpp.includes('LB_WindowBorderStyleToDwExStyle'));
  assert.ok(cpp.includes('WS_POPUP | WS_SYSMENU | WS_MINIMIZEBOX'));
  assert.ok(cpp.includes('WM_NCLBUTTONDOWN, HTCAPTION'));
  assert.ok(cpp.includes('AdjustWindowRectEx(&rect, windowStyle, TRUE, windowExStyle)'));
  assert.ok(cpp.includes('spec.borderStyle == 0'));
  // 位置回落块存在性锚定（CW_USEDEFAULT 对 WS_POPUP 无效，cascadeSeed 级联防窗体坍缩到 (0,0)）
  assert.ok(cpp.includes('cascadeSeed'));
  // 序列化锚定断言（前导 underline 布尔 + 四值 + 行尾）：resizable 派生(none→false), maximizable 默认 true, 编号 0, 拖动 true
  assert.ok(cpp.includes('false, false, true, 0, true }'));
});

test('native 生成器：固定边框与旧项目迁移', () => {
  const baseWindow: LingWindowModel = { ...createBlankWindow(0), controls: [] };
  const projectOf = (window: LingWindowModel): LingWindowProject => ({ id: 'np2', name: '边框项目2', windows: [window] });
  const fixed = generateNativeWin32Project(projectOf({ ...baseWindow, borderStyle: 'normal-fixed' }));
  const fixedCpp = fixed.files.find(file => file.relativePath.endsWith('.cpp'))!.content;
  assert.ok(fixedCpp.includes('WS_OVERLAPPEDWINDOW & ~WS_THICKFRAME'));
  // 旧项目（无 borderStyle + resizable: false）生成器端迁移为 normal-fixed（编号 2）；maximizable 保持默认 true
  const legacy = generateNativeWin32Project(projectOf({ ...baseWindow, borderStyle: undefined, resizable: false }));
  const legacyCpp = legacy.files.find(file => file.relativePath.endsWith('.cpp'))!.content;
  // 序列化锚定断言（前导 underline 布尔 + 四值 + 行尾）：迁移为 normal-fixed 后 resizable 派生 false，maximizable 默认 true，编号 2，拖动默认 false
  assert.ok(legacyCpp.includes('false, false, true, 2, false }'));
});

test('精简设计器模型缺少控件颜色字段时也能生成（手写/AI 生成模型口径）', () => {
  // 回归：generateControlSpec 里两处直接 toColorRef(control.background/foreground) 曾让
  // 不带颜色字段的手写或 AI 生成模型整次生成 TypeError 崩掉（CLI/AI Bridge 与示例工程共用同一生成器）。
  const project = {
    schemaVersion: 2 as const,
    id: 'compact-control-model',
    name: '精简控件模型',
    windows: [{
      id: 'main-window', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口',
      width: 640, height: 480, background: '#202028', description: '缺少控件颜色字段',
      // 从 JSON 手写/由 AI 生成的精简模型不会带 fontSize/background/foreground/isEnabled/visibility。
      controls: [
        { id: 'label-1', name: '状态标签', type: 'Label', x: 16, y: 12, width: 300, height: 24, content: '就绪' },
        { id: 'button-1', name: '按钮1', type: 'Button', x: 16, y: 48, width: 120, height: 32, content: '确定', events: { Click: '_按钮1_被单击' } }
      ] as unknown as LingControl[]
    }]
  } satisfies LingWindowProject;
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: '类 主窗口\n结束类\n' })
    .files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /L"状态标签"/u);
  // 背景缺省回落到窗口背景，前景缺省回落黑色 —— 不再抛异常。
  assert.match(cpp, /RGB\(32, 32, 40\), false, RGB\(0, 0, 0\)/u);
});

test('native 导出模板：绑定了鼠标事件的控件子类化派发 MouseDown/MouseMove/MouseUp', () => {
  // 回归（FUTURE_OPTIMIZATIONS 待办收口）：nativeWin32Project 导出链此前无控件子类化，
  // MouseDown/MouseMove/MouseUp 绑定导出 VS 工程后静默失效（Click 族走 WM_COMMAND 不受影响）。
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'native-mouse-events',
    name: '鼠标事件导出测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480,
      background: '#202028', description: '',
      controls: [
        { ...createControl('pad', undefined, 'Label'), name: '画板', content: '拖动区', events: { MouseDown: '_画板_鼠标按下', MouseMove: '_画板_鼠标移动', MouseUp: '_画板_鼠标抬起' } },
        { ...createControl('ok', undefined, 'Button'), name: '确定', content: '确定' }
      ]
    }]
  };
  const eplSourceCode = [
    '.子程序 _画板_鼠标按下',
    '    信息框 ("按下", 0, "鼠标事件")',
    '.子程序 _画板_鼠标移动',
    '    调试输出 ("移动")',
    '.子程序 _画板_鼠标抬起',
    '    信息框 ("抬起", 0, "鼠标事件")'
  ].join('\n');
  const result = generateNativeWin32Project(project, { eplSourceCode });
  const cpp = result.files.find(file => file.relativePath.endsWith('.cpp'))!.content;

  // MouseEventSpec 序列化：三个鼠标处理器名进入 ControlSpec 尾部组，信息框/调试输出规则随组生效（空规则字段 nullptr）。
  assert.match(cpp, /\{ L"_画板_鼠标按下", L"按下", L"鼠标事件", MB_OK, nullptr, false \}/u);
  assert.match(cpp, /\{ L"_画板_鼠标移动", nullptr, nullptr, MB_OK, L"移动", false \}/u);
  assert.match(cpp, /\{ L"_画板_鼠标抬起", L"抬起", L"鼠标事件", MB_OK, nullptr, false \}/u);
  // 子类化派发存在：挂载点 + 子类过程。
  assert.match(cpp, /if \(HasAnyMouseEventHandler\(control\)\) \{\s*SetWindowSubclass\(child, GeneratedControlSubclassProc, static_cast<UINT_PTR>\(control\.id\), 0\);/u);
  assert.match(cpp, /static LRESULT CALLBACK GeneratedControlSubclassProc\(/u);
  // WM_LBUTTONUP 顺序红线：先转发原生（保按压状态机/BN_CLICKED），再清理我方捕获，最后派发 MouseUp。
  const subclassStart = cpp.indexOf('GeneratedControlSubclassProc');
  const upBranch = cpp.slice(cpp.indexOf('} else if (message == WM_LBUTTONUP) {', subclassStart),
    cpp.indexOf('} else if (message == WM_NCDESTROY) {', subclassStart));
  assert.ok(upBranch.includes('DefSubclassProc(hwnd, message, wParam, lParam);'), 'WM_LBUTTONUP 必须先转发原生过程');
  assert.ok(upBranch.indexOf('ReleaseCapture()') > upBranch.indexOf('DefSubclassProc'), '清理捕获必须在转发之后');
  assert.ok(upBranch.indexOf('control->mouseUp') > upBranch.indexOf('ReleaseCapture'), 'MouseUp 派发必须在清理捕获之后');
  // 拖动手势：绑定了鼠标事件的非 BUTTON 控件按下时 SetCapture。
  assert.match(cpp, /if \(GetCapture\(\) != hwnd && HasAnyMouseEventHandler\(\*control\)\) \{\s*SetCapture\(hwnd\);/u);
  // BUTTON 族 MouseDown 先转发原生（保 BN_CLICKED）再派发。
  const downBranch = cpp.slice(cpp.indexOf('} else if (message == WM_LBUTTONDOWN) {', subclassStart),
    cpp.indexOf('} else if (message == WM_LBUTTONUP) {', subclassStart));
  assert.match(downBranch, /IsType\(\*control, L"Button"\)[\s\S]*?DefSubclassProc/su);

  // 未绑定鼠标事件的控件零子类化：占位 MouseEventSpec 三连空。
  assert.match(cpp, /\{ nullptr, nullptr, nullptr, MB_OK, nullptr, false \}, \{ nullptr, nullptr, nullptr, MB_OK, nullptr, false \}, \{ nullptr, nullptr, nullptr, MB_OK, nullptr, false \} \}/u);
});

test('归一化补齐 AI/外部工具生成控件缺失的注册表外观默认值（透明按钮回归）', () => {
  // 回归：内嵌 Agent 生成的最小控件模型缺 background 等顶层键，画布把按钮整块画成透明。
  // 归一化必须按 win32 注册表 defaultProps 补齐缺失键，与工具箱插入同语义。
  const minimal = {
    schemaVersion: 2 as const,
    id: 'agent-minimal-model',
    name: '智能体演示',
    windows: [{
      id: 'main-window', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口',
      width: 900, height: 560, background: '#1f2937', description: '',
      controls: [
        // 完全没有外观键：background/foreground/content 全缺 → 补注册表默认。
        { id: 'button1', name: '按钮1', type: 'Button', x: 40, y: 40, width: 120, height: 35, enabled: true, visible: true },
        // 显式值不许被覆盖；空串文本是显式取值，不得回填「新按钮」。
        { id: 'button2', name: '按钮2', type: 'Button', x: 40, y: 90, width: 120, height: 35, content: '', background: '#123456' }
      ] as unknown as LingControl[]
    }]
  } satisfies LingWindowProject;
  const state = normalizeWindowDesignerState({ project: minimal, activeWindowId: 'main-window' });
  const controls = state.project.windows[0].controls;
  const first = controls.find(control => control.id === 'button1') as unknown as Record<string, unknown>;
  const second = controls.find(control => control.id === 'button2') as unknown as Record<string, unknown>;
  assert.equal(first.background, '#007ACC', '缺失的 background 必须补注册表默认色（否则画布透明）');
  assert.equal(first.foreground, '#FFFFFF', '缺失的 foreground 与 createControl 同口径补白');
  assert.equal(first.isEnabled, true, 'Agent 模型的 enabled:true 必须映射为规范 isEnabled');
  assert.equal(first.visibility, 'Visible', 'Agent 模型的 visible:true 必须映射为规范 visibility');
  assert.equal(first.content, '新按钮');
  assert.equal(second.background, '#123456', '显式颜色绝不覆盖');
  assert.equal(second.content, '', '空串文本是显式取值，不得回填默认文本');

  // 已经完整的模型不得被标记迁移（归一化幂等、不产生无谓写盘）。
  const full = normalizeWindowDesignerState({ project: state.project, activeWindowId: 'main-window' });
  assert.deepEqual(full.project, state.project);
});

test('常规命名事件两种写法都接线：无下划线的 按钮1_被单击 不再是死事件', () => {
  // 回归：设计器自动命名惯例是 _控件名_被单击，但 AI/手写源码常写 控件名_被单击。
  // 旧口径只认带下划线形态，导致点击事件静默丢失（exe 编译通过但点击无响应）。
  const buildProject = (handlerName: string) => {
    const project = {
      schemaVersion: 2 as const,
      id: 'conventional-wiring',
      name: '接线口径',
      windows: [{
        id: 'main-window', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口',
        width: 640, height: 480, background: '#202028', description: '',
        controls: [
          { id: 'button1', name: '按钮1', type: 'Button', x: 16, y: 48, width: 120, height: 32, content: '点我试试' }
        ] as unknown as LingControl[]
      }]
    } satisfies LingWindowProject;
    return generateLingCppNativeWin32Project(project, {
      lingCppSourceCode: `类 MainWindow
    整数型 点击次数 = 0
    事件 ${handlerName}()
        点击次数 = 点击次数+1
    结束
结束类
`
    }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  };

  // 无下划线（AI/手写自然写法）必须接线。
  assert.match(buildProject('按钮1_被单击'), /Click=按钮1_被单击/u);
  // 带下划线（设计器自动命名惯例）继续接线。
  assert.match(buildProject('_按钮1_被单击'), /Click=_按钮1_被单击/u);
});

test('事件代码定位优先选「声明窗口类的文件」，同名处理器散落多文件也不会跳错', () => {
  // 回归（2026-09-17 实测）：组件总览六标签页 工程里 MainWindow.lcpp 与 组件总览六标签页.lcpp
  // 都声明了 事件 创建完毕，而窗口类 演示窗口 只在后者中声明；旧顺序（处理器优先）会跳到
  // 无关的 MainWindow.lcpp。
  const candidates = [
    { path: 'src/MainWindow.lcpp', name: 'MainWindow.lcpp', content: '类 其它窗口\n结束类\n\n事件 创建完毕()\n结束\n' },
    { path: 'src/组件总览六标签页.lcpp', name: '组件总览六标签页.lcpp', content: '类 演示窗口\n结束类\n\n事件 创建完毕()\n结束\n' },
    { path: 'src/功能库/演示页切换.lcpp', name: '演示页切换.lcpp', content: '功能库 演示页切换\n结束功能库\n' }
  ];
  const picked = selectControlEventTargetFile(candidates, {
    windowClassName: '演示窗口',
    windowFileName: 'MainWindow.xml',
    handlerName: '创建完毕'
  });
  assert.equal(picked?.path, 'src/组件总览六标签页.lcpp');
});

test('事件代码定位在缺少窗口类声明时退回「声明处理器的文件」，再退惯例文件名', () => {
  const handlerOnly = selectControlEventTargetFile([
    { path: 'src/MainWindow.lcpp', name: 'MainWindow.lcpp', content: '类 其它窗口\n结束类\n' },
    { path: 'src/外部导入.lcpp', name: '外部导入.lcpp', content: '类 导入窗口\n结束类\n\n事件 创建完毕()\n结束\n' }
  ], { windowClassName: '导入窗口', windowFileName: 'MainWindow.xml', handlerName: '创建完毕' });
  assert.equal(handlerOnly?.path, 'src/外部导入.lcpp');

  // 类名与源码文件名不对应、也没有任何文件声明该处理器时，退到 <窗口类名>.lcpp。
  const conventional = selectControlEventTargetFile([
    { path: 'src/MainWindow.lcpp', name: 'MainWindow.lcpp', content: '类 其它窗口\n结束类\n' },
    { path: 'src/主窗口.lcpp', name: '主窗口.lcpp', content: '包 主窗口\n' }
  ], { windowClassName: '主窗口', windowFileName: 'MainWindow.xml', handlerName: '创建完毕' });
  assert.equal(conventional?.path, 'src/主窗口.lcpp');

  assert.equal(selectControlEventTargetFile([], { windowClassName: '主窗口', handlerName: '创建完毕' }), undefined);
});

// ===== 设计器双击定位创建完毕事件（2026-09-30 灵码1 回归） =====
// 背景：ensure 的追加判定原先只认精确正则，而存在性判定 hasLingCppEventHandler 有 parser
// 「类名_方法」容错——新建项目模板的裸「事件 创建完毕」被容错判为已存在，却又被追加出
// 第二个「_MainWindow_创建完毕」处理器，一次双击出两个创建完毕且日志谎报「已升级」。

test('双击定位事件：裸「创建完毕」容错命中时不再追加第二个处理器', () => {
  const template = [
    '包 LingBuilder',
    '',
    '类 MainWindow',
    '    事件 创建完毕()',
    '        调试输出("窗口创建完毕")',
    '    结束',
    '结束类',
    ''
  ].join('\n');
  const ensured = ensureLingCppControlEventHandler(template, {
    controlName: 'MainWindow',
    controlType: 'Grid',
    eventName: 'Loaded',
    handlerName: '_MainWindow_创建完毕',
    windowClassName: 'MainWindow'
  });
  assert.equal(ensured.content, template, '容错命中必须原样返回，不追加第二个处理器');
  assert.equal(ensured.signatureUpgraded, false);
  assert.equal(ensured.matchedHandlerName, '创建完毕', '命中名应回指源码里的裸处理器');
});

test('双击定位事件：处理器缺失时追加强名桩且不算签名升级', () => {
  const source = '类 MainWindow\n结束类\n';
  const ensured = ensureLingCppControlEventHandler(source, {
    controlName: 'MainWindow',
    controlType: 'Grid',
    eventName: 'Loaded',
    handlerName: '_MainWindow_创建完毕',
    windowClassName: 'MainWindow'
  });
  assert.match(ensured.content, /事件 _MainWindow_创建完毕\(\)/u);
  assert.match(ensured.content, /调试输出\("MainWindow创建完毕"\)/u);
  assert.equal(ensured.signatureUpgraded, false);
  assert.equal(ensured.matchedHandlerName, '_MainWindow_创建完毕');
});

test('双击定位事件：精确名零参处理器升级为强类型签名并如实标记', () => {
  const source = '类 MainWindow\n    事件 _MainWindow_按键被按下()\n        调试输出("按键")\n    结束\n结束类\n';
  const ensured = ensureLingCppControlEventHandler(source, {
    controlName: 'MainWindow',
    controlType: 'Grid',
    eventName: 'KeyDown',
    handlerName: '_MainWindow_按键被按下',
    windowClassName: 'MainWindow'
  });
  assert.equal(ensured.signatureUpgraded, true);
  assert.match(ensured.content, /事件 _MainWindow_按键被按下\(整数型 键码，逻辑型 Ctrl键按下，逻辑型 Shift键按下，逻辑型 Alt键按下\)/u);
});

test('双击定位事件：精确名已存在时原样返回', () => {
  const source = '类 MainWindow\n    事件 _MainWindow_创建完毕()\n        调试输出("x")\n    结束\n结束类\n';
  const ensured = ensureLingCppControlEventHandler(source, {
    controlName: 'MainWindow',
    controlType: 'Grid',
    eventName: 'Loaded',
    handlerName: '_MainWindow_创建完毕',
    windowClassName: 'MainWindow'
  });
  assert.equal(ensured.content, source);
  assert.equal(ensured.signatureUpgraded, false);
  assert.equal(ensured.matchedHandlerName, '_MainWindow_创建完毕');
});

// ===== 事件桩插入位置与可读性（2026-10-05 FBro 三种宿主模式示例回归） =====
// 背景：示例工程源码在 结束类 之后带注释行（如「// 本集口播命令」），旧的「剥掉文件末尾的
// 结束类再追加」把新桩放到类外并多出一个 结束类——Monaco 报「类外语句/多余的类结束语句」
// 波浪线，新手画布按类结构渲染则完全不显示新桩，表现为「生成并打开没反应」。

test('事件桩：结束类后带尾注释时插入到最后一个结束类之前，尾注释保留且只有一个结束类', () => {
  const source = [
    '类 MainWindow',
    '    事件 创建完毕()',
    '        调试输出("窗口创建完毕")',
    '    结束',
    '结束类',
    '',
    '// 本集口播命令：FBro_导航',
    ''
  ].join('\n');
  const ensured = ensureLingCppControlEventHandler(source, {
    controlName: '进程内浏览器',
    controlType: 'FBroBrowser',
    eventName: 'fbro.event.fbrohsbroevent.onloadend.c8c0f60bf036',
    handlerName: '_进程内浏览器_加载完成',
    windowClassName: 'MainWindow'
  });
  const classEndCount = (ensured.content.match(/结束类/gu) || []).length;
  assert.equal(classEndCount, 1, `应只有一个 结束类：\n${ensured.content}`);
  const classEndLine = ensured.content.split('\n').findIndex(line => line.trim() === '结束类');
  const handlerLine = ensured.content.split('\n').findIndex(line => line.includes('事件 _进程内浏览器_加载完成'));
  assert.ok(handlerLine >= 0, '事件桩必须存在');
  assert.ok(handlerLine < classEndLine, '事件桩必须位于 结束类 之前（类内）');
  assert.ok(ensured.content.trimEnd().endsWith('// 本集口播命令：FBro_导航'), '尾注释必须保留在 结束类 之后');
  // 类结构合法：解析器能把新事件识别为类内事件方法。
  assert.equal(hasLingCppEventHandler(ensured.content, '_进程内浏览器_加载完成'), true);
});

test('事件桩：eventLabel 优先作为调试输出后缀，不把模块事件原始 ID 拼进字符串', () => {
  const source = '类 MainWindow\n结束类\n';
  const ensured = ensureLingCppControlEventHandler(source, {
    controlName: '进程内浏览器',
    controlType: 'FBroBrowser',
    eventName: 'fbro.event.fbrohsbroevent.onloadend.c8c0f60bf036',
    handlerName: '_进程内浏览器_加载完成',
    eventLabel: '加载完成',
    windowClassName: 'MainWindow'
  });
  assert.match(ensured.content, /调试输出\("进程内浏览器加载完成"\)/u);
  assert.doesNotMatch(ensured.content, /fbro\.event\./u, '原始事件 ID 不应出现在生成的桩里');
});

test('事件桩：多个浏览器控件各生成同名事件的独立处理器，互不冲突', () => {
  const first = ensureLingCppControlEventHandler('类 MainWindow\n结束类\n', {
    controlName: '进程内浏览器',
    controlType: 'FBroBrowser',
    eventName: 'fbro.event.fbrohsbroevent.onloadend.c8c0f60bf036',
    handlerName: '_进程内浏览器_加载完成',
    eventLabel: '加载完成',
    windowClassName: 'MainWindow'
  });
  const second = ensureLingCppControlEventHandler(first.content, {
    controlName: '独立进程浏览器',
    controlType: 'FBroBrowser',
    eventName: 'fbro.event.fbrohsbroevent.onloadend.c8c0f60bf036',
    handlerName: '_独立进程浏览器_加载完成',
    eventLabel: '加载完成',
    windowClassName: 'MainWindow'
  });
  assert.equal(hasLingCppEventHandler(second.content, '_进程内浏览器_加载完成'), true);
  assert.equal(hasLingCppEventHandler(second.content, '_独立进程浏览器_加载完成'), true);
  assert.match(second.content, /事件 _进程内浏览器_加载完成\(\)/u);
  assert.match(second.content, /事件 _独立进程浏览器_加载完成\(\)/u);
});


// ===== 「点击控件添加到画布」模块门禁（2026-09-25 回归） =====
// 背景：只启用 new_emoji 的项目里，表格/富列表/标签页/描述列表/树因 previewType（列表视图/选项卡/
// 树形视图）归属 Win32高级控件模块被静默拦截，表现为「点击控件没反应」。修复后模块贡献控件只
// 校验其真实归属模块，不再看 previewType 的 Win32 归属。

test('模块贡献控件添加门禁：previewType 的 Win32 归属模块不再拦截 new_emoji 控件', () => {
  const enabled = new Set(['lingbuilder.win32.basic', 'lingbuilder.new_emoji.ui', 'lingbuilder.system.shell']);
  const cases: Array<{ previewType: string; namespacedType: string; label: string }> = [
    { previewType: 'ListView', namespacedType: 'lingbuilder.new_emoji.ui/Table', label: '表格 Table' },
    { previewType: 'ListView', namespacedType: 'lingbuilder.new_emoji.ui/RichList', label: '富列表 RichList' },
    { previewType: 'TabControl', namespacedType: 'lingbuilder.new_emoji.ui/Tabs', label: '标签页 Tabs' },
    { previewType: 'ListView', namespacedType: 'lingbuilder.new_emoji.ui/Descriptions', label: '描述列表 Descriptions' },
    { previewType: 'TreeView', namespacedType: 'lingbuilder.new_emoji.ui/Tree', label: '树 Tree' }
  ];
  for (const item of cases) {
    const gate = resolveDesignerControlAddGate({ type: item.previewType as never, moduleControl: item, enabledDesignerModules: enabled });
    assert.equal(gate.allowed, true, `${item.label} 应可添加：${gate.reason}`);
  }
});

test('模块贡献控件添加门禁：所属模块未启用时给出中文拦截原因', () => {
  const gate = resolveDesignerControlAddGate({
    type: 'Button',
    moduleControl: { namespacedType: 'lingbuilder.new_emoji.ui/Button', label: '按钮 Button' },
    enabledDesignerModules: new Set(['lingbuilder.win32.basic'])
  });
  assert.equal(gate.allowed, false);
  assert.match(gate.reason, /New_Emoji 模块/);
  assert.match(gate.reason, /配置项目所使用模块/);
});

test('普通 Win32 控件添加门禁：归属模块未启用仍拦截且原因可读', () => {
  const blocked = resolveDesignerControlAddGate({ type: 'ListView', enabledDesignerModules: new Set(['lingbuilder.win32.basic']) });
  assert.equal(blocked.allowed, false);
  assert.match(blocked.reason, /列表视图/);
  assert.match(blocked.reason, /Win32高级控件模块/);
  const allowed = resolveDesignerControlAddGate({ type: 'Button', enabledDesignerModules: new Set(['lingbuilder.win32.basic']) });
  assert.equal(allowed.allowed, true);
});

test('模块贡献控件归属模块推导：namespacedType 前缀优先，缺省回落 new_emoji', () => {
  assert.equal(getModuleControlOwningModuleId({ namespacedType: 'lingbuilder.new_emoji.ui/Table' }), 'lingbuilder.new_emoji.ui');
  assert.equal(getModuleControlOwningModuleId({ type: 'Table' }), 'lingbuilder.new_emoji.ui');
  assert.equal(getDesignerModuleDisplayName('lingbuilder.win32.common-controls'), 'Win32高级控件模块');
  assert.equal(getDesignerModuleDisplayName('lingbuilder.new_emoji.ui'), 'New_Emoji 模块');
});

test('new_emoji 真实清单审计：仅启用 new_emoji 时全部 designerControls 都可添加', { skip: !fsSync.existsSync(REAL_NEW_EMOJI_MANIFEST_PATH) }, () => {
  const manifest = JSON.parse(fsSync.readFileSync(REAL_NEW_EMOJI_MANIFEST_PATH, 'utf8')) as {
    contributes?: { designerControls?: Array<{ type: string; label: string; namespacedType?: string; previewType?: string }> };
  };
  const controls = manifest.contributes?.designerControls || [];
  assert.ok(controls.length >= 90, `new_emoji designerControls 应在 90+（实际 ${controls.length}）`);
  const enabled = new Set(['lingbuilder.win32.basic', 'lingbuilder.new_emoji.ui']);
  const blocked = controls.filter(control => {
    const previewType = (control.previewType || control.type) as never;
    return !resolveDesignerControlAddGate({ type: previewType, moduleControl: control, enabledDesignerModules: enabled }).allowed;
  });
  assert.deepEqual(blocked.map(control => control.label), [], '只启用 new_emoji 时不应有任何 designerControl 被门禁拦截');
});

test('new_emoji 气泡三件套把设计器 properties.content 发射到创建与设置命令', { skip: !fsSync.existsSync(REAL_NEW_EMOJI_MANIFEST_PATH) }, () => {
  // 2026-10-23 实锤：Popover/Popconfirm/Tooltip 的正文声明为 designer 属性 content，
  // 与控件自身文本（control.content）同名字段；发射器旧口径无条件取 control.content，
  // 导致 EU_Create* 与 EU_Set*Content 全发空串，运行期气泡只剩标题。
  const manifest = JSON.parse(fsSync.readFileSync(REAL_NEW_EMOJI_MANIFEST_PATH, 'utf8')) as {
    contributes?: { designerControls?: Array<{ type: string }> };
  };
  const bubbleTypes = new Set(['Popover', 'Popconfirm', 'Tooltip']);
  const designerControls = (manifest.contributes?.designerControls || []).filter(control => bubbleTypes.has(control.type));
  assert.equal(designerControls.length, 3, '真实清单必须包含 Popover/Popconfirm/Tooltip 三个气泡控件');

  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2, id: 'lingbuilder.new_emoji.ui', name: 'new_emoji 原生界面库', version: '1.0.0',
      category: '界面', description: '测试模块',
      targets: [
        { id: 'windows-msvc-win32', platform: 'windows', arch: 'win32', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/Win32/new_emoji.lib'] },
        { id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/x64/new_emoji.lib'] }
      ],
      contributes: { designerControls }
    } as unknown as InstalledModule['manifest'],
    installPath: 'C:/modules/lingbuilder.new_emoji.ui', isInstalled: true, isEnabledForProject: true, diagnostics: []
  };

  const popoverContent = '部署密钥用于把构建产物\\n推送到你的服务器。\\n只显示一次，请妥善保存。';
  const tooltipContent = '当前已是最新版本，点这里查看更新日志。';
  const controls: LingControl[] = [
    {
      ...createControl('popover', undefined, 'Label'), name: '帮助气泡',
      designerType: 'lingbuilder.new_emoji.ui/Popover', content: '', x: 20, y: 20, width: 280, height: 80,
      properties: {
        label: '🔎 什么是部署密钥？', title: '部署密钥',
        content: ['部署密钥用于把构建产物\n推送到你的服务器。\n只显示一次，请妥善保存。'],
        placement: 0, open: false, popupWidth: 300, popupHeight: 150
      }
    },
    {
      ...createControl('popconfirm', undefined, 'Label'), name: '删除确认',
      designerType: 'lingbuilder.new_emoji.ui/Popconfirm', content: '', x: 20, y: 120, width: 300, height: 80,
      properties: {
        label: '🗑️ 删除缓存目录', title: '确认删除？',
        // 两条 stringList 成员：正文按换行拼接（'|' 会被 DrawTextLayout 原样画出来）。
        content: ['缓存目录将被清空，', '不影响项目源码。'],
        confirm: '清空', cancel: '再想想', placement: 0, open: false
      }
    },
    {
      ...createControl('tooltip', undefined, 'Label'), name: '版本提示',
      designerType: 'lingbuilder.new_emoji.ui/Tooltip', content: '', x: 20, y: 220, width: 260, height: 42,
      properties: { label: 'v2.4.0', content: tooltipContent, placement: 0, open: false, showDelay: 120 }
    }
  ];
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'new-emoji-bubble-content',
    name: '气泡正文发射',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '气泡正文发射',
      width: 720, height: 480, background: '#111827', description: '', designerBackend: 'new-emoji', controls
    }]
  };
  const cpp = generateLingCppNativeWin32Project(project, {
    enabledModules: [newEmojiModule],
    lingCppSourceCode: '类 MainWindow\n结束类'
  }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  // 同一命令在 lingbuilder_runtime.h 里还有一份运行时包装（形如 int elementId = ...），
  // 这里只取 main.cpp 的设计期创建调用（形如 int ne_element_1 = EU_CreatePopover(...)）。
  const callOf = (command: string, designerCallOnly = false): string[] => [...cpp.matchAll(
    new RegExp(`${designerCallOnly ? 'int ne_element_\\w+ = ' : ''}${command}\\([^;]*\\);`, 'gu')
  )].map(match => match[0]);
  const designerCallOf = (command: string): string => callOf(command, true)[0] || '';
  const literal = (text: string) => `LB_NE_ToUtf8(L"${text}")`;
  // 宽字符实参在调用前先落到 std::string 变量（ne_element_N_utf8_M / ..._setter_X_Y），
  // 所以既要接受调用内联字面量，也要顺着实参变量名核对它的声明。
  const callCarries = (call: string, text: string): boolean => {
    if (!call) return false;
    if (call.includes(literal(text))) return true;
    const names = [...call.matchAll(/(\w+)\.data\(\)/gu)].map(match => match[1]!);
    return names.some(name => cpp.includes(`std::string ${name} = ${literal(text)};`));
  };

  const popoverCreate = designerCallOf('EU_CreatePopover');
  assert.ok(popoverCreate, '必须生成 EU_CreatePopover');
  assert.ok(callCarries(popoverCreate, popoverContent), `EU_CreatePopover 的 content 实参必须是设计器正文（实际：${popoverCreate}）`);
  assert.ok(callCarries(callOf('EU_SetPopoverContent')[0] || '', popoverContent), 'EU_SetPopoverContent 必须逐字下发设计器正文');

  const popconfirmCreate = designerCallOf('EU_CreatePopconfirm');
  assert.ok(callCarries(popconfirmCreate, '缓存目录将被清空，\\n不影响项目源码。'), 'Popconfirm 创建参数的多条正文必须按换行拼接');
  assert.ok(callCarries(popconfirmCreate, '清空') && callCarries(popconfirmCreate, '再想想'), 'Popconfirm 创建参数必须带上 confirm/cancel 文本');
  const popconfirmContent = callOf('EU_SetPopconfirmContent')[0] || '';
  assert.ok(callCarries(popconfirmContent, '确认删除？'), 'EU_SetPopconfirmContent 第一个文本参数是标题');
  assert.ok(callCarries(popconfirmContent, '缓存目录将被清空，\\n不影响项目源码。'), 'EU_SetPopconfirmContent 必须逐字下发设计器正文');
  const popconfirmIcon = callOf('EU_SetPopconfirmIcon')[0] || '';
  // 工程没存 icon/iconColor/iconVisible 时必须回落到模块声明默认值（设计器属性面板显示的就是这一份），
  // 否则运行期退化成引擎兜底的 "!"，甚至因 iconVisible=0 把图标整个隐藏。
  assert.ok(callCarries(popconfirmIcon, '⚠️'), `缺键时图标必须回落声明默认 ⚠️（实际：${popconfirmIcon}）`);
  assert.ok(popconfirmIcon.includes('0xFFE6A23Cu'), `缺键时图标颜色必须回落声明默认 #FFE6A23C（实际：${popconfirmIcon}）`);
  assert.ok(/static_cast<int>\(\w+\.size\(\)\), 0xFFE6A23Cu, 1\);/u.test(popconfirmIcon), `缺键时图标必须保持可见（实际：${popconfirmIcon}）`);

  const tooltipCreate = designerCallOf('EU_CreateTooltip');
  assert.ok(callCarries(tooltipCreate, tooltipContent), `EU_CreateTooltip 的 content 实参必须是设计器正文（实际：${tooltipCreate}）`);
  assert.ok(callCarries(callOf('EU_SetTooltipContent')[0] || '', tooltipContent), 'EU_SetTooltipContent 必须逐字下发设计器正文');
});

test('事件处理器先于子程序定义调用保持合法，且不得生成类内前向声明（MSVC C2535 红线）', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'forward-declaration-order',
    name: '前向声明顺序',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '', controls: [] }]
  };
  const source = [
    '类 主窗口',
    '    事件 _主窗口_创建完毕()',
    '        换行()',
    '    结束',
    '    文本型 换行()',
    '        返回("ok")',
    '    结束',
    '结束类'
  ].join('\n');
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  // 事件处理器调用后置子程序：类内联成员函数体是 complete-class context，顺序与编译解耦。
  assert.match(cpp, /换行\(\);/u);
  assert.match(cpp, /换行\(\)\s*\{/u);
  // 红线：类内「声明 + 定义」在 MSVC 下报 C2535（GCC/Clang 接受），因此禁止再生成类内前向声明；
  // 若引入声明必须同时把成员定义移出类外。成员级声明形如「4 空格缩进 + 类型 + 名();」。
  assert.doesNotMatch(cpp, /^ {4}\S[^\n{]*换行\(\);\s*$/mu);
});

test('Loaded 派发（创建完毕返回）之后补一次 WireCompositeControls，选项卡页随动态内容点亮', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'tab-refresh-after-loaded',
    name: '创建完毕后刷新选项卡',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '', controls: [] }]
  };
  const source = [
    '类 主窗口',
    '    事件 _主窗口_创建完毕()',
    '        调试输出("created")',
    '    结束',
    '结束类'
  ].join('\n');
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /DispatchWindowEvent\(L"Loaded"\); WireCompositeControls\(\);/u);
});

test('TextBox 占位提示走 EM_SETCUEBANNER，content 保持控件真实文本', () => {
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'textbox-placeholder-cue',
    name: '编辑框占位提示',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 640, height: 480, background: '#202028', description: '',
      controls: [{
        id: 'name-input', type: 'TextBox', name: '输入_昵称', content: '', x: 10, y: 10, width: 160, height: 34,
        fontSize: 12, background: '#2D2D30', foreground: '#E2E8F0', isEnabled: true, visibility: 'Visible',
        properties: { placeholder: '请输入昵称' }, events: {}
      }]
    }]
  };
  const source = [
    '类 主窗口',
    '    事件 _主窗口_创建完毕()',
    '        调试输出(控件_取文本("输入_昵称"))',
    '    结束',
    '结束类'
  ].join('\n');
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /EM_SETCUEBANNER/u);
  assert.match(cpp, /L"请输入昵称"/u);
  // 占位提示进 data 槽，不是窗口文本：控件初始文本仍为空。
  assert.match(cpp, /L"输入_昵称"/u);
});

// ===== 窗口源码串写检测与旧命名主源码迁移（2026-10-02 DLL命令声明演示 回归） =====
// 背景：DLL命令声明演示 项目主源码按旧惯例命名为 src/DLL命令声明演示.lcpp（内容声明的窗口类
// 是 声明演示窗口）。F5 构建前保存的内联守卫曾把「声明了窗口类但不是绑定源码」一律判串写，
// 合法旧命名主源码永远无法保存；点击窗口又会按绑定路径合成同名模板，一旦保存即类名重复。

test('串写检测：绑定源码被整文件写入其它窗口内容时报告串写', () => {
  const project = {
    windows: [
      { className: '主窗口', fileName: 'Main.xml', title: '主窗口' },
      { className: '浏览器窗口', fileName: 'Browser.xml', title: '浏览器' }
    ]
  };
  const clobber = describeWindowSourceClobber(project, 'src', 'src/主窗口.lcpp', '包 演示\n类 浏览器窗口 : 窗口\n结束类\n');
  assert.match(clobber || '', /浏览器窗口/u);
  assert.match(clobber || '', /主窗口/u);
});

test('串写检测：旧命名主源码（非绑定文件）声明窗口类不属于串写，绑定源码声明自己的类也正常', () => {
  const project = {
    windows: [
      { className: '声明演示窗口', fileName: 'DllDeclareDemo.xml', title: '项目 DLL 命令声明演示' }
    ]
  };
  const legacySource = '包 DLL命令声明演示\n类 声明演示窗口 : 窗口\n结束类\n';
  // src/DLL命令声明演示.lcpp 不匹配绑定路径 src/声明演示窗口.lcpp，但内容是合法主源码。
  assert.equal(describeWindowSourceClobber(project, 'src', 'src/DLL命令声明演示.lcpp', legacySource), null);
  // 绑定源码声明自己的类 → 正常内容。
  assert.equal(describeWindowSourceClobber(project, 'src', 'src/声明演示窗口.lcpp', legacySource), null);
  // 与任何窗口类都无关的内容 → 不拦。
  assert.equal(describeWindowSourceClobber(project, 'src', 'src/主窗口.lcpp', '包 演示\n类 完全无关 : 窗口\n结束类\n'), null);
});

test('旧命名主源码迁移：唯一声明窗口类的旧文件被识别；绑定文件已满足/多声明者/零声明者不迁移', () => {
  const window = { className: '声明演示窗口', fileName: 'DllDeclareDemo.xml' };
  const legacy = findLegacyWindowSourceFile([
    { path: 'src/DLL命令声明演示.lcpp', content: '包 DLL命令声明演示\n类 声明演示窗口 : 窗口\n结束类\n' },
    { path: 'src/项目DLL命令.lcpp', content: '包 项目DLL命令\nDLL命令库 user32\n结束DLL命令库\n' }
  ], 'src', window);
  assert.equal(legacy?.legacyPath, 'src/DLL命令声明演示.lcpp');
  assert.equal(legacy?.conventionalPath, 'src/声明演示窗口.lcpp');

  // 绑定路径本身已有声明该窗口类的源码（约定已满足）→ 无需迁移。
  assert.equal(findLegacyWindowSourceFile([
    { path: 'src/声明演示窗口.lcpp', content: '类 声明演示窗口 : 窗口\n结束类\n' },
    { path: 'src/旧命名.lcpp', content: '类 声明演示窗口 : 窗口\n结束类\n' }
  ], 'src', window), null);

  // 两个文件都声明同一窗口类（真重复）→ 不静默迁移，交由诊断处理。
  assert.equal(findLegacyWindowSourceFile([
    { path: 'src/甲.lcpp', content: '类 声明演示窗口 : 窗口\n结束类\n' },
    { path: 'src/乙.lcpp', content: '类 声明演示窗口 : 窗口\n结束类\n' }
  ], 'src', window), null);

  // 没有任何声明者 → 维持调用方既有的新建行为。
  assert.equal(findLegacyWindowSourceFile([
    { path: 'src/项目DLL命令.lcpp', content: '包 项目DLL命令\n' }
  ], 'src', window), null);
});

test('项目 DLL 命令声明的虚拟模块在未知命令门禁前并入，声明命令不误报未知的命令（2026-10-02 回归）', () => {
  // 回归（DLL命令声明演示 实测）：语义诊断在聚合内部执行、而虚拟模块在聚合后才合成，
  // 未知命令门禁按未并入的模块表查命令表，把全部声明命令误报为「未知的命令」阻断构建。
  const project: any = {
    schemaVersion: 2,
    id: 'adv-dll-declare-demo',
    name: 'DLL命令声明演示',
    windows: [{ id: 'declare-window', fileName: 'DllDeclareDemo.xml', className: '声明演示窗口', title: '项目 DLL 命令声明演示', width: 640, height: 540, background: '#1E1E24', description: '', controls: [] }]
  };
  const generated = generateLingCppNativeWin32Project(project, {
    lingCppSources: [
      { filePath: 'src/声明演示窗口.lcpp', sourceCode: '包 DLL命令声明演示\n类 声明演示窗口 : 窗口\n公开\n  事件 _声明演示窗口_创建完毕()\n    局部 整数型 结果 = 0\n    结果 = 加法计算(123, 456)\n    调试输出(格式化文本("{}", 结果))\n  结束\n结束类\n' },
      { filePath: 'src/项目DLL命令.lcpp', sourceCode: '包 项目DLL命令\nDLL命令库 AdvancedMathDll\n  Win32 = "dll/Win32/AdvancedMathDll.dll"\n  x64 = "dll/x64/AdvancedMathDll.dll"\n  整数型 加法计算(整数型 被加数, 整数型 加数)\n结束DLL命令库\n' }
    ],
    enabledModules: []
  });
  assert.deepEqual(
    generated.blockingDiagnostics.filter(message => message.includes('未知的命令')),
    [],
    `声明命令被误报未知的命令：${generated.blockingDiagnostics.join(' | ')}`
  );
  const cpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /加法计算\(123, 456\)/u);
});

test('外部重载干净基线口径：normalize 后再 save 内容不再变化（AI 写设计器免确认的前提，issue #IKLE7E）', () => {
  // 外部 AI 写盘的设计器 JSON 常缺默认外观/规范标志位；外部重载路径若直接拿磁盘原始 JSON
  // 当干净基线，normalize（迁移/补默认值/键序重建）后的画布会立刻「假变脏」，
  // AI 下一次写入就弹「设计器文件已被外部修改」确认框。基线必须取 normalize 后的项目。
  const rawProject = {
    schemaVersion: 2,
    id: 'demo',
    name: '外部AI项目',
    windows: [{
      id: 'main-window',
      fileName: 'MainWindow.xml',
      className: 'MainWindow',
      title: '主窗口',
      width: 420,
      height: 280,
      background: '#ffffff',
      description: '',
      controls: [{ id: 'btn', type: 'Button', name: '按钮1', content: '点我', x: 10, y: 20, width: 100, height: 30 }]
    }]
  };
  const reloaded = normalizeWindowDesignerState({
    project: rawProject as never,
    activeWindowId: 'main-window',
    selectedControlId: null
  });
  const resaved = saveWindowDesignerState(reloaded, { notify: false });
  assert.equal(
    JSON.stringify(resaved.project),
    JSON.stringify(reloaded.project),
    'normalize 后再 save 仍改变项目内容：以该结果做干净基线会立刻假变脏'
  );
  // 钉住根因：磁盘原始 JSON 与规范化结果确实不同（旧口径必然误判脏）。
  assert.notEqual(JSON.stringify(reloaded.project), JSON.stringify(rawProject));
});

// ===== 控件锚定布局（anchorLayout.ts 共享规格 + 生成器 anchor family）=====

test('锚定：parseAnchorMask 解析/容错/默认归零口径', () => {
  assert.equal(parseAnchorMask(undefined), 0);
  assert.equal(parseAnchorMask(''), 0);
  assert.equal(parseAnchorMask('left,top'), 0);
  assert.equal(parseAnchorMask('left'), 0);
  assert.equal(parseAnchorMask('top'), 0);
  assert.equal(parseAnchorMask('right'), ANCHOR_RIGHT);
  assert.equal(parseAnchorMask('bottom'), ANCHOR_BOTTOM);
  assert.equal(parseAnchorMask('right,bottom'), ANCHOR_RIGHT | ANCHOR_BOTTOM);
  assert.equal(parseAnchorMask('left,right'), ANCHOR_LEFT | ANCHOR_RIGHT);
  assert.equal(parseAnchorMask('top,bottom'), ANCHOR_TOP | ANCHOR_BOTTOM);
  assert.equal(parseAnchorMask('left,top,right,bottom'), ANCHOR_LEFT | ANCHOR_TOP | ANCHOR_RIGHT | ANCHOR_BOTTOM);
  assert.equal(parseAnchorMask('RIGHT , Bottom'), ANCHOR_RIGHT | ANCHOR_BOTTOM);
  assert.equal(parseAnchorMask('右,下'), ANCHOR_RIGHT | ANCHOR_BOTTOM);
  assert.equal(parseAnchorMask('右、下'), ANCHOR_RIGHT | ANCHOR_BOTTOM);
  assert.equal(parseAnchorMask('right,bottom,left'), ANCHOR_LEFT | ANCHOR_RIGHT | ANCHOR_BOTTOM);
  // 未知词元整体非法 → 默认，不产生半截锚定。
  assert.equal(parseAnchorMask('right,bottom,fill'), 0);
  assert.equal(parseAnchorMask(42), 0);
  assert.equal(anchorMaskToValue(0), '');
  assert.equal(anchorMaskToValue(ANCHOR_RIGHT), 'right');
  assert.equal(anchorMaskToValue(ANCHOR_RIGHT | ANCHOR_BOTTOM), 'right,bottom');
  assert.equal(anchorMaskToValue(ANCHOR_LEFT | ANCHOR_RIGHT), 'left,right');
  assert.equal(anchorMaskToValue(ANCHOR_LEFT | ANCHOR_TOP | ANCHOR_RIGHT | ANCHOR_BOTTOM), 'left,top,right,bottom');
});

test('锚定：computeAnchoredRect 六种语义分支（生成 C++ 同规格数学）', () => {
  const base = { x: 100, y: 80, width: 200, height: 120 };
  // 默认（0）：不动
  assert.deepEqual(computeAnchoredRect(base, 0, 30, 20), { x: 100, y: 80, width: 200, height: 120 });
  // 仅 right：x 跟随、宽不变
  assert.deepEqual(computeAnchoredRect(base, ANCHOR_RIGHT, 30, 20), { x: 130, y: 80, width: 200, height: 120 });
  // 仅 bottom：y 跟随、高不变
  assert.deepEqual(computeAnchoredRect(base, ANCHOR_BOTTOM, 30, 20), { x: 100, y: 100, width: 200, height: 120 });
  // left+right：宽度拉伸
  assert.deepEqual(computeAnchoredRect(base, ANCHOR_LEFT | ANCHOR_RIGHT, 30, 20), { x: 100, y: 80, width: 230, height: 120 });
  // top+bottom：高度拉伸
  assert.deepEqual(computeAnchoredRect(base, ANCHOR_TOP | ANCHOR_BOTTOM, 30, 20), { x: 100, y: 80, width: 200, height: 140 });
  // 四向全开：位置不变、宽高双向拉伸
  assert.deepEqual(
    computeAnchoredRect(base, ANCHOR_LEFT | ANCHOR_TOP | ANCHOR_RIGHT | ANCHOR_BOTTOM, 30, 20),
    { x: 100, y: 80, width: 230, height: 140 }
  );
  // right+bottom 组合：双向跟随
  assert.deepEqual(
    computeAnchoredRect(base, ANCHOR_RIGHT | ANCHOR_BOTTOM, 30, 20),
    { x: 130, y: 100, width: 200, height: 120 }
  );
  // 负 delta 拉伸不下探到负宽高
  assert.equal(computeAnchoredRect(base, ANCHOR_LEFT | ANCHOR_RIGHT, -500, 0).width, 0);
  assert.equal(computeAnchoredRect(base, ANCHOR_TOP | ANCHOR_BOTTOM, 0, -500).height, 0);
});

test('锚定：anchorStretchPreviewRects 父链变化量传播（分组框子控件）', () => {
  const group: LingControl = {
    id: 'group', type: 'GroupBox', name: '分组框1', content: '分组',
    x: 40, y: 40, width: 300, height: 200, fontSize: 12, background: '#111111', foreground: '#ffffff',
    isEnabled: true, visibility: 'Visible', properties: { anchor: 'left,top,right,bottom' }
  } as LingControl;
  const child: LingControl = {
    id: 'child', parentId: 'group', type: 'Button', name: '按钮1', content: '确定',
    x: 60, y: 80, width: 100, height: 30, fontSize: 12, background: '#222222', foreground: '#ffffff',
    isEnabled: true, visibility: 'Visible', properties: { anchor: 'right,bottom' }
  } as LingControl;
  const fixed: LingControl = {
    id: 'fixed', type: 'Button', name: '按钮2', content: '固定',
    x: 10, y: 10, width: 80, height: 24, fontSize: 12, background: '#333333', foreground: '#ffffff',
    isEnabled: true, visibility: 'Visible'
  } as LingControl;
  const rects = anchorStretchPreviewRects({ controls: [group, child, fixed] } as LingWindowModel, 100, 50);
  // 分组框四向拉伸：宽 +100 高 +50
  assert.deepEqual(rects.get('group'), { x: 40, y: 40, width: 400, height: 250 });
  // 子控件 right+bottom：相对分组框变化量跟随
  assert.deepEqual(rects.get('child'), { x: 160, y: 130, width: 100, height: 30 });
  // 默认控件保持原矩形
  assert.deepEqual(rects.get('fixed'), { x: 10, y: 10, width: 80, height: 24 });
});

test('锚定：computeWindowMinimumClientSize 只对拉伸控件产生客户区下限', () => {
  const minimum = computeWindowMinimumClientSize({
    width: 800,
    height: 600,
    borderStyle: 'normal-resizable',
    menuItems: undefined,
    controls: [
      // 仅 right 跟随不设限；固定控件与容器内控件（parentId）不产生窗口级约束。
      { id: 'a', type: 'Button', name: '靠右', x: 700, y: 10, width: 80, height: 24, properties: { anchor: 'right' } },
      { id: 'b', type: 'TextBox', name: '编辑框1', x: 100, y: 0, width: 300, height: 30, properties: { anchor: 'left,right' } },
      { id: 'v', type: 'ListBox', name: '列表1', x: 0, y: 60, width: 200, height: 400, properties: { anchor: 'top,bottom' } },
      { id: 'd', parentId: 'a', type: 'Button', name: '容器内', x: 0, y: 0, width: 600, height: 500, properties: { anchor: 'left,top,right,bottom' } }
    ]
  } as unknown as Parameters<typeof computeWindowMinimumClientSize>[0]);
  // left+right 宽 300 → 客户区最小 500；top+bottom 高 400 → 客户区最小 (600-28)-400=172。
  assert.equal(minimum.width, 500);
  assert.equal(minimum.height, 172);
});

test('锚定：isAnchorLayoutEnabledForProject 与生成器 family 门控（缺省零发射）', () => {
  const baseWindow = {
    id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口',
    width: 640, height: 480, background: '#202028', description: '', controls: [] as LingControl[]
  };
  const plainProject = { schemaVersion: 2, id: 'anchor-off', name: '无锚定', windows: [baseWindow] } as LingWindowProject;
  assert.equal(isAnchorLayoutEnabledForProject(plainProject), false);
  const anchoredProject: LingWindowProject = {
    schemaVersion: 2,
    id: 'anchor-on',
    name: '锚定演示',
    windows: [{
      ...baseWindow,
      controls: [{
        id: 'btn', type: 'Button', name: '按钮1', content: '确定',
        x: 400, y: 400, width: 120, height: 35, fontSize: 12,
        background: '#007ACC', foreground: '#ffffff', isEnabled: true, visibility: 'Visible',
        properties: { anchor: 'right,bottom' }
      }]
    }]
  };
  assert.equal(isAnchorLayoutEnabledForProject(anchoredProject), true);

  const source = `类 主窗口
    事件 创建完毕()
        调试输出("就绪")
    结束
结束类`;
  const flatten = (project: LingWindowProject) => generateLingCppNativeWin32Project(project, { lingCppSourceCode: source })
    .files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  // 无锚定项目：运行时重排/最小尺寸钳制整段零发射（零成本兜底），ControlSpec 字段仍在（核心结构）。
  const plainCpp = flatten(plainProject);
  assert.match(plainCpp, /int anchorMask;/u);
  assert.doesNotMatch(plainCpp, /void ApplyAnchorLayout_\(int newClientWidth/u);
  assert.doesNotMatch(plainCpp, /void CaptureAnchorLayout_\(\) \{/u);
  assert.doesNotMatch(plainCpp, /case WM_GETMINMAXINFO:/u);
  assert.doesNotMatch(plainCpp, /ApplyAnchorLayout_\(nextWidth, nextHeight\);/u);

  // 锚定项目：发射捕获/重排/MINMAXINFO/WM_SIZE 钩子，且 ControlSpec 掩码 = right|bottom = 12。
  const anchoredCpp = flatten(anchoredProject);
  assert.match(anchoredCpp, /struct AnchorLayoutEntry \{/u);
  assert.match(anchoredCpp, /void CaptureAnchorLayout_\(\) \{/u);
  assert.match(anchoredCpp, /void ApplyAnchorLayout_\(int newClientWidth, int newClientHeight\) \{/u);
  assert.match(anchoredCpp, /ApplyAnchorLayout_\(nextWidth, nextHeight\);/u);
  assert.match(anchoredCpp, /case WM_GETMINMAXINFO:/u);
  assert.match(anchoredCpp, /L"按钮1"[^\n]*, 12, L"" \}/u);
});

test('锚定：逐锚定组合 ControlSpec 掩码发射与工具栏豁免', () => {
  const source = `类 主窗口
    事件 创建完毕()
        调试输出("就绪")
    结束
结束类`;
  const buildControl = (id: string, name: string, anchor: string, type: LingControl['type'] = 'Button'): LingControl => ({
    id, type, name, content: '确定',
    x: 10, y: 10, width: 100, height: 30, fontSize: 12,
    background: '#007ACC', foreground: '#ffffff', isEnabled: true, visibility: 'Visible',
    properties: { anchor }
  } as LingControl);
  const flatten = (controls: LingControl[]) => generateLingCppNativeWin32Project({
    schemaVersion: 2,
    id: 'anchor-matrix',
    name: '锚定矩阵',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口', width: 800, height: 600, background: '#202028', description: '', controls }]
  }, { lingCppSourceCode: source }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  const matrix: Array<[string, string, number]> = [
    ['按钮A', 'left,right', ANCHOR_LEFT | ANCHOR_RIGHT],
    ['按钮B', 'top,bottom', ANCHOR_TOP | ANCHOR_BOTTOM],
    ['按钮C', 'left,top,right,bottom', ANCHOR_LEFT | ANCHOR_TOP | ANCHOR_RIGHT | ANCHOR_BOTTOM],
    ['按钮D', 'right', ANCHOR_RIGHT]
  ];
  const cpp = flatten(matrix.map(([name, anchor], index) => buildControl(`btn-${index}`, name, anchor)));
  for (const [name, , mask] of matrix) {
    assert.match(cpp, new RegExp(`L"${name}"[^\\n]*, ${mask}, L"" \\}`, 'u'), `${name} 应发射掩码 ${mask}`);
  }
  // 工具栏类型被豁免：即使带了 anchor 属性也不发射非零掩码、不启用锚定运行时。
  const toolBarCpp = flatten([buildControl('tb', '工具栏1', 'right,bottom', 'ToolBar')]);
  assert.doesNotMatch(toolBarCpp, /void ApplyAnchorLayout_\(int newClientWidth/u);
  assert.match(toolBarCpp, /L"ToolBar"[^\n]*, 0, L"" \}/u);
});

// ===== 窗口级等比缩放（布局系统二期：scaleContentWithWindow）=====

test('等比缩放：computeWindowScaledRects 因子与父链相对坐标缩放', () => {
  const group: LingControl = {
    id: 'group', type: 'GroupBox', name: '分组框1', content: '分组',
    x: 40, y: 40, width: 300, height: 200, fontSize: 12, background: '#111111', foreground: '#ffffff',
    isEnabled: true, visibility: 'Visible'
  } as LingControl;
  const child: LingControl = {
    id: 'child', parentId: 'group', type: 'Button', name: '按钮1', content: '确定',
    x: 60, y: 80, width: 100, height: 30, fontSize: 12, background: '#222222', foreground: '#ffffff',
    isEnabled: true, visibility: 'Visible'
  } as LingControl;
  const toolbar: LingControl = {
    id: 'tb', type: 'ToolBar', name: '工具栏1', content: '',
    x: 0, y: 0, width: 480, height: 34, fontSize: 12, background: '#333333', foreground: '#ffffff',
    isEnabled: true, visibility: 'Visible'
  } as LingControl;
  // 窗口 800×600（普通标题 → 客户区 800×572）；客户区拉到 1000×800：
  // factor = min(1000/800, 800/572) = 1.25（宽度受限）。
  const { factor, rects } = computeWindowScaledRects({
    width: 800, height: 600, borderStyle: 'normal-resizable', menuItems: undefined,
    controls: [group, child, toolbar]
  } as unknown as Parameters<typeof computeWindowScaledRects>[0], 1000, 800);
  assert.ok(Math.abs(factor - 1.25) < 1e-9, `因子应为 1.25，实际 ${factor}`);
  // 分组框：位置与尺寸整体 ×1.25
  assert.deepEqual(rects.get('group'), { x: 50, y: 50, width: 375, height: 250 });
  // 子控件：父新位置 (50,50) + 父内偏移 (20,40)×1.25 = (75,100)
  assert.deepEqual(rects.get('child'), { x: 75, y: 100, width: 125, height: 38 });
  // 工具栏豁免：保持基线矩形
  assert.deepEqual(rects.get('tb'), { x: 0, y: 0, width: 480, height: 34 });
});

test('等比缩放：窗口开关与生成器发射（互斥抑制锚定 + 混合项目分派）', () => {
  const source = `类 主窗口
    事件 创建完毕()
        调试输出("就绪")
    结束
结束类`;
  const buildWindow = (scale: boolean, anchor: boolean) => ({
    id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口',
    width: 800, height: 600, background: '#202028', description: '',
    ...(scale ? { scaleContentWithWindow: true } : {}),
    controls: [{
      id: 'btn', type: 'Button', name: '按钮1', content: '确定',
      x: 400, y: 400, width: 120, height: 35, fontSize: 12,
      background: '#007ACC', foreground: '#ffffff', isEnabled: true, visibility: 'Visible',
      ...(anchor ? { properties: { anchor: 'right,bottom' } } : {})
    }]
  } as LingWindowModel);
  const flatten = (window: LingWindowModel) => generateLingCppNativeWin32Project({
    schemaVersion: 2, id: 'scale-smoke', name: '等比缩放冒烟', windows: [window]
  }, { lingCppSourceCode: source }).files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');

  // 等比缩放窗口（控件残留 anchor 属性）：互斥生效——anchorMask 发射 0、锚定运行时不发射。
  const scaleCpp = flatten(buildWindow(true, true));
  assert.equal(isAnchorLayoutEnabledForProject({ schemaVersion: 2, id: 'x', name: 'x', windows: [buildWindow(true, true)] } as LingWindowProject), false);
  assert.match(scaleCpp, /void ApplyScaleLayout_\(int newClientWidth, int newClientHeight\) \{/u);
  assert.match(scaleCpp, /if \(spec_\.scaleContent\) ApplyScaleLayout_\(nextWidth, nextHeight\);/u);
  assert.doesNotMatch(scaleCpp, /void ApplyAnchorLayout_\(int newClientWidth/u);
  assert.doesNotMatch(scaleCpp, /L"按钮1"[^\n]*, 12, L"" \}/u);

  // 无等比缩放窗口：ApplyScaleLayout_ 零发射，WindowSpec 尾值 false。
  const plainCpp = flatten(buildWindow(false, false));
  assert.doesNotMatch(plainCpp, /void ApplyScaleLayout_\(int newClientWidth/u);
  assert.doesNotMatch(plainCpp, /if \(spec_\.scaleContent\)/u);

  // 混合项目无法用单窗口构造，改为直接验证双窗口项目：窗口A等比 + 窗口B锚定 → 分派 else。
  const mixedProject: LingWindowProject = {
    schemaVersion: 2, id: 'scale-mixed', name: '混合布局',
    windows: [
      { ...buildWindow(true, false), id: 'win-a', className: '缩放窗口' },
      { ...buildWindow(false, true), id: 'win-b', className: '锚定窗口', controls: [{ ...buildWindow(false, true).controls[0], id: 'btn-b', name: '按钮B' }] }
    ]
  };
  assert.equal(isAnchorLayoutEnabledForProject(mixedProject), true);
  const mixedCpp = generateLingCppNativeWin32Project(mixedProject, { lingCppSourceCode: source })
    .files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(mixedCpp, /void ApplyScaleLayout_\(int newClientWidth/u);
  assert.match(mixedCpp, /void ApplyAnchorLayout_\(int newClientWidth/u);
  assert.match(mixedCpp, /if \(spec_\.scaleContent\) ApplyScaleLayout_\(nextWidth, nextHeight\);\n\s*else ApplyAnchorLayout_\(nextWidth, nextHeight\);/u);
});

// ===== 布局面板（三/四期：FlowPanel + TablePanel）=====

test('布局面板：FlowPanel 流式算法（换行/行内对齐/垂直单列）', () => {
  const children = [
    { id: 'a', width: 100, height: 30 },
    { id: 'b', width: 100, height: 50 },
    { id: 'c', width: 100, height: 30 },
    { id: 'd', width: 100, height: 30 }
  ];
  // 面板 400×200、padding 8、hgap/vgap 8：内容宽 384 → 第 1 行 a+b(100+8+100=208) + c 超(316>384? 不，208+8+100=316 ≤ 384) → 三项都在第一行？100*3+16=316 ≤384 ✓，d 换行。
  const rects = computeFlowLayoutRects(400, 200, children, {
    orientation: 'horizontal', wrap: true, hgap: 8, vgap: 8, padding: 8, align: 'start'
  });
  assert.deepEqual(rects.get('a'), { id: 'a', x: 8, y: 8, width: 100, height: 30 });
  assert.deepEqual(rects.get('b'), { id: 'b', x: 116, y: 8, width: 100, height: 50 });
  assert.deepEqual(rects.get('c'), { id: 'c', x: 224, y: 8, width: 100, height: 30 });
  // d 换行：y = 8 + 行高50 + vgap8 = 66
  assert.deepEqual(rects.get('d'), { id: 'd', x: 8, y: 66, width: 100, height: 30 });
  // 行内垂直居中：align=center 时行 1 内 a/c 相对行高 50 居中 → y = 8 + 10 = 18
  const centered = computeFlowLayoutRects(400, 200, children, {
    orientation: 'horizontal', wrap: true, hgap: 8, vgap: 8, padding: 8, align: 'center'
  });
  assert.equal(centered.get('a')!.y, 18);
  assert.equal(centered.get('b')!.y, 8);
  // 垂直方向：单列顺序排，wrap 无换列语义
  const vertical = computeFlowLayoutRects(400, 200, children, {
    orientation: 'vertical', wrap: true, hgap: 8, vgap: 8, padding: 8, align: 'start'
  });
  assert.deepEqual(vertical.get('b'), { id: 'b', x: 8, y: 8 + 30 + 8, width: 100, height: 50 });
});

test('布局面板：TablePanel 轨道解析与格位（固定/星号/auto/跨列/自动填充）', () => {
  const children = [
    { id: 'a', width: 100, height: 30 },
    { id: 'b', width: 120, height: 40 },
    { id: 'c', width: 90, height: 20, tableCell: { row: 2, col: 1, colSpan: 2 } }
  ];
  const rects = computeTableLayoutRects(600, 200, children, {
    columns: ['150', '*', 'auto'],
    rows: ['auto', '60'],
    hgap: 10, vgap: 10, padding: 12
  });
  // 列 3 auto：单轨子控件中 col=2 只有 c 跨列不参与 → auto=0；
  // 星号列 2 = 600 - 24(padding) - 20(gaps) - 150(fixed) - 0(auto) = 406
  const a = rects.get('a')!;
  assert.equal(a.x, 12);
  assert.equal(a.y, 12);
  // 行 1 auto：max(a.h=30, b.h=40) = 40
  assert.equal(a.height, 40);
  assert.equal(rects.get('b')!.x, 12 + 150 + 10);
  assert.equal(rects.get('b')!.width, 406);
  // c 跨列 (row2,col1,span2)：x=12, 宽=150+10+406=566；行高 60
  const c = rects.get('c')!;
  assert.equal(c.x, 12);
  assert.equal(c.width, 150 + 10 + 406);
  assert.equal(c.y, 12 + 40 + 10);
  assert.equal(c.height, 60);
  // 全 auto 列：按子控件设计宽最大值
  const autoRects = computeTableLayoutRects(600, 200, [
    { id: 'x', width: 80, height: 20 },
    { id: 'y', width: 130, height: 20 }
  ], { columns: ['auto', 'auto'], rows: ['auto'], hgap: 6, vgap: 6, padding: 4 });
  assert.equal(autoRects.get('x')!.width, 80);
  assert.equal(autoRects.get('y')!.x, 4 + 80 + 6);
  assert.equal(autoRects.get('y')!.width, 130);
});

test('布局面板：控件注册与生成发射（family 门控/双触发点/格位编码/anchor 抑制）', () => {
  const definitions = getCreatableWin32ControlDefinitions().map(item => item.type);
  assert.ok(definitions.includes('FlowPanel'), 'FlowPanel 应在可创建控件清单');
  assert.ok(definitions.includes('TablePanel'), 'TablePanel 应在可创建控件清单');
  const flow = getWin32ControlsForModule('lingbuilder.win32.basic').find(item => item.type === 'FlowPanel');
  const table = getWin32ControlsForModule('lingbuilder.win32.basic').find(item => item.type === 'TablePanel');
  assert.equal(flow?.isContainer, true);
  assert.equal(table?.isContainer, true);

  const mkControl = (id: string, overrides: Record<string, unknown>): LingControl => ({
    id, type: 'Button', name: id, content: '确定',
    x: 0, y: 0, width: 100, height: 30, fontSize: 12,
    background: '#007ACC', foreground: '#ffffff', isEnabled: true, visibility: 'Visible',
    ...overrides
  } as LingControl);
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'panel-gen',
    name: '面板生成',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: '主窗口', title: '主窗口',
      width: 800, height: 600, background: '#202028', description: '',
      controls: [
        mkControl('panel', { type: 'FlowPanel', properties: { orientation: 'horizontal', wrap: true, hgap: 8, vgap: 8, padding: 8, align: 'start' } }),
        mkControl('b1', { parentId: 'panel', name: '流式按钮' }),
        mkControl('b2', { parentId: 'panel', name: '带锚按钮', properties: { anchor: 'right,bottom' } }),
        mkControl('tpanel', { type: 'TablePanel', properties: { columns: ['120', '*'], rows: ['40', 'auto'], hgap: 6, vgap: 6, padding: 10 } }),
        mkControl('c1', { parentId: 'tpanel', name: '格位框', properties: { tableCell: { row: 2, col: 1, colSpan: 2 } } }),
        mkControl('c2', { parentId: 'tpanel', name: '自动按钮' })
      ]
    }]
  };
  const source = `类 主窗口
    事件 创建完毕()
        调试输出("ok")
    结束
结束类`;
  const cpp = generateLingCppNativeWin32Project(project, { lingCppSourceCode: source })
    .files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.match(cpp, /void ApplyPanelLayout_\(\) \{/u);
  assert.match(cpp, /WireCompositeControls\(\); ApplyPanelLayout_\(\);/u);
  assert.match(cpp, /ApplyPanelLayout_\(\);\s*\n\s*if \(sizeBaselineReady_ && sizeChanged\)/u);
  assert.match(cpp, /L"flow", L"[^"]*horizontal[^"]*"/u);
  assert.match(cpp, /L"table", L"[^"]*120,\*,?[^"]*"/u);
  assert.match(cpp, /L"格位框"[^\n]*L"1:21:11:11:2" \}/u);
  // 面板子控件 anchor 被抑制（发射 0），且不虚启用锚定门控（面板子控件不算锚定参与者——
  // 这里项目里没有其他锚定控件，锚定运行时不应发射）。
  assert.doesNotMatch(cpp, /L"带锚按钮"[^\n]*, 12 \}/u);
  assert.doesNotMatch(cpp, /void ApplyAnchorLayout_\(int newClientWidth/u);
});
