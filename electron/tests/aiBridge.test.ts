import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import { AiBridgeService, type AiBridgeProcessManager } from '../src/services/aiBridge/aiBridgeService';
import { IDE_VERSION_ENV, IDE_VERSION_UNKNOWN, resolveIdeVersion, resetIdeVersionCacheForTest } from '../src/services/aiBridge/ideVersion';
import { createProjectBuildCoordinator } from '../src/services/tasks/projectBuildCoordinator';
import { createAiBridgeRouter } from '../src/services/aiBridge/httpRoutes';
import { createAiBridgeMcpHttpGateway, createAiBridgeMcpProtocolServer } from '../src/services/aiBridge/mcpServer';
import { areDesignerProjectsEquivalent, getWorkspaceEditProposal } from '../src/services/lingCpp/aiEditService';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { AiBridgeServerOptions } from '../src/services/aiBridge/types';
import {
  isServerSessionAuthorized,
  resolveServerRuntimeConfig
} from '../src/services/server/serverRuntime';
import { WorkspacePathPolicy } from '../src/services/workspace/workspacePathPolicy';
import { decodeTextFile, encodeTextFile } from '../src/services/files/textFileService';
import { collectBridgeWriteOrigins, readBridgeWriteStampEntries } from '../src/services/files/bridgeWriteStampService';
import { createProjectFileVersion } from '../src/services/files/projectFilePersistenceService';
import type { LingWindowProject } from '../src/services/windowDesigner/types';
import { ModuleAccessService } from '../src/services/modules/moduleAccessService';
import { adaptModuleAccessGateForBridge, createModuleAccessGate } from '../src/services/aiBridge/moduleAccessGate';
import { normalizeWindowDesignerState } from '../src/services/windowDesigner/windowDesignerService';

test('AI Bridge HTTP rejects missing or invalid token', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview', 'secret-token'));
  const app = express();
  app.use(express.json());
  app.use('/api/ai-bridge', createAiBridgeRouter(service, 'secret-token'));
  const server = await listen(app);
  try {
    const baseUrl = `http://127.0.0.1:${server.port}/api/ai-bridge`;
    const unauthorized = await fetch(`${baseUrl}/health`);
    assert.equal(unauthorized.status, 401);
    const queryToken = await fetch(`${baseUrl}/health?token=secret-token`);
    assert.equal(queryToken.status, 401);
    const bodyToken = await fetch(`${baseUrl}/files/read`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'secret-token', filePath: 'README.md' })
    });
    assert.equal(bodyToken.status, 401);

    const authorized = await fetch(`${baseUrl}/health`, {
      headers: { authorization: 'Bearer secret-token' }
    });
    assert.equal(authorized.status, 200);
    const body = await authorized.json() as { ok: boolean; permission: string; ideVersion: string };
    assert.equal(body.ok, true);
    assert.equal(body.permission, 'preview');
    assert.equal(body.ideVersion, resolveIdeVersion(), 'health 必须回报 IDE 版本（外部 AI 兼容性判断与问题报告的依据）');
  } finally {
    await server.close();
  }
});

test('AI Bridge router requires a non-empty independent token', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview', ''));
  assert.throws(
    () => createAiBridgeRouter(service, ''),
    /非空独立 token/
  );
});

test('AI Bridge MCP uses the official SDK and strict tool schemas', async () => {
  const source = await fs.readFile(new URL('../src/services/aiBridge/mcpServer.ts', import.meta.url), 'utf8');
  assert.match(source, /@modelcontextprotocol\/sdk\/server/u);
  assert.match(source, /additionalProperties:\s*false/u);
  assert.match(source, /CallToolRequestSchema/u);
});

