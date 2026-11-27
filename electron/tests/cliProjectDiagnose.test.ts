import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  AiBridgeService,
  type AiBridgeLingCppDiagnostic,
  type AiBridgeLingCppDiagnosticsResult,
  type AiBridgeLingCppDiagnosticsServiceRequest
} from '../src/services/aiBridge/aiBridgeService';
import { AiBridgeServerOptions } from '../src/services/aiBridge/types';
import type { LingWindowProject } from '../src/services/windowDesigner/types';
import { WorkspacePathPolicyError } from '../src/services/workspace/workspacePathPolicy';

/**
 * CLI `project diagnose --request <json> --workspace <dir>` 的请求口径回归（2026-11-27，用户实测 README 第 12 条）。
 *
 * 入口是 AiBridgeService.getLingCppDiagnostics（cli.ts 的 diagnose 子命令把请求体原样交给它）。
 * 修复前它无条件 readFile(request.filePath)，请求体只传 {"projectId":"x"} 时抛出误导性的
 * 「WorkspacePathPolicyError: 路径不能为空或包含非法字符。」；而同样的请求体 project build 是成功的。
 * 现在没传 filePath 即按 project build（build.run）的请求口径做项目级诊断：
 *  - 源码集合与 build.run 同源（显式 lingCppSources 优先，否则读已注册项目磁盘上的全部 .lcpp）；
 *  - build 接受的可选字段 diagnose 同样接受，且走同一个校验函数（同一份中文报错）；
 *  - 非法路径（越界、非法字符）的拒绝原样保留。
 */

const PROJECT_ID = 'diagnose-demo';
const SOURCE_ROOT = `src/${PROJECT_ID}`;
const MAIN_PATH = `${SOURCE_ROOT}/MainWindow.lcpp`;
const LIBRARY_PATH = `${SOURCE_ROOT}/功能/文本工具.lcpp`;
const BROKEN_LIBRARY_PATH = `${SOURCE_ROOT}/功能/网络工具.lcpp`;
const FIXTURE_FILES = [MAIN_PATH, LIBRARY_PATH, BROKEN_LIBRARY_PATH];

const MAIN_SOURCE = '类 MainWindow\n    事件 创建完毕()\n        控件_设置文本(输出结果, "完成")\n    结束\n结束类\n';
const LIBRARY_SOURCE = '功能库 文本工具\n公开:\n  空 打招呼()\n    调试输出("你好")\n  结束\n结束功能库\n';
const BROKEN_LIBRARY_SOURCE = '功能库 网络工具\n公开:\n  空 出错()\n    这个命令根本不存在()\n  结束\n结束功能库\n';

const POLICY_EMPTY_PATH = '路径不能为空或包含非法字符。';
const POLICY_ABSOLUTE_PATH = '只接受相对于当前 LingBuilder 工作区的路径。';
const POLICY_OUTSIDE_WORKSPACE = '路径越界：只能访问当前 LingBuilder 工作区内的文件。';
const UNREGISTERED_PROJECT = `项目“ghost-project”未在解决方案（.lingbuilder/solution.json）中注册，无法读取磁盘设计器模型。`;

test('CLI project diagnose：请求体只传 projectId 时返回项目级诊断，不再抛 WorkspacePathPolicyError', async () => {
  const workspaceRoot = await createDiagnoseFixture();
  try {
    await withService(workspaceRoot, 'preview', async service => {
      const result = await service.getLingCppDiagnostics({ projectId: PROJECT_ID });

      assert.equal(result.ok, true);
      assert.equal(result.filePath, '', '项目级口径没有单一目标文件：顶层 filePath 保持为字段但取空串');
      assert.equal(result.designerContext.source, 'workspace', '只传 projectId 时设计器上下文来自工作区磁盘模型');
      assert.equal(result.designerContext.controlReferencesChecked, true);
      assert.ok(result.designerInventory, '项目级口径同样返回设计器组件清单');
      assert.equal(result.designerInventory.windows[0].className, 'MainWindow');
      assert.equal(result.codeOrganization.windowProject, true);
      assert.equal(result.projectHint?.projectId, PROJECT_ID);

      // 功能库文件里的未知命令必须被查出来，并且归到出错的那个文件。
      const broken = result.diagnostics.filter(diagnostic => diagnostic.filePath === BROKEN_LIBRARY_PATH);
      assert.ok(broken.length > 0, `功能库文件里的错误必须出现在项目级诊断中：${JSON.stringify(result.diagnostics)}`);
      assert.ok(broken.some(diagnostic => diagnostic.level === 'error'), JSON.stringify(broken));
      // 主窗口文件引用的控件在设计器模型里存在：不得出现任何诊断。
      assert.deepEqual(result.diagnostics.filter(diagnostic => diagnostic.filePath === MAIN_PATH), []);
    });
  } finally {
    await removeWorkspace(workspaceRoot);
  }
});

