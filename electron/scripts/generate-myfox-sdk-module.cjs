// 生成 lingbuilder.myfox.sdk：把 MyFoxSrc（Firefox 161 便携自编译运行时）组装为带 runtime-manifest 校验的
// 按需下载 SDK 模块与发布 ZIP（与 CEF3 / SunnyNet 同款平铺布局：lingbuilder.module.json + README.md + sdk/）。
// 用法：node scripts/generate-myfox-sdk-module.cjs --source <MyFoxSrc 目录> [--archive] [--install]
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const MODULE_ID = 'lingbuilder.myfox.sdk';
const MYFOX_SDK_VERSION = '161.0.1';
const MYFOX_MILESTONE = '161.0';
const ARCHIVE_NAME = `lingbuilder-myfox-sdk-${MYFOX_SDK_VERSION}-windows-x64.zip`;
const REQUIRED_RUNTIME_FILES = [
  'firefox.exe',
  'xul.dll',
  'omni.ja',
  'nss3.dll',
  'myfox-build.json'
];

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sourceDir = path.resolve(args.source || process.env.MYFOX_RUNTIME || 'T:\\github\\Firefox\\dist\\MyFoxSrc');
  if (!await exists(sourceDir)) {
    throw new Error(`找不到 MyFoxSrc 运行时目录：${sourceDir}。请通过 --source 指定有效目录。`);
  }
  for (const required of REQUIRED_RUNTIME_FILES) {
    const filePath = path.join(sourceDir, ...required.split('/'));
    if (!await exists(filePath)) {
      throw new Error(`MyFoxSrc 运行时目录缺少关键文件 ${required}：${sourceDir}`);
    }
  }

  let buildMeta = {};
  try {
    buildMeta = JSON.parse(await fs.readFile(path.join(sourceDir, 'myfox-build.json'), 'utf8'));
  } catch {
    buildMeta = {};
  }

  const repoRoot = path.resolve(__dirname, '..', '..');
  const workRoot = path.join(repoRoot, '.lingbuilder', 'module-build', MODULE_ID);
  const installRoot = path.join(repoRoot, '.lingbuilder', 'modules', MODULE_ID);
  const releaseDir = path.join(repoRoot, 'electron', 'release');
  const archivePath = path.resolve(args.out || path.join(releaseDir, ARCHIVE_NAME));

  await fs.rm(workRoot, { recursive: true, force: true });
  const sdkRoot = path.join(workRoot, 'sdk');
  await fs.mkdir(sdkRoot, { recursive: true });
  await writeText(path.join(workRoot, 'lingbuilder.module.json'), `${JSON.stringify(moduleManifest(), null, 2)}\n`);
  await writeText(path.join(workRoot, 'README.md'), moduleReadme(buildMeta));

  const runtimeFiles = await collectFiles(sourceDir);
  const manifestEntries = [];
  for (const relativePath of runtimeFiles) {
    const src = path.join(sourceDir, ...relativePath.split('/'));
    const dst = path.join(sdkRoot, ...relativePath.split('/'));
    await copyFile(src, dst);
    const stat = await fs.stat(dst);
    const sha256 = await sha256File(dst);
    manifestEntries.push({ path: relativePath, size: stat.size, sha256 });
  }
  manifestEntries.sort((a, b) => a.path.localeCompare(b.path));
  await writeText(
    path.join(sdkRoot, 'runtime-manifest.json'),
    `${JSON.stringify({
      schemaVersion: 1,
      sdkVersion: MYFOX_SDK_VERSION,
      milestone: String(buildMeta.milestone || MYFOX_MILESTONE),
      architecture: 'x64',
      sourceStamp: typeof buildMeta.sourceStamp === 'string' ? buildMeta.sourceStamp : '',
      builtAt: typeof buildMeta.builtAt === 'string' ? buildMeta.builtAt : '',
      files: manifestEntries
    }, null, 2)}\n`
  );

  const treeInventory = await collectTreeInventory(workRoot);
  console.log(`Generated ${MODULE_ID}: MyFox v${MYFOX_SDK_VERSION} (Gecko ${buildMeta.milestone || MYFOX_MILESTONE}), runtimeFiles=${manifestEntries.length}, totalFiles=${treeInventory.files}, expandedBytes=${treeInventory.bytes}`);

  if (args.archive) {
    await fs.mkdir(path.dirname(archivePath), { recursive: true });
    await fs.rm(archivePath, { force: true });
    await createFlatZip(workRoot, archivePath);
    const archiveStat = await fs.stat(archivePath);
    const archiveSha = await sha256File(archivePath);
    console.log(`Archive: ${archivePath}`);
    console.log(`archiveBytes: ${archiveStat.size}`);
    console.log(`expandedBytes: ${treeInventory.bytes}`);
    console.log(`fileCount: ${treeInventory.files}`);
    console.log(`sha256: ${archiveSha}`);
  }

  if (args.install) {
    await installAtomically(workRoot, installRoot);
    console.log(`Installed: ${installRoot}`);
  }
}