test('AI Bridge shared MCP HTTP authenticates clients, exposes tools, and reports activity', async () => {
  const workspaceRoot = await createTempWorkspace();
  await fs.writeFile(path.join(workspaceRoot, 'README.md'), 'LingBuilder MCP shared transport', 'utf8');
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview', 'shared-mcp-secret-token'));
  const gateway = createAiBridgeMcpHttpGateway(service, 'shared-mcp-secret-token');
  const app = express();
  app.use(express.json());
  app.use('/api/ai-bridge/mcp', gateway.router);
  const server = await listen(app);
  const endpoint = `http://127.0.0.1:${server.port}/api/ai-bridge/mcp`;
  try {
    assert.equal((await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
    const client = new Client({ name: 'lingbuilder-test-client', version: '1.0.0' }, { capabilities: {} });
    const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: { headers: { Authorization: 'Bearer shared-mcp-secret-token' } }
    });
    await client.connect(transport);
    const serverInfo = client.getServerVersion();
    assert.equal(serverInfo?.name, 'lingbuilder-ai-bridge');
    assert.equal(serverInfo?.version, resolveIdeVersion(), 'MCP serverInfo 必须动态回报 IDE 版本，不得停留在硬编码旧值');
    assert.notEqual(serverInfo?.version, '0.6.6', '历史上硬编码的 0.6.6 已废弃，出现它说明版本解析退化了');
    const tools = await client.listTools();
    assert.equal(tools.tools.length, 26);
    assert.ok(tools.tools.some(tool => tool.name === 'lingbuilder.installer.export'), '缺少安装包导出 MCP 工具（2026-10-12 起 24 个）');
    const workspaceOpenTool = tools.tools.find(tool => tool.name === 'lingbuilder.workspace.open');
    assert.ok(workspaceOpenTool, '缺少 lingbuilder.workspace.open 工具（2026-11-23 起 26 个）');
    assert.ok(((workspaceOpenTool?.inputSchema as any)?.required || []).includes('workspacePath'), 'workspace.open 必须要求 workspacePath');
    assert.match(String(workspaceOpenTool?.description || ''), /独立实例/u, 'workspace.open 描述必须说明是独立实例新窗口');
    assert.match(String(workspaceOpenTool?.description || ''), /不会静默创建目录/u, 'workspace.open 描述必须说明路径不存在时报错');
    assert.match(String(workspaceOpenTool?.description || ''), /approved=true/u, 'workspace.open 描述必须说明 preview 模式需确认');
    const installerTool = tools.tools.find(tool => tool.name === 'lingbuilder.installer.export');
    assert.ok((installerTool?.inputSchema as any)?.required?.includes('projectId'), 'installer.export 必须要求 projectId');
    assert.match(String(installerTool?.description || ''), /DLL/u, 'installer.export 描述必须说明 DLL 项目拒绝');
    const installerSchema = (installerTool?.inputSchema as any)?.properties || {};
    assert.ok(installerSchema.bundleVcRedist, 'installer.export 二期必须暴露 bundleVcRedist（捆绑 VC++ 运行库链装）');
    assert.ok(installerSchema.useProjectIcon, 'installer.export 二期必须暴露 useProjectIcon（安装器图标）');
    assert.deepEqual(installerSchema.installMode?.enum, ['auto', 'perMachine', 'perUser'], 'installer.export installMode 必须是三态枚举');
    assert.ok(tools.tools.some(tool => tool.name === 'lingbuilder.file.read'));
    assert.ok(tools.tools.some(tool => tool.name === 'lingbuilder.project.create'));
    for (const moduleName of ['lingbuilder.module.scaffold', 'lingbuilder.module.writeFiles', 'lingbuilder.module.validate', 'lingbuilder.module.pack', 'lingbuilder.module.installPreview', 'lingbuilder.module.install']) {
      assert.ok(tools.tools.some(tool => tool.name === moduleName), `缺少 MCP 模块工具：${moduleName}`);
    }
    const scaffoldTool = tools.tools.find(tool => tool.name === 'lingbuilder.module.scaffold');
    assert.ok((scaffoldTool?.inputSchema as any)?.properties?.id, 'module.scaffold 必须要求模块 ID');
    // 模块创作通道与欢迎页「新建模块」对称（2026-09-20）：MCP 骨架同样支持分类与说明写进清单。
    assert.ok((scaffoldTool?.inputSchema as any)?.properties?.category, 'module.scaffold 必须支持可选 category');
    assert.ok((scaffoldTool?.inputSchema as any)?.properties?.description, 'module.scaffold 必须支持可选 description');
    assert.match(String(scaffoldTool?.description || ''), /欢迎页/u, 'module.scaffold 描述必须说明与欢迎页新建模块同源');
    const moduleInstallTool = tools.tools.find(tool => tool.name === 'lingbuilder.module.install');
    const moduleInstallRequired = (moduleInstallTool?.inputSchema as any)?.required || [];
    assert.ok(moduleInstallRequired.includes('previewId') && moduleInstallRequired.includes('projectId'), 'module.install 必须要求 previewId 与 projectId');
    const projectCreateTool = tools.tools.find(tool => tool.name === 'lingbuilder.project.create');
    assert.ok((projectCreateTool?.inputSchema as any)?.properties?.templateId?.enum?.includes('new-emoji-fbro-browser-shell'));
    assert.ok((projectCreateTool?.inputSchema as any)?.properties?.templateId?.enum?.includes('sqlite-crud-window'));
    assert.deepEqual((projectCreateTool?.inputSchema as any)?.properties?.outputType?.enum, ['exe', 'dll'], 'project.create 必须暴露 outputType（外部 AI 创建 DLL 输出项目的唯一入口）');
    // 项目图片资源导入工具（2026-10-15，issue#IKM2YV 后开放给外部 AI）。
    const importImageTool = tools.tools.find(tool => tool.name === 'lingbuilder.project.importImage');
    assert.ok(importImageTool, '缺少 lingbuilder.project.importImage 工具（2026-10-15 起 25 个）');
    const importImageRequired = (importImageTool?.inputSchema as any)?.required || [];
    assert.ok(importImageRequired.includes('projectId') && importImageRequired.includes('sourcePath'), 'project.importImage 必须要求 projectId 与 sourcePath');
    assert.ok((importImageTool?.inputSchema as any)?.properties?.approved !== undefined, 'project.importImage 必须暴露 approved 权限门禁参数');
    assert.match(String(importImageTool?.description || ''), /approved=true/u, 'project.importImage 描述必须说明 preview 模式需确认');
    assert.match(String(importImageTool?.description || ''), /PNG\/JPEG\/BMP\/GIF\/TIFF\/ICO/u, 'project.importImage 描述必须写明支持的图片格式');
    assert.ok(tools.tools.some(tool => tool.name === 'lingbuilder.module.info'), '缺少 lingbuilder.module.info 工具');
    assert.ok(tools.tools.some(tool => tool.name === 'lingbuilder.build.stop'), '缺少 lingbuilder.build.stop 工具');
    assert.ok(tools.tools.some(tool => tool.name === 'lingbuilder.run.wait'), '缺少 lingbuilder.run.wait 工具');
    assert.ok(tools.tools.some(tool => tool.name === 'lingbuilder.run.log'), '缺少 lingbuilder.run.log 工具');
    assert.ok(String(client.getInstructions() || '').includes('lingbuilder.project.create'), 'MCP 服务器必须提供窗口应用工作流 instructions');
    assert.match(String(client.getInstructions() || ''), /功能库/u, 'instructions 必须引导外部 AI 按功能库拆分代码，避免单文件大杂烩');
    assert.match(String(client.getInstructions() || ''), /designerInventory/u, 'instructions 必须告知外部 AI 组件表来自 designerInventory');
    assert.match(String(client.getInstructions() || ''), /codeOrganization/u, 'instructions 必须告知外部 AI 拆分时机以 codeOrganization 为准');
    assert.match(String(client.getInstructions() || ''), /功能代码/u, 'instructions 必须把“功能代码/功能性代码”口语映射为功能库');
    assert.match(String(client.getInstructions() || ''), /功能\/.*目录下.*分类建子目录/u, 'instructions 必须写明功能库统一放 功能/ 目录且可按分类建子目录（2026-10-08 文件夹整理同步）');
    assert.match(String(client.getInstructions() || ''), /父目录自动创建/u, 'instructions 必须告知 edit.propose 写嵌套功能库路径时父目录自动创建');
    assert.match(String(client.getInstructions() || ''), /lingcpp-designer-controls-empty/u, 'instructions 必须告知“看不到任何组件”的根因诊断');
    assert.match(String(client.getInstructions() || ''), /Pro 专享命令/u, 'instructions 必须包含 Pro 专享命令写作口径');
    assert.match(String(client.getInstructions() || ''), /文本_倒序/u, 'instructions 必须点名首个 Pro 专享命令 文本_倒序');
    assert.match(String(client.getInstructions() || ''), /FBro_启用无头模式/u, 'instructions 必须告知 FBro 无头开关为生成期烘焙且运行期不可切换');
    assert.match(String(client.getInstructions() || ''), /FBro_实例等待加载超时/u, 'instructions 必须给出控制台无消息泵时的同步句柄命令族口径');
    assert.match(String(client.getInstructions() || ''), /CEF3网络_发起请求/u, 'instructions 必须给出 CEF3 纯协议请求族标准流程');
    assert.match(String(client.getInstructions() || ''), /Accept-Encoding/u, 'instructions 必须写明 Chromium 正文不解压、需要 identity 请求头');
    assert.match(String(client.getInstructions() || ''), /设置TLS指纹/u, 'instructions 必须给出方案B TLS 指纹客户端口径');
    assert.match(String(client.getInstructions() || ''), /curl-impersonate/u, 'instructions 必须写明仿真运行时与档案支持范围');
    assert.match(String(client.getInstructions() || ''), /FBro网络_取下载数据事件/u, 'instructions 必须给出 FBro 纯协议同能力（下载块事件领取）');
    assert.match(String(client.getInstructions() || ''), /FBro异步请求_取响应对象/u, 'instructions 必须给出 FBro 纯协议同能力（响应对象读取）');
    assert.match(String(client.getInstructions() || ''), /FBro网络_取下载块/u, 'instructions 必须给出 FBro 纯协议同能力（下载块一次性取回）');
    assert.match(String(client.getInstructions() || ''), /FBroVIP_实例应用指纹JSON/u, 'instructions 必须给出 FBro 指纹浏览器纯代码多开链与实例级指纹命令');
    assert.match(String(client.getInstructions() || ''), /没有名字带「创建」的命令/u, 'instructions 必须写明 FBro 弹独立顶层窗＝后台创建+实例打开原生UI 两步链的反误解红线');
    assert.match(String(client.getInstructions() || ''), /FBro 浏览器创建形态总览/u, 'instructions 必须给出 FBro 四种创建入口形态总览（控件嵌入/动态区域/后台无窗口/独立顶层弹窗）');
    assert.match(String(client.getInstructions() || ''), /四种创建入口/u, 'instructions 必须写明创建形态总览覆盖四种入口');
    assert.match(String(client.getInstructions() || ''), /FBro_实例设置窗口边界\(弹窗, X, Y, 宽, 高\)/u, 'instructions 必须给出 FBro 弹窗位置/尺寸控制命令口径');
    assert.match(String(client.getInstructions() || ''), /FBro_实例取窗口边界JSON\(弹窗\)/u, 'instructions 必须给出 FBro 弹窗边界回读命令');
    assert.match(String(client.getInstructions() || ''), /FBro_实例取窗口句柄\(弹窗\)/u, 'instructions 必须给出 FBro 弹窗顶层 HWND 查询命令');
    assert.match(String(client.getInstructions() || ''), /CEF3_置实例窗口边界\(实例编号, 左, 顶, 宽, 高\)/u, 'instructions 必须给出 CEF3 弹窗窗口边界命令口径（多开平铺）');
    assert.match(String(client.getInstructions() || ''), /CEF3_取实例窗口边界JSON/u, 'instructions 必须给出 CEF3 弹窗边界回读命令（物理像素，键名同 win32 窗口_取边界JSON）');
    assert.match(String(client.getInstructions() || ''), /CEF3_取实例窗口句柄/u, 'instructions 必须给出 CEF3 弹窗原生 HWND 查询命令');
    assert.match(String(client.getInstructions() || ''), /与 CEF3_创建区域 的 DIP 语义刻意不同/u, 'instructions 必须写明 CEF3 弹窗物理像素与区域 DIP 的对比红线');
    assert.match(String(client.getInstructions() || ''), /LB_CEF3_BrowserSetWindowBounds/u, 'instructions 必须写明 CEF3 弹窗定位能力依赖新 SDK 标记与物化门槛拦截');
    assert.match(String(client.getInstructions() || ''), /虚拟内核必须与 UA 声称的 Chrome 大版本一致/u, 'instructions 必须写明内核开关随 UA 版本钳位 116~135，写死真实内核会被检测标红');
    assert.match(String(client.getInstructions() || ''), /timeZone\{hour,minute,name,standardName\}/u, 'instructions 必须写明指纹 JSON 是桥 schema（时区键形态）');
    assert.match(String(client.getInstructions() || ''), /键名错＝没设/u, 'instructions 必须警示 UI 形状键被静默跳过、应用成功不等于生效');
    assert.match(String(client.getInstructions() || ''), /隐藏自动化要传 false/u, 'instructions 必须写明 webdriver 虚拟值语义（传 true 反而暴露）');
    assert.match(String(client.getInstructions() || ''), /clearAllData:true 清空该档案全部数据/u, 'instructions 必须写明 clearAllData 只用于槽位重置、多开保登录态不要发');
    assert.match(String(client.getInstructions() || ''), /语言一致性红线/u, 'instructions 必须写明 mainAcceptLanguage/languages/acceptLanguages 三键同源裸逗号列表红线');
    assert.match(String(client.getInstructions() || ''), /裸单标签 Accept-Language/u, 'instructions 必须警示只发首标签会出站裸单标签头、被检测站判语言不匹配');
    assert.match(String(client.getInstructions() || ''), /LINGBUILDER_FBRO_ACCEPT_LANGUAGE/u, 'instructions 必须写明桥 2.9.6 进程默认语言 env 覆盖口（无 VIP 修正出站 Accept-Language）');
    assert.match(String(client.getInstructions() || ''), /LINGBUILDER_FBRO_LOCALE/u, 'instructions 必须写明进程默认区域 env 覆盖口 LINGBUILDER_FBRO_LOCALE');
    assert.match(String(client.getInstructions() || ''), /缓存目录语义/u, 'instructions 必须写明 FBro 缓存目录被收进内核根缓存 Temp<N> 数据窗格的语义（2026-10-29 桥 2.9.5）');
    assert.match(String(client.getInstructions() || ''), /profile-<名>-<路径哈希>/u, 'instructions 必须写明根外绝对路径重定位为稳定哈希目录、跨重启同目录');
    assert.match(String(client.getInstructions() || ''), /桥自动把历史档案迁入新根/u, 'instructions 必须写明内核换 Temp<N> 根时桥自动迁移登录态');
    assert.match(String(client.getInstructions() || ''), /缓存目录传空串＝全局共享档案/u, 'instructions 必须警示缓存目录传空＝全局共享档案，防关联多开禁止传空');
    assert.match(String(client.getInstructions() || ''), /二维码模块（lingbuilder\.qrcode）写作口径/u, 'instructions 必须给出二维码模块写作口径条目');
    assert.match(String(client.getInstructions() || ''), /二维码_生成\(内容, 纠错级别, 边长像素, 空白边模块数\)/u, 'instructions 必须给出二维码生成标准调用形态');
    assert.match(String(client.getInstructions() || ''), /不要自己估容量/u, 'instructions 必须写明版本自动选择、禁止外部估算容量');
    assert.match(String(client.getInstructions() || ''), /二维码_自检\(\) 是生成\+识别闭环自检/u, 'instructions 必须引导写二维码代码前先跑闭环自检');
    assert.match(String(client.getInstructions() || ''), /二维码_识别取修复码字数\(结果\) 如实上报/u, 'instructions 必须写明修复码字数如实上报口径');
    assert.match(String(client.getInstructions() || ''), /module\.scaffold/u, 'instructions 必须告知外部 AI 模块创作入口与六步链');
    assert.match(String(client.getInstructions() || ''), /module-build/u, 'instructions 必须说明欢迎页新建/打开的模块以开发源形式位于 module-build');
    assert.match(String(client.getInstructions() || ''), /无需重新打包安装/u, 'instructions 必须说明开发源模块改动即时生效、不要建议重复安装');
    assert.match(String(client.getInstructions() || ''), /流程控制语法/u, 'instructions 必须给出 .lcpp 流程控制语法速览条目');
    assert.match(String(client.getInstructions() || ''), /如果真\(条件\)…如果真结束/u, 'instructions 必须写明如果真不带否则的单条件分支形态');
    assert.match(String(client.getInstructions() || ''), /计次循环首\(次数\[, 计次变量\]\)…计次循环尾\(\)（从 1 计数）/u, 'instructions 必须写明计次循环从 1 计数与可选计次变量');
    assert.match(String(client.getInstructions() || ''), /跳出循环（break）、继续循环（continue，老写法 到循环尾 等价）/u, 'instructions 必须写明跳出/继续循环及到循环尾等价写法');
    assert.match(String(client.getInstructions() || ''), /尝试…捕获\(错误信息\)…最终…尝试结束/u, 'instructions 必须写明尝试捕获最终完整形态');
    assert.match(String(client.getInstructions() || ''), /禁止用 @ 内联 C\+\+ 的 if\/for\/while\/try/u, 'instructions 必须禁止用内联 C++ 原生流程语句规避中文流程语句');
    assert.match(String(client.getInstructions() || ''), /《LingBuilder AI 规则手册\.md》/u, 'instructions 必须引导外部 AI 用 file.read 读工作区根规则手册');
    assert.match(String(client.getInstructions() || ''), /3\.1 控制流参数与闭合规则/u, 'instructions 必须点名规则手册的控制流细则章节');
    assert.match(String(client.getInstructions() || ''), /手写\/修改窗口布局的坐标红线/u, 'instructions 必须给出设计器布局坐标红线条目（2026-10-15 定案）');
    assert.match(String(client.getInstructions() || ''), /客户区高度算成 window\.height − 标题栏高/u, 'instructions 必须写明客户区高度按标题栏扣减（普通 28/窄 20/无边框 0）');
    assert.match(String(client.getInstructions() || ''), /y \+ 控件高度 ≤ 窗口声明高度 − 标题栏高/u, 'instructions 必须给出控件 y 越界判别式');
    assert.match(String(client.getInstructions() || ''), /手写 y=536 的控件必被裁掉/u, 'instructions 必须保留 560/532/536 实例锚点');
    assert.match(String(client.getInstructions() || ''), /不会自动停靠窗口底部/u, 'instructions 必须钉住 StatusBar 不自动停靠、贴底要自己算 y 的红线');
    assert.match(String(client.getInstructions() || ''), /lingbuilder\.project\.importImage/u, 'instructions 必须给出项目图片资源导入工具口径（2026-10-15）');
    assert.match(String(client.getInstructions() || ''), /时钟「周期到期」处理器必须在源码类里声明同名方法/u, 'instructions 必须写明时钟 periodHandler 与源码同名方法成对出现（2026-10-24 单份定义契约）');
    assert.match(String(client.getInstructions() || ''), /new_emoji 后端不支持时钟组件/u, 'instructions 必须写明 NE 后端时钟生成前阻断（2026-10-24）');
    // 收费模块授权门禁口径（2026-11-25）：只读工具不硬拦、报错稳定前缀与分类处置、禁止绕过红线。
    assert.match(String(client.getInstructions() || ''), /收费模块授权未通过/u, 'instructions 必须给出收费模块拒绝报错的稳定前缀');
    assert.match(String(client.getInstructions() || ''), /只读与提案类工具（lingcpp\.diagnostics、edit\.propose、modules\.list）不拦截/u, 'instructions 必须写明只读与提案类工具不被收费模块授权硬拦');
    assert.match(String(client.getInstructions() || ''), /moduleAuthorization/u, 'instructions 必须说明 moduleAuthorization 字段语义');
    assert.match(String(client.getInstructions() || ''), /宿主启动时未取得授权/u, 'instructions 必须保留代理不可达的关键词识别');
    assert.match(String(client.getInstructions() || ''), /等 3 秒以上重试同一操作/u, 'instructions 必须给出换发超时的时序处置');
    assert.match(String(client.getInstructions() || ''), /禁止绕过红线/u, 'instructions 必须给出被门禁拒绝后的禁止绕过红线（2026-11-25）');
    assert.match(String(client.getInstructions() || ''), /不要改用你自带的文件工具去写 \.lcpp、window-designer\.json、project-modules\.json、solution\.json/u, 'instructions 必须点名禁止绕过时不得直接写盘的文件');
    assert.doesNotMatch(String(client.getInstructions() || ''), /或直接写 window-designer\.json 时必读/u, '第 27 条不得再把直接写 window-designer.json 当作常规路径');
  assert.match(String(client.getInstructions() || ''), /Word_从JSON生成报告/u, 'instructions 必须给出 Word 报告生成主入口（2026-10-24 批次1）');
  assert.match(String(client.getInstructions() || ''), /PDF_转Word文本流/u, 'instructions 必须给出 PDF 转口径与文本流定位（2026-10-24 批次2）');
  assert.match(String(client.getInstructions() || ''), /PDF_外部文档转PDF/u, 'instructions 必须给出 Office/WPS 外部转换链（2026-10-24 批次2）');
  assert.match(String(client.getInstructions() || ''), /OpenCV_读下一帧/u, 'instructions 必须给出视频帧直连图像链口径（2026-10-24 批次3）');
  assert.match(String(client.getInstructions() || ''), /lingbuilder\.barcode/u, 'instructions 必须给出一维条码模块口径（2026-10-24 批次4）');
  assert.match(String(client.getInstructions() || ''), /lingbuilder\.op/u, 'instructions 必须给出 OP 后台图色模块选型（2026-10-24 批次5）');
  assert.match(String(client.getInstructions() || ''), /后台_绑定窗口/u, 'instructions 必须给出后台绑定标准链路');
  assert.match(String(client.getInstructions() || ''), /硬件级键鼠驱动注入模块（lingbuilder\.interception/u, 'instructions 必须给出 Interception 硬件级键鼠模块选型条目（2026-12-03）');
  assert.match(String(client.getInstructions() || ''), /拦截驱动_待重启生效/u, 'instructions 必须写明驱动三态检测与待重启语义');
  assert.match(String(client.getInstructions() || ''), /硬件键盘_注入粘贴文本/u, 'instructions 必须写明中文文本注入唯一通道（剪贴板+Ctrl+V）');
  assert.match(String(client.getInstructions() || ''), /禁止用于在线游戏/u, 'instructions 必须写明反作弊检测红线');
  assert.match(String(client.getInstructions() || ''), /拦截_启动过滤\(句柄, 拦截键盘, 拦截鼠标\)/u, 'instructions 必须给出拦截/改写二期命令口径');
  assert.match(String(client.getInstructions() || ''), /默认透传/u, 'instructions 必须写明拦截默认透传红线');
  assert.match(String(client.getInstructions() || ''), /项目C\+\+源码库\.lcpp/u, 'instructions 必须给出 C++ 源码库声明文件路径（2026-10-27 批次）');
  assert.match(String(client.getInstructions() || ''), /= C\+\+函数名/u, 'instructions 必须写明源码库命令的 ASCII 函数名映射语法');
  assert.match(String(client.getInstructions() || ''), /字节集返回必须按值返回/u, 'instructions 必须写明字节集按值返回的 ABI 口径');
  assert.match(String(client.getInstructions() || ''), /处理器 进度回调\(整数型 序号, 文本型 阶段\)/u, 'instructions 必须给出源码库回调参数内联签名语法（v2）');
  assert.match(String(client.getInstructions() || ''), /类 计数器 = Counter/u, 'instructions 必须给出源码库类句柄化语法（v2）');
  assert.match(String(client.getInstructions() || ''), /初始化器抢跑/u, 'instructions 必须钉住类句柄流的声明提升陷阱');
  assert.match(String(client.getInstructions() || ''), /回传 逻辑型/u, 'instructions 必须给出回调非空返回语法（v3）');
  assert.match(String(client.getInstructions() || ''), /整数型\[\] 求和/u, 'instructions 必须给出一维数组参数语法（v3）');
  assert.match(String(client.getInstructions() || ''), /异常 = 捕获/u, 'instructions 必须给出异常捕获模式与取错误命令（v3）');
  assert.match(String(client.getInstructions() || ''), /命名空间 = xxx/u, 'instructions 必须给出源码库命名空间语法（v4）');
  assert.match(String(client.getInstructions() || ''), /类块不支持命名空间/u, 'instructions 必须钉住命名空间的类边界（v4）');
  assert.match(String(client.getInstructions() || ''), /局部 计数器 对象 = 0/u, 'instructions 必须给出类类型化局部变量语法（v5）');
  assert.match(String(client.getInstructions() || ''), /结构体 点 = Point/u, 'instructions 必须给出源码库结构体块语法（v6）');
  assert.match(String(client.getInstructions() || ''), /const Point&/u, 'instructions 必须钉住结构体参数期望签名 const&（v6）');
  assert.match(String(client.getInstructions() || ''), /点_创建\(\)/u, 'instructions 必须给出结构体访问器命令族（v6）');
  assert.match(String(client.getInstructions() || ''), /结构体库内作用域/u, 'instructions 必须钉住结构体库内作用域红线（v6）');
  assert.match(String(client.getInstructions() || ''), /#include "CppSourceLibraries\.h"/u, 'instructions 必须给出无头文件库用户源码 include 契约（v6）');
  assert.match(String(client.getInstructions() || ''), /界面线程/u, 'instructions 必须给出跨线程封送声明语法（v6.2）');
  assert.match(String(client.getInstructions() || ''), /封送\+`回传 类型` 同现是声明期中文阻断/u, 'instructions 必须钉住封送禁非空返回红线（v6.2）');
  assert.match(String(client.getInstructions() || ''), /载荷=参数值拷贝快照/u, 'instructions 必须钉住封送载荷快照语义（v6.2）');
  assert.match(String(client.getInstructions() || ''), /第三方 \.h 头文件接入工作流/u, 'instructions 必须给出第三方 .h 头文件接入工作流（v7）');
  assert.match(String(client.getInstructions() || ''), /legacyEncodingDecoded/u, 'instructions 必须说明 file.read 旧编码自动解码标注（v7）');
  assert.match(String(client.getInstructions() || ''), /ASCII 薄包装头/u, 'instructions 必须给出中文名符号的 ASCII 薄包装配方（v7）');
  assert.match(String(client.getInstructions() || ''), /一行 shim \.cpp/u, 'instructions 必须说明头文件库函数命令的 shim 源码要求（v7）');
  assert.match(String(client.getInstructions() || ''), /自动转码为 UTF-8 副本/u, 'instructions 必须说明物化期 GBK/GB18030 自动转码口径（v7）');
  assert.match(String(client.getInstructions() || ''), /纯类库可只有「头文件 =」不带「源码 =」/u, 'instructions 必须钉住纯类库免源码边界（v7）');
  assert.match(String(client.getInstructions() || ''), /必须 ASCII 标识符，中文 C\+\+ 符号声明期中文诊断拒绝/u, 'instructions 必须钉住中文 C++ 符号名硬墙（v7）');
  assert.match(String(client.getInstructions() || ''), /颜色一律 RRGGBB/u, 'instructions 必须钉住 RRGGBB 颜色红线（大漠迁移）');
  assert.match(String(client.getInstructions() || ''), /右下边界是开区间/u, 'instructions 必须钉住截图开区间红线');
  assert.match(String(client.getInstructions() || ''), /后台_找图全部/u, 'instructions 必须给出多模板命中区分口径');
  assert.match(String(client.getInstructions() || ''), /兼容大漠 dm\.txt 字库/u, 'instructions 必须给出字库兼容与 OCR 选型边界');
    assert.match(String(client.getInstructions() || ''), /重名自动追加 -2 后缀/u, 'instructions 必须写明图片重名的去冲突后缀行为');
    assert.match(String(client.getInstructions() || ''), /EdgeView_创建无头实例/u, 'instructions 必须告知 EdgeView 隐窗伪无头形态与截图边界');
    assert.match(String(client.getInstructions() || ''), /CDP_启动浏览器/u, 'instructions 必须告知 CDP 真无头形态与回收/错误读取口径');
    assert.match(String(client.getInstructions() || ''), /CDP_开始串流/u, 'instructions 必须告知 CDP 画面串流命令与帧落盘口径');
    assert.match(String(client.getInstructions() || ''), /CDP_开始堆快照/u, 'instructions 必须告知 CDP 性能长任务命令族');
    assert.match(String(client.getInstructions() || ''), /CDP_停止任务/u, 'instructions 必须给出 CPU/覆盖率/追踪任务的停止落盘口径');
    assert.match(String(client.getInstructions() || ''), /CDP_执行回放\(回放,页面,&完成\)/u, 'instructions 必须给出 CDP 录制回放执行器签名与失败即中止口径');
    assert.match(String(client.getInstructions() || ''), /自动采集为结构化步骤/u, 'instructions 必须写明 CDP 录制期间模块命令自动采集步骤');
    assert.match(String(client.getInstructions() || ''), /Tracing 是浏览器级单例/u, 'instructions 必须钉住 Tracing 浏览器级单例红线');
    assert.match(String(client.getInstructions() || ''), /CEF3_创建无头浏览器/u, 'instructions 必须给出 CEF3 官方 OSR 第四形态的创建签名');
    assert.match(String(client.getInstructions() || ''), /CEF3无头_取主框架/u, 'instructions 必须给出无头取内容的框架句柄链路');
    assert.match(String(client.getInstructions() || ''), /不创建任何窗口/u, 'instructions 必须声明 CEF3 无头不创建任何窗口（官方 OSR）');
    assert.match(String(client.getInstructions() || ''), /截图未开放/u, 'instructions 必须声明 CEF3 无头一期截图未开放');
    assert.doesNotMatch(String(client.getInstructions() || ''), /隐藏窗口|移出桌面|后台窗口/u, 'instructions 禁止出现「建真窗口再藏」类话术');
    assert.match(String(client.getInstructions() || ''), /#常量名/u, 'instructions 必须告知模块公开常量用 #常量名 引用（contributes.constants 消费链）');
    assert.match(String(client.getInstructions() || ''), /窗口_取自身句柄/u, 'instructions 必须告知纯 Win32 窗口项目取自身 HWND 的唯一入口');
    assert.match(String(client.getInstructions() || ''), /窗口_设置自身标题/u, 'instructions 必须给出免句柄的当前窗口标题读写命令');
    assert.match(String(client.getInstructions() || ''), /禁止用 窗口_按标题查找/u, 'instructions 必须钉住「不得按设计器标题反查自身句柄」红线');
    assert.match(String(client.getInstructions() || ''), /FBro_创建区域/u, 'instructions 必须给出三内核动态内嵌区域选型（FBro_创建区域 走普通 Win32 模块，不依赖 new_emoji）');
    assert.match(String(client.getInstructions() || ''), /CEF3_创建区域/u, 'instructions 必须列出 CEF3_创建区域 内嵌选型');
    assert.match(String(client.getInstructions() || ''), /EdgeView_创建区域/u, 'instructions 必须列出 EdgeView_创建区域 内嵌选型');
    assert.match(String(client.getInstructions() || ''), /EdgeView_置区域位置/u, 'instructions 必须给出留边距区域用 置区域位置 在「大小被改变」同步几何的口径');
    assert.match(String(client.getInstructions() || ''), /窗口_取事件宽度\/高度 在普通 Win32 窗口项目返回设计器逻辑坐标/u, 'instructions 必须写明事件尺寸的坐标口径（逻辑 DIP，防双重缩放）');
    assert.match(String(client.getInstructions() || ''), /铺满整个窗口的区域实例才随窗口自动拉伸/u, 'instructions 必须写明 EdgeView 区域实例的 autoStretch 判定（缩放白屏修复口径）');
    assert.match(String(client.getInstructions() || ''), /NE元素_设置鼠标光标/u, 'instructions 必须告知 new_emoji 元素级光标命令与光标形状取值');
    assert.match(String(client.getInstructions() || ''), /NE表格_设置悬停行颜色/u, 'instructions 必须告知表格行悬停由 DLL 原生跟踪、禁止手工换行刷色');
    assert.match(String(client.getInstructions() || ''), /NE表格_设置悬停列/u, 'instructions 必须告知可点单元格列的悬停变色+手型命令');
    assert.match(String(client.getInstructions() || ''), /NE按钮_设置悬停三态色/u, 'instructions 必须告知按钮悬停/按下交互态配色命令与换肤重下红线');
    assert.match(String(client.getInstructions() || ''), /outputType="dll"/u, 'instructions 必须给出 DLL 输出的 project.create outputType 路径');
    assert.match(String(client.getInstructions() || ''), /extern "C" \+ __stdcall/u, 'instructions 必须钉住 DLL 导出的 stdcall 约定');
    assert.match(String(client.getInstructions() || ''), /exports\.def 以无装饰名进导出表/u, 'instructions 必须说明 ASCII 导出名单经 exports.def 无装饰导出（易语言可直接按名声明）');
    assert.match(String(client.getInstructions() || ''), /英文\/拼音名且项目按 32 位/u, 'instructions 必须钉住易语言调用的英文导出名与 32 位构建红线');
    assert.match(String(client.getInstructions() || ''), /windows-dll.*获取接口版本|获取接口版本.*windows-dll/u, 'instructions 必须说明 windows-dll 模板的能力边界（仅获取接口版本映射）');
    assert.match(String(client.getInstructions() || ''), /禁止再调 run\.wait/u, 'instructions 必须钉住 DLL 项目没有运行入口的红线');
    assert.match(String(client.getInstructions() || ''), /LINGBUILDER_MSBUILD_PATH/u, 'instructions 必须告知 MSBuild 缺失时的环境变量修法');
    assert.ok(String(client.getInstructions() || '').includes('零内嵌 C++'), 'instructions 必须给出零内嵌 C++ 的文本与文件能力口径');
    assert.match(String(client.getInstructions() || ''), /文本_填充右边/u, 'instructions 必须列出定宽填充族命令');
    assert.match(String(client.getInstructions() || ''), /显示列数/u, 'instructions 必须写明定宽填充的目标宽度是显示列数（全角 2 列）');
    assert.match(String(client.getInstructions() || ''), /文本_连接/u, 'instructions 必须给出数组合并命令');
    assert.match(String(client.getInstructions() || ''), /忽略末尾空段/u, 'instructions 必须写明文本_分割 的末尾空段语义与开关');
    assert.match(String(client.getInstructions() || ''), /文件_取最新文件/u, 'instructions 必须给出取最新文件的命令入口');
    assert.match(String(client.getInstructions() || ''), /文件_取错误/u, 'instructions 必须告知文件时间失败原因用 文件_取错误 读取');
    assert.match(String(client.getInstructions() || ''), /全局 文本型 名称/u, 'instructions 必须给出功能库缓存的项目全局变量写法');
    assert.match(String(client.getInstructions() || ''), /字节集_到十六进制文本/u, 'instructions 必须给出字节集一步转十六进制文本的命令');
    assert.match(String(client.getInstructions() || ''), /字节集_到十六进制字节集/u, 'instructions 必须写明十六进制编码命令的新名与「返回字节集不是文本」红线');
    assert.match(String(client.getInstructions() || ''), /UDP_允许广播/u, 'instructions 必须写明发广播前先开 UDP_允许广播');
    assert.match(String(client.getInstructions() || ''), /UDP_允许端口复用/u, 'instructions 必须写明端口复用开关须在绑定前调用');
    assert.match(String(client.getInstructions() || ''), /HTTP客户端_设置续传文件/u, 'instructions 必须给出断点续传落盘命令');
    assert.match(String(client.getInstructions() || ''), /206 断点续传/u, 'instructions 必须写明静态文件路由自动响应 Range 206');
    assert.match(String(client.getInstructions() || ''), /位_右移/u, 'instructions 必须给出逻辑右移命令（内嵌 C++ 清零批次位运算族）');
    assert.match(String(client.getInstructions() || ''), /位_循环左移32/u, 'instructions 必须给出 SM3/MD5 轮函数用的 32 位循环左移');
    assert.match(String(client.getInstructions() || ''), /64 位补码位模式/u, 'instructions 必须钉住位运算族的 64 位补码位模式红线');
    assert.match(String(client.getInstructions() || ''), /位_算术右移\(n, 63\)/u, 'instructions 必须给出 zigzag 的位运算组合写法');
    assert.match(String(client.getInstructions() || ''), /"RAW"/u, 'instructions 必须给出按码点低 8 位截断的 RAW 编码口径');
    assert.match(String(client.getInstructions() || ''), /PB_写字段_varint/u, 'instructions 必须给出无 schema protobuf 拼装命令');
    assert.match(String(client.getInstructions() || ''), /PB_字段信息JSON/u, 'instructions 必须给出无 schema 字段信息 JSON 视图');
    assert.match(String(client.getInstructions() || ''), /PB_字节集转文本树/u, 'instructions 必须给出 decode_raw 式文本树命令');
    assert.match(String(client.getInstructions() || ''), /PB_导出Proto草稿/u, 'instructions 必须给出 .proto 草稿推断命令');
    assert.match(String(client.getInstructions() || ''), /哈希_算法字节集/u, 'instructions 必须给出任意二进制摘要的字节集形态');
    assert.match(String(client.getInstructions() || ''), /字节集_取无符号32/u, 'instructions 必须给出字级原语取无符号32');
    assert.match(String(client.getInstructions() || ''), /字节集_按表映射/u, 'instructions 必须给出 256 项查表映射命令');
    assert.match(String(client.getInstructions() || ''), /字节集_逐字循环左移32/u, 'instructions 必须给出整段逐字循环左移32');
    assert.match(String(client.getInstructions() || ''), /对称_RC4加密裸/u, 'instructions 必须给出协议级裸 RC4 命令');
    assert.match(String(client.getInstructions() || ''), /ARC4\.new/u, 'instructions 必须钉住裸 RC4 与 pycryptodome ARC4 逐字节一致口径');
    assert.match(String(client.getInstructions() || ''), /网页_异步取返回协议头/u, 'instructions 必须给出异步网页访问读响应头命令');
    assert.match(String(client.getInstructions() || ''), /web\.http 1\.3\.0/u, 'instructions 必须给出 1.3.0 异步参数对齐批次');
    assert.match(String(client.getInstructions() || ''), /第6参 附加协议头/u, 'instructions 必须写明异步命令第 6 参附加协议头的 UA 口径');
    assert.match(String(client.getInstructions() || ''), /旧三参调用完全兼容/u, 'instructions 必须写明尾部可选参数向后兼容');
    assert.match(String(client.getInstructions() || ''), /只解决 UA 拦截、不解决 TLS\/HTTP2 指纹对抗/u, 'instructions 必须保留指纹场景改用 net.http-client 的红线');
    assert.match(String(client.getInstructions() || ''), /压缩_GZIP解压\(压缩_GZIP压缩\(X\)\)==X/u, 'instructions 必须给出 archive 1.1.0 字节集压缩往返自测写法');
    assert.match(String(client.getInstructions() || ''), /压缩_ZLIB解压/u, 'instructions 必须给出 zlib 容器解压命令');
    assert.match(String(client.getInstructions() || ''), /压缩_取错误/u, 'instructions 必须钉住压缩失败走 压缩_取错误 的统一口径');
    assert.match(String(client.getInstructions() || ''), /67108864/u, 'instructions 必须写明解压输出上限（zip-bomb 防护）');
    assert.match(String(client.getInstructions() || ''), /miniz 3\.0\.2/u, 'instructions 必须写明随包 miniz 3.0.2 的实现来源');
    assert.match(String(client.getInstructions() || ''), /ODBC_查询打开/u, 'instructions 必须给出 ODBC 多行结果集打开命令');
    assert.match(String(client.getInstructions() || ''), /ODBC_取下一行/u, 'instructions 必须给出 ODBC 结果集逐行推进命令');
    assert.match(String(client.getInstructions() || ''), /ODBC_取列文本/u, 'instructions 必须给出 ODBC 按列读文本命令');
    assert.match(String(client.getInstructions() || ''), /ODBC_查询关闭/u, 'instructions 必须钉住结果集用完必须关闭的红线');
    assert.match(String(client.getInstructions() || ''), /ODBC_转义文本/u, 'instructions 必须给出拼 SQL 前的单引号转义命令');
    assert.match(String(client.getInstructions() || ''), /字节集_取数据地址/u, 'instructions 必须给出字节集取数据地址命令（DLL 指针整数互操作）');
    assert.match(String(client.getInstructions() || ''), /文本_取数据地址/u, 'instructions 必须给出文本取数据地址命令');
    assert.match(String(client.getInstructions() || ''), /只在当条语句内有效/u, 'instructions 必须钉住取数据地址的生命周期红线');
    assert.match(String(client.getInstructions() || ''), /对齐 = 1\/2\/4\/8\/16/u, 'instructions 必须给出 DLL 结构体打包对齐声明写法');
    assert.match(String(client.getInstructions() || ''), /定长数组/u, 'instructions 必须给出 DLL 结构体定长数组字段口径');
    assert.match(String(client.getInstructions() || ''), /控件_设置只读/u, 'instructions 必须给出编辑框运行期只读命令（替代 @ 内联 EM_SETREADONLY）');
    assert.match(String(client.getInstructions() || ''), /控件_设置密码输入/u, 'instructions 必须给出编辑框运行期密码掩码命令');
    assert.match(String(client.getInstructions() || ''), /控件_设置提示文字/u, 'instructions 必须给出运行期占位提示命令');
    assert.match(String(client.getInstructions() || ''), /控件_设置数值范围/u, 'instructions 必须给出运行期数值范围命令');
    assert.match(String(client.getInstructions() || ''), /控件_修改项目/u, 'instructions 必须给出列表项目整行替换命令');
    assert.match(String(client.getInstructions() || ''), /列表视图_设置单元格/u, 'instructions 必须指路行×列单元格修改用列表视图命令');
    assert.match(String(client.getInstructions() || ''), /EM_SETREADONLY\/EM_SETPASSWORDCHAR/u, 'instructions 必须钉住运行期只读/密码禁止 @ 内联的红线');
    assert.match(String(client.getInstructions() || ''), /控件_设置选中颜色/u, 'instructions 必须给出列表框/组合框选中三色运行期命令');
    assert.match(String(client.getInstructions() || ''), /控件_设置选中标记颜色/u, 'instructions 必须给出复选/单选标记色运行期命令');
    assert.match(String(client.getInstructions() || ''), /控件_设置标题对齐/u, 'instructions 必须给出分组框标题对齐运行期命令');
    assert.match(String(client.getInstructions() || ''), /控件_设置填充方式/u, 'instructions 必须给出图片/动态图像填充方式运行期命令');
    assert.match(String(client.getInstructions() || ''), /控件_设置循环播放/u, 'instructions 必须给出 GIF 循环播放命令');
    assert.match(String(client.getInstructions() || ''), /"#RRGGBB"/u, 'instructions 必须钉住颜色参数统一 #RRGGBB 文本口径');
    assert.match(String(client.getInstructions() || ''), /滑块_置刻度间隔/u, 'instructions 必须给出滑块刻度间隔运行期命令');
    assert.match(String(client.getInstructions() || ''), /日期时间选择器_置日期/u, 'instructions 必须给出日期时间选择器置日期命令');
    assert.match(String(client.getInstructions() || ''), /日期时间选择器_置显示格式/u, 'instructions 必须给出日期时间选择器显示格式命令');
    assert.match(String(client.getInstructions() || ''), /月历_置选中范围/u, 'instructions 必须给出月历选中范围命令');
    assert.match(String(client.getInstructions() || ''), /富文本框_置RTF文本/u, 'instructions 必须给出富文本 RTF 写入命令');
    assert.match(String(client.getInstructions() || ''), /文件_读入文本 从 \.rtf 文件读入/u, 'instructions 必须钉住 RTF 禁止手写字面量的红线');
    assert.match(String(client.getInstructions() || ''), /控件_设置数值范围 已直接支持/u, 'instructions 必须写明数值调节器范围由通用命令覆盖');
    assert.match(String(client.getInstructions() || ''), /推送_发企业微信文本/u, 'instructions 必须给出企微群机器人文本推送命令');
    assert.match(String(client.getInstructions() || ''), /企微 Markdown 不支持 @ 人/u, 'instructions 必须钉住企微 Markdown 不能 @ 人的红线');
    assert.match(String(client.getInstructions() || ''), /推送_发钉钉文本\/Markdown/u, 'instructions 必须给出钉钉文本/Markdown 推送命令');
    assert.match(String(client.getInstructions() || ''), /推送_上传企业微信文件/u, 'instructions 必须给出企微文件上传拿 media_id 的两步链');
    assert.match(String(client.getInstructions() || ''), /推送_发飞书文本/u, 'instructions 必须给出飞书文本推送命令');
    assert.match(String(client.getInstructions() || ''), /open_id 内联标签/u, 'instructions 必须写明飞书 @ 人按 open_id 内联标签的语义');
    assert.match(String(client.getInstructions() || ''), /推送_发JSON/u, 'instructions 必须给出万能兜底 推送_发JSON');
    assert.match(String(client.getInstructions() || ''), /推送_取错误/u, 'instructions 必须钉住推送失败读 推送_取错误 的统一口径');
    assert.match(String(client.getInstructions() || ''), /推送_取响应文本/u, 'instructions 必须给出平台响应原文读取命令');
    assert.match(String(client.getInstructions() || ''), /列表框_滚动到项/u, 'instructions 必须给出列表框滚动到项命令（LB_SETTOPINDEX）');
    assert.match(String(client.getInstructions() || ''), /编辑框_滚动/u, 'instructions 必须给出多行编辑框按行滚动命令');
    assert.match(String(client.getInstructions() || ''), /编辑框_滚动到底/u, 'instructions 必须给出多行编辑框滚动到底命令');
    assert.match(String(client.getInstructions() || ''), /无需控件获得焦点/u, 'instructions 必须写明滚动到底无需焦点（EM_SCROLLCARET 无焦点失效）');
    assert.match(String(client.getInstructions() || ''), /表格_滚动到行/u, 'instructions 必须给出数据表格滚动到行命令');
    assert.match(String(client.getInstructions() || ''), /表格_删除勾选行/u, 'instructions 必须给出数据表格勾选批量删除命令');
    assert.match(String(client.getInstructions() || ''), /表格_取勾选行键/u, 'instructions 必须给出勾选行键聚合读取命令');
    assert.match(String(client.getInstructions() || ''), /禁止在工作线程直接调任何 表格_\* 命令/u, 'instructions 必须钉住表格命令只在界面线程调用的红线');
    assert.match(String(client.getInstructions() || ''), /列表视图_取每页行数/u, 'instructions 必须点名列表视图既有滚动能力族');
    assert.match(String(client.getInstructions() || ''), /组合框\/单行编辑框\/分组框等其余控件没有滚动命令/u, 'instructions 必须钉住滚动命令的适用控件边界');
    assert.match(String(client.getInstructions() || ''), /20 条\/分钟限流/u, 'instructions 必须写明三平台限流口径');
    assert.match(String(client.getInstructions() || ''), /OCR_识别字节集/u, 'instructions 必须给出微信OCR字节集内存入口');
    assert.match(String(client.getInstructions() || ''), /OCR_取微信状态/u, 'instructions 必须给出微信就绪探测命令');
    assert.match(String(client.getInstructions() || ''), /OCR结果_释放/u, 'instructions 必须钉住识别结果句柄释放口径');
    assert.match(String(client.getInstructions() || ''), /仅 x64/u, 'instructions 必须写明微信OCR仅 x64 的平台红线');
    // 2026-10-22：三个真实工程（src/ocr、src/ocr-tool、src/app-app）复踩的 OCR 用法红线必须进外部 AI 消费层，
    // 否则外部 AI 生成的 OCR 代码会静默漏掉第一条识别结果、跨行语句整块丢失、并在界面线程卡满 120 秒。
    assert.match(String(client.getInstructions() || ''), /计次循环首 的计次变量从 1 起/u, 'instructions 必须点名 计次循环首 1 起 与 OCR 行索引 0 起 的基数差');
    assert.match(String(client.getInstructions() || ''), /索引 = 行 - 1/u, 'instructions 必须给出遍历识别行的折算写法');
    assert.match(String(client.getInstructions() || ''), /\/\/ 暂不支持的中文 C\+\+ 语句/u, 'instructions 必须写明跨行语句会被降级成注释且构建仍报成功');
    assert.match(String(client.getInstructions() || ''), /禁止在窗口事件里同步调用识别/u, 'instructions 必须禁止在界面线程同步跑 15\/120 秒的识别');
    assert.match(String(client.getInstructions() || ''), /OCR_取错误\(\) 是线程本地错误/u, 'instructions 必须写明 OCR_取错误 线程本地、须在工作线程内就地读取');
    assert.match(String(client.getInstructions() || ''), /识图_模板匹配字节集/u, 'instructions 必须给出基础识图字节集入口');
    // 2026-10-22：识图 1.1.0 图色自动化批次——区域限定/多处匹配/等待族/截图与 OpenCV 字节集出口必须进外部 AI 消费层，
    // 否则外部 AI 会为找图找色写 @ 内联逐像素扫描，或忽略投屏帧坐标与目标分辨率的缩放换算。
    assert.match(String(client.getInstructions() || ''), /识图_模板匹配全部/u, 'instructions 必须给出多处匹配命令');
    assert.match(String(client.getInstructions() || ''), /识图_取第N横坐标\/纵坐标（序号从 1 起/u, 'instructions 必须写明多处匹配读回序号从 1 起');
    assert.match(String(client.getInstructions() || ''), /识图_等待出现\/识图_等待消失/u, 'instructions 必须给出等待族命令');
    assert.match(String(client.getInstructions() || ''), /阻塞当前线程，窗口程序必须放 线程_提交 家族的工作线程里跑/u, 'instructions 必须钉住等待族阻塞红线与非阻塞替代');
    assert.match(String(client.getInstructions() || ''), /截图_窗口到字节集/u, 'instructions 必须给出窗口截图字节集命令');
    assert.match(String(client.getInstructions() || ''), /截图_区域到字节集/u, 'instructions 必须给出区域截图字节集命令');
    assert.match(String(client.getInstructions() || ''), /截图_主屏到字节集/u, 'instructions 必须给出主屏截图字节集命令');
    assert.match(String(client.getInstructions() || ''), /OpenCV_加载图像字节集/u, 'instructions 必须给出 OpenCV 内存字节集入口');
    assert.match(String(client.getInstructions() || ''), /坐标 \+ 模板宽高÷2/u, 'instructions 必须写明命中坐标是左上角、点击中心自算');
    assert.match(String(client.getInstructions() || ''), /投屏帧坐标≠手机\/屏幕坐标/u, 'instructions 必须钉住投屏坐标缩放换算红线');
    assert.match(String(client.getInstructions() || ''), /识图状态（取结果\/取第N）是线程本地存储/u, 'instructions 必须写明识图结果线程本地语义');
    assert.match(String(client.getInstructions() || ''), /模板不得超过 512×512 像素/u, 'instructions 必须钉住模板尺寸上限');
    // 2026-10-29：new_emoji Tree 行布局 DPI 修复——图标列自动宽度与 indentWidth/iconWidth/rowHeight 选项必须进外部 AI 消费层，
    // 否则外部 AI 会继续按旧的固定 24px 图标列写树（emoji 压字），或不知道可以自定义缩进/行高。
    assert.match(String(client.getInstructions() || ''), /new_emoji Tree 行布局/u, 'instructions 必须给出 Tree 行布局条款');
    assert.match(String(client.getInstructions() || ''), /NE树_设置选项JSON/u, 'instructions 必须给出 Tree 选项 JSON 命令');
    assert.match(String(client.getInstructions() || ''), /"indentWidth":20,"iconWidth":28,"rowHeight":38/u, 'instructions 必须给出三个行布局键的设置示例');
    assert.match(String(client.getInstructions() || ''), /树数据编辑对话框保存时会原样保留根对象上的选项键/u, 'instructions 必须写明树数据编辑器保留选项键（2026-10-29 有损回写已修）');
    assert.match(String(client.getInstructions() || ''), /关键词与加签可叠加/u, 'instructions 必须写明钉钉关键词+加签叠加校验');
    assert.match(String(client.getInstructions() || ''), /没有 4KB 上限/u, 'instructions 必须写明超长列分段读取无截断上限');
    assert.match(String(client.getInstructions() || ''), /调试输出\(值1, 值2, \.\.\.\)/u, 'instructions 必须给出调试输出命令替代 std::cout 的口径');
    assert.match(String(client.getInstructions() || ''), /@ 行里禁止写 #include/u, 'instructions 必须钉住 @ 行不能写 #include 的红线');
    assert.match(String(client.getInstructions() || ''), /头文件 = 头文件名\.h/u, 'instructions 必须给出经 DLL命令声明引入 SDK 头文件的做法');
    assert.match(String(client.getInstructions() || ''), /软取消/u, 'instructions 必须写明 TLS 指纹路径的软取消语义');
    assert.match(String(client.getInstructions() || ''), /socks5:\/\//u, 'instructions 必须写明指纹路径固定代理支持 socks5:// 与凭据命令');
    assert.match(String(client.getInstructions() || ''), /进程内存_写字节集/u, 'instructions 必须给出批量写进程内存命令');
    assert.match(String(client.getInstructions() || ''), /设置鼠标位置/u, 'instructions 必须给出鼠标坐标设置命令');
    assert.match(String(client.getInstructions() || ''), /lingcpp-inline-cpp-replaceable/u, 'instructions 必须告知内嵌 C++ 可替代警告诊断的存在');
    assert.match(String(client.getInstructions() || ''), /forbidInlineCpp/u, 'instructions 必须告知项目级禁止内嵌 C++ 门禁与豁免口径');
    assert.match(String(client.getInstructions() || ''), /内嵌C\+\+替代对照表/u, 'instructions 必须指向 Win32 API → 中文命令对照表文档');
    assert.match(String(client.getInstructions() || ''), /navigator.userAgent/u, 'instructions 必须写明 EdgeView/FBro 区域 UA 只改 navigator.userAgent、不改出站 HTTP 头的红线');
    assert.match(String(client.getInstructions() || ''), /FBroHsCommandLine_EnableCrossFrame/u, 'instructions 必须写明 FBro 跨域走官方包装，不得手写 Chromium 开关拼串');
    assert.match(String(client.getInstructions() || ''), /disable-site-isolation-trials/u, 'instructions 必须带 enableCrossFrame 实测写入的开关，作为真机回读口径');
    assert.match(String(client.getInstructions() || ''), /仅进程内模式生效/u, 'instructions 必须声明 FBro 启动开关仅进程内模式生效');
    assert.match(String(client.getInstructions() || ''), /CEF3平台_添加跨域白名单/u, 'instructions 必须给出 CEF3 逐条跨域白名单命令（不存在全局关闭安全命令）');
    assert.match(String(client.getInstructions() || ''), /WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS/u, 'instructions 必须写明 EdgeView 安全类开关要走环境变量通道才生效');
    assert.match(String(client.getInstructions() || ''), /channelIndex/u, 'instructions 必须告知 CEF3 cefQuery 已多通道且事件带 channelIndex');
    assert.match(String(client.getInstructions() || ''), /返回\(表达式\)/u, 'instructions 必须告知返回语句统一括号形态 返回(表达式)（外部 AI 生成 .lcpp 的写法口径）');
    assert.match(String(client.getInstructions() || ''), /projects\[\]/u, 'instructions 必须引导外部 AI 用 workspace.list 首项 projects[] 确定目标项目');
    assert.match(String(client.getInstructions() || ''), /lingbuilder\.installer\.export/u, 'instructions 必须描述安装包导出工作流（先构建后导出）');
    assert.match(String(client.getInstructions() || ''), /构建输出目录 installer/u, 'instructions 必须写明安装包产物位于构建输出目录 installer/ 下');
    assert.match(String(client.getInstructions() || ''), /自定义可执行文件主名/u, 'instructions 必须写明安装包产品名优先取自定义 exe 主名（2026-11-17 口径，未自定义回落项目名）');
    assert.match(String(client.getInstructions() || ''), /bundleVcRedist/u, 'instructions 必须说明捆绑 VC++ 运行库链装选项');
    assert.match(String(client.getInstructions() || ''), /installMode/u, 'instructions 必须说明安装目录策略选项');
    assert.match(String(client.getInstructions() || ''), /禁止按目录名猜/u, 'instructions 必须禁止多项目工作区按目录名猜项目');
    assert.match(String(client.getInstructions() || ''), /projectHint/u, 'instructions 必须告知单项目工作区的 projectHint 消歧字段');
    assert.match(String(client.getInstructions() || ''), /solution\.json/u, 'instructions 必须给出 projects[] 缺失时的项目注册表读取路径');
    assert.match(String(client.getInstructions() || ''), /提前结束写 `返回\(\)`/u, 'instructions 必须告知无值提前结束写 返回()');
    assert.match(String(client.getInstructions() || ''), /连续赋值\(值, 目标1, 目标2, \.\.\.\)/u, 'instructions 必须告知连续赋值语句的一值多目标写法（批量初始化/重置口径）');
    assert.match(String(client.getInstructions() || ''), /延时\(等待毫秒\)/u, 'instructions 必须告知不冻结界面的同步延时命令');
    assert.match(String(client.getInstructions() || ''), /延迟调用\(等待毫秒, &处理器\)/u, 'instructions 必须告知一次性延迟调用命令（&处理器 引用语法）');
    assert.match(String(client.getInstructions() || ''), /时钟_置周期\(组件, 0\)/u, 'instructions 必须告知时钟组件周期语义（0=停止）');
    assert.match(String(client.getInstructions() || ''), /线程_协作等待 \/ 线程_等待（两者在界面线程调用会冻结窗口/u, 'instructions 必须告知线程等待命令不能在界面线程使用');
    assert.match(String(client.getInstructions() || ''), /cron_定时_启动\(表达式, &处理器\)/u, 'instructions 必须给出 cron 定时任务处理器型启动签名');
    assert.match(String(client.getInstructions() || ''), /禁止调用任何 UI\/controlRef 命令/u, 'instructions 必须声明 cron 工作处理器禁 UI 的红线');
    assert.match(String(client.getInstructions() || ''), /cron_定时_守护启动\(\)/u, 'instructions 必须告知 cron 守护入口与单进程持有语义');
    assert.match(String(client.getInstructions() || ''), /--lingbuilder-cron-daemon/u, 'instructions 必须说明开机自启守护以专用参数隐藏拉起');
    assert.match(String(client.getInstructions() || ''), /cron_定时_邮件配置/u, 'instructions 必须告知 MAILTO 依赖真实 SMTP 配置');
    assert.match(String(tools.tools.find(tool => tool.name === 'lingbuilder.module.info')?.description || ''), /公开常量/u, 'module.info 工具描述必须声明返回模块公开常量 constants[]');
    assert.match(String(client.getInstructions() || ''), /HTTP_添加静态路由/u, 'instructions 必须引导外部 AI 服务端项目优先静态路由');
    assert.match(String(client.getInstructions() || ''), /HTTP_SSE_推送事件\(请求, 事件名, 数据\)/u, 'instructions 必须给出 SSE 单向推送命令族口径');
    assert.match(String(client.getInstructions() || ''), /SSE 与普通响应互斥/u, 'instructions 必须钉住 SSE 与普通响应互斥红线');
    assert.match(String(client.getInstructions() || ''), /HTTP_启用接口文档\(服务, "\/docs", 标题\)/u, 'instructions 必须给出接口文档一站托管口径');
    assert.match(String(client.getInstructions() || ''), /openapi\.json/u, 'instructions 必须写明 OpenAPI 规范地址（前缀/openapi.json）');
    assert.match(String(client.getInstructions() || ''), /无 CDN 依赖/u, 'instructions 必须钉住接口文档离线内嵌红线');
    assert.match(String(client.getInstructions() || ''), /登记的方法路径必须与真实路由一字不差/u, 'instructions 必须钉住登记与真实路由一致红线');
    assert.match(String(client.getInstructions() || ''), /HTTP_取接口文档JSON\(服务\)/u, 'instructions 必须给出规范导出命令');
    assert.match(String(client.getInstructions() || ''), /HTTP_设置连接轮转/u, 'instructions 必须告知外部 AI 连接轮转可配（高负载放宽强制关闭阈值）');
    assert.match(String(client.getInstructions() || ''), /HTTP客户端_请求置Cookie/u, 'instructions 必须告知外部 AI http-client 2.1 的 Cookie 注入口（区别于自动罐开关）');
    assert.match(String(client.getInstructions() || ''), /workspace\.list 的返回首项/u, 'instructions 必须教外部 AI 先自省工作区（P2 工作区错位自查）');
    assert.match(String(client.getInstructions() || ''), /workspaceRoot 字段即当前 Bridge 工作区根绝对路径/u, 'instructions 必须说明首项 workspaceRoot 的语义');
    assert.match(String(client.getInstructions() || ''), /ideVersion 字段即当前 LingBuilder IDE 版本/u, 'instructions 必须说明首项 ideVersion 的语义');
    assert.match(String(client.getInstructions() || ''), /宿主在授权失败时会自动向 IDE 按需换发 Permit/u, 'instructions 必须说明收费门禁登录后按需换发语义');
    assert.match(String(client.getInstructions() || ''), /本机授权代理不可达/u, 'instructions 必须保留收费门禁「代理不可达」的环境指引（原时序语义）');
    assert.match(String(client.getInstructions() || ''), /哈希_HMAC_SHA1文本\(密钥, 数据\)/u, 'instructions 必须给出 HMAC 文本便捷版调用形态（2026-11-27 ㉕）');
    assert.match(String(client.getInstructions() || ''), /哈希_取错误\(\)/u, 'instructions 必须说明 HMAC 失败用 哈希_取错误 读中文原因');
    assert.match(String(client.getInstructions() || ''), /编码_Base32解码\(Base32文本\)/u, 'instructions 必须给出 Base32 解码命令形态与容错口径');
    assert.match(String(client.getInstructions() || ''), /编码_是否Base32\(文本\)/u, 'instructions 必须给出 Base32 校验命令');
    assert.match(String(client.getInstructions() || ''), /等待选择器超时：<选择器>/u, 'instructions 必须写明 CDP_等待选择器 超时事件文案');
    assert.match(String(client.getInstructions() || ''), /页面已导航，等待已中断：…/u, 'instructions 必须写明跨文档导航会打断 CDP 等待');
    assert.match(String(client.getInstructions() || ''), /等待要放在 CDP_打开网址 的完成处理器里发起/u, 'instructions 必须写明等待的发起时机红线');
    assert.match(String(client.getInstructions() || ''), /CDP_注入新文档脚本\(页面, 脚本\)/u, 'instructions 必须给出导航前注入的同步命令形态');
    assert.match(String(client.getInstructions() || ''), /CDP_清除新文档脚本\(页面\)/u, 'instructions 必须给出清除注入命令');
    assert.match(String(client.getInstructions() || ''), /CDP_置Cookie完整\(连接, CookieJSON, &完成\)/u, 'instructions 必须给出 Cookie 完整属性命令形态');
    assert.match(String(client.getInstructions() || ''), /\{"成功":n,"失败":m,"错误":\[…\]\}/u, 'instructions 必须写明 Cookie 批量写入的完成事件摘要形态');
    assert.match(String(client.getInstructions() || ''), /UNISP_NAME_W 触发 C2664/u, 'instructions 必须说明 IMAP/POP3 编译失败已修复');
    assert.match(String(client.getInstructions() || ''), /受限能力补全 P2 六项/u, 'instructions 必须登记 P2 六项批次（2026-11-27 ㉖）');
    assert.match(String(client.getInstructions() || ''), /界面_执行并等待\(&处理器, 超时毫秒\)/u, 'instructions 必须给出 界面_执行并等待 的调用形态');
    assert.match(String(client.getInstructions() || ''), /原因读 线程_取错误\(0\)/u, 'instructions 必须说明 界面_执行并等待 失败原因的读取口');
    assert.match(String(client.getInstructions() || ''), /IMAP_搜索\(条件\)/u, 'instructions 必须给出 IMAP_搜索 的调用形态');
    assert.match(String(client.getInstructions() || ''), /窗口_置顶\(窗口句柄, 是否置顶\)/u, 'instructions 必须给出 窗口_置顶 的调用形态');
    assert.match(String(client.getInstructions() || ''), /列表视图_删除列\(控件名, 列索引\)/u, 'instructions 必须说明列表视图删列用既有命令');
    assert.match(String(client.getInstructions() || ''), /列表视图_清空\(控件名\)/u, 'instructions 必须给出专用清空命令 列表视图_清空');
    assert.match(String(client.getInstructions() || ''), /通用命令 控件_清空项目 对 ListView 同效/u, 'instructions 必须说明通用清空命令对 ListView 同效');
    assert.match(String(client.getInstructions() || ''), /纯 WinHTTP 路径起也支持 socks5:\/\/ 与 socks5h:\/\//u, 'instructions 必须说明未设指纹的 WinHTTP 路径也支持 SOCKS5');
    assert.match(String(client.getInstructions() || ''), /回环目标（127\.0\.0\.0\/8、localhost）无条件直连/u, 'instructions 必须写明 SOCKS5 路径下回环目标直连');
    assert.match(String(client.getInstructions() || ''), /失败原因读 HTTP客户端_取请求错误/u, 'instructions 必须说明 SOCKS5 失败原因的读取口');
    assert.match(String(client.getInstructions() || ''), /不要写成「局部 逻辑型 已执行 = HTTP客户端_执行同步\(请求\)」/u, 'instructions 必须写明同步执行的声明提升红线');
    assert.match(String(client.getInstructions() || ''), /CLI project diagnose 只传 \{"projectId":"x"\} 即可按项目诊断/u, 'instructions 必须说明 project diagnose 只传 projectId');
    assert.match(String(client.getInstructions() || ''), /lingbuilder\.net\.microsoft-graph/u, 'instructions 必须登记 Microsoft Graph 邮箱模块');
    assert.match(String(client.getInstructions() || ''), /Graph_登录\(客户端ID, 租户, 监听端口\)/u, 'instructions 必须给出 Microsoft Graph 登录调用形态');
    assert.match(String(client.getInstructions() || ''), /Graph_发送附件邮件/u, 'instructions 必须给出 Microsoft Graph 附件发信入口');
    assert.match(String(client.getInstructions() || ''), /IMAP_打开连接\(服务器, 端口, 用户名, 密码, 认证方式, 访问令牌, 是否SSL, 校验证书\)/u, 'instructions 必须给出 IMAP 句柄连接与 OAuth2 参数');
    assert.match(String(client.getInstructions() || ''), /AUTHENTICATE XOAUTH2/u, 'instructions 必须说明 IMAP OAuth2 登录');
    assert.match(String(client.getInstructions() || ''), /CDP_设置纯协议模式/u, 'instructions 必须说明 CDP 纯协议模式');
    assert.match(String(client.getInstructions() || ''), /CDP_纯协议调用\(页面, 方法, 参数JSON/u, 'instructions 必须给出纯协议调用形态');
    assert.match(String(client.getInstructions() || ''), /lingbuilder\.captcha\.platform/u, 'instructions 必须登记通用打码平台模块');
    assert.match(String(client.getInstructions() || ''), /HTTP_设置访问令牌/u, 'instructions 必须说明 HTTP 服务端访问令牌');
    assert.match(String(client.getInstructions() || ''), /HTTP_设置一次性请求上限/u, 'instructions 必须说明 HTTP 一次性请求上限');
    assert.match(String(tools.tools.find(tool => tool.name === 'lingbuilder.workspace.list')?.description || ''), /workspaceRoot/u, 'workspace.list 工具描述必须声明首项含工作区根绝对路径');
    assert.match(String(tools.tools.find(tool => tool.name === 'lingbuilder.workspace.list')?.description || ''), /projects\[\]/u, 'workspace.list 工具描述必须声明首项 projects[] 项目注册表视图（外部 AI 项目消歧）');
    assert.match(String(tools.tools.find(tool => tool.name === 'lingbuilder.edit.propose')?.description || ''), /必须显式传 projectId/u, 'edit.propose 工具描述必须要求多项目工作区显式传 projectId');
    assert.match(String(tools.tools.find(tool => tool.name === 'lingbuilder.workspace.list')?.description || ''), /ideVersion/u, 'workspace.list 工具描述必须声明首项含 IDE 版本');
    assert.match(String(tools.tools.find(tool => tool.name === 'lingbuilder.edit.propose')?.description || ''), /功能代码/u, 'edit.propose 必须声明功能代码=功能库文件，避免降级成本地函数');
    const diagnosticsToolMeta = tools.tools.find(tool => tool.name === 'lingbuilder.lingcpp.diagnostics');
    assert.match(String(diagnosticsToolMeta?.description || ''), /designerInventory/u, 'diagnostics 工具描述必须声明组件表视图');
    assert.match(String(diagnosticsToolMeta?.description || ''), /codeOrganization/u, 'diagnostics 工具描述必须声明代码组织视图');
    assert.match(String(tools.tools.find(tool => tool.name === 'lingbuilder.file.read')?.description || ''), /legacyEncodingDecoded/u, 'file.read 必须声明 GBK/GB18030 旧编码自动解码与标注（2026-11-04 v7）');
    assert.match(String(tools.tools.find(tool => tool.name === 'lingbuilder.edit.propose')?.description || ''), /designerInventory/u, 'edit.propose 必须引导外部 AI 先查组件表再写控件引用');
    const editTool = tools.tools.find(tool => tool.name === 'lingbuilder.edit.propose');
    const editProperties = (editTool?.inputSchema as any)?.properties || {};
    assert.ok(editProperties.workspaceFiles, 'MCP edit.propose must accept current multi-file contents');
    assert.ok(editProperties.files, 'MCP edit.propose must require complete updated file drafts');
    const diagnosticsTool = tools.tools.find(tool => tool.name === 'lingbuilder.lingcpp.diagnostics');
    assert.ok((diagnosticsTool?.inputSchema as any)?.properties?.designerProject, 'MCP diagnostics must accept the designer model');
    const buildTool = tools.tools.find(tool => tool.name === 'lingbuilder.build.run');
    assert.match(String((buildTool?.description || '')), /推荐只传 projectId/u);
    assert.match(String((buildTool?.description || '')), /磁盘设计器模型/u);
    assert.ok((buildTool?.inputSchema as any)?.properties?.projectId, 'MCP build.run 必须接受 projectId');
    const result = await client.callTool({ name: 'lingbuilder.file.read', arguments: { filePath: 'README.md' } });
    assert.match(JSON.stringify(result), /LingBuilder MCP shared transport/u);
    const statusResponse = await fetch(`${endpoint}/status`, { headers: { Authorization: 'Bearer shared-mcp-secret-token' } });
    assert.equal(statusResponse.status, 200);
    const status = await statusResponse.json() as { activeClients: number; recentActivity: Array<{ tool?: string; ok: boolean }> };
    assert.equal(status.activeClients, 1);
    assert.ok(status.recentActivity.some(item => item.tool === 'lingbuilder.file.read' && item.ok));
    await client.close();
  } finally {
    await gateway.close();
    await server.close();
    await service.shutdown();
  }
});

function createModuleToolManifest(id: string): Record<string, unknown> {
  return {
    schemaVersion: 2,
    id,
    name: '桥接测试模块',
    version: '1.0.0',
    category: '其他',
    description: 'AI Bridge 模块工具端到端验证。',
    contributes: {
      commands: [{ name: '桥接命令', signature: '桥接命令()', description: '测试命令。', insertText: '桥接命令()', returnType: '空' }],
      docs: [{ title: '使用说明', path: 'docs/usage.md' }],
      examples: [{ title: '示例', path: 'examples/demo.lcpp' }]
    },
    targets: [{
      id: 'windows-msvc-win32',
      platform: 'windows',
      arch: 'win32',
      toolchain: 'msvc',
      includeDirs: ['include'],
      headers: ['include/bridge.h'],
      libs: [],
      runtimeFiles: []
    }],
    bindings: { commands: [{ command: '桥接命令', runtimeName: '桥接命令', returnType: 'void' }] }
  };
}

async function writeSolutionFixture(root: string, projectIds: string[]): Promise<void> {
  await fs.mkdir(path.join(root, '.lingbuilder'), { recursive: true });
  await fs.writeFile(path.join(root, '.lingbuilder', 'solution.json'), JSON.stringify({
    schemaVersion: 1,
    id: 'test-solution',
    name: '桥接测试解决方案',
    startupProjectId: projectIds[0],
    projects: projectIds.map(projectId => ({
      id: projectId,
      name: projectId,
      type: 'visual-cpp',
      sourceRoot: `src/${projectId}`,
      configRoot: `config/${projectId}`,
      designerPath: `.lingbuilder/projects/${projectId}/window-designer.json`
    }))
  }, null, 2), 'utf8');
}

test('AI Bridge 模块工具在只读/预览未批准模式下拒绝写入', async () => {
  const readonlyRoot = await createTempWorkspace();
  const readonlyService = new AiBridgeService(createOptions(readonlyRoot, 'readonly', 'readonly-token'));
  const previewRoot = await createTempWorkspace();
  const previewService = new AiBridgeService(createOptions(previewRoot, 'preview', 'preview-token'));
  try {
    await assert.rejects(() => readonlyService.scaffoldModule({ id: 'bridge.perm.module' }), /只读模式/u);
    await assert.rejects(() => previewService.scaffoldModule({ id: 'bridge.perm.module' }), /预览确认模式/u);
    // 项目图片资源导入是写操作：readonly 全拒、preview 必须显式确认（2026-10-15）。
    await assert.rejects(
      () => readonlyService.importProjectImage({ projectId: 'demo-project', sourcePath: 'C:/tmp/logo.png' }),
      /只读模式/u
    );
    await assert.rejects(
      () => previewService.importProjectImage({ projectId: 'demo-project', sourcePath: 'C:/tmp/logo.png' }),
      /预览确认模式/u
    );
    await assert.rejects(
      () => previewService.writeModuleFiles({ files: [{ path: 'lingbuilder.module.json', content: '{}' }] }),
      /预览确认模式/u
    );
    await assert.rejects(
      () => previewService.packModule({ moduleDir: '.lingbuilder/module-build/bridge.perm.module' }),
      /预览确认模式/u
    );
    await assert.rejects(
      () => previewService.installModule({ previewId: 'missing-preview-id', projectId: 'demo-project', approved: true }),
      /未找到项目|安装预览不存在或已经失效/u
    );
    await assert.rejects(() => fs.stat(path.join(readonlyRoot, '.lingbuilder', 'module-build')), { code: 'ENOENT' });
    await assert.rejects(() => fs.stat(path.join(previewRoot, '.lingbuilder', 'module-build')), { code: 'ENOENT' });
  } finally {
    await readonlyService.shutdown();
    await previewService.shutdown();
  }
});

test('AI Bridge 模块工具拒绝越界路径', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'yolo', 'yolo-token'));
  try {
    await assert.rejects(
      () => service.writeModuleFiles({
        files: [{ path: 'lingbuilder.module.json', content: JSON.stringify({ id: 'bridge.escape.module' }) }],
        outDir: '../outside',
        approved: true
      }),
      /越界|module-build/u
    );
    await assert.rejects(
      () => service.writeModuleFiles({
        files: [{ path: 'lingbuilder.module.json', content: JSON.stringify({ id: 'bridge.escape.module' }) }],
        outDir: 'generated/cpp/escape',
        approved: true
      }),
      /module-build/u
    );
    await assert.rejects(
      () => service.validateModule({ modulePath: '.lingbuilder/modules/lingbuilder.threading' }),
      /module-build/u
    );
    await assert.rejects(
      () => service.previewModuleInstall({ packagePath: 'generated/cpp/demo.lbmod' }),
      /module-packages/u
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge 模块工具支持生成→写入→校验→打包→预览→安装全链', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview', 'chain-token'));
  try {
    const scaffold = await service.scaffoldModule({ id: 'bridge.e2e.module', name: '桥接测试模块', approved: true });
    assert.equal(scaffold.ok, true);
    assert.equal(scaffold.manifest.id, 'bridge.e2e.module');
    // 分类/说明必须真的写进清单（与欢迎页新建模块同口径）。
    const scaffoldStyled = await service.scaffoldModule({
      id: 'bridge.e2e.styled',
      name: '风格化模块',
      category: '网络',
      description: '带分类与说明的桥接模块。',
      approved: true
    });
    assert.equal(scaffoldStyled.manifest.category, '网络');
    assert.equal(scaffoldStyled.manifest.description, '带分类与说明的桥接模块。');
    await assert.rejects(
      () => service.scaffoldModule({ id: 'bridge.e2e.badcat', category: '游戏', approved: true }),
      /模块分类只允许/u
    );

    const written = await service.writeModuleFiles({
      files: [
        { path: 'lingbuilder.module.json', content: JSON.stringify(createModuleToolManifest('bridge.e2e.module'), null, 2) },
        { path: 'docs/usage.md', content: '# 桥接测试模块\n\n## 使用说明\n\n调用 桥接命令() 完成验证。' },
        { path: 'examples/demo.lcpp', content: '桥接命令()' },
        { path: 'include/bridge.h', content: '#pragma once\n\nvoid 桥接命令();\n' }
      ],
      approved: true
    });
    assert.equal(written.moduleId, 'bridge.e2e.module');
    assert.equal(written.diagnostics.length, 0);
    assert.equal(written.overwrittenExisting, true);

    const validated = await service.validateModule({ modulePath: '.lingbuilder/module-build/bridge.e2e.module' });
    assert.equal(validated.ok, true);
    assert.equal(validated.diagnostics.length, 0);

    const packed = await service.packModule({ moduleDir: '.lingbuilder/module-build/bridge.e2e.module', approved: true });
    assert.equal(packed.targetPath, '.lingbuilder/module-packages/bridge.e2e.module.lbmod');
    assert.equal(await exists(path.join(workspaceRoot, '.lingbuilder', 'module-packages', 'bridge.e2e.module.lbmod')), true);

    const preview = await service.previewModuleInstall({ packagePath: '.lingbuilder/module-packages/bridge.e2e.module.lbmod' });
    assert.equal(preview.preview.canInstall, true);
    assert.ok(preview.preview.previewId);

    await writeSolutionFixture(workspaceRoot, ['demo-project']);
    const installed = await service.installModule({
      previewId: preview.preview.previewId,
      projectId: 'demo-project',
      approved: true
    });
    assert.equal(installed.ok, true);
    assert.equal(installed.enableForProject, true);
    assert.equal(await exists(path.join(workspaceRoot, '.lingbuilder', 'modules', 'bridge.e2e.module', 'lingbuilder.module.json')), true);

    const auditLog = await fs.readFile(path.join(workspaceRoot, '.lingbuilder', 'ai-bridge-log.jsonl'), 'utf8');
    assert.match(auditLog, /"action":"module\.scaffold"/u);
    assert.match(auditLog, /"action":"module\.writeFiles"/u);
    assert.match(auditLog, /"action":"module\.pack"/u);
    assert.match(auditLog, /"action":"module\.install"/u);
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge 项目图片资源导入工具把图片复制进 assets 并带权限与审计（2026-10-15）', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview', 'asset-token'));
  try {
    await registerSolutionProject(workspaceRoot, { id: 'asset-project', name: '图片资源测试项目' });
    // 1x1 合法 PNG 作为导入源（放在工作区外的临时目录，覆盖「本机绝对路径」形态）。
    const sourceDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-import-src-'));
    const sourcePath = path.join(sourceDir, '图标.png');
    await fs.writeFile(sourcePath, Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c626001000000ffff0300000502579b2f0000000049454e44ae426082',
      'hex'
    ));

    const imported = await service.importProjectImage({ projectId: 'asset-project', sourcePath, approved: true });
    assert.equal(imported.ok, true);
    assert.equal(imported.projectId, 'asset-project');
    assert.equal(imported.assetRoot, 'assets/asset-project');
    assert.equal(imported.relativePath, 'assets/asset-project/图标.png');
    assert.equal(await exists(path.join(workspaceRoot, 'assets', 'asset-project', '图标.png')), true);

    // 同内容同名文件复用：不重复复制、相对路径不变。
    const reused = await service.importProjectImage({ projectId: 'asset-project', sourcePath, approved: true });
    assert.equal(reused.relativePath, imported.relativePath);
    assert.equal(reused.size, imported.size);

    // 同名不同内容自动加 -2 后缀，不静默覆盖。
    const otherDir = path.join(sourceDir, 'other');
    await fs.mkdir(otherDir, { recursive: true });
    const otherPath = path.join(otherDir, '图标.png');
    await fs.writeFile(otherPath, Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000206a86e145', 'hex'));
    const renamed = await service.importProjectImage({ projectId: 'asset-project', sourcePath: otherPath, approved: true });
    assert.equal(renamed.relativePath, 'assets/asset-project/图标-2.png');

    // 工作区相对路径形态：把源放进工作区内再以相对路径导入。
    const workspaceRelativeDir = path.join(workspaceRoot, '素材');
    await fs.mkdir(workspaceRelativeDir, { recursive: true });
    const workspaceSource = path.join(workspaceRelativeDir, '横幅.png');
    await fs.writeFile(workspaceSource, Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c626001000000ffff0300000502579b2f0000000049454e44ae426082', 'hex'));
    const relativeImported = await service.importProjectImage({ projectId: 'asset-project', sourcePath: '素材/横幅.png', approved: true });
    assert.equal(relativeImported.relativePath, 'assets/asset-project/横幅.png');

    // 中文报错：缺 projectId / 缺 sourcePath / 源不存在 / 项目未注册 / 非图片扩展名。
    await assert.rejects(() => service.importProjectImage({ sourcePath, approved: true }), /缺少 projectId/u);
    await assert.rejects(() => service.importProjectImage({ projectId: 'asset-project', approved: true }), /缺少 sourcePath/u);
    await assert.rejects(
      () => service.importProjectImage({ projectId: 'asset-project', sourcePath: path.join(sourceDir, '不存在.png'), approved: true }),
      /图片源文件不存在/u
    );
    await assert.rejects(
      () => service.importProjectImage({ projectId: 'ghost-project', sourcePath, approved: true }),
      /未找到项目/u
    );
    const textPath = path.join(sourceDir, '说明.txt');
    await fs.writeFile(textPath, '不是图片', 'utf8');
    await assert.rejects(
      () => service.importProjectImage({ projectId: 'asset-project', sourcePath: textPath, approved: true }),
      /仅支持 PNG/u
    );

    const auditLog = await fs.readFile(path.join(workspaceRoot, '.lingbuilder', 'ai-bridge-log.jsonl'), 'utf8');
    assert.match(auditLog, /"action":"project\.importImage"/u);
    assert.match(auditLog, /assets\/asset-project\/图标\.png/u);
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge workspace.open 拉起独立 IDE 窗口：权限门禁/路径校验/剥 ELECTRON_RUN_AS_NODE/审计', async () => {
  const workspaceRoot = await createTempWorkspace();
  const targetWorkspace = path.join(workspaceRoot, '..', `workspace-open-target-${Date.now()}`);
  await fs.mkdir(targetWorkspace, { recursive: true });
  // .lbsln 解决方案入口夹具：入口文件 + 内部状态文件（solution.json）。
  const lbslnWorkspace = path.join(workspaceRoot, '..', `workspace-open-lbsln-${Date.now()}`);
  await fs.mkdir(path.join(lbslnWorkspace, '.lingbuilder'), { recursive: true });
  await fs.writeFile(path.join(lbslnWorkspace, '.lingbuilder', 'solution.json'), '{}', 'utf8');
  await fs.writeFile(path.join(lbslnWorkspace, '示例.lbsln'), JSON.stringify({
    schemaVersion: 1,
    kind: 'lingbuilder-solution',
    solutionFile: '.lingbuilder/solution.json'
  }), 'utf8');

  const spawnInvocations: Array<{ command: string; args: readonly string[]; options: { env?: NodeJS.ProcessEnv; detached?: boolean; windowsHide?: unknown } }> = [];
  const fakeSpawn = ((command: string, args: readonly string[], options: any) => {
    spawnInvocations.push({ command, args, options });
    const child = new EventEmitter() as never;
    (child as unknown as { unref: () => void }).unref = () => undefined;
    setImmediate(() => (child as unknown as EventEmitter).emit('spawn'));
    return child;
  }) as never;
  const userDataRoot = path.join(workspaceRoot, 'window-user-data');
  const makeService = (permission: 'readonly' | 'preview' | 'yolo', token: string) => new AiBridgeService(
    { ...createOptions(workspaceRoot, permission), token },
    { spawnWorkspaceWindow: fakeSpawn, workspaceWindowUserDataRoot: userDataRoot }
  );
  const readonlyService = makeService('readonly', 'workspace-open-readonly-token');
  const previewService = makeService('preview', 'workspace-open-preview-token');
  const yoloService = makeService('yolo', 'workspace-open-yolo-token');
  const previousExecutableEnv = process.env.LINGBUILDER_EXECUTABLE_PATH;
  process.env.LINGBUILDER_EXECUTABLE_PATH = 'C:\\fake\\LingBuilder.exe';
  try {
    // 权限门禁：readonly 全拒；preview 未批准拒绝；preview 批准后放行。
    await assert.rejects(() => readonlyService.openWorkspaceWindow({ workspacePath: targetWorkspace, approved: true }), /只读模式/u);
    await assert.rejects(() => previewService.openWorkspaceWindow({ workspacePath: targetWorkspace }), /approved=true/u);
    // 参数校验：缺路径 / 相对路径 / 路径不存在（不静默建目录）。
    await assert.rejects(() => yoloService.openWorkspaceWindow({}), /缺少 workspacePath/u);
    await assert.rejects(() => yoloService.openWorkspaceWindow({ workspacePath: '相对/路径' }), /绝对路径/u);
    await assert.rejects(
      () => yoloService.openWorkspaceWindow({ workspacePath: path.join(workspaceRoot, '不存在的目录') }),
      /工作区路径不存在/u
    );

    const opened = await yoloService.openWorkspaceWindow({ workspacePath: targetWorkspace });
    assert.equal(opened.ok, true);
    assert.equal(opened.sameAsBridgeWorkspace, false);
    assert.equal(spawnInvocations.length, 1);
    const invocation = spawnInvocations[0];
    assert.equal(invocation.command, 'C:\\fake\\LingBuilder.exe', '必须用 LINGBUILDER_EXECUTABLE_PATH 解析出的 GUI exe 拉起窗口');
    assert.ok(invocation.args.includes('--workspace') && invocation.args.includes(targetWorkspace), '启动参数必须带 --workspace 目标路径');
    assert.ok(invocation.args.includes('--new-window'), '启动参数必须带 --new-window');
    assert.equal(invocation.options.detached, true, '必须 detached（独立于 Bridge 生命周期）');
    assert.equal(invocation.options.windowsHide, undefined, '绝不能带 windowsHide（CREATE_NO_WINDOW 抑制 GUI 首帧）');
    assert.ok(invocation.options.env?.LINGBUILDER_REC_USER_DATA, '必须注入独立实例 userData');
    assert.equal(invocation.options.env?.ELECTRON_RUN_AS_NODE, undefined, '必须剥掉 ELECTRON_RUN_AS_NODE，否则新窗口变 node 进程无界面');
    assert.ok(String(invocation.options.env?.LINGBUILDER_REC_USER_DATA).startsWith(userDataRoot), '独立 userData 必须落在注入的根目录下');

    // .lbsln 解决方案入口解析到工作区目录。
    const openedFromLbsln = await previewService.openWorkspaceWindow({ workspacePath: path.join(lbslnWorkspace, '示例.lbsln'), approved: true });
    assert.equal(openedFromLbsln.ok, true);
    assert.equal(openedFromLbsln.workspacePath, path.resolve(lbslnWorkspace), '.lbsln 必须解析到其所在工作区目录');

    // 同工作区提示位：目标是 Bridge 当前工作区时 sameAsBridgeWorkspace=true。
    const openedSame = await yoloService.openWorkspaceWindow({ workspacePath: workspaceRoot });
    assert.equal(openedSame.sameAsBridgeWorkspace, true);
    assert.match(openedSame.message, /独立 IDE 窗口实例/u);

    const auditLog = await fs.readFile(path.join(workspaceRoot, '.lingbuilder', 'ai-bridge-log.jsonl'), 'utf8');
    assert.match(auditLog, /"action":"workspace\.open"/u);
    assert.match(auditLog, /workspace-open-target/u);
  } finally {
    if (previousExecutableEnv === undefined) delete process.env.LINGBUILDER_EXECUTABLE_PATH;
    else process.env.LINGBUILDER_EXECUTABLE_PATH = previousExecutableEnv;
    await readonlyService.shutdown();
    await previewService.shutdown();
    await yoloService.shutdown();
  }
});

test('AI Bridge project creation supports outputType dll and rejects conflicting template combinations', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService({ ...createOptions(workspaceRoot, 'yolo'), token: 'output-type-test-token' });

  const dllPreview = await service.createProject({
    name: 'AI 数学库',
    projectId: 'ai-math-dll',
    templateId: 'hello-window',
    outputType: 'dll',
    openInWorkbench: false
  });
  assert.equal(dllPreview.preview.project.buildProperties?.outputType, 'dll', '窗口模板 + outputType=dll 必须写入项目属性');

  const dllCreated = await service.createProject({
    name: 'AI 数学库',
    projectId: 'ai-math-dll',
    templateId: 'hello-window',
    outputType: 'dll',
    openInWorkbench: false,
    approved: true
  });
  assert.equal(dllCreated.applied, true);
  assert.equal(dllCreated.result?.project.buildProperties?.outputType, 'dll');

  await assert.rejects(
    () => service.createProject({ name: '控制台DLL', projectId: 'console-dll', templateId: 'windows-console', outputType: 'dll', openInWorkbench: false }),
    /控制台项目不支持 DLL 输出/u,
    '控制台模板 + dll 必须拒绝'
  );
  await assert.rejects(
    () => service.createProject({ name: 'EmojiDLL', projectId: 'emoji-dll', templateId: 'new-emoji-fbro-browser-shell', outputType: 'dll', openInWorkbench: false }),
    /new_emoji 原生界面后端不支持 DLL 输出/u,
    'new_emoji 模板 + dll 必须拒绝'
  );
  await assert.rejects(
    () => service.createProject({ name: 'DLL转EXE', projectId: 'dll-exe', templateId: 'windows-dll', outputType: 'exe', openInWorkbench: false }),
    /windows-dll 模板本身就是动态链接库/u,
    'windows-dll 模板 + exe 必须拒绝'
  );

  await service.shutdown();
});

test('AI Bridge project creation previews, enables modules, writes navigation, and supports guarded undo', async () => {
  const workspaceRoot = await createTempWorkspace();
  const previewService = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const preview = await previewService.createProject({
    name: 'AI 问候项目',
    projectId: 'ai-hello',
    templateId: 'hello-window',
    enabledModuleIds: ['lingbuilder.win32.common-controls']
  });
  assert.equal(preview.applied, false);
  assert.equal(preview.preview.project.id, 'ai-hello');
  assert.equal(await exists(path.join(workspaceRoot, 'src', 'ai-hello')), false);
  await previewService.shutdown();

  const writeService = new AiBridgeService({ ...createOptions(workspaceRoot, 'yolo'), token: 'project-create-test-token' });
  const created = await writeService.createProject({
    name: 'AI 问候项目',
    projectId: 'ai-hello',
    templateId: 'hello-window',
    enabledModuleIds: ['lingbuilder.win32.common-controls'],
    approved: true
  });
  assert.equal(created.applied, true);
  assert.equal(created.result?.project.id, 'ai-hello');
  assert.ok(await exists(path.join(workspaceRoot, 'src', 'ai-hello', 'MainWindow.lcpp')));
  assert.ok(await exists(path.join(workspaceRoot, '.lingbuilder', 'projects', 'ai-hello', 'project-modules.json')));
  assert.ok(await exists(path.join(workspaceRoot, '.lingbuilder', 'ai-bridge', 'workbench-navigation.json')));
  const receiptId = created.result?.receipt.receiptId;
  assert.ok(receiptId);
  const undone = await writeService.undoProjectCreate(receiptId!, true);
  assert.equal(undone.projectId, 'ai-hello');
  assert.equal(await exists(path.join(workspaceRoot, 'src', 'ai-hello')), false);
  await writeService.shutdown();
});

test('AI Bridge project creation inherits the workspace module manifest when omitted', async () => {
  const workspaceRoot = await createTempWorkspace();
  await fs.mkdir(path.join(workspaceRoot, '.lingbuilder'), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, '.lingbuilder', 'project-modules.json'), JSON.stringify({
    schemaVersion: 1,
    enabledModuleIds: ['lingbuilder.win32.basic', 'lingbuilder.win32.common-controls'],
    pinnedVersions: {
      'lingbuilder.win32.basic': '1.0.0',
      'lingbuilder.win32.common-controls': '1.0.0'
    }
  }, null, 2), 'utf8');

  const previewService = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const request = {
    name: '继承模块项目',
    projectId: 'inherit-modules',
    templateId: 'hello-window' as const,
    openInWorkbench: false
  };
  const preview = await previewService.createProject(request);
  assert.equal(preview.applied, false);
  assert.equal(preview.preview.modules.selection, 'global-default');
  assert.ok(preview.preview.modules.requestedModuleIds.includes('lingbuilder.win32.common-controls'));
  assert.equal(preview.preview.modules.projectModuleFile, '.lingbuilder/projects/inherit-modules/project-modules.json');
  assert.ok(preview.preview.files.some(file => file.relativePath === preview.preview.modules.projectModuleFile
    && file.content.includes('lingbuilder.win32.common-controls')));
  await previewService.shutdown();

  const writeService = new AiBridgeService({ ...createOptions(workspaceRoot, 'yolo'), token: 'inherit-modules-token' });
  const created = await writeService.createProject({ ...request, approved: true });
  assert.equal(created.applied, true);
  const projectModulePath = path.join(workspaceRoot, '.lingbuilder', 'projects', 'inherit-modules', 'project-modules.json');
  const saved = JSON.parse(await fs.readFile(projectModulePath, 'utf8')) as { enabledModuleIds: string[] };
  assert.ok(saved.enabledModuleIds.includes('lingbuilder.win32.common-controls'));
  const modules = await writeService.listModules('inherit-modules');
  assert.ok(modules.enabledModules.some(module => module.id === 'lingbuilder.win32.common-controls'));
  assert.ok(modules.availableModules.every(module => typeof module === 'string'), '未启用模块必须是一行紧凑摘要');
  assert.ok(String(modules.hint).includes('lingbuilder.module.info'));

  const undone = await writeService.undoProjectCreate(created.result!.receipt.receiptId, true);
  assert.equal(undone.projectId, 'inherit-modules');
  assert.equal(await exists(projectModulePath), false);

  const explicitBasic = await writeService.createProject({
    ...request,
    projectId: 'explicit-basic',
    enabledModuleIds: [],
    approved: true
  });
  const explicitPath = path.join(workspaceRoot, '.lingbuilder', 'projects', 'explicit-basic', 'project-modules.json');
  const explicitSaved = JSON.parse(await fs.readFile(explicitPath, 'utf8')) as { enabledModuleIds: string[] };
  // 显式空清单仍会补默认启用模块（DEFAULT_ENABLED_MODULE_IDS + 内置依赖自动带上），
  // 参见 moduleService「默认启用模块补齐」；进程内存依赖缓冲区模块。
  assert.deepEqual(explicitSaved.enabledModuleIds, [
    'lingbuilder.win32.basic',
    'lingbuilder.advanced.process-memory',
    'lingbuilder.std.buffer'
  ]);
  assert.equal(explicitBasic.result?.modules.selection, 'explicit');
  await writeService.undoProjectCreate(explicitBasic.result!.receipt.receiptId, true);
  assert.equal(await exists(explicitPath), false);
  await writeService.shutdown();
});

test('AI Bridge DLL project creation keeps the LCPP source but omits a window designer model', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const preview = await service.createProject({
    name: 'AI DLL 项目',
    projectId: 'ai-dll',
    templateId: 'windows-dll',
    openInWorkbench: false
  });
  assert.equal(preview.applied, false);
  assert.equal(preview.preview.project.type, 'windows-dll');
  assert.equal(preview.preview.designerProject, undefined);
  assert.equal(preview.preview.navigation.filePath, 'src/ai-dll/DllApi.lcpp');
  assert.ok(preview.preview.files.some(file => file.relativePath === 'src/ai-dll/DllApi.lcpp' && file.kind === 'source'));
  await service.shutdown();
});

test('AI Bridge browser shell template previews defaults, creates atomically, and supports undo', async () => {
  const workspaceRoot = await createTempWorkspace();
  await installTestModule(workspaceRoot, {
    schemaVersion: 2,
    id: 'lingbuilder.new_emoji.ui',
    name: 'new_emoji 原生界面库',
    version: '2.0.0',
    minLingBuilderVersion: '0.3.0',
    category: '界面',
    description: 'AI Bridge 浏览器外壳模板测试用 new_emoji 模块。',
    contributes: { docs: [{ title: '测试文档', path: 'docs/README.md' }] }
  }, 'docs/README.md');
  await installTestModule(workspaceRoot, {
    schemaVersion: 2,
    id: 'lingbuilder.fbro.sdk',
    name: 'FBro SDK',
    version: '135.0.21.2.1.0',
    category: '界面',
    description: 'AI Bridge 浏览器外壳模板测试用只读 SDK 资产模块。'
  });

  const request = {
    name: 'AI 浏览器外壳',
    projectId: 'ai-browser-shell',
    templateId: 'new-emoji-fbro-browser-shell' as const,
    openInWorkbench: false
  };
  const previewService = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const templates = await previewService.listProjectTemplates();
  assert.ok(templates.templates.some(template => template.id === request.templateId));
  const preview = await previewService.createProject(request);
  assert.equal(preview.applied, false);
  assert.equal(preview.preview.modules.selection, 'template-default');
  assert.deepEqual(preview.preview.modules.requestedModuleIds, [
    'lingbuilder.win32.basic',
    'lingbuilder.new_emoji.ui',
    'lingbuilder.fbro.browser',
    'lingbuilder.fbro.sdk',
    'lingbuilder.new_emoji.fbro-shell'
  ]);
  assert.equal(preview.preview.project.buildProperties?.architecture, 'x64');
  const mainWindow = preview.preview.designerProject.windows[0];
  assert.equal(mainWindow.width, 1180);
  assert.equal(mainWindow.height, 760);
  assert.equal(mainWindow.designerBackend, 'new-emoji');
  assert.equal(mainWindow.windowFrame?.preset, 'browserShell');
  assert.equal(mainWindow.windowFrame?.flags, 0x3f);
  const sourcePreview = preview.preview.files.find(file => file.relativePath.endsWith('/MainWindow.lcpp'));
  assert.match(sourcePreview?.content || '', /浏览器外壳_创建\(浏览器标签页, 浏览器页面占位, &浏览器状态改变\)/u);
  assert.match(sourcePreview?.content || '', /Ctrl键按下 并且 键码 == 76/u);
  assert.equal(await exists(path.join(workspaceRoot, 'src', request.projectId)), false);
  assert.equal(await exists(path.join(workspaceRoot, '.lingbuilder', 'projects', request.projectId)), false);
  await previewService.shutdown();

  const writeService = new AiBridgeService({ ...createOptions(workspaceRoot, 'yolo'), token: 'browser-shell-create-token' });
  const created = await writeService.createProject({ ...request, approved: true });
  assert.equal(created.applied, true);
  const moduleManifestPath = path.join(workspaceRoot, '.lingbuilder', 'projects', request.projectId, 'project-modules.json');
  const savedModules = JSON.parse(await fs.readFile(moduleManifestPath, 'utf8')) as { enabledModuleIds: string[] };
  assert.ok(savedModules.enabledModuleIds.includes('lingbuilder.new_emoji.fbro-shell'));
  assert.ok(savedModules.enabledModuleIds.includes('lingbuilder.fbro.sdk'));
  assert.ok(await exists(path.join(workspaceRoot, 'src', request.projectId, 'MainWindow.lcpp')));
  assert.ok(await exists(path.join(workspaceRoot, '.lingbuilder', 'projects', request.projectId, 'window-designer.json')));

  const undone = await writeService.undoProjectCreate(created.result!.receipt.receiptId, true);
  assert.equal(undone.projectId, request.projectId);
  assert.equal(await exists(path.join(workspaceRoot, 'src', request.projectId)), false);
  assert.equal(await exists(path.join(workspaceRoot, '.lingbuilder', 'projects', request.projectId)), false);
  await writeService.shutdown();
});

test('AI Bridge refuses project creation undo after generated files change', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService({ ...createOptions(workspaceRoot, 'yolo'), token: 'project-create-conflict-token' });
  const created = await service.createProject({ name: '不可撤销项目', projectId: 'undo-conflict', approved: true });
  await fs.appendFile(path.join(workspaceRoot, 'src', 'undo-conflict', 'MainWindow.lcpp'), '\n调试输出("用户修改")\n', 'utf8');
  await assert.rejects(() => service.undoProjectCreate(created.result!.receipt.receiptId, true), /文件已经被修改/u);
  await service.shutdown();
});