test('CLI project diagnose：项目级诊断的 JSON 字段集与单文件诊断一致，逐文件结果与单独诊断该文件相同', async () => {
  const workspaceRoot = await createDiagnoseFixture();
  try {
    await withService(workspaceRoot, 'preview', async service => {
      const project: AiBridgeLingCppDiagnosticsResult = await service.getLingCppDiagnostics({ projectId: PROJECT_ID });

      // 模型有窗口但 0 控件时才出现的项目级提示也覆盖到：换一个空模型的工作区单独验证（见下一用例）。
      // 这里先钉字段集：顶层字段与单文件诊断逐项相同，只多不少。
      const single = await service.getLingCppDiagnostics({ projectId: PROJECT_ID, filePath: MAIN_PATH });
      assert.deepEqual(Object.keys(project).sort(), Object.keys(single).sort());
      assert.deepEqual(Object.keys(project).sort(), [
        'codeOrganization', 'designerContext', 'designerInventory', 'diagnostics', 'filePath', 'moduleContextSummary', 'ok', 'projectHint'
      ]);

      // 单文件诊断（原行为）逐条不带 filePath，结构不变。
      assert.equal(single.diagnostics.some(diagnostic => 'filePath' in diagnostic), false);

      // 项目级诊断里带 filePath 的条目只能落在项目源码目录内。
      for (const diagnostic of project.diagnostics) {
        if (diagnostic.filePath === undefined) continue;
        assert.ok(diagnostic.filePath.startsWith(`${SOURCE_ROOT}/`), `诊断归属越出项目源码目录：${diagnostic.filePath}`);
      }

      // 逐文件等价：对任一文件，项目级诊断里「项目级提示 + 归属该文件的条目」== 单独诊断该文件的结果。
      for (const filePath of FIXTURE_FILES) {
        const alone = await service.getLingCppDiagnostics({ projectId: PROJECT_ID, filePath });
        const aloneKeys = alone.diagnostics.map(diagnosticKey).sort();
        const scopedKeys = project.diagnostics
          .filter(diagnostic => diagnostic.filePath === undefined || diagnostic.filePath === filePath)
          .map(diagnosticKey)
          .sort();
        assert.deepEqual(scopedKeys, aloneKeys, `项目级诊断对 ${filePath} 的结果必须与单独诊断该文件相同`);
      }
      // 每个带归属的条目只出现一次，不会被重复计入别的文件。
      const attributed = project.diagnostics.filter(diagnostic => diagnostic.filePath !== undefined);
      assert.equal(new Set(attributed.map(diagnostic => `${diagnostic.filePath}:${diagnosticKey(diagnostic)}`)).size, attributed.length);
    });
  } finally {
    await removeWorkspace(workspaceRoot);
  }
});

test('CLI project diagnose：不归属文件的项目级提示只报一次且不带 filePath', async () => {
  const workspaceRoot = await createWorkspace();
  try {
    // 模型有窗口但 0 控件 → lingcpp-designer-controls-empty 是项目级提示，与具体文件无关。
    const emptyModel = createDesignerProject(PROJECT_ID);
    emptyModel.windows[0].controls = [];
    await writeDesignerModel(workspaceRoot, emptyModel);
    await registerProject(workspaceRoot, PROJECT_ID);
    await writeWorkspaceFile(workspaceRoot, MAIN_PATH, MAIN_SOURCE.replace('控件_设置文本(输出结果, "完成")', '调试输出("启动")'));
    await writeWorkspaceFile(workspaceRoot, LIBRARY_PATH, LIBRARY_SOURCE);

    await withService(workspaceRoot, 'preview', async service => {
      const project = await service.getLingCppDiagnostics({ projectId: PROJECT_ID });
      const emptyNotices = project.diagnostics.filter(diagnostic => diagnostic.id === 'lingcpp-designer-controls-empty');
      assert.equal(emptyNotices.length, 1, `项目级提示只报一次：${JSON.stringify(project.diagnostics)}`);
      assert.equal('filePath' in emptyNotices[0], false, '项目级提示不归属任何文件');
      assert.match(emptyNotices[0].message, /画布是空白/u);
      assert.equal(
        project.diagnostics.filter(diagnostic => diagnostic.level === 'error' && diagnostic.filePath !== undefined).length,
        0,
        '0 控件模型下主文件不引用控件：不得误报控件引用错误'
      );
    });
  } finally {
    await removeWorkspace(workspaceRoot);
  }
});