function parseArgs(values) {
  const result = { install: false, archive: false, source: '', out: '' };
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === '--install') result.install = true;
    else if (values[index] === '--archive') result.archive = true;
    else if (values[index] === '--source') result.source = values[++index] || '';
    else if (values[index] === '--out') result.out = values[++index] || '';
  }
  return result;
}

function moduleManifest() {
  return {
    schemaVersion: 2,
    id: MODULE_ID,
    name: 'MyFox 运行环境 SDK',
    version: MYFOX_SDK_VERSION,
    category: '网络',
    description: 'MyFox（Firefox 161 源码自编译版 + 进程内后台键鼠引擎）的 Windows x64 运行环境 SDK；由 lingbuilder.myfox 模块按需自动消费，无需项目单独启用。安装包不随 IDE 分发，通过服务器在线按需下载获取。',
    author: 'MyFox',
    license: 'MPL-2.0',
    tags: ['SDK', 'MyFox', 'Firefox', '按需下载']
  };
}

function moduleReadme(buildMeta) {
  const builtAt = buildMeta && buildMeta.builtAt ? `（构建时间 ${buildMeta.builtAt}）` : '';
  return [
    '# LingBuilder MyFox 运行环境 SDK',
    '',
    `MyFox v${MYFOX_SDK_VERSION}（Gecko ${buildMeta?.milestone || MYFOX_MILESTONE}，Windows x64）自编译浏览器运行环境${builtAt}，全部文件 SHA-256 见 \`sdk/runtime-manifest.json\`。`,
    '',
    '本包是纯运行时资产载体，不随 LingBuilder 主安装包分发，由 IDE 在启用 `lingbuilder.myfox` 构建时按需从服务器下载并缓存至 `%LOCALAPPDATA%\\LingBuilder\\sdk-cache\\modules\\lingbuilder.myfox.sdk\\`（全机共享，仅下载一次）。',
    ''
  ].join('\n');
}

async function collectFiles(rootDir, prefix = '') {
  const result = [];
  const entries = await fs.readdir(rootDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(rootDir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const stat = await fs.lstat(full);
    if (stat.isSymbolicLink()) throw new Error(`不允许打包符号链接：${full}`);
    if (stat.isDirectory()) {
      result.push(...await collectFiles(full, rel));
    } else if (stat.isFile()) {
      result.push(rel);
    }
  }
  return result;
}

async function collectTreeInventory(rootDir) {
  const files = await collectFiles(rootDir);
  let bytes = 0;
  for (const rel of files) {
    const stat = await fs.stat(path.join(rootDir, ...rel.split('/')));
    bytes += stat.size;
  }
  return { files: files.length, bytes };
}

async function createFlatZip(workRoot, archivePath) {
  // 使用 Python 标准库 zipfile 生成确定性非 ZIP64 平铺归档（DEFLATED level 6），
  // 严格满足 sdkDependencyService.inspectZipArchive 的非 ZIP64 与平铺根目录门禁。
  const pyScript = [
    'import os, sys, zipfile',
    'root, out_zip = sys.argv[1], sys.argv[2]',
    'entries = []',
    'for dirpath, dirnames, filenames in os.walk(root):',
    '    dirnames.sort()',
    '    filenames.sort()',
    '    for fname in filenames:',
    '        full = os.path.join(dirpath, fname)',
    '        rel = os.path.relpath(full, root).replace("\\\\", "/")',
    '        entries.append((rel, full))',
    'entries.sort(key=lambda x: x[0])',
    'with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=False) as zf:',
    '    for rel, full in entries:',
    '        zf.write(full, arcname=rel)',
    'print(f"ZIP_OK entries={len(entries)}")'
  ].join('\n');
  const { stdout } = await execFileAsync('python', ['-X', 'utf8', '-c', pyScript, workRoot, archivePath], {
    windowsHide: true,
    timeout: 10 * 60 * 1000,
    maxBuffer: 16 * 1024 * 1024
  });
  if (!String(stdout).includes('ZIP_OK')) {
    throw new Error(`打包 ZIP 失败：${stdout}`);
  }
}

async function copyFile(source, target) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(source, target);
}

async function writeText(target, content) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, 'utf8');
}

async function exists(target) {
  try { await fs.access(target); return true; } catch { return false; }
}

async function sha256File(target) {
  const hash = crypto.createHash('sha256');
  const stream = fsSync.createReadStream(target);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

async function copyDirectory(source, target) {
  await fs.mkdir(target, { recursive: true });
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) await copyDirectory(from, to);
    else if (entry.isFile()) await fs.copyFile(from, to);
  }
}

async function installAtomically(source, target) {
  const staging = `${target}.staging-${process.pid}`;
  const backup = `${target}.previous-${process.pid}`;
  await fs.rm(staging, { recursive: true, force: true });
  await fs.rm(backup, { recursive: true, force: true });
  await copyDirectory(source, staging);
  try {
    try { await fs.rename(target, backup); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    await fs.rename(staging, target);
    await fs.rm(backup, { recursive: true, force: true });
  } catch (error) {
    try { await fs.rename(backup, target); } catch {}
    throw error;
  }
}

main().catch(error => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