test('AI Bridge rejects workspace path traversal', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  await assert.rejects(
    () => service.readFile('../outside.md'),
    /路径越界/
  );
});

test('AI Bridge file.read 按 GBK 回退解码旧编码文件并标注 legacyEncodingDecoded（v7）', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  // 「中文」的 GBK 字节（Node 无 GBK 编码器，手工拼字节；0xD6D0=中 0xCEC4=文）。
  await fs.writeFile(path.join(workspaceRoot, 'thirdparty.h'), Buffer.concat([
    Buffer.from('#pragma once\r\n// gbk note: ', 'utf8'),
    Buffer.from([0xd6, 0xd0, 0xce, 0xc4]),
    Buffer.from('\r\ninline int probe(int a) { return a + 1; }\r\n', 'utf8')
  ]));
  const legacy = await service.readFile('thirdparty.h');
  assert.equal(legacy.legacyEncodingDecoded, 'gbk');
  assert.ok(legacy.content.includes('中文'), `GBK 解码内容缺中文：${legacy.content}`);
  // 坏字节（0xFF 非 UTF-8 亦非 GBK/GB18030）保留原解码错误。
  await fs.writeFile(path.join(workspaceRoot, 'broken.h'), Buffer.from([0x23, 0x41, 0xff, 0x42, 0x0a]));
  await assert.rejects(() => service.readFile('broken.h'), /合法的 UTF-8/u);
  await service.shutdown();
});