test('CLI project diagnose：单文件口径下非法路径仍然被拒绝（越界、绝对路径、非法字符、空路径）', async () => {
  const workspaceRoot = await createDiagnoseFixture();
  try {
    await withService(workspaceRoot, 'preview', async service => {
      const cases: Array<{ label: string; filePath: unknown; code: string; message: string }> = [
        { label: '相对路径越出工作区', filePath: '../outside.lcpp', code: 'OUTSIDE_WORKSPACE', message: POLICY_OUTSIDE_WORKSPACE },
        { label: '工作区绝对路径', filePath: 'C:\\Windows\\win.ini', code: 'INVALID_PATH', message: POLICY_ABSOLUTE_PATH },
        { label: '含 NUL 非法字符', filePath: 'bad\u0000name.lcpp', code: 'INVALID_PATH', message: POLICY_EMPTY_PATH },
        // 显式传了空串 / null 属于「请求体给了非法值」，不按「没给」处理，照旧拒绝。
        { label: '显式空串', filePath: '', code: 'INVALID_PATH', message: POLICY_EMPTY_PATH },
        { label: '显式 null', filePath: null, code: 'INVALID_PATH', message: POLICY_EMPTY_PATH }
      ];
      for (const item of cases) {
        const error = await captureRejection(() => service.getLingCppDiagnostics({ projectId: PROJECT_ID, filePath: item.filePath } as never));
        assert.ok(error instanceof WorkspacePathPolicyError, `${item.label}：必须是 WorkspacePathPolicyError，实际 ${error?.name}：${error?.message}`);
        assert.equal(error.code, item.code, item.label);
        assert.equal(error.message, item.message, item.label);
      }

      // 工作区内不存在的文件仍给出带工作区路径的中文指引（wrapWorkspaceUnreachableError），不被项目级口径吞掉。
      const missing = await captureRejection(() => service.getLingCppDiagnostics({ projectId: PROJECT_ID, filePath: `${SOURCE_ROOT}/不存在.lcpp` }));
      assert.match(missing.message, new RegExp(`^工作区中不存在「${SOURCE_ROOT}/不存在\\.lcpp」。当前 AI Bridge 工作区是 `, 'u'));
    });
  } finally {
    await removeWorkspace(workspaceRoot);
  }
});

test('CLI project diagnose：未注册项目、缺 projectId 时报错，且与 project build 是同一份报错', async () => {
  const workspaceRoot = await createDiagnoseFixture();
  try {
    // 未注册项目：build 与 diagnose 同一份报错（requireRegisteredProject 是唯一出口）。
    await assertSameRejectionAsBuild(workspaceRoot, { projectId: 'ghost-project' }, /^项目“ghost-project”未在解决方案/u);
    const diagnoseUnregistered = await captureRejection(() => withService(
      workspaceRoot,
      'preview',
      service => service.getLingCppDiagnostics({ projectId: 'ghost-project' })
    ));
    assert.equal(diagnoseUnregistered.message, UNREGISTERED_PROJECT);

    // 什么都没给：两边都给出「需要 … 二者之一」的中文指引，diagnose 的文案点名自己的工具名与可用字段。
    const neither = await captureRejection(() => withService(workspaceRoot, 'preview', service => service.getLingCppDiagnostics({})));
    assert.match(neither.message, /^lingbuilder\.lingcpp\.diagnostics 需要 filePath（诊断单个文件）或 projectId（按已注册项目诊断整个项目）二者之一；推荐只传 projectId。$/u);
    const buildNeither = await captureRejection(() => withService(workspaceRoot, 'yolo', service => service.buildRun({ run: false, approved: true })));
    assert.match(buildNeither.message, /^lingbuilder\.build\.run 需要 project（完整设计器模型）或 projectId/u);
  } finally {
    await removeWorkspace(workspaceRoot);
  }
});

