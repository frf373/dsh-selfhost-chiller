// dsh-selfhost-chiller 一键安装（仿 pet-probe/install.mjs ← SchoolWorkbench/scripts/install-profile.mjs）：
// npm pack 本目录 → tgz 放 ~/.dsh/local-plugins/ → 改 profile package.json
// （dependencies 的 file: 规格 + dsh.profile.bundles）→ profile 目录跑
// pnpm --config.minimumReleaseAge=0 install --no-frozen-lockfile → 校验落包。
// 幂等：重复跑覆盖旧版（同版本重装前先删 dest，强制 pnpm 重落 tarball）。
// 本脚本不重启、不杀 DSH 进程；装完由人手动重启 DSH Desktop 生效。
// 用法：node install.mjs [profile名，默认 desktop]
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_NAME = 'dsh-selfhost-chiller';
const PLUGIN_ID = 'selfhost-chiller';
const here = path.dirname(fileURLToPath(import.meta.url));
const profileName = process.argv[2] ?? 'desktop';
const dshHome = path.join(process.env.USERPROFILE ?? process.env.HOME ?? '', '.dsh');
const profile = path.join(dshHome, 'profiles', profileName);
const localPluginsDir = path.join(dshHome, 'local-plugins');
const dest = path.join(profile, 'node_modules', PLUGIN_NAME);

const srcManifest = JSON.parse(readFileSync(path.join(here, 'package.json'), 'utf8'));
const tgzName = `${PLUGIN_NAME}-${srcManifest.version}.tgz`;

// file: 路径按 pnpm 规则相对 profile 的 package.json 解析；统一正斜杠。
const depSpec = `file:${path.relative(profile, path.join(localPluginsDir, tgzName)).replaceAll('\\', '/')}`;

// DSH Desktop 正在跑时 pnpm 可能因文件占用失败——只提醒，不杀进程。
function dshRunning() {
  try {
    const r = spawnSync('tasklist', ['/FI', 'IMAGENAME eq DSH Desktop.exe', '/FO', 'CSV', '/NH'], {
      encoding: 'utf8',
      shell: true,
    });
    return (r.stdout ?? '').includes('DSH Desktop');
  } catch {
    return false;
  }
}

// pnpm 探测链（同 install-profile.mjs）：DSH_PNPM env → 全局 pnpm →
// DSH 自带 resources/app/node_modules/pnpm/bin/pnpm.cjs（DSH_APP_DIR 可覆盖安装目录）。
function findPnpm() {
  if (process.env.DSH_PNPM && existsSync(process.env.DSH_PNPM)) {
    return { cmd: process.execPath, args: [process.env.DSH_PNPM] };
  }
  const g = spawnSync('pnpm', ['--version'], { encoding: 'utf8', shell: true });
  if (g.status === 0) return { cmd: 'pnpm', args: [], version: (g.stdout ?? '').trim() };
  const appDirs = [];
  if (process.env.DSH_APP_DIR) appDirs.push(process.env.DSH_APP_DIR);
  for (const base of [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'),
  ].filter(Boolean)) {
    appDirs.push(path.join(base, 'DSH Desktop'), path.join(base, 'dsh-desktop'));
  }
  for (const drive of ['C', 'D', 'E', 'F']) appDirs.push(`${drive}:\\Program Files\\DSH Desktop`);
  for (const appDir of appDirs) {
    const pnpmCjs = path.join(appDir, 'resources', 'app', 'node_modules', 'pnpm', 'bin', 'pnpm.cjs');
    if (existsSync(pnpmCjs)) return { cmd: process.execPath, args: [pnpmCjs] };
  }
  return null;
}

// DSH 对自己的每次 pnpm 调用都固定前置 --config.minimumReleaseAge=0，这里保持一致。
const DESKTOP_PNPM_POLICY = ['--config.minimumReleaseAge=0'];

function manualCopy() {
  // 失败兜底：手动拷贝三件（package.json + cordis.patch.yml + lib/）
  mkdirSync(dest, { recursive: true });
  for (const f of ['package.json', 'cordis.patch.yml']) cpSync(path.join(here, f), path.join(dest, f));
  rmSync(path.join(dest, 'lib'), { recursive: true, force: true });
  cpSync(path.join(here, 'lib'), path.join(dest, 'lib'), { recursive: true });
}

if (!existsSync(path.join(profile, 'package.json'))) {
  console.error(`✗ 找不到 profile：${profile}（可传参数指定，如：node install.mjs myprofile）`);
  process.exit(1);
}

if (dshRunning()) {
  console.warn('⚠ 检测到 DSH Desktop 正在运行。本脚本不会动它；若 pnpm 因文件占用失败，');
  console.warn('  关闭 DSH 后重跑本脚本，或接受手动拷贝兜底。装完需手动重启 DSH Desktop 才生效。');
}

