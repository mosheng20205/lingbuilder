/**
 * CEF3 认证中继（带账号密码代理）真机端到端冒烟（2026-11-19）。
 *
 * 链路：CEF3 无头实例 → 桥内置 127.0.0.1 认证中继 → 本脚本拉起的带认证上游桩
 * （SOCKS5 RFC1929 / HTTP Basic）→ Host 门禁源站。目标域名 lb-target.test /
 * lb-target2.test 不在本机 DNS 与 hosts 里，页面能加载只能说明整条中继链真实走通
 * （fixed_servers 代理下 Chromium 不会回落直连，源站还按 Host 拒绝非预期请求）。
 *
 * 用例（断言全部编进 .lcpp，失败非 0 退出码；脚本侧只断言退出码与标记）：
 *  A. socks5:// 上游 + 账号密码 → 标题 LBRELAY-SOCKS5-OK（正向）。
 *  B. socks5:// 上游 + 错密码 → 页面不得出现标记（断链生效）。
 *  C. http:// 上游 + 账号密码 → 标题 LBRELAY-HTTP-AUTH-OK（Basic 逐请求注入路径）。
 *  D. 凭据拼进代理地址（socks5://user:pass@host）→ 创建直接失败（口径红线）。
 * 桩侧日志必须出现：AUTH_OK socks5 / CONNECT socks5 lb-target.test / AUTH_FAIL socks5 /
 * AUTH_OK http / HIT 两个源站。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { AiBridgeService } from '../src/services/aiBridge/aiBridgeService';
import { SolutionService } from '../src/services/solution/solutionService';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import type { InstalledModule } from '../src/services/modules/types';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const stubScript = path.join(repoRoot, '.tmp-cef3-relay-verify', 'proxy-stub-auth.cjs');
const projectId = 'cef3-auth-relay-smoke';
const buildRoot = path.join(repoRoot, '.lingbuilder-build', projectId);

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

/** 选一个本机局域网 IPv4（过滤回环/内部/链路本地）；桩必须监听局域网 IP 才能避开 Chromium 对 127.0.0.1 的代理绕过。 */
function pickLanIpv4(): string {
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue;
      return entry.address;
    }
  }
  throw new Error('未找到可用的局域网 IPv4 地址（桩不能用 127.0.0.1：Chromium 默认绕过回环代理）。');
}

function cef3ModuleIds(): string[] {
  // 弹窗用例要用 文本_寻找 断言枚举 JSON 里的弹窗标题，std.text 一并启用。
  return BUILTIN_MODULES
    .filter(manifest => manifest.id.startsWith('lingbuilder.cef3') || manifest.id === 'lingbuilder.std.text')
    .map(manifest => manifest.id);
}