test('CLI project diagnose：请求体带 project build 支持的可选字段时同样接受，校验与 build.run 同源', async () => {
  const workspaceRoot = await createDiagnoseFixture();
  // 同名项目、不同内容的第二个工作区：请求体里即使写了 workspacePath / workspace 也必须被忽略，工作区只来自启动参数。
  const otherRoot = await createWorkspace();
  try {
    const otherProjectId = PROJECT_ID;
    await registerProject(otherRoot, otherProjectId);
    await writeWorkspaceFile(otherRoot, `${SOURCE_ROOT}/MainWindow.lcpp`, '类 MainWindow\n结束类\n');
    await writeWorkspaceFile(otherRoot, `${SOURCE_ROOT}/功能/文本工具.lcpp`, '功能库 文本工具\n公开:\n  空 出错()\n    另一个工作区的坏命令()\n  结束\n结束功能库\n');

    await withService(workspaceRoot, 'preview', async service => {
      // ① project（build 字段名）= 显式设计器模型，与 designerProject 同义；diagnose 原生的 designerProject 优先。
      const callerModel = createDesignerProject(PROJECT_ID, '调用方模型');
      const viaProjectField = await service.getLingCppDiagnostics({ projectId: PROJECT_ID, project: callerModel });
      assert.equal(viaProjectField.designerContext.source, 'caller');

      const nativeModel = createDesignerProject(PROJECT_ID, '原生字段模型');
      const bothModels = await service.getLingCppDiagnostics({ projectId: PROJECT_ID, project: callerModel, designerProject: nativeModel });
      assert.equal(bothModels.designerContext.source, 'caller');
      assert.equal(bothModels.designerInventory?.windows[0].title, nativeModel.windows[0].title, 'designerProject 与 project 同时出现时原生字段优先');

      // 只传 project（不给 projectId）时项目 ID 取模型自身的 id，与 build.run 同口径。
      const modelOnly = await service.getLingCppDiagnostics({ project: createDesignerProject(PROJECT_ID, '只传模型') });
      assert.equal(modelOnly.ok, true);

      // 单文件口径（传了 filePath）下 project 同样生效：字段语义不随口径变化。
      const singleWithProject = await service.getLingCppDiagnostics({ projectId: PROJECT_ID, filePath: MAIN_PATH, project: callerModel });
      assert.equal(singleWithProject.designerContext.source, 'caller');
      assert.equal(singleWithProject.filePath, MAIN_PATH);

      // ② 非对象 project：与 build.run 同一份报错（assertDesignerProjectShape），单文件口径下同样先校验。
      for (const badProject of ['not-an-object', ['not', 'an', 'object']]) {
        await assertSameRejectionAsBuild(workspaceRoot, { projectId: PROJECT_ID, project: badProject }, /^project 必须是 JSON object，收到 (?:string|array)。/u);
      }
      await assertSameRejectionAsBuild(
        workspaceRoot,
        { projectId: PROJECT_ID, filePath: MAIN_PATH, project: 'not-an-object' },
        /^project 必须是 JSON object，收到 string。/u,
        'single-file + project:string'
      );

      // ③ activeWindowId、run、approved 是 build 的字段：diagnose 接受但无语义（不报错）。
      const withBuildOnlyFields = await service.getLingCppDiagnostics({ projectId: PROJECT_ID, activeWindowId: 'no-such-window', run: false, approved: true } as never);
      assert.equal(withBuildOnlyFields.ok, true);
      assert.deepEqual(withBuildOnlyFields.diagnostics, (await service.getLingCppDiagnostics({ projectId: PROJECT_ID })).diagnostics);

      // ④ projectId 首尾空白：与 build.run 一样 trim。
      assert.equal((await service.getLingCppDiagnostics({ projectId: `  ${PROJECT_ID}  ` })).ok, true);

      // ⑤ workspacePath / workspace 不是 build 接受的字段（工作区只来自 --workspace）：diagnose 同样忽略。
      const withWorkspaceOverride = await service.getLingCppDiagnostics({
        projectId: PROJECT_ID,
        workspacePath: otherRoot,
        workspace: otherRoot
      } as never);
      assert.equal(
        withWorkspaceOverride.diagnostics.some(diagnostic => diagnostic.message.includes('另一个工作区的坏命令')),
        false,
        '请求体里的 workspacePath / workspace 不得改变 diagnose 的工作区'
      );
      assert.ok(withWorkspaceOverride.diagnostics.some(diagnostic => diagnostic.filePath === BROKEN_LIBRARY_PATH));
    });
  } finally {
    await removeWorkspace(workspaceRoot);
    await removeWorkspace(otherRoot);
  }
});

