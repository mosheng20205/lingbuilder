import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

test('更新对话框覆盖发现、下载进度、校验、安装与失败重试的完整状态机', async () => {
  const source = await fs.readFile(
    path.resolve(import.meta.dirname, '../src/components/UpdateDialog.tsx'),
    'utf8'
  );
  assert.match(source, /role="dialog"/u);
  assert.match(source, /aria-modal="true"/u);
  assert.match(source, /role="progressbar"/u);
  assert.match(source, /role="alert"/u);
  assert.match(source, /发现新版本/u);
  assert.match(source, /立即更新/u);
  assert.match(source, /前往官网下载/u);
  assert.match(source, /稍后再说/u);
  assert.match(source, /后台下载/u);
  assert.match(source, /取消下载/u);
  assert.match(source, /正在校验安装包完整性/u);
  assert.match(source, /立即安装并重启/u);
  assert.match(source, /重试下载/u);
  assert.match(source, /重试安装/u);
  assert.match(source, /updates\?\.download/u);
  assert.match(source, /updates\?\.cancel/u);
  assert.match(source, /updates\?\.install/u);
  assert.match(source, /updates\?\.status/u);
  assert.match(source, /onProgress/u);
  assert.match(source, /bytesPerSecond/u);
  assert.doesNotMatch(source, /window\.confirm/u);
});