function relaySource(lanIp: string, socksPort: number, httpProxyPort: number, originA: number, originB: number): string {
  return [
    '包 中继冒烟',
    '',
    '类 程序',
    '公开',
    '  整数型 启动()',
    '    局部 文本型 标题A',
    '    局部 文本型 标题B',
    '    局部 文本型 标题C',
    `    如果真 (CEF3_创建无头浏览器(1, "http://lb-target.test:${originA}/", ".cef3/relay-ok", "socks5://${lanIp}:${socksPort}", 1024, 640, "lbuser", "lbpass") == 0)`,
    '      调试输出("用例A创建失败：带认证SOCKS5代理的实例未能创建")',
    '      返回 (11)',
    '    如果真结束',
    '    如果真 (CEF3无头_等待加载完成(1, 30000) == 0)',
    '      调试输出("用例A等待加载超时")',
    '      调试输出("事件=" + CEF3无头_取事件JSON(1))',
    '      返回 (12)',
    '    如果真结束',
    '    标题A = CEF3无头_取标题(1)',
    '    调试输出("标题A=" + 标题A)',
    '    如果真 (标题A != "LBRELAY-SOCKS5-OK")',
    '      调试输出("用例A标题不匹配：SOCKS5认证中继链路未通")',
    '      返回 (13)',
    '    如果真结束',
    '    调试输出("中继正向通过")',
    '    如果真 (CEF3无头_关闭(1) == 0)',
    '      调试输出("用例A关闭失败")',
    '      返回 (14)',
    '    如果真结束',
    `    如果真 (CEF3_创建无头浏览器(2, "http://lb-target.test:${originA}/", ".cef3/relay-bad", "socks5://${lanIp}:${socksPort}", 1024, 640, "lbuser", "wrongpass") == 0)`,
    '      调试输出("用例B创建失败")',
    '      返回 (21)',
    '    如果真结束',
    '    局部 整数型 加载B',
    '    加载B = CEF3无头_等待加载完成(2, 12000)',
    '    标题B = CEF3无头_取标题(2)',
    '    调试输出("加载B=" + 到文本(加载B) + " 标题B=" + 标题B)',
    '    如果真 (标题B == "LBRELAY-SOCKS5-OK")',
    '      调试输出("用例B意外加载成功：错密码必须断链")',
    '      返回 (22)',
    '    如果真结束',
    '    调试输出("断链诊断通过")',
    '    如果真 (CEF3无头_关闭(2) == 0)',
    '      调试输出("用例B关闭失败")',
    '      返回 (23)',
    '    如果真结束',
    `    如果真 (CEF3_创建无头浏览器(3, "http://lb-target2.test:${originB}/", ".cef3/relay-http", "http://${lanIp}:${httpProxyPort}", 1024, 640, "lbuser", "lbpass") == 0)`,
    '      调试输出("用例C创建失败：带认证HTTP代理的实例未能创建")',
    '      返回 (31)',
    '    如果真结束',
    '    如果真 (CEF3无头_等待加载完成(3, 30000) == 0)',
    '      调试输出("用例C等待加载超时")',
    '      调试输出("事件=" + CEF3无头_取事件JSON(3))',
    '      返回 (32)',
    '    如果真结束',
    '    标题C = CEF3无头_取标题(3)',
    '    调试输出("标题C=" + 标题C)',
    '    如果真 (标题C != "LBRELAY-HTTP-AUTH-OK")',
    '      调试输出("用例C标题不匹配：HTTP认证中继链路未通")',
    '      返回 (33)',
    '    如果真结束',
    '    调试输出("HTTP认证中继通过")',
    '    如果真 (CEF3无头_关闭(3) == 0)',
    '      调试输出("用例C关闭失败")',
    '      返回 (34)',
    '    如果真结束',
    `    如果真 (CEF3_创建无头浏览器(4, "http://lb-target.test:${originA}/", ".cef3/relay-inline", "socks5://lbuser:lbpass@${lanIp}:${socksPort}", 1024, 640, "lbuser", "lbpass") != 0)`,
    '      调试输出("用例D意外创建成功：凭据拼进代理地址必须被拒绝")',
    '      返回 (41)',
    '    如果真结束',
    '    调试输出("非法代理地址被拒绝")',
    '    调试输出("中继冒烟全部通过")',
    '    返回 (0)',
    '  结束',
    '结束类',
    ''
  ].join('\n');
}