test('CLI project diagnose：显式 lingCppSources 是权威源码集合，路径校验与 build.run 同一份', async () => {
  const workspaceRoot = await createDiagnoseFixture();
  try {
    await withService(workspaceRoot, 'preview', async service => {
      // 显式集合只有主文件：磁盘上的坏功能库不参与诊断（build 同样只构建显式集合）。
      const explicit = await service.getLingCppDiagnostics({
        projectId: PROJECT_ID,
        lingCppSources: [{ filePath: MAIN_PATH, sourceCode: MAIN_SOURCE }]
      });
      assert.equal(explicit.diagnostics.some(diagnostic => diagnostic.filePath === BROKEN_LIBRARY_PATH), false);
      assert.equal(explicit.diagnostics.length, 0, JSON.stringify(explicit.diagnostics));

      // 显式集合里的错误同样按文件归属报出。
      const explicitBroken = await service.getLingCppDiagnostics({
        projectId: PROJECT_ID,
        lingCppSources: [
          { filePath: MAIN_PATH, sourceCode: MAIN_SOURCE },
          { filePath: LIBRARY_PATH, sourceCode: '功能库 文本工具\n公开:\n  空 出错()\n    显式集合里的坏命令()\n  结束\n结束功能库\n' }
        ]
      });
      assert.ok(explicitBroken.diagnostics.some(diagnostic => diagnostic.filePath === LIBRARY_PATH && diagnostic.level === 'error'));

      // 空数组等价于没传：回落到项目磁盘源码（与 build.run 一致）。
      const emptySources = await service.getLingCppDiagnostics({ projectId: PROJECT_ID, lingCppSources: [] });
      assert.ok(emptySources.diagnostics.some(diagnostic => diagnostic.filePath === BROKEN_LIBRARY_PATH));
    });

    // 非法路径：diagnose 与 build.run 抛出逐字相同的报错（同一条 resolveLingCppProjectSources 校验）。
    const unsafeCases: Array<{ label: string; sources: Array<{ filePath: string; sourceCode: string }>; pattern: RegExp }> = [
      { label: '.. 相对越界', sources: [{ filePath: '../evil.lcpp', sourceCode: '' }], pattern: /^项目源码路径不安全：\.\.\/evil\.lcpp$/u },
      { label: '绝对路径', sources: [{ filePath: 'C:/evil.lcpp', sourceCode: '' }], pattern: /^项目源码路径不安全：C:\/evil\.lcpp$/u },
      { label: '非 .lcpp 文件', sources: [{ filePath: `${SOURCE_ROOT}/x.txt`, sourceCode: '' }], pattern: /^项目源码路径不安全：/u },
      {
        label: '别的项目的源码目录',
        sources: [{ filePath: 'src/other-project/x.lcpp', sourceCode: '' }],
        pattern: /^项目源码路径不属于当前项目源码目录：src\/other-project\/x\.lcpp（本项目 sourceRoot = src\/diagnose-demo）。/u
      }
    ];
    for (const item of unsafeCases) {
      await assertSameRejectionAsBuild(workspaceRoot, { projectId: PROJECT_ID, lingCppSources: item.sources }, item.pattern, item.label);
    }
  } finally {
    await removeWorkspace(workspaceRoot);
  }
});

test('CLI project diagnose：build 口径的 lingCppSourceFilePath + lingCppSourceCode 等价于单文件诊断', async () => {
  const workspaceRoot = await createDiagnoseFixture();
  try {
    await withService(workspaceRoot, 'preview', async service => {
      const inlineSource = '功能库 网络工具\n公开:\n  空 出错()\n    内联源码里的坏命令()\n  结束\n结束功能库\n';
      const inline = await service.getLingCppDiagnostics({
        projectId: PROJECT_ID,
        lingCppSourceFilePath: LIBRARY_PATH,
        lingCppSourceCode: inlineSource
      });
      // 顶层 filePath 回显 lingCppSourceFilePath；诊断的是内联源码而不是磁盘上的文本工具。
      assert.equal(inline.filePath, LIBRARY_PATH);
      assert.ok(inline.diagnostics.some(diagnostic => diagnostic.message.includes('内联源码里的坏命令')), JSON.stringify(inline.diagnostics));
      assert.equal(inline.diagnostics.some(diagnostic => diagnostic.message.includes('这个命令根本不存在')), false, '显式内联源码不得混入磁盘上其它文件的诊断');

      // 没给 lingCppSourceFilePath 时用生成器的兜底名 source.lcpp。
      const unnamed = await service.getLingCppDiagnostics({ projectId: PROJECT_ID, lingCppSourceCode: inlineSource });
      assert.equal(unnamed.filePath, 'source.lcpp');

      // lingCppSources 优先级高于 lingCppSourceCode（生成器 normalizeProjectSources 的顺序）。
      const sourcesWin = await service.getLingCppDiagnostics({
        projectId: PROJECT_ID,
        lingCppSources: [{ filePath: LIBRARY_PATH, sourceCode: LIBRARY_SOURCE }],
        lingCppSourceCode: inlineSource
      });
      assert.equal(sourcesWin.filePath, '', '给了 lingCppSources 就按项目级口径走');
      assert.equal(sourcesWin.diagnostics.some(diagnostic => diagnostic.message.includes('内联源码里的坏命令')), false);

      // sourceCode（diagnose 原生字段）没有 filePath 就不知道属于哪个文件：明确报错而不是静默忽略。
      const orphan = await captureRejection(() => service.getLingCppDiagnostics({ projectId: PROJECT_ID, sourceCode: inlineSource }));
      assert.match(orphan.message, /^lingbuilder\.lingcpp\.diagnostics 的 sourceCode 必须与 filePath 同时传入/u);
    });
  } finally {
    await removeWorkspace(workspaceRoot);
  }
});