test('workspace path policy blocks link escape and AI Bridge does not traverse links', async t => {
  const workspaceRoot = await createTempWorkspace();
  const outsideRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-ai-outside-'));
  await fs.writeFile(path.join(outsideRoot, 'secret.md'), 'outside secret', 'utf8');
  const linkPath = path.join(workspaceRoot, 'linked-outside');
  try {
    await fs.symlink(outsideRoot, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error: any) {
    if (error?.code === 'EPERM' || error?.code === 'EACCES') {
      t.skip('当前环境不允许创建符号链接或目录联接。');
      return;
    }
    throw error;
  }

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  await assert.rejects(
    () => service.readFile('linked-outside/secret.md'),
    /符号链接|目录联接/
  );
  await fs.writeFile(path.join(workspaceRoot, 'inside.md'), 'inside content', 'utf8');
  try {
    await fs.symlink(path.join(workspaceRoot, 'inside.md'), path.join(workspaceRoot, 'inside-link.md'), 'file');
    await assert.rejects(
      () => service.readFile('inside-link.md'),
      /符号链接|目录联接/
    );
  } catch (error: any) {
    if (error?.code !== 'EPERM' && error?.code !== 'EACCES') throw error;
    t.diagnostic('当前环境不允许创建文件符号链接；目录联接回归仍已执行。');
  }
  const tree = await service.listWorkspaceTree();
  assert.equal(tree.some(entry => entry.name === 'linked-outside'), false);
  assert.equal(tree.some(entry => entry.name === 'inside-link.md'), false);
  await assert.rejects(
    () => service.searchFiles({ query: 'secret', include: ['linked-outside'] }),
    /符号链接|目录联接/
  );

  const policy = new WorkspacePathPolicy(workspaceRoot);
  await assert.rejects(
    () => policy.resolveForWrite('linked-outside/new.lcpp'),
    /符号链接|目录联接/
  );
  await fs.mkdir(path.join(workspaceRoot, 'safe-output'), { recursive: true });
  await fs.symlink(outsideRoot, path.join(workspaceRoot, 'safe-output', 'nested-link'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(
    () => policy.resolveDirectoryForWrite('safe-output'),
    /符号链接|目录联接/
  );

  const auditLog = await fs.readFile(path.join(workspaceRoot, '.lingbuilder', 'ai-bridge-log.jsonl'), 'utf8');
  assert.match(auditLog, /"action":"file.read"/u);
  assert.match(auditLog, /"ok":false/u);
});

test('renderer server runtime is loopback-only and requires a session token outside explicit dev mode', () => {
  const workspaceRoot = path.resolve(os.tmpdir(), 'lingbuilder-server-workspace');
  const rulebookPath = path.join(workspaceRoot, 'LingBuilder AI 规则手册.md');
  const base = {
    NODE_ENV: 'production',
    LINGBUILDER_WORKSPACE_ROOT: workspaceRoot,
    RULEBOOK_PATH: rulebookPath,
    STATIC_ROOT: path.join(workspaceRoot, 'dist'),
    LINGBUILDER_USER_SETTINGS_PATH: path.join(workspaceRoot, 'profile', 'settings.json'),
    SESSION_TOKEN: 'renderer-secret',
    HOST: '127.0.0.1',
    PORT: '0'
  } as NodeJS.ProcessEnv;
  const config = resolveServerRuntimeConfig(base);
  assert.equal(config.port, 0);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.userSettingsPath, path.join(workspaceRoot, 'profile', 'settings.json'));
  assert.equal(isServerSessionAuthorized(config, ''), false);
  assert.equal(isServerSessionAuthorized(config, 'wrong'), false);
  assert.equal(isServerSessionAuthorized(config, 'renderer-secret'), true);

  assert.throws(
    () => resolveServerRuntimeConfig({ ...base, HOST: '0.0.0.0' }),
    /只允许监听/
  );
  assert.throws(
    () => resolveServerRuntimeConfig({ ...base, SESSION_TOKEN: '' }),
    /SESSION_TOKEN/
  );
  assert.throws(
    () => resolveServerRuntimeConfig({
      ...base,
      LINGBUILDER_AI_BRIDGE_ENABLED: 'true',
      LINGBUILDER_AI_BRIDGE_TOKEN: ''
    }),
    /AI Bridge.*token/i
  );

  const devConfig = resolveServerRuntimeConfig({
    ...base,
    NODE_ENV: 'development',
    SESSION_TOKEN: '',
    LINGBUILDER_DEV_NO_AUTH: 'true'
  });
  assert.equal(devConfig.devNoAuth, true);
  assert.equal(isServerSessionAuthorized(devConfig, ''), true);
});

test('renderer server enforces auth and exposes safe modules, files, process, and environment APIs', { timeout: 45_000 }, async () => {
  const workspaceRoot = await createTempWorkspace();
  const staticRoot = path.join(workspaceRoot, 'static');
  const rulebookPath = path.join(workspaceRoot, 'rulebook.md');
  const userSettingsPath = path.join(workspaceRoot, 'profile', 'settings.json');
  const outsideRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-module-http-outside-'));
  const forbiddenOutput = path.join(outsideRoot, 'should-not-exist');
  await fs.mkdir(staticRoot, { recursive: true });
  await fs.mkdir(path.join(workspaceRoot, 'src'), { recursive: true });
  await fs.mkdir(path.join(workspaceRoot, 'config'), { recursive: true });
  await fs.mkdir(path.join(workspaceRoot, 'external-cmake'), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, 'external-cmake', 'CMakeLists.txt'), 'project(ApiImported)\n', 'utf8');
  await fs.writeFile(path.join(staticRoot, 'index.html'), '<!doctype html><title>LingBuilder Test</title>', 'utf8');
  await fs.writeFile(rulebookPath, '# test rulebook', 'utf8');
  await fs.writeFile(path.join(workspaceRoot, 'src', 'rename-me.lcpp'), '类 重命名测试\n结束类\n', 'utf8');
  const workspaceSearchPath = path.join(workspaceRoot, 'src', 'workspace-search-route.lcpp');
  const workspaceSearchOriginal = '类 专用搜索路由词\n    调试输出("专用搜索路由词")\n结束类\n';
  await fs.writeFile(workspaceSearchPath, workspaceSearchOriginal, 'utf8');
  const legacyEPath = path.join(workspaceRoot, 'src', 'legacy.e');
  const upperLingCppPath = path.join(workspaceRoot, 'src', 'UPPER.LCPP');
  await fs.writeFile(legacyEPath, '类 旧格式源码\n结束类\n', 'utf8');
  await fs.writeFile(upperLingCppPath, '类 大写扩展源码\n结束类\n', 'utf8');
  const formatRoundTripPath = path.join(workspaceRoot, 'src', 'format-roundtrip.lcpp');
  await fs.writeFile(
    formatRoundTripPath,
    encodeTextFile('类 编码往返\n结束类\n', { encoding: 'utf16be', eol: 'crlf' })
  );

  const testDebugAdapter = path.resolve(process.cwd(), '..', '.tools', 'LLVM', 'bin', 'lldb-dap.exe');
  const hasTestDebugAdapter = await exists(testDebugAdapter);
  const child = spawn(process.execPath, ['--import', 'tsx', path.resolve(process.cwd(), 'server.ts')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: '0',
      LINGBUILDER_WORKSPACE_ROOT: workspaceRoot,
      STATIC_ROOT: staticRoot,
      RULEBOOK_PATH: rulebookPath,
      LINGBUILDER_USER_SETTINGS_PATH: userSettingsPath,
      SESSION_TOKEN: 'renderer-session-test',
      ...(hasTestDebugAdapter ? { LINGBUILDER_DEBUG_ADAPTER: testDebugAdapter } : {}),
      LINGBUILDER_AI_BRIDGE_ENABLED: 'false'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let stderr = '';
  child.stderr?.on('data', chunk => { stderr += String(chunk); });
  try {
    const ready = await waitForRendererReady(child, () => stderr);
    const unauthorized = await fetch(`${ready.origin}/api/health`);
    assert.equal(unauthorized.status, 401);
    const unauthorizedEnvironment = await fetch(`${ready.origin}/api/environment/check`);
    assert.equal(unauthorizedEnvironment.status, 401);
    const unauthorizedConfiguration = await fetch(`${ready.origin}/api/configuration`);
    assert.equal(unauthorizedConfiguration.status, 401);
    assert.equal((await fetch(`${ready.origin}/api/tasks`)).status, 401);
    assert.equal((await fetch(`${ready.origin}/api/terminal/sessions`)).status, 401);
    assert.equal((await fetch(`${ready.origin}/api/debug/session`)).status, 401);
    assert.equal((await fetch(`${ready.origin}/api/debug/inspection`)).status, 401);
    assert.equal((await fetch(`${ready.origin}/api/lsp/status`)).status, 401);
    const unauthorizedWorkspaceSearch = await fetch(`${ready.origin}/api/workspace-search/query`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '专用搜索路由词', scope: 'workspace' })
    });
    assert.equal(unauthorizedWorkspaceSearch.status, 401);

    const headers = {
      'content-type': 'application/json',
      'x-lingbuilder-session': 'renderer-session-test'
    };
    const authorized = await fetch(`${ready.origin}/api/health`, { headers });
    assert.equal(authorized.status, 200);
    const terminalCreateResponse = await fetch(`${ready.origin}/api/terminal/sessions`, {
      method: 'POST', headers, body: JSON.stringify({ profile: process.platform === 'win32' ? 'cmd' : 'shell', cwd: '.', cols: 90, rows: 25, env: { LINGBUILDER_TERMINAL_TEST: '真实终端' } })
    });
    assert.equal(terminalCreateResponse.status, 201, await terminalCreateResponse.clone().text());
    const terminalSession = (await terminalCreateResponse.json()).session;
    assert.equal(terminalSession.cols, 90); assert.equal(terminalSession.rows, 25);
    const terminalInput = process.platform === 'win32' ? 'echo %LINGBUILDER_TERMINAL_TEST%\r' : 'echo "$LINGBUILDER_TERMINAL_TEST"\n';
    assert.equal((await fetch(`${ready.origin}/api/terminal/sessions/${terminalSession.id}/input`, { method: 'POST', headers, body: JSON.stringify({ data: terminalInput }) })).status, 200);
    let terminalSnapshot: any;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const list = await (await fetch(`${ready.origin}/api/terminal/sessions`, { headers })).json();
      terminalSnapshot = list.sessions.find((session: any) => session.id === terminalSession.id);
      if (terminalSnapshot?.buffer.includes('真实终端')) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.match(terminalSnapshot?.buffer || '', /真实终端/u);
    const resizedTerminal = await fetch(`${ready.origin}/api/terminal/sessions/${terminalSession.id}/resize`, { method: 'POST', headers, body: JSON.stringify({ cols: 110, rows: 35 }) });
    assert.equal(resizedTerminal.status, 200); assert.equal((await resizedTerminal.json()).session.cols, 110);
    assert.equal((await fetch(`${ready.origin}/api/terminal/sessions/${terminalSession.id}`, { method: 'DELETE', headers })).status, 200);
    const buildConfigurationResponse = await fetch(`${ready.origin}/api/build-configuration`, { method: 'PUT', headers, body: JSON.stringify({ mode: 'Release', architecture: 'x64' }) });
    assert.equal(buildConfigurationResponse.status, 200);
    assert.deepEqual((await buildConfigurationResponse.json()).configuration, { schemaVersion: 1, mode: 'Release', architecture: 'x64' });
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(workspaceRoot, '.lingbuilder', 'build-configuration.json'), 'utf8')), { schemaVersion: 1, mode: 'Release', architecture: 'x64' });
    const debugSessionResponse = await fetch(`${ready.origin}/api/debug/session`, { headers });
    assert.equal(debugSessionResponse.status, 200); assert.equal((await debugSessionResponse.json()).session, null);
    const releaseDebugResponse = await fetch(`${ready.origin}/api/debug/start`, { method: 'POST', headers, body: JSON.stringify({ projectId: 'lingbuilder-ui-project', breakpoints: [] }) });
    assert.equal(releaseDebugResponse.status, 400); assert.match((await releaseDebugResponse.json()).error, /Debug/u);
    assert.equal((await fetch(`${ready.origin}/api/debug/next`, { method: 'POST', headers })).status, 400);
    assert.equal((await fetch(`${ready.origin}/api/debug/inspection`, { headers })).status, 400);
    if (hasTestDebugAdapter) {
      const debugConfigurationResponse = await fetch(`${ready.origin}/api/build-configuration`, { method: 'PUT', headers, body: JSON.stringify({ mode: 'Debug', architecture: 'x64' }) });
      assert.equal(debugConfigurationResponse.status, 200);
      const nativeDebugStart = await fetch(`${ready.origin}/api/debug/start`, { method: 'POST', headers, body: JSON.stringify({ projectId: 'lingbuilder-ui-project', breakpoints: [], stopAtEntry: true }) });
      assert.equal(nativeDebugStart.status, 200, await nativeDebugStart.clone().text());
      let nativeDebugSession = (await nativeDebugStart.json()).session;
      for (let attempt = 0; attempt < 80 && nativeDebugSession?.state !== 'stopped'; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 50));
        nativeDebugSession = (await (await fetch(`${ready.origin}/api/debug/session`, { headers })).json()).session;
      }
      assert.equal(nativeDebugSession?.state, 'stopped');
      const inspectionResponse = await fetch(`${ready.origin}/api/debug/inspection`, { headers });
      assert.equal(inspectionResponse.status, 200, await inspectionResponse.clone().text());
      const inspection = (await inspectionResponse.json()).inspection;
      assert.ok(inspection.threads.length >= 1); assert.ok(inspection.stackFrames.length >= 1); assert.ok(inspection.scopes.length >= 1);
      const evaluateResponse = await fetch(`${ready.origin}/api/debug/evaluate`, { method: 'POST', headers, body: JSON.stringify({ expression: '1 + 2', frameId: inspection.frameId }) });
      assert.equal(evaluateResponse.status, 200, await evaluateResponse.clone().text()); assert.match((await evaluateResponse.json()).evaluation.result, /3/u);
      const expandable = inspection.scopes.flatMap((scope: any) => scope.variables).find((variable: any) => variable.variablesReference > 0);
      if (expandable) assert.equal((await fetch(`${ready.origin}/api/debug/variables/${expandable.variablesReference}`, { headers })).status, 200);
      assert.equal((await fetch(`${ready.origin}/api/debug/next`, { method: 'POST', headers })).status, 200);
      assert.equal((await fetch(`${ready.origin}/api/debug/stop`, { method: 'POST', headers })).status, 200);
    }
    const importedProjectResponse = await fetch(`${ready.origin}/api/solution/import`, { method: 'POST', headers, body: JSON.stringify({ projectFile: 'external-cmake/CMakeLists.txt' }) });
    assert.equal(importedProjectResponse.status, 200, await importedProjectResponse.clone().text());
    const importedProject = (await importedProjectResponse.json()).project;
    assert.equal(importedProject.type, 'external-cmake');
    const importedPropertiesResponse = await fetch(`${ready.origin}/api/solution/projects/${encodeURIComponent(importedProject.id)}`, {
      method: 'PATCH', headers, body: JSON.stringify({ buildProperties: { configuration: 'Release', architecture: 'x64', additionalArguments: ['-DAPI_TEST=ON'] } })
    });
    assert.equal(importedPropertiesResponse.status, 200);
    for (const projectId of ['dependency-core', 'dependency-app']) {
      const created = await fetch(`${ready.origin}/api/solution/projects`, { method: 'POST', headers, body: JSON.stringify({ name: projectId, projectId }) });
      assert.equal(created.status, 200, await created.clone().text());
    }
    const referenceResponse = await fetch(`${ready.origin}/api/solution/projects/dependency-app`, {
      method: 'PATCH', headers, body: JSON.stringify({ references: ['dependency-core'], startupProjectIds: ['dependency-app', 'dependency-core'] })
    });
    assert.equal(referenceResponse.status, 200);
    const referenceSolution = (await referenceResponse.json()).solution;
    assert.deepEqual(referenceSolution.projects.find((project: any) => project.id === 'dependency-app').references, ['dependency-core']);
    assert.deepEqual(referenceSolution.startupProjectIds, ['dependency-app', 'dependency-core']);
    const cycleResponse = await fetch(`${ready.origin}/api/solution/projects/dependency-core`, {
      method: 'PATCH', headers, body: JSON.stringify({ references: ['dependency-app'] })
    });
    assert.equal(cycleResponse.status, 400);
    const cleanTaskResponse = await fetch(`${ready.origin}/api/solution/clean`, { method: 'POST', headers, body: '{}' });
    assert.equal(cleanTaskResponse.status, 200, await cleanTaskResponse.clone().text());
    const cleanTask = await cleanTaskResponse.json();
    assert.equal(typeof cleanTask.taskId, 'string');
    const taskListResponse = await fetch(`${ready.origin}/api/tasks`, { headers });
    assert.equal(taskListResponse.status, 200);
    const taskList = await taskListResponse.json();
    assert.equal(taskList.tasks.find((task: any) => task.id === cleanTask.taskId)?.state, 'succeeded');
    const lspStatusResponse = await fetch(`${ready.origin}/api/lsp/status`, { headers });
    assert.equal(lspStatusResponse.status, 200);
    assert.equal((await lspStatusResponse.json()).status.state, 'stopped');
    const invalidLspDocument = await fetch(`${ready.origin}/api/lsp/documents`, {
      method: 'PUT', headers, body: JSON.stringify({ filePath: 'src/not-cpp.txt', text: 'text' })
    });
    assert.equal(invalidLspDocument.status, 400);
    const rejectedLspMethod = await fetch(`${ready.origin}/api/lsp/request`, {
      method: 'POST', headers, body: JSON.stringify({ method: 'workspace/executeCommand' })
    });
    assert.equal(rejectedLspMethod.status, 400);
    const emptyRefactorPreview = await fetch(`${ready.origin}/api/lsp/refactor/preview`, {
      method: 'POST', headers, body: JSON.stringify({ kind: 'codeAction', edit: { changes: {} } })
    });
    assert.equal(emptyRefactorPreview.status, 400);

    const invalidWorkspaceSearch = await fetch(`${ready.origin}/api/workspace-search/query`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query: '', scope: 'workspace' })
    });
    assert.equal(invalidWorkspaceSearch.status, 400);
    const invalidWorkspaceSearchBody = await invalidWorkspaceSearch.json();
    assert.equal(invalidWorkspaceSearchBody.ok, false);
    assert.equal(invalidWorkspaceSearchBody.code, 'INVALID_REQUEST');
    assert.match(invalidWorkspaceSearchBody.error, /搜索内容不能为空/u);

    const workspaceQueryResponse = await fetch(`${ready.origin}/api/workspace-search/query`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query: '专用搜索路由词',
        scope: 'file',
        filePath: 'src/workspace-search-route.lcpp',
        matchCase: true
      })
    });
    assert.equal(workspaceQueryResponse.status, 200, await workspaceQueryResponse.clone().text());
    const workspaceQuery = await workspaceQueryResponse.json();
    assert.equal(workspaceQuery.ok, true);
    assert.equal(workspaceQuery.matches.length, 2);

    const workspacePreviewResponse = await fetch(`${ready.origin}/api/workspace-search/preview`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        queryId: workspaceQuery.queryId,
        replacement: '已替换路由词'
      })
    });
    assert.equal(workspacePreviewResponse.status, 200, await workspacePreviewResponse.clone().text());
    const workspacePreview = await workspacePreviewResponse.json();
    assert.equal(workspacePreview.ok, true);
    assert.equal(workspacePreview.replacementCount, 2);
    assert.match(workspacePreview.files[0].after, /已替换路由词/u);
    assert.equal(await fs.readFile(workspaceSearchPath, 'utf8'), workspaceSearchOriginal);

    const workspaceApplyResponse = await fetch(`${ready.origin}/api/workspace-search/apply`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ previewId: workspacePreview.previewId })
    });
    assert.equal(workspaceApplyResponse.status, 200, await workspaceApplyResponse.clone().text());
    const workspaceApply = await workspaceApplyResponse.json();
    assert.equal(workspaceApply.ok, true);
    assert.equal(workspaceApply.replacementCount, 2);
    assert.match(await fs.readFile(workspaceSearchPath, 'utf8'), /已替换路由词/u);

    const workspaceRollbackResponse = await fetch(`${ready.origin}/api/workspace-search/rollback`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ transactionId: workspaceApply.transactionId })
    });
    assert.equal(workspaceRollbackResponse.status, 200, await workspaceRollbackResponse.clone().text());
    const workspaceRollback = await workspaceRollbackResponse.json();
    assert.equal(workspaceRollback.ok, true);
    assert.deepEqual(workspaceRollback.restoredFiles, ['src/workspace-search-route.lcpp']);
    assert.equal(await fs.readFile(workspaceSearchPath, 'utf8'), workspaceSearchOriginal);

    const staleWorkspaceQueryResponse = await fetch(`${ready.origin}/api/workspace-search/query`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query: '专用搜索路由词',
        scope: 'file',
        filePath: 'src/workspace-search-route.lcpp'
      })
    });
    assert.equal(staleWorkspaceQueryResponse.status, 200, await staleWorkspaceQueryResponse.clone().text());
    const staleWorkspaceQuery = await staleWorkspaceQueryResponse.json();
    const staleWorkspacePreviewResponse = await fetch(`${ready.origin}/api/workspace-search/preview`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ queryId: staleWorkspaceQuery.queryId, replacement: '冲突路由词' })
    });
    assert.equal(staleWorkspacePreviewResponse.status, 200, await staleWorkspacePreviewResponse.clone().text());
    const staleWorkspacePreview = await staleWorkspacePreviewResponse.json();
    await fs.writeFile(workspaceSearchPath, '类 外部修改\n结束类\n', 'utf8');
    const staleWorkspaceApplyResponse = await fetch(`${ready.origin}/api/workspace-search/apply`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ previewId: staleWorkspacePreview.previewId })
    });
    assert.equal(staleWorkspaceApplyResponse.status, 409);
    const staleWorkspaceApply = await staleWorkspaceApplyResponse.json();
    assert.equal(staleWorkspaceApply.ok, false);
    assert.equal(staleWorkspaceApply.code, 'FILE_CHANGED');
    assert.match(staleWorkspaceApply.error, /文件在预览后被修改|已在搜索后被修改/u);
    assert.equal(await fs.readFile(workspaceSearchPath, 'utf8'), '类 外部修改\n结束类\n');
    await fs.writeFile(workspaceSearchPath, workspaceSearchOriginal, 'utf8');

    const projectFilesResponse = await fetch(
      `${ready.origin}/api/window-designer/files?projectId=lingbuilder-ui-project`,
      { headers }
    );
    assert.equal(projectFilesResponse.status, 200, await projectFilesResponse.clone().text());
    const projectFiles = await projectFilesResponse.json();
    assert.equal(projectFiles.files['src/format-roundtrip.lcpp'], '类 编码往返\n结束类\n');
    assert.deepEqual(projectFiles.fileFormats['src/format-roundtrip.lcpp'], {
      encoding: 'utf16be',
      eol: 'crlf'
    });
    assert.equal(projectFiles.files['src/legacy.e'], '类 旧格式源码\n结束类\n');
    assert.equal(projectFiles.files['src/UPPER.LCPP'], '类 大写扩展源码\n结束类\n');

    const saveProjectFilesResponse = await fetch(`${ready.origin}/api/window-designer/files`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        projectId: 'lingbuilder-ui-project',
        files: {
          'src/format-roundtrip.lcpp': '类 已转换编码\n结束类\n',
          'src/legacy.e': '类 已保存旧格式源码\n结束类\n',
          'src/UPPER.LCPP': '类 已保存大写扩展源码\n结束类\n'
        },
        fileFormats: {
          'src/format-roundtrip.lcpp': { encoding: 'utf8bom', eol: 'crlf' },
          'src/legacy.e': { encoding: 'utf8', eol: 'lf' },
          'src/UPPER.LCPP': { encoding: 'utf8bom', eol: 'lf' }
        }
      })
    });
    assert.equal(saveProjectFilesResponse.status, 200, await saveProjectFilesResponse.clone().text());
    const savedFormat = decodeTextFile(await fs.readFile(formatRoundTripPath));
    assert.equal(savedFormat.content, '类 已转换编码\n结束类\n');
    assert.deepEqual(savedFormat.format, { encoding: 'utf8bom', eol: 'crlf' });
    assert.equal((await fs.readFile(legacyEPath, 'utf8')), '类 已保存旧格式源码\n结束类\n');
    assert.deepEqual(decodeTextFile(await fs.readFile(upperLingCppPath)).format, {
      encoding: 'utf8bom',
      eol: 'lf'
    });

    const invalidProjectFormatResponse = await fetch(`${ready.origin}/api/window-designer/files`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        projectId: 'lingbuilder-ui-project',
        files: {
          'src/legacy.e': '该文件也不能部分写入',
          'src/format-roundtrip.lcpp': '不会写入'
        },
        fileFormats: { 'src/format-roundtrip.lcpp': { encoding: 'gbk', eol: 'lf' } }
      })
    });
    assert.equal(invalidProjectFormatResponse.status, 400);
    assert.match((await invalidProjectFormatResponse.json()).error, /不支持的文本编码/u);
    assert.equal((await fs.readFile(legacyEPath, 'utf8')), '类 已保存旧格式源码\n结束类\n');

    const rejectedProjectExtensionResponse = await fetch(`${ready.origin}/api/window-designer/files`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        projectId: 'lingbuilder-ui-project',
        files: { 'src/unsupported.exe': '不能静默跳过' }
      })
    });
    assert.equal(rejectedProjectExtensionResponse.status, 400);
    assert.match((await rejectedProjectExtensionResponse.json()).error, /不支持保存该项目文件类型/u);

    // 作用域门禁：不属于任何项目源码/配置目录的工作区文件（真机 0.8.9：独立工作区根的
    // .lingbuilder/project-modules.json 混进保存载荷）必须整单拒绝，不得静默落盘。
    const rejectedProjectScopeResponse = await fetch(`${ready.origin}/api/window-designer/files`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        projectId: 'lingbuilder-ui-project',
        files: { '.lingbuilder/project-modules.json': '{"schemaVersion":1}' }
      })
    });
    assert.equal(rejectedProjectScopeResponse.status, 400);
    // IDE 管理目录守卫先于项目范围守卫命中（.lingbuilder/** 属 IDE 专有通道），文案更具体。
    assert.match((await rejectedProjectScopeResponse.json()).error, /项目文件不能写入 IDE 管理目录/u);

    const linkedProjectDirectory = path.join(workspaceRoot, 'src', 'linked-outside');
    const outsideLinkedFile = path.join(outsideRoot, 'escape.lcpp');
    await fs.writeFile(outsideLinkedFile, '外部原内容', 'utf8');
    let linkedProjectDirectoryCreated = false;
    try {
      await fs.symlink(
        outsideRoot,
        linkedProjectDirectory,
        process.platform === 'win32' ? 'junction' : 'dir'
      );
      linkedProjectDirectoryCreated = true;
    } catch (error: any) {
      if (error?.code !== 'EPERM' && error?.code !== 'EACCES') throw error;
    }
    if (linkedProjectDirectoryCreated) {
      const linkedProjectWriteResponse = await fetch(`${ready.origin}/api/window-designer/files`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          projectId: 'lingbuilder-ui-project',
          files: { 'src/linked-outside/escape.lcpp': '不得写到工作区外' }
        })
      });
      assert.equal(linkedProjectWriteResponse.status, 400);
      assert.match((await linkedProjectWriteResponse.json()).error, /符号链接|目录联接/u);
      assert.equal(await fs.readFile(outsideLinkedFile, 'utf8'), '外部原内容');
    }

    const configurationResponse = await fetch(`${ready.origin}/api/configuration`, { headers });
    assert.equal(configurationResponse.status, 200, await configurationResponse.clone().text());
    const initialConfiguration = await configurationResponse.json();
    assert.equal(initialConfiguration.ok, true);
    assert.ok(initialConfiguration.settings.length >= 9, '配置 API 应至少返回既有核心设置，新增设置不应破坏集成测试。');
    assert.equal(
      initialConfiguration.settings.find((item: any) => item.metadata.key === 'files.autoSave')?.inspection.value,
      'off'
    );
    assert.equal(
      initialConfiguration.settings.find((item: any) => item.metadata.key === 'files.autoSaveDelay')?.inspection.value,
      1200
    );
    const updatedConfigurationResponse = await fetch(`${ready.origin}/api/configuration`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ key: 'editor.fontSize', target: 'user', value: 17 })
    });
    assert.equal(updatedConfigurationResponse.status, 200, await updatedConfigurationResponse.clone().text());
    const updatedConfiguration = await updatedConfigurationResponse.json();
    assert.equal(
      updatedConfiguration.settings.find((item: any) => item.metadata.key === 'editor.fontSize')?.inspection.value,
      17
    );
    assert.equal((JSON.parse(await fs.readFile(userSettingsPath, 'utf8'))).values['editor.fontSize'], 17);

    const workspaceThemeResponse = await fetch(`${ready.origin}/api/configuration`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ key: 'workbench.colorTheme', target: 'workspace', value: 'light' })
    });
    assert.equal(workspaceThemeResponse.status, 200, await workspaceThemeResponse.clone().text());
    const workspaceSettingsPath = path.join(workspaceRoot, '.lingbuilder', 'settings.json');
    assert.equal((JSON.parse(await fs.readFile(workspaceSettingsPath, 'utf8'))).values['workbench.colorTheme'], 'light');

    const invalidFontResponse = await fetch(`${ready.origin}/api/configuration`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ key: 'editor.fontSize', target: 'user', value: 99 })
    });
    assert.equal(invalidFontResponse.status, 400);
    assert.match((await invalidFontResponse.json()).error, /不能大于 24/u);

    const unsafeShortcutResponse = await fetch(`${ready.origin}/api/configuration`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        key: 'keyboard.shortcuts',
        target: 'user',
        value: { 'workbench.action.build.run': 'A' }
      })
    });
    assert.equal(unsafeShortcutResponse.status, 400);
    assert.match((await unsafeShortcutResponse.json()).error, /文字输入|全局快捷键/u);

    const resetThemeResponse = await fetch(
      `${ready.origin}/api/configuration/${encodeURIComponent('workbench.colorTheme')}?target=workspace`,
      { method: 'DELETE', headers }
    );
    assert.equal(resetThemeResponse.status, 200, await resetThemeResponse.clone().text());
    const resetTheme = await resetThemeResponse.json();
    assert.equal(
      resetTheme.settings.find((item: any) => item.metadata.key === 'workbench.colorTheme')?.inspection.source,
      'default'
    );

    const environmentResponse = await fetch(`${ready.origin}/api/environment/check`, { headers });
    assert.equal(environmentResponse.status, 200, await environmentResponse.clone().text());
    const environmentResult = await environmentResponse.json();
    assert.equal(environmentResult.ok, true);
    assert.equal(typeof environmentResult.ready, 'boolean');
    assert.equal(typeof environmentResult.cppCompilerAvailable, 'boolean');
    assert.equal(typeof environmentResult.msvcBuildReady, 'boolean');
    // 2026-09-24 对齐：环境检查新增第 9 项「WebView2 SDK（EdgeView 构建）」（compile 期 SDK 定位批次），
    // 与 tests/environmentCheck.test.ts 同口径。
    assert.equal(environmentResult.checks.length, 9);
    for (const check of environmentResult.checks) {
      assert.equal(typeof check.id, 'string');
      assert.equal(typeof check.label, 'string');
      assert.equal(typeof check.required, 'boolean');
      assert.equal(typeof check.available, 'boolean');
      assert.equal(typeof check.detail, 'string');
    }
    const compilerChecks = environmentResult.checks.filter((check: any) => ['msvc', 'gpp', 'clangpp'].includes(check.id));
    assert.equal(compilerChecks.length, 3);
    assert.equal(compilerChecks.find((check: any) => check.id === 'msvc')?.required, true);
    assert.equal(compilerChecks.find((check: any) => check.id === 'gpp')?.required, false);
    assert.equal(compilerChecks.find((check: any) => check.id === 'clangpp')?.required, false);
    const msvcAvailable = compilerChecks.find((check: any) => check.id === 'msvc')?.available === true;
    const windowsSdkAvailable = environmentResult.checks.find((check: any) => check.id === 'windowsSdk')?.available === true;
    assert.equal(environmentResult.ready, environmentResult.msvcBuildReady);
    if (environmentResult.ready) assert.equal(msvcAvailable && windowsSdkAvailable, true);

    const environmentRepairStatusResponse = await fetch(`${ready.origin}/api/environment/repair/status`, { headers });
    assert.equal(environmentRepairStatusResponse.status, 200, await environmentRepairStatusResponse.clone().text());
    const environmentRepairStatus = await environmentRepairStatusResponse.json();
    assert.equal(environmentRepairStatus.ok, true);
    assert.equal(environmentRepairStatus.repair.state, 'idle');
    assert.equal(environmentRepairStatus.repair.active, false);

    const invalidEnvironmentRepairResponse = await fetch(`${ready.origin}/api/environment/repair/start`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ target: 'arbitrary-shell' })
    });
    assert.equal(invalidEnvironmentRepairResponse.status, 400);

    const bridge = await fetch(`${ready.origin}/api/ai-bridge/health?token=renderer-session-test`);
    assert.equal(bridge.status, 404);

    const forbiddenModulePath = await fetch(`${ready.origin}/api/modules/developer/template`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ outDir: forbiddenOutput })
    });
    assert.ok(forbiddenModulePath.status >= 400);
    assert.equal(await exists(forbiddenOutput), false);

    const allowedModulePath = await fetch(`${ready.origin}/api/modules/developer/template`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ outDir: '.lingbuilder/module-build/http-test-module', id: 'test.http.module' })
    });
    assert.equal(allowedModulePath.status, 200, await allowedModulePath.text());

    const missingProject = await fetch(`${ready.origin}/api/modules/project`, { headers });
    assert.ok(missingProject.status >= 400);
    const validProject = await fetch(`${ready.origin}/api/modules/project?projectId=lingbuilder-ui-project`, { headers });
    assert.equal(validProject.status, 200, await validProject.text());

    const renamedFile = await fetch(`${ready.origin}/api/window-designer/files/rename`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        projectId: 'lingbuilder-ui-project',
        sourcePath: 'src/rename-me.lcpp',
        targetPath: 'src/renamed.lcpp'
      })
    });
    assert.equal(renamedFile.status, 200, await renamedFile.text());
    assert.equal(await exists(path.join(workspaceRoot, 'src', 'rename-me.lcpp')), false);
    assert.equal(await fs.readFile(path.join(workspaceRoot, 'src', 'renamed.lcpp'), 'utf8'), '类 重命名测试\n结束类\n');

    const rejectedDelete = await fetch(`${ready.origin}/api/window-designer/files/delete`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ projectId: 'lingbuilder-ui-project', filePath: '../outside.lcpp' })
    });
    assert.ok(rejectedDelete.status >= 400);

    const deletedFile = await fetch(`${ready.origin}/api/window-designer/files/delete`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ projectId: 'lingbuilder-ui-project', filePath: 'src/renamed.lcpp' })
    });
    assert.equal(deletedFile.status, 200, await deletedFile.text());
    assert.equal(await exists(path.join(workspaceRoot, 'src', 'renamed.lcpp')), false);

    const emptyRunStatus = await fetch(
      `${ready.origin}/api/window-designer/run-status?projectId=lingbuilder-ui-project`,
      { headers }
    );
    assert.equal(emptyRunStatus.status, 200, await emptyRunStatus.clone().text());
    assert.equal((await emptyRunStatus.json()).status, null);

    const removedProjectRunStatus = await fetch(
      `${ready.origin}/api/window-designer/run-status?projectId=already-removed-project`,
      { headers }
    );
    assert.equal(removedProjectRunStatus.status, 200, await removedProjectRunStatus.clone().text());
    assert.equal((await removedProjectRunStatus.json()).status, null);

    const stopWithoutProcess = await fetch(`${ready.origin}/api/window-designer/stop`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ projectId: 'lingbuilder-ui-project' })
    });
    assert.equal(stopWithoutProcess.status, 200, await stopWithoutProcess.clone().text());
    assert.equal((await stopWithoutProcess.json()).stopped, false);

    const stopAllWithoutProcess = await fetch(`${ready.origin}/api/window-designer/stop`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ all: true })
    });
    assert.equal(stopAllWithoutProcess.status, 200, await stopAllWithoutProcess.clone().text());
    assert.equal((await stopAllWithoutProcess.json()).stoppedCount, 0);
  } finally {
    await stopChild(child);
  }
});