async function resetProject(): Promise<void> {
  try {
    await new SolutionService(repoRoot).deleteProject(projectId, { deleteFiles: true });
  } catch {
    // 未登记时忽略。
  }
  // 弹窗用例的 CEF 子进程可能拖住 bin 目录：先按路径杀残留进程，再重试删除（EBUSY 实踩）。
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);
  try {
    await execFileAsync('powershell.exe', ['-NoProfile', '-Command',
      `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '*${projectId.replace(/-/gu, '*')}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
      { windowsHide: true, timeout: 20000 });
  } catch {
    // 没有残留进程时忽略。
  }
  for (const target of [
    path.join(repoRoot, 'src', projectId),
    path.join(repoRoot, 'config', projectId),
    path.join(repoRoot, '.lingbuilder', 'projects', projectId),
    buildRoot
  ]) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await fs.rm(target, { recursive: true, force: true });
        break;
      } catch (error) {
        if (attempt === 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
    }
  }
}

async function buildProject(service: AiBridgeService): Promise<void> {
  const built = await service.buildRun({ projectId, run: false, approved: true } as never);
  if (built?.ok === false) {
    const logs = Object.entries(built as Record<string, unknown>)
      .filter(([, value]) => typeof value === 'string' && /error|警告|C\d{4}|LNK\d{3,}/u.test(value as string))
      .map(([key, value]) => `${key}: ${value}`);
    throw new Error(`build.run 失败（stage=${(built as { stage?: string }).stage}）：\n${(logs.join('\n') || JSON.stringify(built)).slice(0, 12000)}`);
  }
}

async function findExecutable(): Promise<string> {
  const walk = async (dir: string, depth: number): Promise<string[]> => {
    if (depth > 5) return [];
    const found: string[] = [];
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) found.push(...await walk(path.join(dir, entry.name), depth + 1));
      else if (entry.name.toLowerCase().endsWith('.exe')) found.push(path.join(dir, entry.name));
    }
    return found;
  };
  const candidates = (await walk(buildRoot, 0)).sort((a, b) => b.length - a.length);
  if (!candidates.length) throw new Error(`构建产物里没有找到 exe（搜索根：${buildRoot}）。`);
  return candidates[0];
}

/** 用例E（弹窗路径）：窗口项目创建带认证弹窗，断言弹窗窗口标题出现源站标记（弹窗标题=页面标题）。 */
async function runPopupCase(lanIp: string, socksPort: number, originA: number): Promise<void> {
  const popupProjectId = 'cef3-auth-relay-popup-smoke';
  const popupBuildRoot = path.join(repoRoot, '.lingbuilder-build', popupProjectId);
  const cleanup = async (): Promise<void> => {
    try {
      await new SolutionService(repoRoot).deleteProject(popupProjectId, { deleteFiles: true });
    } catch { /* 未登记时忽略。 */ }
    for (const target of [path.join(repoRoot, 'src', popupProjectId), path.join(repoRoot, 'config', popupProjectId), path.join(repoRoot, '.lingbuilder', 'projects', popupProjectId), popupBuildRoot]) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await fs.rm(target, { recursive: true, force: true });
          break;
        } catch (error) {
          if (attempt === 2) throw error;
          await new Promise(resolve => setTimeout(resolve, 1500));
        }
      }
    }
  };
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);
  const killLeftovers = async (): Promise<void> => {
    await execFileAsync('powershell.exe', ['-NoProfile', '-Command',
      `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '*${popupProjectId.replace(/-/gu, '*')}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
      { windowsHide: true, timeout: 20000 }).catch(() => undefined);
  };
  try {
    await killLeftovers();
    await cleanup();
    const service = new AiBridgeService({
      workspaceRoot: repoRoot, host: '127.0.0.1', port: 0, token: 'cef3-auth-relay-popup-token',
      permission: 'yolo', allowRemote: false, enableMcp: false
    });
    const moduleIds = BUILTIN_MODULES
      .filter(manifest => manifest.id.startsWith('lingbuilder.cef3'))
      .map(manifest => manifest.id);
    await service.createProject({
      name: 'CEF3 认证中继弹窗冒烟', projectId: popupProjectId, templateId: 'blank-window',
      enabledModuleIds: moduleIds, approved: true
    });
    const sourceDir = path.join(repoRoot, 'src', popupProjectId);
    const lcppFiles = (await fs.readdir(sourceDir)).filter(name => name.toLowerCase().endsWith('.lcpp'));
    // 创建参数与断言同控制台用例 E；弹窗标题=页面标题，由运行期 PowerShell 窗口探针断言。
    await fs.writeFile(path.join(sourceDir, lcppFiles[0]), [
      '类 MainWindow',
      '  事件 _MainWindow_创建完毕()',
      `    CEF3_创建弹窗浏览器(5, "http://lb-target.test:${originA}/", ".cef3/relay-popup", "socks5://${lanIp}:${socksPort}", -1, -1, -1, -1, "lbuser", "lbpass")`,
      '    调试输出("弹窗创建调用完成")',
      '  结束',
      '结束类',
      ''
    ].join('\n'), 'utf8');
    const built = await service.buildRun({ projectId: popupProjectId, run: false, approved: true } as never);
    if (built?.ok === false) throw new Error(`弹窗用例 build.run 失败：${JSON.stringify(built).slice(0, 2000)}`);
    const walk = async (dir: string, depth: number): Promise<string[]> => {
      if (depth > 5) return [];
      const found: string[] = [];
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) found.push(...await walk(path.join(dir, entry.name), depth + 1));
        else if (entry.name.toLowerCase().endsWith('.exe')) found.push(path.join(dir, entry.name));
      }
      return found;
    };
    const candidates = (await walk(popupBuildRoot, 0)).sort((a, b) => b.length - a.length);
    if (!candidates.length) throw new Error('弹窗用例没有构建出 exe。');
    // Chrome Runtime 弹窗 exe 在 node spawn / PowerShell Start-Process 下都不导航（真机实踩）；
    // bash 直启 + 工作目录切到 bin 的那一次完整跑通——照抄该配方的启动方式。
    const exeLog = path.join(repoRoot, '.tmp-cef3-relay-verify', 'popup-exe.log');
    const bashExe = process.env.SHELL && process.env.SHELL.includes('bash')
      ? process.env.SHELL : 'C:\\Program Files\\Git\\bin\\bash.exe';
    await execFileAsync(bashExe, ['-c',
      `cd '${candidates[0].replace(/\\/gu, '/')}' && LINGBUILDER_CEF3_RELAY_DEBUG=1 LB_CEF3_TEST_DISABLE_GPU=1 ./LingBuilderPreview.exe > '${exeLog.replace(/\\/gu, '/')}' 2>&1 &`],
      { windowsHide: true, timeout: 30000 });
    const titleProbe = path.join(repoRoot, '.tmp-cef3-relay-verify', 'popup-title-probe.ps1');
    let markerSeen = '';
    let lastTitles = '';
    const pollDeadline = Date.now() + 45000;
    while (Date.now() < pollDeadline && !markerSeen) {
      await new Promise(resolve => setTimeout(resolve, 1500));
      try {
        const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', titleProbe], { windowsHide: true, timeout: 20000 });
        lastTitles = stdout.trim().replace(/\s+/gu, ' ');
        if (stdout.includes('LBRELAY-SOCKS5-OK')) markerSeen = 'LBRELAY-SOCKS5-OK';
      } catch { /* 探针失败时下一轮继续。 */ }
    }
    await killLeftovers();
    const popupLog = await fs.readFile(exeLog, 'utf8').catch(() => '');
    console.log(`[relay-smoke] 弹窗窗口标题观测：${lastTitles || '(无)'}`);
    console.log(`[relay-smoke] 弹窗探针输出：${markerSeen || '(未见标记)'} ${popupLog.slice(-300).replace(/\s+/gu, ' ')}`);
    if (!markerSeen) throw new Error('弹窗路径认证中继未生效：45 秒内弹窗标题未出现源站标记。');
    console.log('[relay-smoke] 弹窗认证中继通过');
  } finally {
    await cleanup();
  }
}