test('主进程注册更新 IPC、进度广播与残留清理，且下载入口使用主进程缓存', async () => {
  const mainSource = await fs.readFile(path.resolve(import.meta.dirname, '../electron/main.ts'), 'utf8');
  assert.match(mainSource, /ipcMain\.handle\('app:check-update'/u);
  assert.match(mainSource, /ipcMain\.handle\('app:update:download'/u);
  assert.match(mainSource, /ipcMain\.handle\('app:update:cancel'/u);
  assert.match(mainSource, /ipcMain\.handle\('app:update:status'/u);
  assert.match(mainSource, /ipcMain\.handle\('app:update:install'/u);
  assert.match(mainSource, /'app-update:progress'/u);
  assert.match(mainSource, /cleanupAbandoned\(\)/u);
  assert.match(mainSource, /updateDownloadService\.download\(lastVersionCheck\)/u);
  assert.match(mainSource, /shutdownAndExit\(0\)/u);

  const preloadSource = await fs.readFile(path.resolve(import.meta.dirname, '../electron/preload.ts'), 'utf8');
  assert.match(preloadSource, /invoke\('app:update:download'\)/u);
  assert.match(preloadSource, /invoke\('app:update:cancel'\)/u);
  assert.match(preloadSource, /invoke\('app:update:status'\)/u);
  assert.match(preloadSource, /invoke\('app:update:install'\)/u);
  assert.match(preloadSource, /on\('app-update:progress'/u);
});

test('检查更新结果携带官网回退与安装包直链，App 命令描述指向应用内更新', async () => {
  const versionCheckSource = await fs.readFile(path.resolve(import.meta.dirname, '../electron/versionCheckService.ts'), 'utf8');
  assert.match(versionCheckSource, /websiteUrl: string/u);
  assert.match(versionCheckSource, /downloadUrl\?: string \| null/u);
  assert.match(versionCheckSource, /sha256\?: string \| null/u);

  const appSource = await fs.readFile(path.resolve(import.meta.dirname, '../src/App.tsx'), 'utf8');
  assert.match(appSource, /import UpdateDialog/u);
  assert.match(appSource, /<UpdateDialog/u);
  assert.match(appSource, /currentVersionLabel=\{LINGBUILDER_DISPLAY_VERSION\}/u);
  assert.match(appSource, /可直接在 IDE 内下载并安装更新/u);
  assert.match(appSource, /Boolean\(updateCheckState\)/u);

  const dialogSource = await fs.readFile(path.resolve(import.meta.dirname, '../src/components/UpdateDialog.tsx'), 'utf8');
  assert.match(dialogSource, /info\.websiteUrl \|\| OFFICIAL_SITE_URL/u);
});

test('标题栏更新徽标：静默检查驱动黄色徽标与悬浮更新日志，点击直接发起下载', async () => {
  const appSource = await fs.readFile(path.resolve(import.meta.dirname, '../src/App.tsx'), 'utf8');
  // 徽标状态与点击动作：保存检查载荷，点击打开进度对话框并直接发起应用内下载（幂等）。
  assert.match(appSource, /const \[updateBadgePayload, setUpdateBadgePayload\]/u);
  assert.match(appSource, /setUpdateCheckState\(createUpdateDialogInfo\(updateBadgePayload\)\)/u);
  assert.match(appSource, /const startDownload = window\.lingBuilder\?\.updates\?\.download;/u);
  assert.match(appSource, /if \(startDownload\) void startDownload\(\)\.catch/u);
  // 黄色「更新」徽标渲染在标题栏：排除窗口拖拽区，悬浮面板为「v版本 更新日志」+ 发布日期 + 条目列表。
  assert.match(appSource, /window-no-drag relative flex shrink-0 items-center/u);
  assert.match(appSource, /bg-amber-400\/15/u);
  assert.match(appSource, /更新\s*<\/button>/u);
  assert.match(appSource, /发现新版本 v\$\{updateBadgePayload\.latestVersion/u);
  assert.match(appSource, /v\{updateBadgePayload\.latestVersion \?\? ''\} 更新日志/u);
  assert.match(appSource, /formatUpdateDate\(updateBadgePayload\.publishedAt\)/u);
  assert.match(appSource, /splitUpdateNoteLines\(updateBadgePayload\.releaseNotes\)/u);
  // 悬浮面板随鼠标移入/移出自动显示与消失。
  assert.match(appSource, /onMouseEnter=\{\(\) => setShowUpdateBadgePanel\(true\)\}/u);
  assert.match(appSource, /onMouseLeave=\{\(\) => setShowUpdateBadgePanel\(false\)\}/u);
  // 启动静默检查保留首启弹窗，并增加周期复查只刷新徽标。
  assert.match(appSource, /runSilentUpdateCheck\(true\), 5000\)/u);
  assert.match(appSource, /runSilentUpdateCheck\(false\), 30 \* 60 \* 1000\)/u);
  // 手动「检查更新」命令与徽标状态同步：已是最新时清除徽标。
  assert.match(appSource, /setUpdateBadgePayload\(result\.hasUpdate \? result : null\);/u);
});

test('帮助菜单检查更新入口：检查渠道跟随账号身份（Pro 查预览版、普通用户查稳定版）', async () => {
  const appSource = await fs.readFile(path.resolve(import.meta.dirname, '../src/App.tsx'), 'utf8');
  // 手动检查（帮助菜单/命令面板共用 checkForUpdates 处理器）渠道按 Pro 会员判定选渠道。
  assert.match(appSource, /const channel = cloudAccountSession\.pro \? 'preview' : 'stable';/u);
  assert.match(appSource, /await check\(\{ channel \}\);/u);
  // 后台静默检查同样跟随账号身份，不再读取体验渠道偏好。
  assert.match(appSource, /const channel = getCloudAccountSessionState\(\)\.pro \? 'preview' : 'stable';/u);
  assert.match(appSource, /void check\(\{ channel \}\)\.then/u);
  // 帮助菜单渲染「检查更新」入口，右侧提示当前账号将检查的渠道。
  assert.match(appSource, /executeWorkbenchCommand\('workbench\.action\.help\.checkForUpdates'\)/u);
  assert.match(appSource, /<span>检查更新<\/span>/u);
  assert.match(appSource, /\{cloudAccountSession\.pro \? '预览版' : '稳定版'\}/u);
});

test('updates.experienceChannel 偏好已整体退场：配置登记与设置开关不再存在', async () => {
  const configSource = await fs.readFile(
    path.resolve(import.meta.dirname, '../src/services/configuration/workbenchConfiguration.ts'),
    'utf8'
  );
  const appSource = await fs.readFile(path.resolve(import.meta.dirname, '../src/App.tsx'), 'utf8');
  const settingsSource = await fs.readFile(path.resolve(import.meta.dirname, '../src/components/SettingsDialog.tsx'), 'utf8');
  assert.doesNotMatch(configSource, /updates\.experienceChannel/u);
  assert.doesNotMatch(appSource, /experienceChannel/u);
  assert.doesNotMatch(settingsSource, /experienceChannel/u);
});