test('AI Bridge permission modes gate edit apply', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/main.lcpp';
  const sourceCode = '类 Main\n结束类\n';
  await fs.mkdir(path.join(workspaceRoot, 'src'), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), sourceCode, 'utf8');

  const previewService = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const previewProposal = await previewService.proposeEdit({
    filePath: sourcePath,
    sourceCode,
    instruction: '添加一条注释',
    files: [{ filePath: sourcePath, updatedSource: `${sourceCode}// 外部 AI 已提供完整文件草稿\n` }]
  });
  await assert.rejects(
    () => previewService.applyEdit({ proposalId: previewProposal.proposal.id }),
    /预览确认模式/
  );
  const deniedAudit = await fs.readFile(path.join(workspaceRoot, '.lingbuilder', 'ai-bridge-log.jsonl'), 'utf8');
  assert.match(deniedAudit, /"action":"edit.apply"/u);
  assert.match(deniedAudit, /"ok":false/u);

  const applied = await previewService.applyEdit({
    proposalId: previewProposal.proposal.id,
    approved: true
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.appliedFiles.length, 1);

  const readonlyService = new AiBridgeService(createOptions(workspaceRoot, 'readonly'));
  const readonlyProposal = await readonlyService.proposeEdit({
    filePath: sourcePath,
    sourceCode,
    instruction: '添加一条注释',
    files: [{ filePath: sourcePath, updatedSource: `${sourceCode}// 只读模式草稿\n` }]
  });
  await assert.rejects(
    () => readonlyService.applyEdit({ proposalId: readonlyProposal.proposal.id, approved: true }),
    /只读模式/
  );
});

test('standalone AI Bridge refuses fake local edit proposals when no planner or full draft is provided', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  await assert.rejects(() => service.proposeEdit({ filePath: 'src/main.lcpp', sourceCode: '类 Main\n结束类\n', instruction: '添加功能' }), /未配置系统 AI planner/u);
});

test('AI Bridge accepts synchronized multi-file drafts for source and designer files', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/main.lcpp';
  const designerPath = '.lingbuilder/projects/demo/window-designer.json';
  const sourceCode = '类 Main\n结束类\n';
  const designerProject: LingWindowProject = {
    schemaVersion: 2 as const,
    id: 'demo',
    name: '演示项目',
    resources: [],
    windows: [{
      id: 'main-window', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口', width: 420, height: 280,
      background: '#ffffff', description: '', controls: [{
        id: 'progress', type: 'ProgressBar', name: '加载进度', content: '25', width: 260, height: 20,
        x: 20, y: 30, fontSize: 12, background: '#ffffff', foreground: '#000000', isEnabled: true, visibility: 'Visible',
        properties: { minimum: 0, maximum: 100, value: 25, marquee: false }
      }]
    }]
  };
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), sourceCode, 'utf8');
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(designerProject, null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: 'demo', name: '演示项目', sourceRoot: 'src' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const nextDesignerProject = JSON.parse(JSON.stringify(designerProject)) as LingWindowProject;
  nextDesignerProject.windows[0].controls[0].content = '75';
  nextDesignerProject.windows[0].controls[0].properties.value = 75;
  const proposal = await service.proposeEdit({
    filePath: sourcePath,
    projectId: 'demo',
    instruction: '同步更新中文源码和窗口设计器模型',
    designerProject,
    updatedDesignerProject: nextDesignerProject,
    workspaceFiles: [
      { filePath: sourcePath, sourceCode }
    ],
    files: [
      { filePath: sourcePath, updatedSource: `${sourceCode}// 已同步\n` }
    ]
  });
  const applied = await service.applyEdit({ proposalId: proposal.proposal.id, approved: true });
  assert.equal(applied.appliedFiles.length, 2);
  assert.match(await fs.readFile(path.join(workspaceRoot, sourcePath), 'utf8'), /已同步/u);
  const persisted = JSON.parse(await fs.readFile(path.join(workspaceRoot, designerPath), 'utf8'));
  assert.equal(persisted.windows[0].controls[0].properties.value, 75);
});

test('AI Bridge rejects raw designer file drafts that bypass the validated designer channel', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/main.lcpp';
  const designerPath = '.lingbuilder/projects/demo/window-designer.json';
  const sourceCode = '类 Main\n结束类\n';
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), sourceCode, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: 'demo', name: '演示项目', sourceRoot: 'src' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const designerRawSource = '{"id":"demo","windows":[]}\n';
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, designerPath), designerRawSource, 'utf8');
  const proposal = await service.proposeEdit({
    filePath: sourcePath,
    projectId: 'demo',
    instruction: '补充注释',
    workspaceFiles: [
      { filePath: sourcePath, sourceCode },
      { filePath: designerPath, sourceCode: designerRawSource }
    ],
    files: [
      { filePath: sourcePath, updatedSource: `${sourceCode}// 已同步\n` },
      { filePath: designerPath, updatedSource: '{"id":"demo","windows":[{"id":"main-window"}]}\n' }
    ]
  });
  await assert.rejects(
    () => service.applyEdit({ proposalId: proposal.proposal.id, approved: true }),
    /不能通过普通文件草稿写入/u
  );
  assert.equal(await fs.readFile(path.join(workspaceRoot, sourcePath), 'utf8'), sourceCode);
});

test('AI Bridge rejects designer edits for projects outside the solution', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/orphan/Main.lcpp';
  const sourceCode = '类 Main\n结束类\n';
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), sourceCode, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const designerProject: LingWindowProject = {
    schemaVersion: 2 as const,
    id: 'orphan',
    name: '未注册项目',
    resources: [],
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口', width: 420, height: 280,
      background: '#ffffff', description: '', controls: []
    }]
  };
  await assert.rejects(
    () => service.proposeEdit({
      filePath: sourcePath,
      projectId: 'orphan',
      instruction: '更新布局',
      designerProject,
      updatedDesignerProject: designerProject,
      workspaceFiles: [{ filePath: sourcePath, sourceCode }],
      files: [{ filePath: sourcePath, updatedSource: `${sourceCode}// 已同步\n` }]
    }),
    /未在解决方案（.lingbuilder\/solution.json）中注册/u
  );
});

test('AI Bridge applies source and validated designer model atomically', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/demo/Main.lcpp';
  const designerPath = '.lingbuilder/projects/demo/window-designer.json';
  const sourceCode = '类 Main\n结束类\n';
  const designerProject: LingWindowProject = {
    schemaVersion: 2 as const,
    id: 'demo',
    name: '演示项目',
    resources: [],
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '演示', width: 420, height: 280,
      background: '#ffffff', description: '', controls: [{
        id: 'progress', type: 'ProgressBar', name: '加载进度', content: '25', width: 260, height: 20,
        x: 20, y: 30, fontSize: 12, background: '#ffffff', foreground: '#000000', isEnabled: true, visibility: 'Visible',
        properties: { minimum: 0, maximum: 100, value: 25, marquee: false }
      }]
    }]
  };
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), sourceCode, 'utf8');
  await fs.writeFile(path.join(workspaceRoot, designerPath), JSON.stringify(designerProject, null, 2) + '\n', 'utf8');
  await registerSolutionProject(workspaceRoot, { id: 'demo', name: '演示项目' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const nextDesignerProject = JSON.parse(JSON.stringify(designerProject));
  nextDesignerProject.windows[0].controls[0].content = '75';
  nextDesignerProject.windows[0].controls[0].properties.value = 75;
  const proposal = await service.proposeEdit({
    filePath: sourcePath,
    projectId: 'demo',
    instruction: '把加载进度改为 75%，同时更新窗口布局模型',
    designerProject,
    updatedDesignerProject: nextDesignerProject,
    workspaceFiles: [{ filePath: sourcePath, sourceCode }],
    files: [{ filePath: sourcePath, updatedSource: `${sourceCode}// 已同步\n` }]
  });
  const applied = await service.applyEdit({ proposalId: proposal.proposal.id, approved: true });
  assert.equal(applied.appliedFiles.length, 2);
  assert.match(await fs.readFile(path.join(workspaceRoot, sourcePath), 'utf8'), /已同步/u);
  const persisted = JSON.parse(await fs.readFile(path.join(workspaceRoot, designerPath), 'utf8'));
  assert.equal(persisted.windows[0].controls[0].properties.value, 75);
  assert.equal(persisted.windows[0].controls[0].content, '75');
  await service.shutdown();
});

test('AI Bridge 应用外部 AI 的布局提案时，面板画布的归一化模型不得被判为漂移', async () => {
  // 内嵌 Agent / 外部 AI 的 MCP 子进程没有画布视图：提案的 caller 基准只能取磁盘模型，
  // 而面板 apply 提交的永远是归一化后的画布模型（多出 fontFamily/events/properties 等派生默认值）。
  // 两者不同域 → 旧实现把每一条外部 AI 布局提案都判成「画布又被修改」，结构性假失败。
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/demo/Main.lcpp';
  const designerPath = '.lingbuilder/projects/demo/window-designer.json';
  const sourceCode = '类 Main\n结束类\n';
  const diskDesignerProject: LingWindowProject = {
    schemaVersion: 2 as const,
    id: 'demo',
    name: '外部 AI 布局项目',
    resources: [],
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口', width: 900, height: 560,
      background: '#ffffff', description: '', controls: [{
        id: 'greet', type: 'Button', name: '问候按钮', content: '显示问候', width: 140, height: 38,
        x: 48, y: 120, fontSize: 12, background: '#2563eb', foreground: '#ffffff', isEnabled: true, visibility: 'Visible'
      }]
    }]
  };
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), sourceCode, 'utf8');
  await fs.writeFile(path.join(workspaceRoot, designerPath), JSON.stringify(diskDesignerProject, null, 2) + '\n', 'utf8');
  await registerSolutionProject(workspaceRoot, { id: 'demo', name: '外部 AI 布局项目' });

  const movedDesignerProject = JSON.parse(JSON.stringify(diskDesignerProject));
  movedDesignerProject.windows[0].controls[0].x = 736;
  movedDesignerProject.windows[0].controls[0].y = 498;

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  // 不带 designerProject：与外部 AI 的 stdio 宿主完全同形（caller 只有磁盘视图）。
  const proposal = await service.proposeEdit({
    filePath: sourcePath,
    projectId: 'demo',
    instruction: '把问候按钮移动到窗口右下角',
    updatedDesignerProject: movedDesignerProject,
    files: [{ filePath: sourcePath, updatedSource: sourceCode }]
  });
  assert.ok(proposal.proposal.designerChanged, '纯布局提案必须带设计器改动');

  // 面板画布：同一份磁盘模型经 normalizeWindowDesignerState 归一化后的形态。
  const canvasDesignerProject = normalizeWindowDesignerState({ project: diskDesignerProject }).project;
  assert.ok(
    !areDesignerProjectsEquivalent(canvasDesignerProject, diskDesignerProject),
    '前提：归一化画布与磁盘原始模型按深比较确实不等（否则本用例测不到该缺陷）'
  );

  const applied = await service.applyEdit({
    proposalId: proposal.proposal.id,
    approved: true,
    designerProject: canvasDesignerProject
  });
  assert.equal(applied.ok, true);
  const persisted = JSON.parse(await fs.readFile(path.join(workspaceRoot, designerPath), 'utf8'));
  assert.equal(persisted.windows[0].controls[0].x, 736);
  assert.equal(persisted.windows[0].controls[0].y, 498);
  await service.shutdown();
});

test('AI Bridge rejects a designer model changed after proposal creation', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/demo/Main.lcpp';
  const designerPath = '.lingbuilder/projects/demo/window-designer.json';
  const sourceCode = '类 Main\n结束类\n';
  const designerProject: LingWindowProject = {
    schemaVersion: 2 as const,
    id: 'demo',
    name: '竞态测试项目',
    resources: [],
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口', width: 420, height: 280,
      background: '#ffffff', description: '', controls: [{
        id: 'progress', type: 'ProgressBar', name: '加载进度', content: '25', width: 260, height: 20,
        x: 20, y: 30, fontSize: 12, background: '#ffffff', foreground: '#000000', isEnabled: true, visibility: 'Visible',
        properties: { minimum: 0, maximum: 100, value: 25, marquee: false }
      }]
    }]
  };
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), sourceCode, 'utf8');
  await fs.writeFile(path.join(workspaceRoot, designerPath), JSON.stringify(designerProject, null, 2) + '\n', 'utf8');
  await registerSolutionProject(workspaceRoot, { id: 'demo', name: '竞态测试项目' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const nextDesignerProject = JSON.parse(JSON.stringify(designerProject)) as LingWindowProject;
  nextDesignerProject.windows[0].controls[0].content = '75';
  nextDesignerProject.windows[0].controls[0].properties.value = 75;
  const proposal = await service.proposeEdit({
    filePath: sourcePath,
    projectId: 'demo',
    instruction: '把加载进度改为 75%，同时更新窗口布局模型',
    designerProject,
    updatedDesignerProject: nextDesignerProject,
    workspaceFiles: [{ filePath: sourcePath, sourceCode }],
    files: [{ filePath: sourcePath, updatedSource: `${sourceCode}// 已同步\n` }]
  });

  const externallyChanged = JSON.parse(JSON.stringify(designerProject)) as LingWindowProject;
  externallyChanged.windows[0].controls[0].x = 88;
  await fs.writeFile(path.join(workspaceRoot, designerPath), JSON.stringify(externallyChanged, null, 2) + '\n', 'utf8');
  await assert.rejects(
    () => service.applyEdit({ proposalId: proposal.proposal.id, approved: true }),
    /窗口设计器模型在 AI 提案生成后已发生变化/u
  );
  assert.equal(await fs.readFile(path.join(workspaceRoot, sourcePath), 'utf8'), sourceCode);

  await fs.writeFile(path.join(workspaceRoot, designerPath), JSON.stringify(designerProject, null, 2) + '\n', 'utf8');
  const applied = await service.applyEdit({ proposalId: proposal.proposal.id, approved: true });
  assert.equal(applied.ok, true);
  assert.equal(JSON.parse(await fs.readFile(path.join(workspaceRoot, designerPath), 'utf8')).windows[0].controls[0].properties.value, 75);
  assert.match(await fs.readFile(path.join(workspaceRoot, sourcePath), 'utf8'), /已同步/u);
  await service.shutdown();
});

test('AI Bridge applies panel proposals whose canvas is ahead of disk and rejects stale canvas', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/demo/Main.lcpp';
  const designerPath = '.lingbuilder/projects/demo/window-designer.json';
  const sourceCode = '类 Main\n结束类\n';
  // 磁盘上是建项目时的空模板（controls 为空）；画布上已设计控件且从未落盘——
  // 面板「只在画布上设计过」项目的真实形态。apply 客户端守卫必须与提案基线比对，
  // 不能拿画布模型与磁盘比对（否则必然报「与磁盘版本不一致」且永远无法应用）。
  const diskModel: LingWindowProject = {
    schemaVersion: 2 as const,
    id: 'demo',
    name: '画布领先项目',
    resources: [],
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口', width: 420, height: 280, background: '#ffffff', description: '', controls: [] }]
  };
  const canvasModel: LingWindowProject = {
    schemaVersion: 2 as const,
    id: 'demo',
    name: '画布领先项目',
    resources: [],
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口', width: 420, height: 280,
      background: '#ffffff', description: '', controls: [{
        id: 'progress', type: 'ProgressBar', name: '加载进度', content: '25', width: 260, height: 20,
        x: 20, y: 30, fontSize: 12, background: '#ffffff', foreground: '#000000', isEnabled: true, visibility: 'Visible',
        properties: { minimum: 0, maximum: 100, value: 25, marquee: false }
      }]
    }]
  };
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), sourceCode, 'utf8');
  await fs.writeFile(path.join(workspaceRoot, designerPath), JSON.stringify(diskModel, null, 2) + '\n', 'utf8');
  await registerSolutionProject(workspaceRoot, { id: 'demo', name: '画布领先项目' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const nextDesignerProject = JSON.parse(JSON.stringify(canvasModel)) as LingWindowProject;
  nextDesignerProject.windows[0].controls[0].content = '75';
  nextDesignerProject.windows[0].controls[0].properties.value = 75;
  const proposal = await service.proposeEdit({
    filePath: sourcePath,
    projectId: 'demo',
    instruction: '把加载进度改为 75%',
    designerProject: canvasModel,
    updatedDesignerProject: nextDesignerProject,
    workspaceFiles: [{ filePath: sourcePath, sourceCode }],
    files: [{ filePath: sourcePath, updatedSource: `${sourceCode}// 已同步\n` }]
  });
  // apply 提交 propose 时的画布模型（≠磁盘）→ 必须成功，不得报「与磁盘版本不一致」。
  const applied = await service.applyEdit({ proposalId: proposal.proposal.id, approved: true, designerProject: canvasModel });
  assert.equal(applied.ok, true);
  assert.equal(JSON.parse(await fs.readFile(path.join(workspaceRoot, designerPath), 'utf8')).windows[0].controls[0].properties.value, 75);

  // 第二轮：画布在提案生成后又被修改（进度条移动位置）→ 客户端一致性守卫必须拒绝。
  const secondProposal = await service.proposeEdit({
    filePath: sourcePath,
    projectId: 'demo',
    instruction: '把加载进度改为 90%',
    designerProject: canvasModel,
    updatedDesignerProject: (() => {
      const model = JSON.parse(JSON.stringify(canvasModel)) as LingWindowProject;
      model.windows[0].controls[0].content = '90';
      model.windows[0].controls[0].properties.value = 90;
      return model;
    })(),
    workspaceFiles: [{ filePath: sourcePath, sourceCode: `${sourceCode}// 已同步\n` }],
    files: [{ filePath: sourcePath, updatedSource: `${sourceCode}// 已同步\n// 第二轮\n` }]
  });
  const staleCanvas = JSON.parse(JSON.stringify(canvasModel)) as LingWindowProject;
  staleCanvas.windows[0].controls[0].x = 55;
  await assert.rejects(
    () => service.applyEdit({ proposalId: secondProposal.proposal.id, approved: true, designerProject: staleCanvas }),
    /与提案生成时的画布模型不一致/u
  );
  // 画布未变时第二轮正常应用。
  const applied2 = await service.applyEdit({ proposalId: secondProposal.proposal.id, approved: true, designerProject: canvasModel });
  assert.equal(applied2.ok, true);
  assert.equal(JSON.parse(await fs.readFile(path.join(workspaceRoot, designerPath), 'utf8')).windows[0].controls[0].properties.value, 90);
  await service.shutdown();
});

test('AI Bridge apply 成功后写入来源印章，渲染层据此豁免外部修改确认框（issue #IKLE7E）', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/demo/Main.lcpp';
  const designerPath = '.lingbuilder/projects/demo/window-designer.json';
  const sourceCode = '类 Main\n结束类\n';
  const designerProject: LingWindowProject = {
    schemaVersion: 2 as const,
    id: 'demo',
    name: '印章项目',
    resources: [],
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口', width: 420, height: 280, background: '#ffffff', description: '', controls: [] }]
  };
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), sourceCode, 'utf8');
  await fs.writeFile(path.join(workspaceRoot, designerPath), JSON.stringify(designerProject, null, 2) + '\n', 'utf8');
  await registerSolutionProject(workspaceRoot, { id: 'demo', name: '印章项目' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const nextDesignerProject = JSON.parse(JSON.stringify(designerProject)) as LingWindowProject;
  nextDesignerProject.windows[0].title = 'AI 改过的标题';
  const proposal = await service.proposeEdit({
    filePath: sourcePath,
    projectId: 'demo',
    instruction: '改窗口标题并同步源码注释',
    designerProject,
    updatedDesignerProject: nextDesignerProject,
    workspaceFiles: [{ filePath: sourcePath, sourceCode }],
    files: [{ filePath: sourcePath, updatedSource: `${sourceCode}// 已同步\n` }]
  });
  const applied = await service.applyEdit({ proposalId: proposal.proposal.id, approved: true });
  assert.equal(applied.ok, true);

  // 印章按写盘后的实际字节计算版本哈希，必须与服务端 readProjectFileVersionsFromDisk 同口径精确匹配。
  const stampEntries = await readBridgeWriteStampEntries(workspaceRoot);
  const designerStamp = stampEntries.find(entry => entry.path === designerPath);
  const sourceStamp = stampEntries.find(entry => entry.path === sourcePath);
  assert.ok(designerStamp, '设计器文件缺少写入印章');
  assert.ok(sourceStamp, '源码文件缺少写入印章');
  assert.equal(designerStamp.operation, 'edit.apply');
  assert.equal(designerStamp.version, createProjectFileVersion(await fs.readFile(path.join(workspaceRoot, designerPath))));
  assert.equal(sourceStamp.version, createProjectFileVersion(await fs.readFile(path.join(workspaceRoot, sourcePath))));
  const origins = await collectBridgeWriteOrigins(workspaceRoot, {
    [designerPath]: createProjectFileVersion(await fs.readFile(path.join(workspaceRoot, designerPath)))
  });
  assert.equal(origins[designerPath] !== undefined, true);
  await service.shutdown();
});

