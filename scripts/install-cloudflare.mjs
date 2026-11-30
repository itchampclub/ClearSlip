import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync,
  readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../worker/security.ts';

const source = fileURLToPath(new URL('../', import.meta.url));
const project = resolve(process.env.CLEARSLIP_INSTALL_DIR || join(homedir(), 'ClearSlip-Cloudflare'));
const statePath = join(project, '.clearslip-install.json');
const lockPath = join(project, '.clearslip-install.lock');
const configName = 'wrangler.install.jsonc';
const configPath = join(project, configName);
const wranglerPath = join(project, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const accountPattern = /^[0-9a-f]{32}$/i;
const dbPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const emailPattern = /^(?!\.)(?!.*\.\.)[a-z0-9_'+.-]*[a-z0-9_+-]@(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/i;
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {
  worker: 'clearslip-' + randomBytes(6).toString('hex'),
};

function validUrl(url) {
  return typeof url === 'string' &&
    new RegExp(`^https://${state.worker}\\.[a-z0-9-]+\\.workers\\.dev$`).test(url);
}

function saveState() {
  writeFileSync(statePath + '.tmp', JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
  renameSync(statePath + '.tmp', statePath);
}

function run(program, args, { interactive = false, allowFailure = false } = {}) {
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
  if (state.account) env.CLOUDFLARE_ACCOUNT_ID = state.account;
  if (!interactive) Object.assign(env, { CI: 'true', NO_COLOR: '1' });

  const result = spawnSync(program, args, {
    cwd: project, env, encoding: 'utf8', stdio: interactive ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) {
    throw new Error(result.stderr?.trim() || result.stdout?.trim() || 'คำสั่งทำงานไม่สำเร็จ');
  }
  return result;
}

function wrangler(args, options) {
  return run(process.execPath, [wranglerPath, ...args], options);
}

function npm(args) {
  if (process.platform === 'win32') {
    const npmCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    return run(process.execPath, [npmCli, ...args], { interactive: true });
  }
  return run('npm', args, { interactive: true });
}

function hasCloudflareResource(args, notFoundCode) {
  const result = wrangler(args, { allowFailure: true });
  if (result.status === 0) return true;
  const message = [result.stdout, result.stderr].join('\n').trim();
  if (message.includes(`[code: ${notFoundCode}]`)) return false;
  throw new Error(message || 'ตรวจสอบทรัพยากร Cloudflare ไม่สำเร็จ');
}

function findDatabase(name) {
  return JSON.parse(wrangler(['d1', 'list', '--json']).stdout).find((db) => db.name === name);
}

async function selectAccount(bucket, database) {
  let info = wrangler(['whoami', '--json'], { allowFailure: true });
  if (info.status !== 0) {
    console.log('เข้าสู่ระบบ Cloudflare ในเบราว์เซอร์ แล้วกลับมาที่หน้าต่างนี้');
    wrangler(['login'], { interactive: true });
    info = wrangler(['whoami', '--json']);
  }

  const { accounts, email } = JSON.parse(info.stdout);
  if (!Array.isArray(accounts) || accounts.length === 0) {
    throw new Error('ไม่พบบัญชี Cloudflare ที่ใช้ติดตั้งได้');
  }

  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    accounts.forEach((account, index) => console.log(`  ${index + 1}. ${account.name}`));
    const selection = accounts.length === 1 ? 1 : Number(await prompt.question('เลือกหมายเลขบัญชี Cloudflare: '));
    const account = accounts[selection - 1];
    if (!accountPattern.test(account?.id ?? '')) throw new Error('กรุณาเลือกบัญชีจากรายการ');
    const defaultEmail = typeof email === 'string' && emailPattern.test(email) ? email : '';
    const entered = await prompt.question(`อีเมลผู้ดูแล ClearSlip${defaultEmail ? ` [${defaultEmail}]` : ''}: `);
    const adminEmail = (entered.trim() || defaultEmail).toLowerCase();
    if (adminEmail.length > 150 || !emailPattern.test(adminEmail)) throw new Error('รูปแบบอีเมลไม่ถูกต้อง');

    console.log(`\nบัญชี Cloudflare: ${account.name}\nWorker: ${state.worker}\nD1: ${database}\nR2: ${bucket}\nผู้ดูแล: ${adminEmail}`);
    console.log('ระบบจะเปิดเว็บบน workers.dev และปิด OCR ค่าใช้จ่ายขึ้นกับโควตาบัญชี R2 อาจต้องเปิดใช้งานในแดชบอร์ด');
    const answer = await prompt.question('พิมพ์ y เพื่อติดตั้งในบัญชีนี้: ');
    if (answer.trim().toLowerCase() !== 'y') return false;

    state.account = account.id;
    state.email = adminEmail;
    if (hasCloudflareResource(['deployments', 'list', '--name', state.worker, '--json'], 10007) ||
        findDatabase(database) ||
        hasCloudflareResource(['r2', 'bucket', 'info', bucket, '--json'], 10006)) {
      throw new Error('พบทรัพยากรชื่อนี้อยู่แล้ว กรุณาย้ายโฟลเดอร์ติดตั้ง แล้วรันใหม่เพื่อสร้างชื่อใหม่');
    }
    saveState();
    return true;
  } finally {
    prompt.close();
  }
}

function provision(database, bucket) {
  let db = findDatabase(database);
  if (!hasCloudflareResource(['r2', 'bucket', 'info', bucket, '--json'], 10006)) {
    console.log('กำลังสร้างพื้นที่เก็บใบเสร็จ R2 แบบส่วนตัว...');
    wrangler(['r2', 'bucket', 'create', bucket, '--update-config=false']);
  }
  if (!db) {
    console.log('กำลังสร้างฐานข้อมูล D1...');
    wrangler(['d1', 'create', database, '--update-config=false']);
    db = findDatabase(database);
  }
  if (!dbPattern.test(db?.uuid ?? '')) throw new Error('ไม่พบรหัสฐานข้อมูล D1 ที่สร้าง');
  if (state.databaseId && state.databaseId !== db.uuid) throw new Error('รหัส D1 เปลี่ยนจากการติดตั้งเดิม');
  state.databaseId = db.uuid;
  saveState();

  if (!existsSync(configPath)) {
    const template = JSON.parse(readFileSync(join(project, 'wrangler.jsonc'), 'utf8'));
    const config = {
      ...template,
      name: state.worker,
      account_id: state.account,
      workers_dev: true,
      preview_urls: false,
      send_metrics: false,
      d1_databases: [{ ...template.d1_databases[0], database_name: database, database_id: db.uuid }],
      r2_buckets: [{ binding: 'RECEIPTS', bucket_name: bucket }],
    };
    writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', { flag: 'wx' });
  }

  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  if (config.name !== state.worker || config.account_id !== state.account ||
      config.d1_databases?.find((entry) => entry.binding === 'DB')?.database_id !== db.uuid ||
      config.r2_buckets?.find((entry) => entry.binding === 'RECEIPTS')?.bucket_name !== bucket ||
      config.vars?.APP_MODE !== 'self-hosted' || config.vars?.OCR_ENABLED !== 'false') {
    throw new Error('การตั้งค่า Worker ไม่ตรงกับการติดตั้งนี้');
  }
}

function queryUsers(config) {
  const result = wrangler(['d1', 'execute', 'DB', '--remote', '--json',
    '--command', 'SELECT email, role FROM users LIMIT 2', ...config]);
  return JSON.parse(result.stdout)[0].results;
}

async function createAdmin(config) {
  const existing = queryUsers(config);
  if (existing.length > 0) {
    if (existing.length !== 1 || existing[0].email !== state.email || existing[0].role !== 'admin') {
      throw new Error('ฐานข้อมูลมีบัญชีจากการตั้งค่าอื่น จึงหยุดเพื่อเก็บข้อมูลเดิม');
    }
    console.log('พบบัญชีผู้ดูแลที่สร้างไว้แล้ว ใช้รหัสผ่านจากครั้งก่อน');
    return undefined;
  }
  const password = randomBytes(24).toString('base64url');
  const { hash, salt } = await hashPassword(password);
  const temp = mkdtempSync(join(tmpdir(), 'clearslip-admin-'));
  try {
    const file = join(temp, 'admin.sql');
    const escapedEmail = state.email.replaceAll("'", "''");
    writeFileSync(file, `INSERT INTO users
      (id, employee_code, email, name, department, position, role, password_hash, password_salt)
      SELECT 'usr_admin', 'ADMIN-001', '${escapedEmail}', 'ผู้ดูแลระบบ', '', '', 'admin', '${hash}', '${salt}'
      WHERE NOT EXISTS (SELECT 1 FROM users);\n`, { mode: 0o600, flag: 'wx' });

    console.log(`\nบันทึกรหัสผ่านผู้ดูแลนี้ไว้ในที่ปลอดภัย ระบบจะแสดงครั้งเดียว\n${state.email}\n${password}\n`);
    wrangler(['d1', 'execute', 'DB', '--remote', '--json', '--file', file, ...config]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  const users = queryUsers(config);
  if (users.length !== 1 || users[0].email !== state.email || users[0].role !== 'admin') {
    throw new Error('ตรวจสอบบัญชีผู้ดูแลหลังสร้างไม่สำเร็จ');
  }
  return password;
}

async function verifyDeployment(url, password) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const ready = await fetch(url + '/api/health', {
      redirect: 'error', signal: AbortSignal.timeout(8000),
    }).then(async (response) => response.ok && (await response.json()).mode === 'self-hosted')
      .catch(() => false);
    if (ready) {
      if (!password) return;
      const login = await fetch(url + '/api/auth/login', {
        redirect: 'error', signal: AbortSignal.timeout(10000), method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: state.email, password }),
      });
      if (login.ok) {
        const { user } = await login.json();
        const session = login.headers.get('Set-Cookie')?.split(';', 1)[0];
        if (user?.role !== 'admin' || user.email !== state.email || !session) {
          throw new Error('ตรวจสอบบัญชีผู้ดูแลบนเว็บไม่สำเร็จ');
        }
        await fetch(url + '/api/auth/logout', {
          redirect: 'error', signal: AbortSignal.timeout(8000), method: 'POST', headers: { Cookie: session },
        }).catch(() => {});
        return;
      }
    }
    await pause(1500);
  }
  throw new Error(`ยังตรวจสอบการทำงานของเว็บไม่ได้ เปิด ${url} เพื่อตรวจสอบ หรือรันคำสั่งเดิมอีกครั้ง`);
}

async function main() {
  const database = state.worker + '-db';
  const bucket = state.worker + '-receipts';
  if (state.url) {
    await verifyDeployment(state.url);
    console.log(`ติดตั้งไว้แล้ว: ${state.url}\nโฟลเดอร์: ${project}`);
    return;
  }

  if (!existsSync(wranglerPath)) {
    console.log('กำลังติดตั้ง dependencies...');
    npm(['ci', '--no-fund']);
  }
  if (!state.account && !(await selectAccount(bucket, database))) {
    console.log('ยกเลิกแล้ว ยังไม่ได้สร้างทรัพยากร Cloudflare');
    return;
  }

  console.log('กำลัง build ClearSlip...');
  npm(['run', 'build']);
  provision(database, bucket);
  const config = ['--config', configName];
  console.log('กำลังสร้างตาราง D1...');
  wrangler(['d1', 'migrations', 'apply', 'DB', '--remote', ...config]);
  const password = await createAdmin(config);

  console.log('กำลัง deploy ClearSlip...');
  const deployment = wrangler(['deploy', ...config]);
  const url = deployment.stdout.match(/https:\/\/[a-z0-9.-]+\.workers\.dev\b/g)?.find(validUrl);
  if (!url) {
    console.log(deployment.stdout.trim());
    throw new Error('Wrangler ไม่ได้คืน URL ของ Worker ให้เปิดโดเมน workers.dev ในบัญชี Cloudflare แล้วรันใหม่');
  }
  await verifyDeployment(url, password);
  state.url = url;
  saveState();
  console.log(`\nติดตั้งสำเร็จ: ${url}\nบัญชีผู้ดูแล: ${state.email}\nโฟลเดอร์: ${project}`);
}

let lock;
try {
  if (!/^clearslip-[0-9a-f]{12}$/.test(state.worker) ||
      (state.account && (!accountPattern.test(state.account) || !emailPattern.test(state.email ?? ''))) ||
      (state.url && (!state.account || !validUrl(state.url)))) {
    throw new Error('ข้อมูลการติดตั้งที่บันทึกไว้ไม่ถูกต้อง');
  }
  if (!existsSync(statePath)) {
    if (existsSync(project)) throw new Error(`มีโฟลเดอร์ ${project} อยู่แล้ว กรุณาย้ายออกก่อนติดตั้งใหม่`);
    mkdirSync(dirname(project), { recursive: true });
    mkdirSync(project);
    for (const entry of ['migrations', 'public', 'src', 'worker', 'docs', 'scripts', 'index.html',
      'LICENSE', 'README.md', 'package.json', 'package-lock.json', 'tsconfig.json',
      'vite.config.ts', 'wrangler.jsonc', 'wrangler.demo.example.jsonc', '.dev.vars.example', '.gitignore']) {
      cpSync(join(source, entry), join(project, entry), { recursive: true, errorOnExist: true, force: false });
    }
    saveState();
  }
  lock = openSync(lockPath, 'wx', 0o600);
  const releaseLock = () => {
    if (lock === undefined) return;
    closeSync(lock);
    lock = undefined;
    rmSync(lockPath, { force: true });
  };
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      releaseLock();
      process.exit(signal === 'SIGINT' ? 130 : 143);
    });
  }
  try {
    await main();
  } finally {
    releaseLock();
  }
} catch (error) {
  console.error(lock === undefined && existsSync(lockPath) && error.code === 'EEXIST'
    ? 'กำลังติดตั้งในโฟลเดอร์นี้อยู่ หากไม่มีโปรแกรมติดตั้งทำงาน ให้ลบ .clearslip-install.lock แล้วลองใหม่'
    : error.message);
  console.error('ถ้าหยุดกลางทาง ให้รันคำสั่งเดิมเพื่อทำต่อ');
  process.exitCode = 1;
}