async function main(): Promise<void> {
  const lanIp = pickLanIpv4();
  const [socksPort, httpProxyPort, originA, originB] = await Promise.all(
    [freePort(), freePort(), freePort(), freePort()]);
  console.log(`[relay-smoke] LAN=${lanIp} socks5=${socksPort} httpProxy=${httpProxyPort} originA=${originA} originB=${originB}`);

  const stub = spawn(process.execPath, [stubScript, String(socksPort), String(httpProxyPort), String(originA), String(originB)],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let stubLog = '';
  stub.stdout.on('data', chunk => { stubLog += chunk.toString(); });
  stub.stderr.on('data', chunk => { stubLog += chunk.toString(); });
  const started = Date.now();
  while (!stubLog.includes('STUBS_READY')) {
    if (Date.now() - started > 15000) throw new Error(`验收桩未就绪：\n${stubLog}`);
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  console.log('[relay-smoke] 验收桩已就绪');

  try {
    await resetProject();
    const service = new AiBridgeService({
      workspaceRoot: repoRoot,
      host: '127.0.0.1',
      port: 0,
      token: 'cef3-auth-relay-smoke-token',
      permission: 'yolo',
      allowRemote: false,
      enableMcp: false
    });
    await service.createProject({
      name: 'CEF3 认证中继控制台冒烟',
      projectId,
      templateId: 'windows-console',
      enabledModuleIds: cef3ModuleIds(),
      approved: true
    });
    const projectSourceDir = path.join(repoRoot, 'src', projectId);
    const lcppFiles = (await fs.readdir(projectSourceDir)).filter(name => name.toLowerCase().endsWith('.lcpp'));
    if (!lcppFiles.length) throw new Error(`模板没有生成 .lcpp 源码：${projectSourceDir}`);
    await fs.writeFile(path.join(projectSourceDir, lcppFiles[0]),
      relaySource(lanIp, socksPort, httpProxyPort, originA, originB), 'utf8');

    await buildProject(service);
    const executable = await findExecutable();
    console.log(`[relay-smoke] exe=${executable}`);

    let stdout = '';
    const child = spawn(executable, [], {
      cwd: path.dirname(executable),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, LINGBUILDER_CEF3_RELAY_DEBUG: '1' }
    });
    child.stdout.on('data', chunk => { stdout += chunk.toString(); });
    child.stderr.on('data', chunk => { stdout += chunk.toString(); });
    const exitCode = await new Promise<number | null>(resolve => child.once('exit', code => resolve(code)));

    console.log('===== 被测程序输出 =====');
    console.log(stdout.slice(0, 8000));
    console.log('===== 验收桩日志 =====');
    console.log(stubLog.slice(0, 8000));

    const requiredProgramMarkers = ['中继正向通过', '断链诊断通过', 'HTTP认证中继通过', '非法代理地址被拒绝', '中继冒烟全部通过'];
    const missingProgram = requiredProgramMarkers.filter(marker => !stdout.includes(marker));
    const requiredStubMarkers = ['AUTH_OK socks5 user=lbuser', 'AUTH_FAIL socks5 user=lbuser', 'CONNECT socks5 lb-target.test',
      'AUTH_OK http user=lbuser', 'HIT lb-target.test', 'HIT lb-target2.test'];
    const missingStub = requiredStubMarkers.filter(marker => !stubLog.includes(marker));
    if (exitCode !== 0) throw new Error(`被测程序退出码 ${exitCode}（期望 0）。`);
    if (missingProgram.length) throw new Error(`被测程序缺少标记：${missingProgram.join('、')}`);
    if (missingStub.length) throw new Error(`验收桩缺少标记：${missingStub.join('、')}`);
    // 用例E（弹窗路径）独立窗口项目：控制台项目里 Chrome Runtime 弹窗不导航（独立问题），
    // 窗口项目已被真实演示与 popup-bounds 冒烟双证可靠。
    await runPopupCase(lanIp, socksPort, originA);
    console.log('[relay-smoke] PASS：认证中继真机冒烟全部通过');
  } finally {
    stub.kill();
    await resetProject();
  }
}

main().catch(error => {
  console.error(`[relay-smoke] FAIL：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