test('AI Bridge gates apply and preview when source references controls missing from the designer model', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'gate-project';
  const sourcePath = 'src/gate-project/Main.lcpp';
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  const emptyModel = createDesignerFallbackProject(projectId, '门禁项目');
  emptyModel.windows[0].controls = [];
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), CONTROL_REF_SOURCE, 'utf8');
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(emptyModel, null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '门禁项目' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'yolo', 'control-gate-token'));
  try {
    // propose 保持宽松（caller-draft 允许纯源码草稿）
    const sourceOnly = await service.proposeEdit({
      filePath: sourcePath, projectId, instruction: '调整输出文案',
      files: [{ filePath: sourcePath, updatedSource: `${CONTROL_REF_SOURCE}// 门禁验证\n` }]
    });
    assert.ok(sourceOnly.proposal.id);
    // apply 被控件引用门禁阻断，并给出 updatedDesignerProject 修复路径
    await assert.rejects(
      () => service.applyEdit({ proposalId: sourceOnly.proposal.id, approved: true }),
      /lingbuilder\.edit\.apply 被阻止[\s\S]*不存在的控件[\s\S]*updatedDesignerProject/u
    );
    // native.preview 同口径阻断
    await assert.rejects(
      () => service.nativePreview({ projectId }),
      /lingbuilder\.native\.preview 被阻止[\s\S]*输出结果/u
    );
    // 带 updatedDesignerProject 补齐控件后：提案 + 应用成功，磁盘模型含控件
    const withControl = createDesignerFallbackProject(projectId, '门禁项目');
    const fixed = await service.proposeEdit({
      filePath: sourcePath, projectId, instruction: '补齐控件并调整布局',
      updatedDesignerProject: withControl,
      files: [{ filePath: sourcePath, updatedSource: CONTROL_REF_SOURCE }]
    });
    const applied = await service.applyEdit({ proposalId: fixed.proposal.id, approved: true });
    assert.equal(applied.ok, true);
    const persisted = JSON.parse(await fs.readFile(path.join(workspaceRoot, designerPath), 'utf8'));
    assert.equal(persisted.windows[0].controls.some((control: { name: string }) => control.name === '输出结果'), true);
    // 补齐后预览不再被门禁阻断
    const preview = await service.nativePreview({ projectId });
    assert.equal(preview.ok, true);
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge builds dll-output window projects with a zero-window designer model', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'dll-zero-window-designer';
  const sourcePath = `src/${projectId}/数学文本库.lcpp`;
  const dllSource = [
    '包 无窗口DLL测试',
    '',
    '类 数学文本库',
    '公开',
    '  整数型 加法计算(整数型 被加数, 整数型 加数)',
    '    局部 整数型 合计 = 0',
    '    合计 = 被加数 + 加数',
    '    返回(合计)',
    '  结束',
    '结束类',
    ''
  ].join('\n');
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), dllSource, 'utf8');
  // 由窗口模板转成无窗口的存量项目：type 仍是 visual-cpp，但设计器模型已清成零窗口。
  await registerSolutionProject(workspaceRoot, {
    id: projectId,
    name: '无窗口DLL测试',
    type: 'visual-cpp',
    designerPath: `.lingbuilder/projects/${projectId}/window-designer.json`,
    buildProperties: { configuration: 'Debug', architecture: 'Win32', additionalArguments: [], outputType: 'dll' }
  });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, `.lingbuilder/projects/${projectId}/window-designer.json`)), { recursive: true });
  await fs.writeFile(
    path.join(workspaceRoot, `.lingbuilder/projects/${projectId}/window-designer.json`),
    JSON.stringify({ schemaVersion: 2, id: projectId, name: '无窗口DLL测试', windows: [], resources: [] }),
    'utf8'
  );

  const service = new AiBridgeService(createOptions(workspaceRoot, 'yolo', 'dll-zero-window-token'));
  try {
    // outputType=dll 的项目不需要窗口：零窗口设计器不得按「设计器缺失或无效」阻断，
    // 且必须按源码第一个类合成名义宿主窗口（导出面从公开子程序产生）。
    const preview = await service.nativePreview({ projectId });
    assert.equal(preview.ok, true);
    const mainCpp = preview.files.find((file: { relativePath: string }) => file.relativePath === 'main.cpp');
    assert.ok(mainCpp, '预览必须生成 main.cpp');
    assert.match(
      String(mainCpp.content),
      // 导出包装约定 __cdecl（2026-10-24 实修：x86 __stdcall 装饰导入符号与无装饰导出表对不上）。
      /extern "C" __declspec\(dllexport\) int __cdecl 加法计算\(int 被加数, int 加数\)/u,
      '零窗口 DLL 项目必须从公开子程序生成导出包装'
    );
    assert.match(String(mainCpp.content), /LINGBUILDER_PURE_LOGIC_DLL/u, '无窗口命令的 DLL 项目应走纯逻辑精简形态');
    // 纯源码提案与零窗口 updatedDesignerProject 照常受理（designer-optional 语义同口径）。
    const proposal = await service.proposeEdit({
      filePath: sourcePath,
      projectId,
      instruction: '把返回值改一下',
      updatedDesignerProject: { schemaVersion: 2, id: projectId, name: '无窗口DLL测试', resources: [], windows: [] },
      files: [{ filePath: sourcePath, updatedSource: dllSource.replace('合计 = 被加数 + 加数', '合计 = 被加数 + 加数 + 0') }]
    });
    assert.ok(proposal.proposal.id);
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge builds windows-dll template projects without a designer model on disk', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'dll-no-designer';
  const sourcePath = `src/${projectId}/DllApi.lcpp`;
  const dllSource = [
    '包 DLL导出测试',
    '',
    '类 DllApi',
    '公开',
    '  整数型 add()',
    '    返回 (1)',
    '  结束',
    '结束类',
    ''
  ].join('\n');
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), dllSource, 'utf8');
  await registerSolutionProject(workspaceRoot, {
    id: projectId,
    name: 'DLL导出测试',
    type: 'windows-dll',
    buildProperties: { configuration: 'Debug', architecture: 'Win32', additionalArguments: [], outputType: 'dll' }
  });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'yolo', 'dll-no-designer-token'));
  try {
    // windows-dll 模板项目按设计不携带设计器模型：不得再按「磁盘设计器缺失」阻断。
    const preview = await service.nativePreview({ projectId });
    assert.equal(preview.ok, true);
    const mainCpp = preview.files.find((file: { relativePath: string }) => file.relativePath === 'main.cpp');
    assert.ok(mainCpp, '预览必须生成 main.cpp');
    assert.match(
      String(mainCpp.content),
      /extern "C" int __cdecl add\(\)/u,
      '零窗口 DLL 项目必须仍从公开子程序生成导出包装'
    );
    assert.match(String(mainCpp.content), /BOOL WINAPI DllMain/u, '动态库输出必须生成 DllMain');
    assert.doesNotMatch(String(mainCpp.content), /wWinMain\s*\(/u, '动态库输出不得生成窗口应用入口函数');
    // 纯源码提案照常受理；带零窗口 updatedDesignerProject 的提案也不被「至少一个窗口」校验拒绝。
    const proposal = await service.proposeEdit({
      filePath: sourcePath,
      projectId,
      instruction: '把 add 的返回值改为 2',
      updatedDesignerProject: { schemaVersion: 2, id: projectId, name: 'DLL导出测试', resources: [], windows: [] },
      files: [{ filePath: sourcePath, updatedSource: dllSource.replace('返回 (1)', '返回 (2)') }]
    });
    assert.ok(proposal.proposal.id);
    const applied = await service.applyEdit({ proposalId: proposal.proposal.id, approved: true });
    assert.equal(applied.ok, true);
    assert.match(await fs.readFile(path.join(workspaceRoot, sourcePath), 'utf8'), /返回 \(2\)/u);
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge blocks build and preview when a module command argument type mismatches', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'arg-type-gate';
  const sourcePath = `src/${projectId}/Main.lcpp`;
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  const badSource = [
    '功能库 参数测试',
    '公开:',
    '  文本型 类型不匹配()',
    '    局部 字节集 数据',
    '    局部 文本型 拼串',
    '    数据 = 字节集_从文本("ab")',
    '    拼串 = "addr=" + 文本_取左边(字节集_十六进制编码(数据), 40) + "|end"',
    '    返回 (拼串)',
    '  结束',
    '结束功能库'
  ].join('\n');
  const fixedSource = badSource.replace(
    '文本_取左边(字节集_十六进制编码(数据), 40)',
    '文本_取左边(字节集_到十六进制文本(数据), 40)'
  );
  const designerModel = createDesignerFallbackProject(projectId, '实参类型门禁');
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), badSource, 'utf8');
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(designerModel, null, 2)}\n`, 'utf8');
  await fs.writeFile(path.join(workspaceRoot, '.lingbuilder', 'projects', projectId, 'project-modules.json'), JSON.stringify({
    schemaVersion: 1,
    enabledModuleIds: ['lingbuilder.std.text', 'lingbuilder.std.bytes', 'lingbuilder.std.encoding']
  }, null, 2), 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '实参类型门禁' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'yolo', 'arg-type-gate-token'));
  try {
    // preview/build 在生成前被中文诊断阻断：指出形参要求的类型、实参实际类型与转换建议，
    // 不再让 MSVC 层的 C2665/C2660 错误恢复级联外泄（构建根本不会启动）。
    await assert.rejects(
      () => service.nativePreview({ projectId }),
      /lingbuilder\.native\.preview 被阻止[\s\S]*实参类型不符[\s\S]*形参「文本」要求 文本型，实参是 字节集/u
    );
    // 修复为直接取十六进制文本后放行。
    await fs.writeFile(path.join(workspaceRoot, sourcePath), fixedSource, 'utf8');
    const preview = await service.nativePreview({ projectId });
    assert.equal(preview.ok, true);
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge reads and applies edits without corrupting UTF-16 or CRLF files', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/编码测试.lcpp';
  const absolutePath = path.join(workspaceRoot, sourcePath);
  const sourceCode = '类 编码测试\n    事件 创建完毕()\n    结束\n结束类\n';
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, encodeTextFile(sourceCode, { encoding: 'utf16le', eol: 'crlf' }));

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const read = await service.readFile(sourcePath);
  assert.equal(read.content, sourceCode);
  assert.deepEqual(read.format, { encoding: 'utf16le', eol: 'crlf' });

  const proposal = await service.proposeEdit({
    filePath: sourcePath,
    instruction: '补充编码安全说明',
    files: [{ filePath: sourcePath, updatedSource: `${sourceCode}// 外部 AI 编码安全说明\n` }]
  });
  const applied = await service.applyEdit({ proposalId: proposal.proposal.id, approved: true });
  assert.equal(applied.ok, true);

  const persistedBytes = await fs.readFile(absolutePath);
  const persisted = decodeTextFile(persistedBytes);
  assert.deepEqual(persisted.format, { encoding: 'utf16le', eol: 'crlf' });
  assert.match(persisted.content, /外部 AI 编码安全说明/u);
  assert.match(persistedBytes.subarray(2).toString('utf16le'), /\r\n/u);
});

test('AI Bridge diagnostics and modules use LingCpp module context', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const diagnostics = await service.getLingCppDiagnostics({
    filePath: 'src/main.lcpp',
    sourceCode: '类 Main\n    事件 _按钮1_被单击()\n        未启用模块命令()\n结束类\n'
  });
  assert.equal(diagnostics.ok, true);
  assert.ok(Array.isArray(diagnostics.diagnostics));
  assert.equal(typeof diagnostics.moduleContextSummary, 'string');

  const modules = await service.listModules();
  assert.equal(modules.ok, true);
  assert.ok(Array.isArray(modules.availableModules));
});

test('AI Bridge workspace.list 首项返回工作区根绝对路径（外部 AI 自查工作区错位）', async () => {
  const workspaceRoot = await createTempWorkspace();
  await fs.writeFile(path.join(workspaceRoot, 'README.md'), 'root', 'utf8');
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    const tree = await service.listWorkspaceTree();
    const root = tree[0];
    assert.equal(root.type, 'workspace', '首项必须是合成的 workspace 根条目');
    assert.equal(root.path, '.');
    // 服务端把根归一为真实形态（fs.realpath 展开 8.3 短名），期望值对同一工作区取 realpath 对拍。
    assert.equal(path.resolve(String(root.workspaceRoot)).toLowerCase(), path.resolve(await fs.realpath(workspaceRoot)).toLowerCase());
    assert.equal(root.ideVersion, resolveIdeVersion(), '根条目必须携带 IDE 版本');
    assert.equal(tree.slice(1).some(entry => entry.type === 'workspace'), false, '合成根条目只允许出现一次');
    assert.ok(tree.some(entry => entry.type === 'file' && entry.name === 'README.md'), '根条目之后仍是常规文件树');
    // 空工作区：projects 是真实的空数组；只读接口不得有写副作用（getSolution 会物化默认项目，必须走 peekSolution）。
    assert.deepEqual(root.projects, [], '无 solution.json 时 projects 必须是空数组而不是 undefined');
    assert.equal(root.startupProjectId ?? '', '', '无 solution.json 时不得编造启动项目');
    assert.ok(!existsSync(path.join(workspaceRoot, '.lingbuilder', 'solution.json')), 'workspace.list 不得物化默认项目（读接口的写副作用禁止）');
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge workspace.list 首项 projects[] 列出注册项目，单项目响应携带 projectHint（外部 AI 项目消歧）', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    const solutionDir = path.join(workspaceRoot, '.lingbuilder');
    await fs.mkdir(solutionDir, { recursive: true });
    const solution = {
      schemaVersion: 2,
      id: 'solution-1',
      name: '消歧测试解决方案',
      startupProjectId: 'proj-b',
      startupProjectIds: ['proj-b'],
      folders: [],
      projects: [
        { id: 'proj-a', name: '窗口项目A', type: 'visual-cpp', sourceRoot: 'src/proj-a', configRoot: 'config/proj-a', designerPath: '.lingbuilder/projects/proj-a/window-designer.json' },
        { id: 'proj-b', name: '动态库B', type: 'windows-dll', sourceRoot: 'src/proj-b', configRoot: 'config/proj-b', designerPath: '.lingbuilder/projects/proj-b/window-designer.json' }
      ]
    };
    await fs.writeFile(path.join(solutionDir, 'solution.json'), JSON.stringify(solution), 'utf8');
    const tree = await service.listWorkspaceTree();
    const root = tree[0];
    assert.equal(root.projects?.length, 2, 'projects[] 必须列出全部注册项目');
    const projA = root.projects?.find(project => project.id === 'proj-a');
    const projB = root.projects?.find(project => project.id === 'proj-b');
    assert.equal(projA?.isWindowProject, true, 'visual-cpp 类型必须标为窗口项目');
    assert.equal(projA?.sourceRoot, 'src/proj-a');
    assert.equal(projB?.isWindowProject, false, 'windows-dll 类型不是窗口项目');
    assert.equal(root.startupProjectId, 'proj-b', 'startupProjectId 必须来自解决方案');
    // 多项目工作区不出 projectHint（没有唯一答案就不给假答案）。
    const diagnosticsMulti = await service.getLingCppDiagnostics({ filePath: 'src/proj-a/MainWindow.lcpp', sourceCode: '类 MainWindow' });
    assert.equal(diagnosticsMulti.projectHint, undefined, '多项目工作区不得给 projectHint');

    // 单项目工作区：diagnostics 响应回显唯一项目的 projectId/sourceRoot。
    await fs.writeFile(path.join(solutionDir, 'solution.json'), JSON.stringify({
      ...solution, startupProjectId: 'proj-a', startupProjectIds: ['proj-a'],
      projects: solution.projects.slice(0, 1)
    }), 'utf8');
    const diagnosticsSingle = await service.getLingCppDiagnostics({ filePath: 'src/proj-a/MainWindow.lcpp', sourceCode: '类 MainWindow' });
    assert.equal(diagnosticsSingle.projectHint?.projectId, 'proj-a', '单项目工作区 diagnostics 必须回显 projectHint.projectId');
    assert.match(String(diagnosticsSingle.projectHint?.note || ''), /projectId=proj-a/u, 'projectHint 必须带可直接引用的中文说明');
    const propose = await service.proposeEdit({
      filePath: 'src/proj-a/MainWindow.lcpp',
      instruction: '测试单项目 projectHint 回显',
      sourceCode: '类 MainWindow',
      files: [{ filePath: 'src/proj-a/演示功能库.lcpp', updatedSource: '功能库 演示\n结束功能库' }]
    });
    assert.equal(propose.projectHint?.projectId, 'proj-a', '单项目工作区 edit.propose 必须回显 projectHint.projectId');
  } finally {
    await service.shutdown();
  }
});

test('IDE 版本解析：环境变量优先、就近 package.json 回退、显式未知兜底（2026-09-23）', async () => {
  const { fileURLToPath } = await import('node:url');
  // 环境变量优先：即使 startDir 一棵 package.json 都找不到也以注入值为准。
  assert.equal(
    resolveIdeVersion({ environment: { [IDE_VERSION_ENV]: '1.2.3-test' }, startDir: path.parse(process.cwd()).root }),
    '1.2.3-test',
    '主进程注入的 LINGBUILDER_IDE_VERSION 必须最优先'
  );
  // package.json 回退：从源码目录向上必命中 electron/package.json。
  resetIdeVersionCacheForTest();
  const fromSource = resolveIdeVersion({
    startDir: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'services', 'aiBridge')
  });
  assert.match(fromSource, /^\d+\.\d+\.\d+$/u, '源码树必须能回退到 package.json 的语义化版本');
  assert.notEqual(fromSource, '0.6.6', '历史上硬编码的 0.6.6 已废弃');
  // 环境与 package.json 都拿不到时给显式未知，而不是 undefined 或空串。
  resetIdeVersionCacheForTest();
  assert.equal(resolveIdeVersion({ environment: {}, startDir: path.parse(process.cwd()).root }), IDE_VERSION_UNKNOWN, '拿不到版本时必须是显式未知兜底');
  // 还原缓存，避免影响其他用例对 resolveIdeVersion() 的取值一致性。
  resetIdeVersionCacheForTest();
});

test('AI Bridge 文件不存在时报错给出当前工作区与修法（工作区错位自查）', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    await assert.rejects(
      () => service.readFile('不存在.md'),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.match(message, /工作区中不存在/u);
        assert.match(message, /当前 AI Bridge 工作区是/u);
        assert.match(message, /重启 MCP 宿主/u, '必须给出工作区错位时的修复动作');
        return true;
      }
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge sourceRoot 为 "." 时接受项目根源码；错误文案含 sourceRoot 与两种修法', async () => {
  const workspaceRoot = await createTempWorkspace();
  await registerSolutionProject(workspaceRoot, { id: 'root-project', sourceRoot: '.' });
  await registerSolutionProject(workspaceRoot, { id: 'src-project', sourceRoot: 'src/src-project' });
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    const resolveSources = (projectId: string, files: Array<{ filePath: string; sourceCode: string }>) =>
      (service as unknown as {
        resolveLingCppProjectSources(projectId: string, files?: unknown[]): Promise<Array<{ filePath: string }>>;
      }).resolveLingCppProjectSources(projectId, files);
    const source = '类 Main\n结束类\n';
    // sourceRoot '.' + 带前导 ./ 的路径（历史写法）仍通过。
    assert.equal((await resolveSources('root-project', [{ filePath: './MainWindow.lcpp', sourceCode: source }])).length, 1);
    // sourceRoot '.' + 无前导 ./ 的路径（此前被硬前缀拒绝的场景）现在必须通过。
    assert.equal((await resolveSources('root-project', [{ filePath: 'MainWindow.lcpp', sourceCode: source }])).length, 1);
    // 普通子目录项目的既有行为不变。
    assert.equal((await resolveSources('src-project', [{ filePath: 'src/src-project/MainWindow.lcpp', sourceCode: source }])).length, 1);
    // 真正越界的路径仍拒绝，且文案给出当前 sourceRoot 与两种修法。
    await assert.rejects(
      () => resolveSources('src-project', [{ filePath: 'MainWindow.lcpp', sourceCode: source }]),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.match(message, /不属于当前项目源码目录/u);
        assert.match(message, /sourceRoot = src\/src-project/u);
        assert.match(message, /设为 '\.'/u, '修法一：源码在项目根时把 sourceRoot 设为 .');
        assert.match(message, /移入 src\/src-project\//u, '修法二：把源码移入 sourceRoot 子目录');
        return true;
      }
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge modules.list returns slim summaries and module.info returns full command docs', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    const list = await service.listModules();
    assert.equal(list.ok, true);
    assert.ok(list.availableModules.length > 0);
    assert.ok(list.availableModules.every(module => typeof module === 'string'),
      '未启用模块只能是一行紧凑摘要，完整 manifest 会撑爆外部 AI 上下文');
    assert.ok(list.enabledModules.every(module => typeof module.commandCount === 'number' && !('manifest' in module)));
    assert.ok(String(list.hint).includes('lingbuilder.module.info'));

    const info = await service.getModuleInfo({ moduleId: 'lingbuilder.database.sqlite' });
    assert.equal(info.ok, true);
    assert.equal(info.id, 'lingbuilder.database.sqlite');
    const openCommand = info.commands.find(command => command.name === 'SQLite_打开连接');
    assert.ok(openCommand, 'module.info 必须返回 SQLite_打开连接 的完整说明');
    assert.match(openCommand.signature, /数据库路径/u);
    assert.ok(openCommand.parameters.length >= 3);
    assert.ok(openCommand.parameters.every(parameter => parameter.description.length > 0));

    const filtered = await service.getModuleInfo({ moduleId: 'lingbuilder.database.sqlite', query: '绑定' });
    assert.ok(filtered.commands.length > 0);
    assert.ok(filtered.commands.length < info.commands.length);
    assert.ok(filtered.commands.every(command => command.name.includes('绑定') || command.description.includes('绑定')));

    await assert.rejects(
      service.getModuleInfo({ moduleId: '' }),
      /必须提供要查询的 moduleId/u
    );
    await assert.rejects(
      service.getModuleInfo({ moduleId: 'lingbuilder.not.exists' }),
      /未找到模块/u
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge module.info 未找到提示按名称/标签分词模糊匹配给出相近模块', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    await installTestModule(workspaceRoot, {
      schemaVersion: 2,
      id: 'lingbuilder.aoahid',
      name: 'AOA HID 安卓真机触控模块',
      version: '1.1.2',
      category: '系统',
      description: '通过 USB AOA 2.0 配件协议注入安卓虚拟触控。',
      tags: ['安卓', '触控', 'AOA', 'HID', 'USB']
    });
    // 俗称查询（usbhid）在模块 ID 上零子串命中，但名称/标签分词 HID、USB 命中，必须提示出正确 ID。
    await assert.rejects(
      service.getModuleInfo({ moduleId: 'lingbuilder.usbhid' }),
      (error: Error) => {
        assert.match(error.message, /未找到模块「lingbuilder\.usbhid」/u);
        assert.match(error.message, /相近模块：lingbuilder\.aoahid/u);
        return true;
      }
    );
    // 中文俗称同样命中：查「触控」应提示 aoahid。
    await assert.rejects(
      service.getModuleInfo({ moduleId: '触控' }),
      /相近模块：lingbuilder\.aoahid/u
    );
    // vendor 前缀不参与分词，无意义查询不得把任意模块当相近结果。
    await assert.rejects(
      service.getModuleInfo({ moduleId: 'lingbuilder.zzzqqq.www' }),
      /请先用 lingbuilder\.modules\.list/u
    );
  } finally {
    await service.shutdown();
  }
});

/** module.info 的界面开发视图子集；只声明本用例关心的字段。 */
interface ModuleInfoUiViews {
  designerControlsTotal: number;
  designerControls: Array<{
    namespacedType: string;
    createCommand?: string;
    lingCppType?: string;
    propertyCount: number;
    documentation?: string;
    nativeDocumentation?: string;
  }>;
  componentGuide?: { path: string; nativePath: string; absolutePath: string; truncated: boolean; content: string; humanNotes: string; humanNotesStatus: 'present' | 'missing' };
  designerControlMatched: number;
  designerControlDetails: Array<{
    type: string;
    events: Array<{ handlerPattern: string }>;
    properties: Array<{ key: string }>;
    codeCreation: { createCommand: string };
    documentation?: string;
    nativeDocumentation?: string;
  }>;
  commands: Array<Record<string, unknown>>;
  demoProject: { commandCount: number; sourceRoot: string; generatedAt: string; stale: boolean };
  uiExamples: Array<{ title: string }>;
  uiExample: { title: string; content: string; truncated: boolean };
}