test('CLI project diagnose：只诊断目标项目的源码，windows-dll 项目没有设计器模型也能诊断', async () => {
  const workspaceRoot = await createDiagnoseFixture();
  try {
    // 同一工作区里的第二个项目：它的坏文件不得混进目标项目的诊断（项目文件归属隔离）。
    await registerProject(workspaceRoot, 'other-project', { sourceRoot: 'src/other-project' });
    await writeWorkspaceFile(workspaceRoot, 'src/other-project/MainWindow.lcpp', '类 MainWindow\n结束类\n');
    await writeWorkspaceFile(workspaceRoot, 'src/other-project/功能/坏库.lcpp', '功能库 坏库\n公开:\n  空 出错()\n    隔离用坏命令()\n  结束\n结束功能库\n');

    // windows-dll 模板项目按设计不携带设计器模型：build.run 给合成零窗口模型，diagnose 走 designer-optional，不得抛错。
    await registerProject(workspaceRoot, 'dll-project', { type: 'windows-dll' });
    await writeWorkspaceFile(workspaceRoot, 'src/dll-project/入口.lcpp', '公开 启动()\n    调试输出("dll")\n结束\n');

    await withService(workspaceRoot, 'preview', async service => {
      const target = await service.getLingCppDiagnostics({ projectId: PROJECT_ID });
      assert.equal(
        target.diagnostics.some(diagnostic => diagnostic.filePath?.startsWith('src/other-project/') || diagnostic.message.includes('隔离用坏命令')),
        false,
        '别的项目的文件不得进入目标项目的诊断'
      );

      const dll = await service.getLingCppDiagnostics({ projectId: 'dll-project' });
      assert.equal(dll.ok, true);
      assert.equal(dll.designerContext.source, 'none');
      assert.equal(dll.designerContext.controlReferencesChecked, false);
      assert.ok(dll.diagnostics.some(diagnostic => diagnostic.id === 'lingcpp-designer-context-missing'), JSON.stringify(dll.diagnostics));
      assert.equal(dll.diagnostics.some(diagnostic => diagnostic.id === 'lingcpp-project-sources-empty'), false);
    });
  } finally {
    await removeWorkspace(workspaceRoot);
  }
});

test('CLI project diagnose：已注册项目没有任何 .lcpp 源码时点名「没有检查任何文件」，不伪装成零问题', async () => {
  const workspaceRoot = await createWorkspace();
  try {
    await registerProject(workspaceRoot, PROJECT_ID);
    await writeDesignerModel(workspaceRoot, createDesignerProject(PROJECT_ID));

    await withService(workspaceRoot, 'preview', async service => {
      const result = await service.getLingCppDiagnostics({ projectId: PROJECT_ID });
      assert.equal(result.ok, true);
      const empty = result.diagnostics.find(diagnostic => diagnostic.id === 'lingcpp-project-sources-empty');
      assert.ok(empty, JSON.stringify(result.diagnostics));
      assert.equal(empty.level, 'warning');
      assert.match(empty.message, new RegExp(`^项目“${PROJECT_ID}”没有可诊断的 \\.lcpp 源码（源码目录 ${SOURCE_ROOT} 下未找到 \\.lcpp 文件`, 'u'));
      assert.equal('filePath' in empty, false);
    });
  } finally {
    await removeWorkspace(workspaceRoot);
  }
});