// 1) npm pack 成 tarball，落到 ~/.dsh/local-plugins/
console.log('[1/5] 打包 tarball…');
mkdirSync(localPluginsDir, { recursive: true });
const pack = spawnSync('npm', ['pack', '--pack-destination', localPluginsDir], {
  cwd: here,
  encoding: 'utf8',
  shell: true,
});
if (pack.status !== 0) {
  console.error(pack.stderr || pack.stdout || 'npm pack 失败');
  process.exit(1);
}
const tgzPath = path.join(localPluginsDir, tgzName);
if (!existsSync(tgzPath)) {
  console.error(`✗ 没找到打包产物：${tgzPath}`);
  process.exit(1);
}
// 清掉旧版本 tarball，避免堆历史包
for (const f of readdirSync(localPluginsDir)) {
  if (f.startsWith(`${PLUGIN_NAME}-`) && f.endsWith('.tgz') && f !== tgzName) rmSync(path.join(localPluginsDir, f));
}
console.log(`  ${tgzPath}`);

// 2) 注册 dependencies（file: tarball）与 dsh.profile.bundles
console.log('[2/5] 注册到 profile package.json…');
const pkgPath = path.join(profile, 'package.json');
const profilePkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
profilePkg.dependencies ??= {};
profilePkg.dependencies[PLUGIN_NAME] = depSpec;
const bundles = profilePkg.dsh?.profile?.bundles;
if (!Array.isArray(bundles)) {
  console.error('✗ profile package.json 缺少 dsh.profile.bundles，请检查该 profile 是否为 DSH profile');
  process.exit(1);
}
if (!bundles.includes(PLUGIN_NAME)) bundles.push(PLUGIN_NAME);
writeFileSync(pkgPath, JSON.stringify(profilePkg, null, 2) + '\n');

// 3) pnpm install 让依赖真正落进 node_modules 并同步 pnpm-lock.yaml
console.log('[3/5] pnpm install（--config.minimumReleaseAge=0 --no-frozen-lockfile）…');
const pnpm = findPnpm();
let installMode = 'none';
if (!pnpm) {
  console.warn('⚠ 没找到 pnpm（全局没有，DSH 自带的也没找到；可用 DSH_PNPM/DSH_APP_DIR 指定）');
  manualCopy();
  installMode = 'manual-copy（无 pnpm）';
} else {
  console.log(`  pnpm: ${pnpm.cmd} ${pnpm.args.join(' ')}${pnpm.version ? `（v${pnpm.version}）` : ''}`);
  // 同版本号重装时 pnpm 会认为依赖已满足而跳过（file: tarball 内容变了版本没变），
  // 先删 dest 强制重落，保证「改完代码重跑本脚本」一定生效。
  rmSync(dest, { recursive: true, force: true });
  const r = spawnSync(
    pnpm.cmd,
    [...pnpm.args, ...DESKTOP_PNPM_POLICY, 'install', '--no-frozen-lockfile'],
    { cwd: profile, stdio: 'inherit', shell: pnpm.cmd === 'pnpm' },
  );
  if (r.status !== 0) {
    console.warn('⚠ pnpm install 失败（DSH Desktop 正在运行时文件可能被占用）。');
    if (!existsSync(path.join(dest, 'lib', 'index.js'))) {
      console.warn('  node_modules 里没有本包，退回手动拷贝保底…');
      manualCopy();
      installMode = 'manual-copy（pnpm 失败兜底）';
    } else {
      installMode = 'pnpm（exit 非零但落包已存在，沿用现有副本）';
    }
  } else {
    installMode = 'pnpm';
  }
}

// 4) 校验落包：三件在位 + Host 入口可加载
console.log('[4/5] 校验落包…');
if (!existsSync(path.join(dest, 'package.json'))) {
  console.error(`✗ ${dest} 缺失（pnpm 未落包且手动拷贝未执行）`);
  process.exit(1);
}
for (const rel of ['lib/index.js', 'lib/client.js', 'cordis.patch.yml']) {
  if (!existsSync(path.join(dest, rel))) {
    console.error(`✗ 缺少 ${rel}`);
    process.exit(1);
  }
}
const require = createRequire(import.meta.url);
const m = require(path.join(dest, 'lib', 'index.js'));
if (m.name !== PLUGIN_ID || typeof m.apply !== 'function') {
  console.error('✗ 入口校验失败（name/apply 不符合预期）');
  process.exit(1);
}
if (!Array.isArray(m.inject) || !m.inject.includes('webServer')) {
  console.error('✗ 入口校验失败（inject 未声明 webServer）');
  process.exit(1);
}

console.log('[5/5] 完成 ✓');
console.log(`✓ 已安装 ${PLUGIN_NAME}@${srcManifest.version} → ${dest}`);
console.log(`  安装方式：${installMode}`);
console.log(`  依赖规格：${depSpec}`);
console.log(`  bundles：${JSON.stringify(bundles)}`);
console.log('  下一步（人工）：重启 DSH Desktop，然后开面板或经 CDP 打 /selfhost-chiller/ping 验收。');