test('lingbuilder.module.info exposes designer control palette, demo invocations and ui recipes', async () => {
  // 需要真实工作区：控件调色板取自已安装模块清单，配方与逐命令真实调用取自 examples/ 语料。
  const service = new AiBridgeService(createOptions(path.resolve('..'), 'readonly', 'module-info-token'));
  try {
    const table = await service.getModuleInfo({
      moduleId: 'lingbuilder.new_emoji.ui',
      query: 'NE表格_设置列'
    }) as unknown as ModuleInfoUiViews;
    assert.ok(table.designerControlsTotal >= 90, 'new_emoji 必须返回整套控件概览');
    assert.ok(table.designerControls.length <= 120, '控件概览必须守住响应体量红线');
    const tableEntry = table.designerControls.find(item => item.namespacedType === 'lingbuilder.new_emoji.ui/Table');
    assert.ok(tableEntry);
    assert.equal(tableEntry.createCommand, '控件_创建NE表格');
    assert.equal(tableEntry.lingCppType, 'NE表格');
    assert.equal(tableEntry.propertyCount > 10, true);
    // 演示语料（2026-10-03 NE 命令汉化批次随清单重生成，4019 命令）与当前清单一致：
    // demoExample 是真实调用行，demoProject.stale=false。
    assert.equal(table.commands.some(command => command.name === 'NE表格_设置列'), true);
    assert.equal('demoExample' in table.commands[0], true);
    assert.equal(table.demoProject.stale, false);
    assert.match(table.demoProject.generatedAt, /^\d{4}-\d{2}-\d{2}$/u);
    assert.ok(table.demoProject.commandCount > 3000);
    assert.ok(table.demoProject.sourceRoot.includes('examples/module-demos'));
    assert.ok(table.uiExamples.some(item => item.title === '表格增删改与双击编辑'));

    const window = await service.getModuleInfo({
      moduleId: 'lingbuilder.new_emoji.ui',
      query: 'NE_创建窗口'
    }) as unknown as ModuleInfoUiViews;
    const createdWindow = window.commands.find(command => command.name === 'NE_创建窗口');
    assert.ok(createdWindow);
    assert.equal(String(createdWindow.demoExample).startsWith('NE_创建窗口('), true,
      'demoExample 必须是演示语料里的真实调用行，参数顺序可直接照抄');

    const button = await service.getModuleInfo({
      moduleId: 'lingbuilder.new_emoji.ui',
      control: '按钮'
    }) as unknown as ModuleInfoUiViews;
    assert.equal(button.designerControlMatched >= 1, true);
    const buttonDetail = button.designerControlDetails.find(item => item.type === 'Button');
    assert.ok(buttonDetail, 'control 过滤必须返回按钮控件的完整契约');
    assert.ok(buttonDetail.events.some(event => event.handlerPattern === '_{controlName}_被点击'));
    assert.equal(buttonDetail.codeCreation.createCommand, '控件_创建NE按钮');
    assert.ok(buttonDetail.properties.some(property => property.key === 'variant'));

    // 组件卡：概览带路径，唯一命中时直接回正文，多个命中时不批量塞内容。
    const panelEntry = tableEntry;
    assert.match(String(panelEntry.documentation || ''), /^lingbuilder-components\/.+\.md$/u);
    assert.match(String(panelEntry.nativeDocumentation || ''), /^components\/.+\.md$/u);
    assert.equal(button.designerControlMatched, 2, '按钮 应同时命中 Button 与 IconButton');
    assert.equal(button.componentGuide, undefined, '命中多个控件时不得内联组件卡正文');

    const single = await service.getModuleInfo({
      moduleId: 'lingbuilder.new_emoji.ui',
      control: 'NE按钮'
    }) as unknown as ModuleInfoUiViews;
    assert.equal(single.designerControlMatched, 1);
    assert.ok(single.componentGuide, 'control 唯一命中时必须回组件卡正文');
    assert.match(single.componentGuide!.content, /控件_创建NE按钮/u);
    assert.match(single.componentGuide!.content, /惯用要点与红线/u);
    assert.equal(single.componentGuide!.truncated, false);
    assert.equal(single.componentGuide!.path, 'lingbuilder-components/button.md');
    assert.match(single.componentGuide!.nativePath, /^components\/button\.md$/u);
    // P5：有人工红线的卡必须一次调用内联红线正文，不再让外部 AI 二次读文件。
    assert.equal(single.componentGuide!.humanNotesStatus, 'present');
    assert.match(single.componentGuide!.humanNotes, /NE按钮_绑定被点击/u, '红线正文必须随 componentGuide 一起返回');

    // P5：无人工红线的卡不得返回任何看起来像红线的内容（「待补」占位整段移除 + 机器可判字段）。
    const noNotes = await service.getModuleInfo({
      moduleId: 'lingbuilder.new_emoji.ui',
      control: 'Dialog'
    }) as unknown as ModuleInfoUiViews;
    assert.equal(noNotes.designerControlMatched, 1, 'Dialog 应唯一命中');
    assert.ok(noNotes.componentGuide, '唯一命中仍返回卡片客观契约正文');
    assert.equal(noNotes.componentGuide!.humanNotesStatus, 'missing');
    assert.equal(noNotes.componentGuide!.humanNotes, '');
    assert.doesNotMatch(noNotes.componentGuide!.content, /待补/u, '「待补」占位不得出现在红线样式的正文里');
    // 卡片前言会提到段名，因此锚定「## 惯用要点与红线」标题形态：红线缺失时整段（含标题）不输出。
    assert.doesNotMatch(noNotes.componentGuide!.content, /## 惯用要点与红线/u, '红线缺失时整段不输出');

    const multi = await service.getModuleInfo({
      moduleId: 'lingbuilder.new_emoji.ui',
      control: 'NE'
    }) as unknown as ModuleInfoUiViews;
    assert.equal(multi.designerControlMatched > 1, true);
    assert.equal(multi.componentGuide, undefined, '命中多个控件时不得把多份组件卡内联进响应');
    assert.ok(multi.designerControlDetails.every(item => typeof item.documentation === 'string' && item.documentation.length > 0));

    const recipe = await service.getModuleInfo({
      moduleId: 'lingbuilder.new_emoji.ui',
      example: '窗口骨架'
    }) as unknown as ModuleInfoUiViews;
    assert.equal(recipe.uiExample.title, '窗口骨架与代码创建控件');
    assert.match(recipe.uiExample.content, /控件_创建NE文本/u);
    assert.equal(recipe.uiExample.truncated, false);

    await assert.rejects(
      service.getModuleInfo({ moduleId: 'lingbuilder.new_emoji.ui', control: '不存在的控件' }),
      /设计器控件中没有任何项匹配/u
    );
    await assert.rejects(
      service.getModuleInfo({ moduleId: 'lingbuilder.new_emoji.ui', example: '不存在的配方' }),
      /未找到匹配/u
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge sqlite-crud template creates a complete project with clean diagnostics', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'yolo', 'sqlite-crud-token'));
  try {
    const created = await service.createProject({
      name: '会员管理',
      projectId: 'member-crud',
      templateId: 'sqlite-crud-window',
      openInWorkbench: false,
      approved: true
    });
    assert.equal(created.applied, true);
    const designer = created.result?.designerProject;
    assert.ok(designer, 'sqlite-crud-window 必须返回设计器模型');
    const controls = designer.windows[0].controls;
    assert.ok(controls.some(control => control.type === 'ListView' && control.name === '会员列表'));
    assert.ok(controls.some(control => control.name === '新增按钮' && control.events?.Click === '_新增按钮_被单击'));
    const savedModules = JSON.parse(await fs.readFile(
      path.join(workspaceRoot, '.lingbuilder', 'projects', 'member-crud', 'project-modules.json'), 'utf8'
    )) as { enabledModuleIds: string[] };
    assert.ok(savedModules.enabledModuleIds.includes('lingbuilder.database.sqlite'));

    const sourcePath = created.result!.navigation.filePath;
    assert.equal(sourcePath, 'src/member-crud/MainWindow.lcpp');
    const sourceOnDisk = await fs.readFile(path.join(workspaceRoot, 'src', 'member-crud', 'MainWindow.lcpp'), 'utf8');
    assert.match(sourceOnDisk, /SQLite_打开连接/u);
    assert.match(sourceOnDisk, /列表视图_添加行/u);

    const diagnostics = await service.getLingCppDiagnostics({ filePath: sourcePath, projectId: 'member-crud' });
    const errors = diagnostics.diagnostics.filter(diagnostic => diagnostic.level === 'error');
    assert.equal(errors.length, 0, `模板源码不应有错误诊断：${JSON.stringify(diagnostics.diagnostics)}`);
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge edit.propose auto-reads workspace files and supports creating new files', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'yolo', 'auto-workspace-token'));
  try {
    await fs.mkdir(path.join(workspaceRoot, 'src', 'auto-edit'), { recursive: true });
    const existingRelative = 'src/auto-edit/MainWindow.lcpp';
    const existingSource = '类 MainWindow\n    事件 创建完毕()\n        调试输出("起点")\n    结束\n结束类\n';
    await fs.writeFile(path.join(workspaceRoot, existingRelative), existingSource, 'utf8');

    // 不传 workspaceFiles：服务端自动读盘；新文件按空基准创建。
    const newFileRelative = 'src/auto-edit/会员数据类型.lcpp';
    const proposal = await service.proposeEdit({
      filePath: existingRelative,
      instruction: '新增数据类型文件并调整主源码',
      files: [
        { filePath: existingRelative, updatedSource: `${existingSource}// 已由 AI 更新\n` },
        { filePath: newFileRelative, updatedSource: '版本 1\n\n类型 会员信息\n' }
      ]
    });
    const applied = await service.applyEdit({ proposalId: proposal.proposal.id, approved: true });
    assert.equal(applied.ok, true);
    const newFileOnDisk = await fs.readFile(path.join(workspaceRoot, newFileRelative), 'utf8');
    assert.match(newFileOnDisk, /会员信息/u);
    const existingOnDisk = await fs.readFile(path.join(workspaceRoot, existingRelative), 'utf8');
    assert.match(existingOnDisk, /已由 AI 更新/u);
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge edit.propose rejects draft files without a workspace baseline instead of dropping them', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    await fs.mkdir(path.join(workspaceRoot, 'src'), { recursive: true });
    await fs.writeFile(path.join(workspaceRoot, 'src', 'main.lcpp'), '类 Main\n结束类\n', 'utf8');
    await assert.rejects(
      service.proposeEdit({
        filePath: 'src/main.lcpp',
        instruction: '尝试修改一个未提供基准的文件',
        workspaceFiles: [{ filePath: 'src/main.lcpp', sourceCode: '类 Main\n结束类\n' }],
        files: [{ filePath: 'src/other.lcpp', updatedSource: '类 Other\n结束类\n' }]
      }),
      /没有对应的当前工作区内容/u
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge external-AI proposals stay source-only even with layout keywords in the instruction', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    await fs.mkdir(path.join(workspaceRoot, 'src'), { recursive: true });
    const source = [
      '类 Main',
      '    事件 创建完毕()',
      '        调试输出("起点")',
      '    结束',
      '结束类'
    ].join('\n');
    await fs.writeFile(path.join(workspaceRoot, 'src', 'main.lcpp'), source, 'utf8');
    // 指令包含「控件」等布局词，但外部 AI 只改源码：不得被「涉及布局但缺设计器模型」误拦。
    const proposal = await service.proposeEdit({
      filePath: 'src/main.lcpp',
      instruction: '修复控件引用文案并补充调试输出',
      files: [{ filePath: 'src/main.lcpp', updatedSource: `${source}// 控件引用说明已补充\n` }]
    });
    assert.ok(proposal.proposal.id);
    assert.equal(proposal.proposal.designerChanged, false);
    const applied = await service.applyEdit({ proposalId: proposal.proposal.id, approved: true });
    assert.equal(applied.ok, true);
    assert.equal(applied.appliedFiles.length, 1);
    assert.ok(applied.appliedFiles[0].bytes > 0, 'apply 响应携带文件元数据');
    assert.match(applied.message || '', /已应用/u);
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge run control tools respond gracefully without a running process', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    const stopped = await service.stopRun('no-such-project');
    assert.equal(stopped.found, false);
    const waited = await service.waitForRun('no-such-project', 1);
    assert.equal(waited.found, false);
    const log = await service.readRunLog('no-such-project');
    assert.equal(log.ok, false);
    assert.match(log.message, /还没有受控运行记录/u);
    await assert.rejects(
      service.stopRun(''),
      /必须提供要停止运行的项目 ID/u
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge diagnostics point external AI to the module that provides an unknown type', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    const sourceCode = [
      '类 Main',
      '    事件 创建完毕()',
      '        局部 SQLite连接 数据库 = 0',
      '    结束',
      '结束类'
    ].join('\n');
    const result = await service.getLingCppDiagnostics({
      filePath: 'src/main.lcpp',
      sourceCode
    });
    const unknown = result.diagnostics.find(d => d.level === 'error' && d.message.includes('使用了未知类型') && d.message.includes('SQLite连接'));
    assert.ok(unknown, '未知类型必须报错');
    assert.match(unknown.suggestion, /lingbuilder\.database\.sqlite/u, '建议必须指明提供该类型的模块 ID');
    assert.match(unknown.suggestion, /project-modules\.json/u, '建议必须给出启用路径');
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge diagnostics preserve typed runtime control reference errors', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const sourceCode = [
    '类 MainWindow',
    '    事件 创建完毕()',
    '        局部 编辑框 输入框 = 通过标记文本获取编辑框("输入")',
    '        按钮_绑定被单击(输入框, &处理点击)',
    '    结束',
    '    事件 处理点击()',
    '    结束',
    '结束类'
  ].join('\n');
  const result = await service.getLingCppDiagnostics({
    filePath: 'src/MainWindow.lcpp',
    sourceCode,
    designerProject: {
      schemaVersion: 2,
      id: 'ai-runtime-control-project',
      name: 'AI 运行时控件诊断',
      windows: [{
        id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口',
        width: 640, height: 480, background: '#ffffff', description: '', controls: []
      }]
    }
  });
  assert.ok(result.diagnostics.some(diagnostic => (
    diagnostic.id.startsWith('lingcpp-control-reference-type-')
    && diagnostic.message.includes('编辑框')
    && diagnostic.message.includes('不能用于参数')
  )), JSON.stringify(result.diagnostics));
});

test('AI Bridge diagnostics load project constants from the fixed symbol file', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'constants-project';
  const sourceRoot = `src/${projectId}`;
  await fs.mkdir(path.join(workspaceRoot, '.lingbuilder'), { recursive: true });
  await fs.mkdir(path.join(workspaceRoot, sourceRoot), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, '.lingbuilder', 'solution.json'), JSON.stringify({
    schemaVersion: 1,
    id: 'constants-solution',
    name: '项目常量测试',
    startupProjectId: projectId,
    projects: [{
      id: projectId,
      name: '项目常量测试',
      type: 'visual-cpp',
      sourceRoot,
      configRoot: `config/${projectId}`,
      designerPath: `.lingbuilder/projects/${projectId}/window-designer.json`
    }]
  }, null, 2), 'utf8');
  await fs.writeFile(path.join(workspaceRoot, sourceRoot, '项目全局变量.lcpp'), '常量 整数型 最大重试次数 = 3\n', 'utf8');
  const sourceCode = '类 Main\n    事件 创建完毕()\n        最大重试次数 = 4\n    结束\n结束类\n';
  await fs.writeFile(path.join(workspaceRoot, sourceRoot, 'main.lcpp'), sourceCode, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const result = await service.getLingCppDiagnostics({
    projectId,
    filePath: `${sourceRoot}/main.lcpp`,
    sourceCode
  });
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.message.includes('最大重试次数') && diagnostic.message.includes('不能重新赋值')));
});

test('AI Bridge diagnostics load project data types while checking the fixed globals file', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'typed-globals-project';
  const sourceRoot = `src/${projectId}`;
  await fs.mkdir(path.join(workspaceRoot, '.lingbuilder'), { recursive: true });
  await fs.mkdir(path.join(workspaceRoot, sourceRoot), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, '.lingbuilder', 'solution.json'), JSON.stringify({
    schemaVersion: 1,
    id: 'typed-globals-solution',
    name: '自定义类型全局变量测试',
    startupProjectId: projectId,
    projects: [{
      id: projectId,
      name: '自定义类型全局变量测试',
      type: 'visual-cpp',
      sourceRoot,
      configRoot: `config/${projectId}`,
      designerPath: `.lingbuilder/projects/${projectId}/window-designer.json`
    }]
  }, null, 2), 'utf8');
  await fs.writeFile(
    path.join(workspaceRoot, sourceRoot, '项目数据类型.lcpp'),
    '数据类型 用户信息\n    文本型 姓名 = ""\n结束数据类型\n',
    'utf8'
  );
  const globalsPath = `${sourceRoot}/项目全局变量.lcpp`;
  const globalsSource = '全局 用户信息 当前用户\n';
  await fs.writeFile(path.join(workspaceRoot, globalsPath), globalsSource, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const result = await service.getLingCppDiagnostics({ projectId, filePath: globalsPath });

  assert.equal(
    result.diagnostics.some(diagnostic => diagnostic.message.includes('未知类型 用户信息')),
    false,
    JSON.stringify(result.diagnostics)
  );
});

function createDesignerFallbackProject(projectId: string, name: string): LingWindowProject {
  return {
    schemaVersion: 2 as const,
    id: projectId,
    name,
    resources: [],
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '主窗口', width: 640, height: 480,
      background: '#ffffff', description: '', controls: [{
        id: 'btn-status', type: 'Button', name: '输出结果', content: '待命', width: 120, height: 32,
        x: 20, y: 30, fontSize: 12, background: '#ffffff', foreground: '#000000', isEnabled: true, visibility: 'Visible',
        properties: {}
      }]
    }]
  };
}

const CONTROL_REF_SOURCE = '类 MainWindow\n    事件 创建完毕()\n        控件_设置文本(输出结果, "完成")\n    结束\n结束类\n';

test('AI Bridge diagnostics fall back to the workspace designer model by projectId', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'designer-fallback-project';
  const sourceRoot = `src/${projectId}`;
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(createDesignerFallbackProject(projectId, '设计器回退项目'), null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '设计器回退项目' });
  await fs.mkdir(path.join(workspaceRoot, sourceRoot), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourceRoot, 'main.lcpp'), CONTROL_REF_SOURCE, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const result = await service.getLingCppDiagnostics({ projectId, filePath: `${sourceRoot}/main.lcpp`, sourceCode: CONTROL_REF_SOURCE });
  assert.equal(result.designerContext.source, 'workspace');
  assert.equal(result.designerContext.persisted, true);
  assert.equal(result.designerContext.controlReferencesChecked, true);
  assert.equal(
    result.diagnostics.some(diagnostic => diagnostic.id.startsWith('lingcpp-control-reference-')),
    false,
    JSON.stringify(result.diagnostics)
  );
});

test('AI Bridge diagnostics return the designer control inventory and code organization report', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'inventory-project';
  const sourceRoot = `src/${projectId}`;
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  const model = createDesignerFallbackProject(projectId, '组件清单项目');
  model.windows[0].controls = [
    ...model.windows[0].controls,
    { ...model.windows[0].controls[0], id: 'btn-hidden', name: '隐藏按钮', content: '看不见', visibility: 'Collapsed' }
  ];
  model.resources = [{ id: 'img-1', type: 'ImageList', name: '图标列表', imageWidth: 16, imageHeight: 16, images: [] }];
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(model, null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '组件清单项目' });
  await fs.mkdir(path.join(workspaceRoot, sourceRoot), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourceRoot, 'main.lcpp'), CONTROL_REF_SOURCE, 'utf8');
  const librarySource = '功能库 Cookie导出\n公开:\n  空 导出()\n    调试输出("导出完成")\n  结束\n结束功能库\n';
  await fs.writeFile(path.join(workspaceRoot, sourceRoot, 'Cookie导出.lcpp'), librarySource, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const result = await service.getLingCppDiagnostics({ projectId, filePath: `${sourceRoot}/main.lcpp`, sourceCode: CONTROL_REF_SOURCE });
  await service.shutdown();

  const inventory = result.designerInventory;
  assert.ok(inventory, '窗口项目诊断必须返回 designerInventory');
  assert.equal(inventory.source, 'workspace');
  assert.equal(inventory.windowCount, 1);
  assert.equal(inventory.controlCount, 2);
  const window = inventory.windows[0];
  assert.equal(window.className, 'MainWindow');
  assert.deepEqual(window.controls.map(control => control.name), ['输出结果', '隐藏按钮']);
  assert.equal(window.controls[0].type, 'Button');
  assert.equal(window.controls[0].visible, true);
  assert.equal(window.hiddenControlCount, 1, 'Collapsed 控件必须被计入，供外部 AI 回答「组件为什么没显示」');
  assert.ok(window.sourceEventHandlers.includes('创建完毕'), '源码事件处理器必须与窗口类对齐返回');
  assert.ok(inventory.nonVisualResources.some(resource => resource.name === '图标列表' && resource.type === 'ImageList'));
  assert.match(inventory.summary, /1 个 visibility=Collapsed/u);

  const organization = result.codeOrganization;
  assert.equal(organization.windowProject, true);
  const mainFile = organization.files.find(file => file.filePath === `${sourceRoot}/main.lcpp`);
  assert.equal(mainFile?.kind, 'window-main');
  assert.ok((mainFile?.lineCount ?? 0) >= 4);

  const libraryFile = organization.files.find(file => file.filePath === `${sourceRoot}/Cookie导出.lcpp`);
  assert.equal(libraryFile?.kind, 'function-library');
  assert.equal(organization.functionLibraries.length, 1);
  assert.equal(organization.functionLibraries[0]?.name, 'Cookie导出');
  assert.deepEqual(organization.functionLibraries[0]?.publicMethods, ['导出']);
  assert.equal(organization.functionLibraries[0]?.filePath, `${sourceRoot}/Cookie导出.lcpp`, '功能库路径必须保留磁盘真实大小写，供外部 AI 直接引用');
  assert.match(organization.summary, /代码组织良好/u);
});

test('AI Bridge diagnostics name the empty designer model as the reason no components show', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'empty-canvas-project';
  const sourceRoot = `src/${projectId}`;
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  const emptyModel = createDesignerFallbackProject(projectId, '画布空白项目');
  emptyModel.windows[0].controls = [];
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(emptyModel, null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '画布空白项目' });
  await fs.mkdir(path.join(workspaceRoot, sourceRoot), { recursive: true });
  const plainSource = '类 MainWindow\n    事件 创建完毕()\n        调试输出("启动")\n    结束\n结束类\n';
  await fs.writeFile(path.join(workspaceRoot, sourceRoot, 'main.lcpp'), plainSource, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const result = await service.getLingCppDiagnostics({ projectId, filePath: `${sourceRoot}/main.lcpp`, sourceCode: plainSource });

  const empty = result.diagnostics.find(diagnostic => diagnostic.id === 'lingcpp-designer-controls-empty');
  assert.ok(empty, `模型有窗口但 0 控件必须点名根因：${JSON.stringify(result.diagnostics)}`);
  assert.equal(empty.level, 'warning', '只给 warning，不得阻断构建');
  assert.match(empty.message, /画布是空白/u);
  assert.match(empty.suggestion, /updatedDesignerProject/u);
  assert.match(result.designerInventory.summary, /没有任何组件/u);
  assert.equal(result.designerInventory.windows[0].controlCount, 0);
  await service.shutdown();

  // 有控件的模型不得出现该诊断（上一用例已覆盖 inventory 内容）
  const filledRoot = await createTempWorkspace();
  const filledService = new AiBridgeService(createOptions(filledRoot, 'preview'));
  const filledPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  await fs.mkdir(path.dirname(path.join(filledRoot, filledPath)), { recursive: true });
  await fs.writeFile(path.join(filledRoot, filledPath), `${JSON.stringify(createDesignerFallbackProject(projectId, '画布空白项目'), null, 2)}\n`, 'utf8');
  await registerSolutionProject(filledRoot, { id: projectId, name: '画布空白项目' });
  const filledResult = await filledService.getLingCppDiagnostics({ projectId, filePath: 'src/main.lcpp', sourceCode: plainSource });
  assert.equal(
    filledResult.diagnostics.some(diagnostic => diagnostic.id === 'lingcpp-designer-controls-empty'),
    false,
    JSON.stringify(filledResult.diagnostics)
  );
  await filledService.shutdown();
});

// 控制台项目按模板自带「1 窗口 0 控件」的占位设计器模型（生成器只取它的 className 建控制台单例，
// 运行期不创建窗口）。旧口径把这条模型判成「画布空白、exe 里没有控件」，每个 windows-console 工程
// 都吃一条假根因警告（src/ocr 实证），会淹没真正的零控件问题。
test('AI Bridge diagnostics never call a console project empty model a blank canvas', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'console-empty-model-project';
  const sourceRoot = `src/${projectId}`;
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  const emptyModel = createDesignerFallbackProject(projectId, '控制台探针');
  emptyModel.windows[0].controls = [];
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(emptyModel, null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '控制台探针', type: 'windows-console' });
  await fs.mkdir(path.join(workspaceRoot, sourceRoot), { recursive: true });
  const consoleSource = '包 控制台程序\n\n类 程序\n公开\n  整数型 启动()\n    调试输出("探针")\n    返回(0)\n  结束\n结束类\n';
  await fs.writeFile(path.join(workspaceRoot, sourceRoot, '程序.lcpp'), consoleSource, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const result = await service.getLingCppDiagnostics({ projectId, filePath: `${sourceRoot}/程序.lcpp`, sourceCode: consoleSource });
  assert.equal(
    result.diagnostics.some(diagnostic => diagnostic.id === 'lingcpp-designer-controls-empty'),
    false,
    `windows-console 的占位空模型不得报画布空白：${JSON.stringify(result.diagnostics)}`
  );
  assert.match(result.designerInventory.summary, /控制台项目/u, 'inventory 必须按控制台口径说明 0 组件属正常');
  assert.doesNotMatch(result.designerInventory.summary, /画布空白/u, '控制台项目不得出现「画布空白」话术');
  await service.shutdown();
});

test('AI Bridge diagnostics prescribe a function-library split for oversized single window files', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'oversized-project';
  const sourceRoot = `src/${projectId}`;
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(createDesignerFallbackProject(projectId, '超大单文件项目'), null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '超大单文件项目' });
  const padding = Array.from({ length: 320 }, (_unused, index) => `        // 说明 ${index}`).join('\n');
  const oversizedSource = `类 MainWindow\n    事件 创建完毕()\n${padding}\n    结束\n结束类\n`;
  await fs.mkdir(path.join(workspaceRoot, sourceRoot), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourceRoot, 'MainWindow.lcpp'), oversizedSource, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const result = await service.getLingCppDiagnostics({ projectId, filePath: `${sourceRoot}/MainWindow.lcpp`, sourceCode: oversizedSource });
  await service.shutdown();

  const suggestion = result.diagnostics.find(diagnostic => diagnostic.id === 'lingcpp-code-organization-split-suggestion');
  assert.ok(suggestion, `超大单文件必须给出拆分处方：${JSON.stringify(result.diagnostics)}`);
  assert.equal(suggestion.level, 'info', '未超重的拆分建议只能是 info，不得阻断构建');
  assert.match(suggestion.message, /功能库/u);
  assert.match(suggestion.suggestion, /结束功能库/u);
  assert.match(suggestion.suggestion, /功能库 文本工具/u, '处方必须给可粘贴的功能库骨架');
  assert.match(suggestion.suggestion, /公开:/u, '骨架必须标出公开段（跨文件限定调用只暴露公开功能）');
  assert.ok(suggestion.suggestion.includes(`${sourceRoot}/`), '处方应给出与本项目源码目录一致的目标文件路径');
  assert.match(suggestion.message, /功能代码/u, '处方必须把用户的“功能代码”口语映射到功能库术语');
  assert.equal(result.codeOrganization.largestFile?.kind, 'window-main');
  assert.ok((result.codeOrganization.largestFile?.lineCount ?? 0) >= 300);
});

test('AI Bridge diagnostics keep code organization silent for small and non-window projects', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'small-project';
  const sourceRoot = `src/${projectId}`;
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(createDesignerFallbackProject(projectId, '小项目'), null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '小项目' });
  await fs.mkdir(path.join(workspaceRoot, sourceRoot), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourceRoot, 'main.lcpp'), CONTROL_REF_SOURCE, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const small = await service.getLingCppDiagnostics({ projectId, filePath: `${sourceRoot}/main.lcpp`, sourceCode: CONTROL_REF_SOURCE });
  assert.equal(
    small.diagnostics.some(diagnostic => diagnostic.id === 'lingcpp-code-organization-split-suggestion'),
    false,
    JSON.stringify(small.diagnostics)
  );
  assert.match(small.codeOrganization.summary, /尚未需要拆分/u);

  const outside = await service.getLingCppDiagnostics({ projectId: 'not-registered', filePath: 'src/other/main.lcpp', sourceCode: CONTROL_REF_SOURCE });
  assert.equal(outside.designerInventory, undefined, '未注册项目没有设计器上下文，不得伪造组件表');
  assert.equal(outside.codeOrganization.windowProject, false);
  assert.equal(
    outside.diagnostics.some(diagnostic => diagnostic.id === 'lingcpp-code-organization-split-suggestion'),
    false,
    '非窗口项目不得施加功能库拆分建议'
  );
  await service.shutdown();
});

test('AI Bridge diagnostics surface a missing workspace designer model and keep honest control errors', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'designer-missing-project';
  const sourceRoot = `src/${projectId}`;
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '设计器缺失项目' });
  await fs.mkdir(path.join(workspaceRoot, sourceRoot), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourceRoot, 'main.lcpp'), CONTROL_REF_SOURCE, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const result = await service.getLingCppDiagnostics({ projectId, filePath: `${sourceRoot}/main.lcpp`, sourceCode: CONTROL_REF_SOURCE });
  assert.equal(result.designerContext.source, 'workspace');
  assert.equal(result.designerContext.persisted, false);
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.id === 'lingcpp-designer-model-missing'), JSON.stringify(result.diagnostics));
  assert.ok(
    result.diagnostics.some(diagnostic => diagnostic.id.startsWith('lingcpp-control-reference-missing')),
    '设计器文件缺失时控件引用仍应如实报错'
  );
});

test('AI Bridge diagnostics skip designer control errors for projects outside the solution', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/unknown-project/main.lcpp';
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const result = await service.getLingCppDiagnostics({ projectId: 'unknown-project', filePath: sourcePath, sourceCode: CONTROL_REF_SOURCE });
  assert.equal(result.designerContext.source, 'none');
  assert.equal(result.designerContext.controlReferencesChecked, false);
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.id === 'lingcpp-designer-context-missing'), JSON.stringify(result.diagnostics));
  assert.equal(
    result.diagnostics.some(diagnostic => diagnostic.id.startsWith('lingcpp-control-reference-')),
    false,
    JSON.stringify(result.diagnostics)
  );
});

test('AI Bridge native preview warns when the passed designer model diverges from disk', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'designer-drift-project';
  const designerProject = createDesignerFallbackProject(projectId, '漂移项目');
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(designerProject, null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '漂移项目' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const synced = await service.nativePreview({ project: JSON.parse(JSON.stringify(designerProject)) as LingWindowProject });
  assert.equal(synced.ok, true);
  assert.equal(synced.logs.some(line => line.includes('不一致')), false, JSON.stringify(synced.logs));

  const drifted = JSON.parse(JSON.stringify(designerProject)) as LingWindowProject;
  drifted.windows[0].controls[0].x = 66;
  const result = await service.nativePreview({ project: drifted });
  assert.equal(result.ok, true);
  assert.ok(result.logs.some(line => line.includes('不一致')), JSON.stringify(result.logs));
  assert.ok(result.logs.some(line => line.includes('updatedDesignerProject') || line.includes('重新读取')), JSON.stringify(result.logs));
});

test('AI Bridge designer comparisons are key-order insensitive and drift detection uses the disk baseline', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/demo/Main.lcpp';
  const designerPath = '.lingbuilder/projects/demo/window-designer.json';
  const sourceCode = '类 Main\n结束类\n';
  const designerProject = createDesignerFallbackProject('demo', '键序测试项目');
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), sourceCode, 'utf8');
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(designerProject, null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: 'demo', name: '键序测试项目' });

  // 深度打乱键序（含嵌套对象）但内容等价：磁盘文件按原顺序写入，caller 模型按乱序键传入。
  const shuffleKeys = <T extends object>(value: T): T => {
    if (Array.isArray(value)) return value.map(item => (item && typeof item === 'object' ? shuffleKeys(item as object) : item)) as unknown as T;
    const keys = Object.keys(value).reverse();
    return Object.fromEntries(keys.map(key => [key, (value as Record<string, unknown>)[key]])) as T;
  };
  const shuffledCallerModel = shuffleKeys(JSON.parse(JSON.stringify(designerProject)));

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const nextDesignerProject = shuffleKeys(JSON.parse(JSON.stringify(designerProject)));
  nextDesignerProject.windows[0].controls[0].content = '75';
  (nextDesignerProject.windows[0].controls[0] as { properties?: Record<string, unknown> }).properties!.value = 75;
  const proposal = await service.proposeEdit({
    filePath: sourcePath,
    projectId: 'demo',
    instruction: '把加载进度改为 75%，同时更新窗口布局模型',
    designerProject: shuffledCallerModel as LingWindowProject,
    updatedDesignerProject: nextDesignerProject as LingWindowProject,
    files: [{ filePath: sourcePath, updatedSource: `${sourceCode}// 键序等价\n` }]
  });
  // 旧实现（JSON.stringify 顺序敏感）在这里必然抛「与磁盘版本不一致」；深比较后必须放行。
  const applied = await service.applyEdit({
    proposalId: proposal.proposal.id,
    approved: true,
    designerProject: shuffleKeys(JSON.parse(JSON.stringify(designerProject))) as LingWindowProject
  });
  assert.equal(applied.ok, true);
  assert.equal(JSON.parse(await fs.readFile(path.join(workspaceRoot, designerPath), 'utf8')).windows[0].controls[0].properties.value, 75);
  await service.shutdown();
});

test('AI Bridge edit.propose supports updatedLines and line-range edits with inline size guard', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/inc/Main.lcpp';
  const lines = ['类 Main', '    事件 创建完毕()', '        调试输出("起点")', '    结束', '结束类'];
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), `${lines.join('\n')}\n`, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'yolo', 'incremental-token'));
  try {
    // updatedLines：整文件按行数组，无需 \n 转义。
    const byLines = await service.proposeEdit({
      filePath: sourcePath,
      instruction: '按行数组重写源码',
      files: [{ filePath: sourcePath, updatedLines: [...lines, '// 按行追加'] }]
    });
    await service.applyEdit({ proposalId: byLines.proposal.id, approved: true });
    // updatedLines 按 \n 拼接、不额外追加行尾换行；需要尾随换行时由调用方以空行结尾表达。
    assert.equal(await fs.readFile(path.join(workspaceRoot, sourcePath), 'utf8'), [...lines, '// 按行追加'].join('\n'));

    // edits：行级增量替换（第 3 行替换为两行）。
    const byEdits = await service.proposeEdit({
      filePath: sourcePath,
      instruction: '替换调试输出行',
      files: [{ filePath: sourcePath, edits: [{ startLine: 3, endLine: 3, newText: '        调试输出("第一行")\n        调试输出("第二行")' }] }]
    });
    await service.applyEdit({ proposalId: byEdits.proposal.id, approved: true });
    const afterEdit = await fs.readFile(path.join(workspaceRoot, sourcePath), 'utf8');
    assert.match(afterEdit, /第一行[\s\S]*第二行/u);
    assert.match(afterEdit, /按行追加/u);

    // 三选一约束与体积护栏。
    await assert.rejects(
      () => service.proposeEdit({ filePath: sourcePath, instruction: '缺内容', files: [{ filePath: sourcePath }] }),
      /必须且只能提供 updatedSource、updatedLines、edits 之一/u
    );
    await assert.rejects(
      () => service.proposeEdit({ filePath: sourcePath, instruction: '超大内联', files: [{ filePath: sourcePath, updatedSource: '甲'.repeat(200_000) }] }),
      /256 KB 内联上限；请改用 updatedLines/u
    );
    await assert.rejects(
      () => service.proposeEdit({ filePath: sourcePath, instruction: '越界增量', files: [{ filePath: sourcePath, edits: [{ startLine: 999, newText: 'x' }] }] }),
      /超出当前文件行数/u
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge edits overlap detection sorts intervals before comparing and names the conflicting pair', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/sort/Main.lcpp';
  const lines = Array.from({ length: 25 }, (_, index) => `line-${index + 1}`);
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), `${lines.join('\n')}\n`, 'utf8');

  const service = new AiBridgeService(createOptions(workspaceRoot, 'yolo', 'overlap-token'));
  try {
    // 乱序但不重叠：排序后仍按降序应用，替换结果与顺序无关。
    const ok = await service.proposeEdit({
      filePath: sourcePath,
      instruction: '乱序提交不重叠区间',
      files: [{ filePath: sourcePath, edits: [
        { startLine: 20, endLine: 22, newText: 'line-20-new' },
        { startLine: 2, newText: 'line-2-new' },
        { startLine: 8, endLine: 9, newText: 'line-8-new' }
      ] }]
    });
    await service.applyEdit({ proposalId: ok.proposal.id, approved: true });
    const after = (await fs.readFile(path.join(workspaceRoot, sourcePath), 'utf8')).split('\n');
    assert.equal(after[1], 'line-2-new');
    assert.equal(after[7], 'line-8-new');
    assert.equal(after[18], 'line-20-new');
    assert.equal(after[19], 'line-23');

    // 交错重叠 [1-8, 20-22, 3-5]（当前文件 22 行）：旧实现按调用方顺序只比较相邻对会漏检，降序应用时静默错位替换。
    await assert.rejects(
      () => service.proposeEdit({
        filePath: sourcePath,
        instruction: '交错重叠区间必须被检出',
        files: [{ filePath: sourcePath, edits: [
          { startLine: 1, endLine: 8, newText: 'a' },
          { startLine: 20, endLine: 22, newText: 'b' },
          { startLine: 3, endLine: 5, newText: 'c' }
        ] }]
      }),
      /edits 行区间存在重叠（1-8 与 3-5）/u
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge rejects non-object designer model shapes with a guiding schema error', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    await fs.mkdir(path.join(workspaceRoot, 'src'), { recursive: true });
    await fs.writeFile(path.join(workspaceRoot, 'src', 'main.lcpp'), '类 Main\n结束类\n', 'utf8');
    await assert.rejects(
      () => service.proposeEdit({
        filePath: 'src/main.lcpp',
        instruction: '尝试把设计器模型作为字符串传入',
        designerProject: JSON.stringify(createDesignerFallbackProject('demo', '字符串模型')) as unknown as LingWindowProject,
        files: [{ filePath: 'src/main.lcpp', updatedSource: '类 Main\n结束类\n// x\n' }]
      }),
      /designerProject 必须是 JSON object，收到 string/u
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge build and preview tools resolve the designer model from projectId and fail with guidance when both inputs are missing', async () => {
  const workspaceRoot = await createTempWorkspace();
  const projectId = 'project-id-preview';
  const designerProject = createDesignerFallbackProject(projectId, '按 ID 预览');
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(designerProject, null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '按 ID 预览' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const preview = await service.nativePreview({ projectId });
  assert.equal(preview.ok, true);
  assert.equal(preview.logs.some(line => line.includes('不一致')), false, JSON.stringify(preview.logs));

  await assert.rejects(() => service.nativePreview({}), /需要 project（完整设计器模型）或 projectId/u);
  await assert.rejects(() => service.buildRun({}), /需要 project（完整设计器模型）或 projectId/u);
  await assert.rejects(() => service.nativePreview({ projectId: 'ghost' }), /未在解决方案/u);
  await service.shutdown();
});

test('AI Bridge designer deletion guard error tells the caller how to unlock deletion', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sourcePath = 'src/del/Main.lcpp';
  const projectId = 'del-guard';
  const designerProject = createDesignerFallbackProject(projectId, '删除守卫');
  const designerPath = `.lingbuilder/projects/${projectId}/window-designer.json`;
  await fs.mkdir(path.dirname(path.join(workspaceRoot, sourcePath)), { recursive: true });
  await fs.mkdir(path.dirname(path.join(workspaceRoot, designerPath)), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, sourcePath), '类 Main\n结束类\n', 'utf8');
  await fs.writeFile(path.join(workspaceRoot, designerPath), `${JSON.stringify(designerProject, null, 2)}\n`, 'utf8');
  await registerSolutionProject(workspaceRoot, { id: projectId, name: '删除守卫' });

  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    const removed = JSON.parse(JSON.stringify(designerProject)) as LingWindowProject;
    removed.windows[0].controls = [];
    await assert.rejects(
      () => service.proposeEdit({
        filePath: sourcePath,
        projectId,
        instruction: '调整窗口布局',
        updatedDesignerProject: removed,
        files: [{ filePath: sourcePath, updatedSource: '类 Main\n结束类\n// x\n' }]
      }),
      /请在 instruction 中明确写出「删除\/移除\/去掉\/清除」/u
    );
  } finally {
    await service.shutdown();
  }
});