test('CLI project diagnose：模块公开常量冲突与文件无关，项目级诊断只报一次且不归属文件', async () => {
  const workspaceRoot = await createDiagnoseFixture();
  try {
    await installConstantModule(workspaceRoot, 'diagnose.module.a');
    await installConstantModule(workspaceRoot, 'diagnose.module.b');
    await enableProjectModules(workspaceRoot, ['diagnose.module.a', 'diagnose.module.b']);

    await withService(workspaceRoot, 'preview', async service => {
      const project = await service.getLingCppDiagnostics({ projectId: PROJECT_ID });
      const conflicts = project.diagnostics.filter(diagnostic => diagnostic.message.includes('重复公开常量 共享常量'));
      assert.equal(conflicts.length, 1, `模块冲突只报一次：${JSON.stringify(project.diagnostics.map(diagnostic => [diagnostic.filePath, diagnostic.message]))}`);
      assert.equal(conflicts[0].level, 'error');
      assert.equal('filePath' in conflicts[0], false, '模块冲突不归属任何文件');
    });
  } finally {
    await removeWorkspace(workspaceRoot);
  }
});

// ---------- 夹具与断言辅助 ----------

type Permission = AiBridgeServerOptions['permission'];

async function createWorkspace(): Promise<string> {
  return await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-cli-project-diagnose-'));
}