test('AI Bridge native export writes Visual Studio project files', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  const result = await service.nativeExport({
    approved: true,
    project: {
      id: 'vs-export-demo',
      name: 'VS 导出演示',
      windows: [
        {
          id: 'main-window',
          fileName: 'MainWindow.xml',
          className: 'MainWindow',
          title: '主窗口',
          width: 640,
          height: 480,
          background: '#202020',
          description: '主窗口',
          controls: []
        }
      ]
    },
    activeWindowId: 'main-window',
    lingCppSourceCode: '类 MainWindow\n结束类\n',
    lingCppSourceFilePath: 'src/MainWindow.lcpp'
  });

  assert.equal(result.ok, true);
  assert.ok(result.visualStudioProject.solutionPath.endsWith('vs-export-demo.sln'));
  assert.ok(await exists(result.visualStudioProject.solutionPath));
  assert.ok(await exists(result.visualStudioProject.projectPath));
  assert.ok(await exists(result.visualStudioProject.filtersPath));
});

test('AI Bridge stopRuns and shutdown stop every managed run', async () => {
  const workspaceRoot = await createTempWorkspace();
  let stopCalls = 0;
  const processManager: AiBridgeProcessManager = {
    async start() {
      throw new Error('本测试不应启动进程。');
    },
    async stop(projectId) {
      return { projectId, found: false, stopped: false, forced: false, message: '没有受控运行进程。' };
    },
    async stopAll() {
      stopCalls += 1;
      return {
        total: 1,
        stopped: 1,
        forced: 0,
        results: [],
        message: '已停止 1/1 个受控运行进程。'
      };
    }
  };
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'), {
    managedProcessService: processManager
  });

  const stopped = await service.stopRuns();
  assert.equal(stopped.stopped, 1);
  const shutdown = await service.shutdown();
  assert.equal(shutdown.message, '已停止 1/1 个受控运行进程。');
  assert.equal(stopCalls, 2);
});

test('embedded AI Bridge can share the renderer build coordinator and rejects cross-entry races', async () => {
  const workspaceRoot = await createTempWorkspace();
  const sharedCoordinator = createProjectBuildCoordinator();
  const rendererLease = sharedCoordinator.begin('shared-project');
  let stopCalls = 0;
  const processManager: AiBridgeProcessManager = {
    async start() {
      throw new Error('跨入口互斥时不应启动进程。');
    },
    async stop(projectId) {
      stopCalls += 1;
      return { projectId, found: false, stopped: false, forced: false, message: '没有受控运行进程。' };
    },
    async stopAll() {
      return { total: 0, stopped: 0, forced: 0, results: [], message: '没有受控运行进程。' };
    }
  };
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'), {
    managedProcessService: processManager,
    projectBuildCoordinator: sharedCoordinator
  });

  try {
    const result = await service.buildRun({
      approved: true,
      project: {
        id: 'shared-project',
        name: '跨入口互斥测试',
        windows: [{
          id: 'main-window',
          fileName: 'MainWindow.xml',
          className: 'MainWindow',
          title: '主窗口',
          width: 640,
          height: 480,
          background: '#202020',
          description: '主窗口',
          controls: []
        }]
      },
      run: true
    });
    assert.equal(result.ok, false);
    assert.equal(result.stage, 'busy');
    assert.equal(stopCalls, 0, '未取得共享租约时不能停止或覆盖另一入口的运行状态');
  } finally {
    rendererLease.finish();
  }

  const collisionLease = sharedCoordinator.begin('collision_project');
  try {
    const collisionResult = await service.buildRun({
      approved: true,
      project: {
        id: 'collision:project',
        name: '规范化 ID 互斥测试',
        windows: [{
          id: 'main-window',
          fileName: 'MainWindow.xml',
          className: 'MainWindow',
          title: '主窗口',
          width: 640,
          height: 480,
          background: '#202020',
          description: '主窗口',
          controls: []
        }]
      },
      run: true
    });
    assert.equal(collisionResult.stage, 'busy');
  } finally {
    collisionLease.finish();
  }

  const pendingBuild = service.buildRun({
    approved: true,
    project: {
      id: 'pending-shared-project',
      name: '跨入口停止代次测试',
      windows: [{
        id: 'main-window',
        fileName: 'MainWindow.xml',
        className: 'MainWindow',
        title: '主窗口',
        width: 640,
        height: 480,
        background: '#202020',
        description: '主窗口',
        controls: []
      }]
    },
    run: true
  });
  sharedCoordinator.cancelAll('user');
  const cancelledPendingBuild = await pendingBuild;
  assert.equal(cancelledPendingBuild.stage, 'cancelled');
  assert.equal(stopCalls, 0, '停止代次应在项目查找/权限等待后建租约前拒绝迟到任务');
});

test('AI Bridge build.run reports managed process start failure instead of false success', async () => {
  const workspaceRoot = await createTempWorkspace();
  const lifecycleEvents: string[] = [];
  const startCalls: Array<{
    projectId: string;
    command: string;
    detached: boolean | undefined;
    logFilePath: string | undefined;
  }> = [];
  const processManager: AiBridgeProcessManager = {
    async start(projectId, command, options) {
      lifecycleEvents.push('start');
      startCalls.push({
        projectId,
        command,
        detached: options.detached,
        logFilePath: options.logFilePath
      });
      throw new Error('模拟运行窗口启动失败');
    },
    async stop(projectId) {
      lifecycleEvents.push('stop-before-build');
      return { projectId, found: false, stopped: false, forced: false, message: '没有受控运行进程。' };
    },
    async stopAll() {
      return {
        total: 0,
        stopped: 0,
        forced: 0,
        results: [],
        message: '当前没有需要停止的受控运行进程。'
      };
    }
  };
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'), {
    managedProcessService: processManager,
    detectCompiler: async () => ({ kind: 'msvc', command: 'fake-cl' }),
    compileWin32Preview: async () => {
      lifecycleEvents.push('compile');
      return { ok: true, logs: ['模拟编译成功。'] };
    }
  });

  const result = await service.buildRun({
    approved: true,
    project: {
      id: 'managed-run-failure',
      name: '受控运行失败测试',
      windows: [{
        id: 'main-window',
        fileName: 'MainWindow.xml',
        className: 'MainWindow',
        title: '主窗口',
        width: 640,
        height: 480,
        background: '#202020',
        description: '主窗口',
        controls: []
      }]
    },
    activeWindowId: 'main-window',
    lingCppSourceCode: '类 MainWindow\n结束类\n',
    run: true
  });

  assert.equal(result.ok, false);
  assert.equal(result.stage, 'run-start');
  assert.match(result.logs.join('\n'), /模拟运行窗口启动失败/u);
  assert.equal(startCalls.length, 1);
  assert.equal(startCalls[0]?.projectId, 'managed-run-failure');
  assert.equal(startCalls[0]?.detached, false);
  assert.ok(startCalls[0]?.command.endsWith('LingBuilderPreview.exe'));
  assert.ok(startCalls[0]?.logFilePath?.endsWith('run.log'));
  assert.deepEqual(lifecycleEvents, ['stop-before-build', 'compile', 'start']);

  const auditLog = await fs.readFile(path.join(workspaceRoot, '.lingbuilder', 'ai-bridge-log.jsonl'), 'utf8');
  assert.match(auditLog, /"action":"build.run"/u);
  assert.match(auditLog, /"ok":false/u);
  assert.match(auditLog, /run-start/u);
});

test('AI Bridge shutdown waits for an in-flight compile and prevents a late process start', async () => {
  const workspaceRoot = await createTempWorkspace();
  const compileStarted = createDeferred<void>();
  const releaseCompile = createDeferred<void>();
  const lifecycleEvents: string[] = [];
  let stopAllCalls = 0;
  const processManager: AiBridgeProcessManager = {
    async start() {
      lifecycleEvents.push('unexpected-start');
      throw new Error('取消后的任务不应启动进程。');
    },
    async stop(projectId) {
      lifecycleEvents.push('stop-before-build');
      return { projectId, found: false, stopped: false, forced: false, message: '没有受控运行进程。' };
    },
    async stopAll() {
      lifecycleEvents.push('stop-all');
      stopAllCalls += 1;
      return {
        total: 0,
        stopped: 0,
        forced: 0,
        results: [],
        message: '当前没有需要停止的受控运行进程。'
      };
    }
  };
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'), {
    managedProcessService: processManager,
    detectCompiler: async () => ({ kind: 'msvc', command: 'fake-cl' }),
    compileWin32Preview: async () => {
      lifecycleEvents.push('compile-start');
      compileStarted.resolve();
      await releaseCompile.promise;
      lifecycleEvents.push('compile-finish');
      return { ok: true, logs: ['模拟编译成功。'] };
    }
  });

  const buildPromise = service.buildRun({
    approved: true,
    project: {
      id: 'shutdown-during-build',
      name: '关服竞态测试',
      windows: [{
        id: 'main-window',
        fileName: 'MainWindow.xml',
        className: 'MainWindow',
        title: '主窗口',
        width: 640,
        height: 480,
        background: '#202020',
        description: '主窗口',
        controls: []
      }]
    },
    activeWindowId: 'main-window',
    lingCppSourceCode: '类 MainWindow\n结束类\n',
    run: true
  });
  await compileStarted.promise;
  const shutdownPromise = service.shutdown();
  await Promise.resolve();
  assert.equal(stopAllCalls, 0, '在途编译未退出前不应提前完成最终进程快照');

  releaseCompile.resolve();
  const [buildResult, shutdownResult] = await Promise.all([buildPromise, shutdownPromise]);
  assert.equal(buildResult.ok, false);
  assert.equal(buildResult.stage, 'cancelled');
  assert.equal(shutdownResult.stopped, 0);
  assert.equal(stopAllCalls, 1);
  assert.deepEqual(lifecycleEvents, [
    'stop-before-build',
    'compile-start',
    'compile-finish',
    'stop-all'
  ]);

  const rejectedAfterShutdown = await service.buildRun({
    approved: true,
    project: {
      id: 'after-shutdown',
      name: '关闭后拒绝测试',
      windows: [{
        id: 'main-window',
        fileName: 'MainWindow.xml',
        className: 'MainWindow',
        title: '主窗口',
        width: 640,
        height: 480,
        background: '#202020',
        description: '主窗口',
        controls: []
      }]
    },
    run: true
  });
  assert.equal(rejectedAfterShutdown.stage, 'cancelled');
});

test('AI Bridge CLI handles SIGTERM by shutting down managed runs', { timeout: 15_000 }, async () => {
  const workspaceRoot = await createTempWorkspace();
  const signalPreload = `data:text/javascript,${encodeURIComponent([
    'const timer = setInterval(() => {',
    "  if (process.listenerCount('SIGTERM') > 0) {",
    '    clearInterval(timer);',
    "    process.emit('SIGTERM', 'SIGTERM');",
    '  }',
    '}, 10);'
  ].join('\n'))}`;
  const child = spawn(
    process.execPath,
    [
      '--import',
      signalPreload,
      '--import',
      'tsx',
      path.resolve(process.cwd(), 'src/cli.ts'),
      'ai-server',
      '--workspace',
      workspaceRoot,
      '--port',
      '0',
      '--token',
      'cli-shutdown-test'
    ],
    {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  let output = '';
  child.stdout?.on('data', chunk => { output += String(chunk); });
  child.stderr?.on('data', chunk => { output += String(chunk); });

  try {
    const exitPromise = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
      child.once('exit', (code, signal) => resolve({ code, signal }));
    });
    await waitForChildOutput(child, () => output, /LingBuilder AI Bridge listening/u);
    const exit = await exitPromise;
    assert.equal(exit.code, 143, `CLI 退出异常：${output}`);
    assert.equal(exit.signal, null);
    assert.match(output, /正在停止 AI Bridge 及其受控运行进程/u);
    assert.match(output, /当前没有需要停止的受控运行进程/u);
  } finally {
    await stopChild(child);
  }
});

async function createTempWorkspace(): Promise<string> {
  return await fs.mkdtemp(path.join(os.tmpdir(), 'lingbuilder-ai-bridge-'));
}

/** 在测试工作区 solution.json 中注册项目：设计器模型与 .lingbuilder/projects/<id>/ 写入只允许已注册项目。 */
async function registerSolutionProject(
  workspaceRoot: string,
  project: { id: string; name?: string; sourceRoot?: string; type?: string; designerPath?: string; buildProperties?: Record<string, unknown> }
): Promise<void> {
  const solutionPath = path.join(workspaceRoot, '.lingbuilder', 'solution.json');
  let solution: Record<string, unknown> = {
    schemaVersion: 2,
    id: 'ai-bridge-test-solution',
    name: 'AI Bridge 测试解决方案',
    startupProjectId: project.id,
    projects: [] as unknown[]
  };
  try {
    solution = JSON.parse(await fs.readFile(solutionPath, 'utf8')) as Record<string, unknown>;
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error;
  }
  const projects = Array.isArray(solution.projects) ? [...solution.projects as Record<string, unknown>[]] : [];
  const sourceRoot = project.sourceRoot ?? `src/${project.id}`;
  projects.push({
    id: project.id,
    name: project.name ?? project.id,
    type: project.type ?? 'visual-cpp',
    sourceRoot,
    configRoot: `config/${project.id}`,
    designerPath: `.lingbuilder/projects/${project.id}/window-designer.json`,
    ...(project.buildProperties ? { buildProperties: project.buildProperties } : {})
  });
  solution.projects = projects;
  if (!solution.startupProjectId) solution.startupProjectId = project.id;
  await fs.mkdir(path.dirname(solutionPath), { recursive: true });
  await fs.writeFile(solutionPath, `${JSON.stringify(solution, null, 2)}\n`, 'utf8');
}

async function installTestModule(
  workspaceRoot: string,
  manifest: Record<string, unknown>,
  documentationPath?: string
): Promise<void> {
  const moduleRoot = path.join(workspaceRoot, '.lingbuilder', 'modules', String(manifest.id));
  await fs.mkdir(moduleRoot, { recursive: true });
  await fs.writeFile(path.join(moduleRoot, 'lingbuilder.module.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  if (documentationPath) {
    const target = path.join(moduleRoot, ...documentationPath.split('/'));
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, '# 测试模块文档\n', 'utf8');
  }
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function waitForChildOutput(
  child: ReturnType<typeof spawn>,
  getOutput: () => string,
  pattern: RegExp
): Promise<void> {
  if (pattern.test(getOutput())) return;
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error(`等待 CLI 输出超时：\n${getOutput()}`)), 10_000);
    const onData = () => {
      if (pattern.test(getOutput())) finish();
    };
    const onExit = (code: number | null) => finish(new Error(`CLI 在就绪前退出（${code}）：\n${getOutput()}`));
    const finish = (error?: Error) => {
      clearTimeout(timeout);
      child.stdout?.off('data', onData);
      child.stderr?.off('data', onData);
      child.off('exit', onExit);
      if (error) reject(error);
      else resolve();
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.once('exit', onExit);
  });
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.stat(filePath);
    return true;
  } catch {
    return false;
  }
}

function createOptions(
  workspaceRoot: string,
  permission: AiBridgeServerOptions['permission'],
  token = 'test-token'
): AiBridgeServerOptions {
  return {
    workspaceRoot,
    host: '127.0.0.1',
    port: 0,
    token,
    permission,
    allowRemote: false,
    enableMcp: false
  };
}

test('构建前保存把 designPath 同时放进 files[] 与 project 字段时设计器模型获胜且不报同目标双写', async () => {
  const workspaceRoot = await createTempWorkspace();
  const staticRoot = path.join(workspaceRoot, 'static');
  const rulebookPath = path.join(workspaceRoot, 'rulebook.md');
  const userSettingsPath = path.join(workspaceRoot, 'profile', 'settings.json');
  await fs.mkdir(staticRoot, { recursive: true });
  await fs.mkdir(path.dirname(userSettingsPath), { recursive: true });
  await fs.writeFile(path.join(staticRoot, 'index.html'), '<!doctype html><title>LingBuilder Test</title>', 'utf8');
  await fs.writeFile(rulebookPath, '# test rulebook', 'utf8');
  // 独立解决方案形态：sourceRoot=src、configRoot=.（项目根）、设计器模型在工作区根。
  await registerSolutionProject(workspaceRoot, {
    id: 'standalone-demo',
    name: '独立解决方案演示',
    sourceRoot: 'src',
    designerPath: '.lingbuilder/window-designer.json'
  });
  // registerSolutionProject 的 configRoot/designerPath 有硬编码缺省值，这里改写为
  // 独立解决方案形态：configRoot=.（项目根）、设计器模型在工作区根（用户 0.8.10 实测形态）。
  const solutionPath = path.join(workspaceRoot, '.lingbuilder', 'solution.json');
  const solution = JSON.parse(await fs.readFile(solutionPath, 'utf8')) as Record<string, any>;
  solution.projects[0].configRoot = '.';
  solution.projects[0].designerPath = '.lingbuilder/window-designer.json';
  await fs.writeFile(solutionPath, JSON.stringify(solution, null, 2), 'utf8');
  await fs.mkdir(path.join(workspaceRoot, 'src'), { recursive: true });
  await fs.writeFile(path.join(workspaceRoot, 'src', 'MainWindow.lcpp'), '类 旧内容\n结束类\n', 'utf8');

  const child = spawn(process.execPath, ['--import', 'tsx', path.resolve(process.cwd(), 'server.ts')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: '0',
      LINGBUILDER_WORKSPACE_ROOT: workspaceRoot,
      STATIC_ROOT: staticRoot,
      RULEBOOK_PATH: rulebookPath,
      LINGBUILDER_USER_SETTINGS_PATH: userSettingsPath,
      SESSION_TOKEN: 'renderer-session-test',
      LINGBUILDER_AI_BRIDGE_ENABLED: 'false'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stderr = '';
  child.stderr?.on('data', chunk => { stderr += String(chunk); });
  try {
    const ready = await waitForRendererReady(child, () => stderr);
    const headers = {
      'content-type': 'application/json',
      'x-lingbuilder-session': 'renderer-session-test'
    };
    const response = await fetch(`${ready.origin}/api/window-designer/files`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        projectId: 'standalone-demo',
        files: {
          'src/MainWindow.lcpp': '类 新内容\n结束类\n',
          '.lingbuilder/window-designer.json': '{"stale":true}'
        },
        project: {
          schemaVersion: 2,
          id: 'standalone-demo',
          name: '独立解决方案演示',
          windows: [{
            id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow',
            title: '权威模型', width: 640, height: 480, background: '#111827',
            description: '', designerBackend: 'win32', controls: []
          }]
        }
      })
    });
    assert.equal(response.status, 200, await response.clone().text());
    const designerOnDisk = await fs.readFile(path.join(workspaceRoot, '.lingbuilder', 'window-designer.json'), 'utf8');
    assert.match(designerOnDisk, /权威模型/u);
    assert.doesNotMatch(designerOnDisk, /"stale"/u);
    assert.equal(await fs.readFile(path.join(workspaceRoot, 'src', 'MainWindow.lcpp'), 'utf8'), '类 新内容\n结束类\n');
  } finally {
    await stopChild(child);
  }
});

async function waitForRendererReady(
  child: ReturnType<typeof spawn>,
  getStderr: () => string
): Promise<{ origin: string; host: string; port: number }> {
  return await new Promise((resolve, reject) => {
    const stdout = child.stdout;
    if (!stdout) {
      reject(new Error('renderer server stdout is unavailable'));
      return;
    }
    let buffer = '';
    const timeout = setTimeout(() => finish(new Error(`renderer server ready timeout\n${getStderr()}`)), 15_000);
    const onData = (chunk: Buffer | string) => {
      buffer += String(chunk);
      const line = buffer.split(/\r?\n/u).find(value => value.startsWith('LINGBUILDER_SERVER_READY '));
      if (!line) return;
      try {
        const info = JSON.parse(line.slice('LINGBUILDER_SERVER_READY '.length)) as { origin: string; host: string; port: number };
        finish(undefined, info);
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)));
      }
    };
    const onExit = (code: number | null) => finish(new Error(`renderer server exited with ${code}\n${getStderr()}`));
    const finish = (error?: Error, info?: { origin: string; host: string; port: number }) => {
      clearTimeout(timeout);
      stdout.off('data', onData);
      child.off('exit', onExit);
      if (error) reject(error);
      else resolve(info as { origin: string; host: string; port: number });
    };
    stdout.on('data', onData);
    child.once('exit', onExit);
  });
}

async function stopChild(child: ReturnType<typeof spawn>): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>(resolve => {
    const timeout = setTimeout(resolve, 5_000);
    child.once('exit', () => {
      clearTimeout(timeout);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

async function listen(app: express.Express): Promise<{ port: number; close: () => Promise<void> }> {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Failed to listen');
  return {
    port: address.port,
    close: () => new Promise(resolve => server.close(() => resolve()))
  };
}

/**
 * 收费模块授权缺失时的工具行为夹具（2026-11-25）：项目 paid-demo 启用了收费模块 lingbuilder.new_emoji.ui，
 * 桥进程没有任何 Permit。只读与提案工具放行并带 moduleAuthorization，硬拦只留在 edit.apply 与构建。
 */
async function createPaidModuleWorkspace(): Promise<{ workspaceRoot: string; filePath: string; source: string }> {
  const workspaceRoot = await createTempWorkspace();
  await registerSolutionProject(workspaceRoot, { id: 'paid-demo', name: '收费模块演示' });
  await installTestModule(workspaceRoot, createModuleToolManifest('lingbuilder.new_emoji.ui'));
  await fs.mkdir(path.join(workspaceRoot, '.lingbuilder', 'projects', 'paid-demo'), { recursive: true });
  await fs.writeFile(
    path.join(workspaceRoot, '.lingbuilder', 'projects', 'paid-demo', 'project-modules.json'),
    JSON.stringify({ schemaVersion: 1, enabledModuleIds: ['lingbuilder.win32.basic', 'lingbuilder.new_emoji.ui'], pinnedVersions: {} }),
    'utf8'
  );
  const filePath = 'src/paid-demo/MainWindow.lcpp';
  await fs.mkdir(path.dirname(path.join(workspaceRoot, filePath)), { recursive: true });
  const source = '.版本 2\n.程序集 窗口程序集_启动窗口\n\n.子程序 _窗口_创建完毕\n    调试输出("启动")\n';
  await fs.writeFile(path.join(workspaceRoot, filePath), source, 'utf8');
  return { workspaceRoot, filePath, source };
}

/** IDE 在运行、账号未登录：状态换取成功但为空，按需换发被 IDE 以「未登录」权威拒绝。 */
function createNotLoggedInGate() {
  return createModuleAccessGate({
    authorizer: new ModuleAccessService(),
    bootstrap: 'env',
    requestExchange: async () => ({ ok: true, value: Buffer.from('[]', 'utf8').toString('base64url'), message: '' }),
    requestAuthorize: async () => ({ ok: false, value: '', message: '请先注册并登录 LingBuilder 账号，再启用收费模块。', reachable: true }),
    retryCooldownMs: 0
  });
}

async function readAuditLog(workspaceRoot: string): Promise<Array<Record<string, any>>> {
  const raw = await fs.readFile(path.join(workspaceRoot, '.lingbuilder', 'ai-bridge-log.jsonl'), 'utf8');
  return raw.trim().split('\n').map(line => JSON.parse(line) as Record<string, any>);
}

test('收费模块授权缺失：diagnostics / edit.propose / modules.list 放行并带 moduleAuthorization（2026-11-25）', async () => {
  const { workspaceRoot, filePath, source } = await createPaidModuleWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'), {
    assertModuleAccess: adaptModuleAccessGateForBridge(createNotLoggedInGate())
  });
  try {
    const diagnostics = await service.getLingCppDiagnostics({ filePath, projectId: 'paid-demo' });
    assert.equal(diagnostics.ok, true);
    assert.equal(diagnostics.moduleAuthorization?.blocked, true);
    assert.match(diagnostics.moduleAuthorization?.message ?? '', /收费模块授权未通过（只读放行）：lingbuilder\.lingcpp\.diagnostics 已正常完成/u);

    const modules = await service.listModules('paid-demo');
    assert.equal(modules.ok, true);
    assert.equal(modules.moduleAuthorization?.modules[0].moduleId, 'lingbuilder.new_emoji.ui');
    assert.equal(modules.moduleAuthorization?.modules[0].category, 'not-logged-in');
    assert.match(modules.moduleAuthorization?.modules[0].reason ?? '', /请先注册并登录/u);

    const proposal = await service.proposeEdit({
      filePath, projectId: 'paid-demo', instruction: '追加一行',
      files: [{ filePath, updatedSource: `${source}    调试输出("改")\n` }]
    });
    assert.equal(proposal.ok, true);
    assert.match(proposal.moduleAuthorization?.message ?? '', /lingbuilder\.edit\.apply 与构建类工具会被拒绝/u);

    const audit = await readAuditLog(workspaceRoot).catch(() => []);
    assert.equal(audit.some(entry => entry.ok === false), false, '只读放行不是拒绝，不写拒绝审计');
  } finally {
    await service.shutdown().catch(() => undefined);
  }
});

test('收费模块授权缺失：edit.apply 与 build.run 硬拦，报错点名工具与模块并入审计（2026-11-25）', async () => {
  const { workspaceRoot, filePath, source } = await createPaidModuleWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'), {
    assertModuleAccess: adaptModuleAccessGateForBridge(createNotLoggedInGate())
  });
  try {
    const proposal = await service.proposeEdit({
      filePath, projectId: 'paid-demo', instruction: '追加一行',
      files: [{ filePath, updatedSource: `${source}    调试输出("改")\n` }]
    });
    await assert.rejects(
      () => service.applyEdit({ proposalId: proposal.proposal.id, approved: true }),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.match(message, /^收费模块授权未通过：lingbuilder\.edit\.apply 被拒绝——项目启用了收费模块「lingbuilder\.new_emoji\.ui」/u);
        assert.match(message, /原因：自动授权未成功：请先注册并登录/u);
        assert.match(message, /不要绕过/u);
        assert.equal((error as { code?: string }).code, 'MODULE_PAYMENT_REQUIRED');
        return true;
      }
    );
    assert.equal(await fs.readFile(path.join(workspaceRoot, filePath), 'utf8'), source, '被拒的提案不得落盘');

    await assert.rejects(
      () => service.buildRun({ project: createDesignerFallbackProject('paid-demo', '收费模块演示'), run: false, approved: true }),
      (error: unknown) => {
        assert.match(error instanceof Error ? error.message : String(error), /^收费模块授权未通过：lingbuilder\.build\.run 被拒绝/u);
        return true;
      }
    );

    const audit = await readAuditLog(workspaceRoot);
    const applyDenial = audit.find(entry => entry.action === 'lingbuilder.edit.apply' && entry.ok === false);
    assert.equal(applyDenial?.operation, 'write');
    assert.equal(applyDenial?.details?.kind, 'module-access');
    assert.equal(applyDenial?.details?.category, 'not-logged-in');
    assert.equal(applyDenial?.target, 'lingbuilder.new_emoji.ui');
    const buildDenial = audit.find(entry => entry.action === 'lingbuilder.build.run' && entry.ok === false && entry.details?.kind === 'module-access');
    assert.equal(buildDenial?.operation, 'execute');
  } finally {
    await service.shutdown().catch(() => undefined);
  }
});

test('收费模块门禁的旧式注入（恒抛出）在只读工具下整理成提示不外抛；授权齐全时响应不带提示（2026-11-25）', async () => {
  const { workspaceRoot } = await createPaidModuleWorkspace();
  const legacyService = new AiBridgeService(createOptions(workspaceRoot, 'preview'), {
    assertModuleAccess: async () => { throw Object.assign(new Error('旧式门禁拒绝'), { status: 402, code: 'MODULE_PAYMENT_REQUIRED' }); }
  });
  try {
    const modules = await legacyService.listModules('paid-demo');
    assert.equal(modules.ok, true);
    assert.equal(modules.moduleAuthorization?.blocked, true);
    assert.match(modules.moduleAuthorization?.modules[0].reason ?? '', /旧式门禁拒绝/u);
  } finally {
    await legacyService.shutdown().catch(() => undefined);
  }

  const grantedService = new AiBridgeService(createOptions(workspaceRoot, 'preview'), { assertModuleAccess: async () => undefined });
  try {
    const modules = await grantedService.listModules('paid-demo');
    assert.equal('moduleAuthorization' in modules, false);
  } finally {
    await grantedService.shutdown().catch(() => undefined);
  }
});

test('AI Bridge module.info 联想词搜索支持键盘/鼠标命中 FBro 键鼠命令，且 VIP 键鼠命令默认可见（2026-12-11）', async () => {
  const workspaceRoot = await createTempWorkspace();
  const service = new AiBridgeService(createOptions(workspaceRoot, 'preview'));
  try {
    const browserKey = await service.getModuleInfo({ moduleId: 'lingbuilder.fbro.browser', query: '键盘' });
    const browserKeyNames = browserKey.commands.map(command => command.name);
    assert.ok(browserKeyNames.includes('FBro_发送按键事件'), '按「键盘」必须联想到 FBro_发送按键事件');
    assert.ok(browserKeyNames.includes('FBro_实例发送按键事件'), '按「键盘」必须命中 FBro_实例发送按键事件');

    const browserMouse = await service.getModuleInfo({ moduleId: 'lingbuilder.fbro.browser', query: '鼠标' });
    const browserMouseNames = browserMouse.commands.map(command => command.name);
    for (const expected of [
      'FBro_发送鼠标单击事件', 'FBro_发送鼠标移动事件', 'FBro_发送鼠标滚轮事件',
      'FBro_实例发送鼠标单击事件', 'FBro_实例发送鼠标移动事件', 'FBro_实例发送鼠标滚轮事件'
    ]) {
      assert.ok(browserMouseNames.includes(expected), `按「鼠标」必须命中 ${expected}`);
    }

    const browserInstance = await service.getModuleInfo({ moduleId: 'lingbuilder.fbro.browser', query: '实例' });
    const browserInstanceNames = browserInstance.commands.map(command => command.name);
    for (const expected of [
      'FBro_实例发送鼠标单击事件', 'FBro_实例发送鼠标移动事件', 'FBro_实例发送鼠标滚轮事件',
      'FBro_实例发送按键事件', 'FBro_实例发送触摸事件'
    ]) {
      assert.ok(browserInstanceNames.includes(expected), `按「实例」必须命中 ${expected}`);
    }

    const browserInstanceKey = await service.getModuleInfo({ moduleId: 'lingbuilder.fbro.browser', query: '实例 键盘' });
    assert.deepEqual(browserInstanceKey.commands.map(command => command.name), ['FBro_实例发送按键事件']);

    // VIP 键鼠/触摸命令不传 includeAdvanced 也必须默认暴露，且按 键盘/鼠标/按键/键鼠 均可搜到
    const vipDefault = await service.getModuleInfo({ moduleId: 'lingbuilder.fbro.vip' });
    const vipDefaultNames = vipDefault.commands.map(command => command.name);
    for (const expected of [
      'FBroVIP_DevTools输入_发送键盘事件',
      'FBroVIP_DevTools输入_发送鼠标事件',
      'FBroVIP_DevTools输入_发送触摸事件',
      'FBroVIP_实例发送键盘事件',
      'FBroVIP_实例发送鼠标事件',
      'FBroVIP_实例发送触摸事件'
    ]) {
      assert.ok(vipDefaultNames.includes(expected), `VIP 默认列表必须包含 ${expected}`);
    }

    const vipKey = await service.getModuleInfo({ moduleId: 'lingbuilder.fbro.vip', query: '键盘' });
    assert.deepEqual(
      vipKey.commands.map(command => command.name).sort(),
      ['FBroVIP_DevTools输入_发送键盘事件', 'FBroVIP_实例发送键盘事件'].sort()
    );

    const vipKeyByAliasWord = await service.getModuleInfo({ moduleId: 'lingbuilder.fbro.vip', query: '按键' });
    assert.deepEqual(
      vipKeyByAliasWord.commands.map(command => command.name).sort(),
      ['FBroVIP_DevTools输入_发送键盘事件', 'FBroVIP_实例发送键盘事件'].sort()
    );

    const vipMouse = await service.getModuleInfo({ moduleId: 'lingbuilder.fbro.vip', query: '鼠标' });
    assert.deepEqual(
      vipMouse.commands.map(command => command.name).sort(),
      ['FBroVIP_DevTools输入_发送鼠标事件', 'FBroVIP_实例发送鼠标事件'].sort()
    );

    const vipKeyMouse = await service.getModuleInfo({ moduleId: 'lingbuilder.fbro.vip', query: '键鼠' });
    assert.deepEqual(
      vipKeyMouse.commands.map(command => command.name).sort(),
      [
        'FBroVIP_DevTools输入_发送键盘事件',
        'FBroVIP_DevTools输入_发送鼠标事件',
        'FBroVIP_实例发送键盘事件',
        'FBroVIP_实例发送鼠标事件'
      ].sort()
    );
  } finally {
    await service.shutdown().catch(() => undefined);
  }
});