async function removeWorkspace(workspaceRoot: string): Promise<void> {
  await fs.rm(workspaceRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

async function writeWorkspaceFile(workspaceRoot: string, relativePath: string, content: string): Promise<void> {
  const target = path.join(workspaceRoot, ...relativePath.split('/'));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, 'utf8');
}

function createDesignerProject(projectId: string, title = '诊断演示'): LingWindowProject {
  return {
    schemaVersion: 2,
    id: projectId,
    name: projectId,
    resources: [],
    windows: [{
      id: 'main',
      fileName: 'MainWindow.xml',
      className: 'MainWindow',
      title,
      width: 640,
      height: 480,
      background: '#ffffff',
      description: '',
      controls: [{
        id: 'btn-status',
        type: 'Button',
        name: '输出结果',
        content: '待命',
        width: 120,
        height: 32,
        x: 20,
        y: 30,
        fontSize: 12,
        background: '#ffffff',
        foreground: '#000000',
        isEnabled: true,
        visibility: 'Visible',
        properties: {}
      }]
    }]
  };
}

async function writeDesignerModel(workspaceRoot: string, project: LingWindowProject): Promise<void> {
  await writeWorkspaceFile(workspaceRoot, `.lingbuilder/projects/${project.id}/window-designer.json`, `${JSON.stringify(project, null, 2)}\n`);
}

/** 在测试工作区 solution.json 中注册项目（与 aiBridge.test.ts 的 registerSolutionProject 同形）。 */
async function registerProject(
  workspaceRoot: string,
  projectId: string,
  options: { sourceRoot?: string; type?: string } = {}
): Promise<void> {
  const solutionPath = path.join(workspaceRoot, '.lingbuilder', 'solution.json');
  let solution: Record<string, unknown> = {
    schemaVersion: 2,
    id: 'cli-project-diagnose-solution',
    name: 'CLI project diagnose 测试解决方案',
    startupProjectId: projectId,
    projects: [] as unknown[]
  };
  try {
    solution = JSON.parse(await fs.readFile(solutionPath, 'utf8')) as Record<string, unknown>;
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error;
  }
  const projects = Array.isArray(solution.projects) ? [...solution.projects as Record<string, unknown>[]] : [];
  projects.push({
    id: projectId,
    name: projectId,
    type: options.type ?? 'visual-cpp',
    sourceRoot: options.sourceRoot ?? `src/${projectId}`,
    configRoot: `config/${projectId}`,
    designerPath: `.lingbuilder/projects/${projectId}/window-designer.json`
  });
  solution.projects = projects;
  if (!solution.startupProjectId) solution.startupProjectId = projectId;
  await fs.mkdir(path.dirname(solutionPath), { recursive: true });
  await fs.writeFile(solutionPath, `${JSON.stringify(solution, null, 2)}\n`, 'utf8');
}

/** 标准夹具：一个窗口项目（带 1 个按钮的设计器模型）+ 主窗口文件 + 一个正常功能库 + 一个含未知命令的功能库。 */
async function createDiagnoseFixture(): Promise<string> {
  const workspaceRoot = await createWorkspace();
  await writeDesignerModel(workspaceRoot, createDesignerProject(PROJECT_ID));
  await registerProject(workspaceRoot, PROJECT_ID);
  await writeWorkspaceFile(workspaceRoot, MAIN_PATH, MAIN_SOURCE);
  await writeWorkspaceFile(workspaceRoot, LIBRARY_PATH, LIBRARY_SOURCE);
  await writeWorkspaceFile(workspaceRoot, BROKEN_LIBRARY_PATH, BROKEN_LIBRARY_SOURCE);
  return workspaceRoot;
}

async function installConstantModule(workspaceRoot: string, moduleId: string): Promise<void> {
  const manifest = {
    schemaVersion: 2,
    id: moduleId,
    name: moduleId,
    version: '1.0.0',
    category: '其他',
    description: 'CLI project diagnose 模块冲突夹具。',
    contributes: {
      constants: [{ name: '共享常量', type: '整数型', value: 1, description: '两个模块重复公开的同名常量。' }]
    },
    targets: [{
      id: 'windows-msvc-win32',
      platform: 'windows',
      arch: 'win32',
      toolchain: 'msvc',
      includeDirs: [],
      headers: [],
      libs: [],
      runtimeFiles: []
    }]
  };
  await writeWorkspaceFile(workspaceRoot, `.lingbuilder/modules/${moduleId}/lingbuilder.module.json`, `${JSON.stringify(manifest, null, 2)}\n`);
}

async function enableProjectModules(workspaceRoot: string, moduleIds: string[]): Promise<void> {
  await writeWorkspaceFile(
    workspaceRoot,
    `.lingbuilder/projects/${PROJECT_ID}/project-modules.json`,
    `${JSON.stringify({ schemaVersion: 1, enabledModuleIds: moduleIds, pinnedVersions: {} }, null, 2)}\n`
  );
}

function createOptions(workspaceRoot: string, permission: Permission): AiBridgeServerOptions {
  return { workspaceRoot, host: '127.0.0.1', port: 0, token: 'test-token', permission, allowRemote: false, enableMcp: false };
}

/** 建服务、跑用例、无论成败都 shutdown（回收受控进程与构建协调器）。 */
async function withService<T>(
  workspaceRoot: string,
  permission: Permission,
  run: (service: AiBridgeService) => Promise<T>
): Promise<T> {
  const service = new AiBridgeService(createOptions(workspaceRoot, permission), {
    // 对照 build.run 的报错只需要它走到参数校验；万一校验意外放行也不允许真的进入编译。
    detectCompiler: async () => { throw new Error('cliProjectDiagnose 测试夹具不允许进入真实构建阶段。'); }
  });
  try {
    return await run(service);
  } finally {
    await service.shutdown();
  }
}

async function captureRejection(run: () => Promise<unknown>): Promise<Error> {
  try {
    await run();
  } catch (error: unknown) {
    return error instanceof Error ? error : new Error(String(error));
  }
  throw new Error('预期调用被拒绝，但它成功了。');
}

/**
 * 同一个请求体分别交给 diagnose（getLingCppDiagnostics）与 project build（buildRun）：
 * 两者都必须被拒绝，且报错文本逐字相同（同一份校验、同一份中文报错）。
 */
async function assertSameRejectionAsBuild(
  workspaceRoot: string,
  body: Record<string, unknown>,
  pattern: RegExp,
  label = JSON.stringify(body)
): Promise<void> {
  const diagnoseError = await captureRejection(() => withService(
    workspaceRoot,
    'preview',
    service => service.getLingCppDiagnostics(body as unknown as AiBridgeLingCppDiagnosticsServiceRequest)
  ));
  const buildError = await captureRejection(() => withService(
    workspaceRoot,
    'yolo',
    service => service.buildRun({ ...body, run: false, approved: true } as never)
  ));
  assert.match(diagnoseError.message, pattern, `diagnose 报错不符合预期（${label}）`);
  assert.match(buildError.message, pattern, `build 报错不符合预期（${label}）`);
  assert.equal(diagnoseError.message, buildError.message, `diagnose 与 build 的报错必须是同一份（${label}）`);
}

function diagnosticKey(diagnostic: AiBridgeLingCppDiagnostic): string {
  return [diagnostic.id, diagnostic.line, diagnostic.level, diagnostic.message, diagnostic.codeSnippet, diagnostic.suggestion].join('\u0000');
}
