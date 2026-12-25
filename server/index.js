import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  db,
  initDatabase,
  reopenDatabase,
  switchDatabase,
  getActiveDbPath,
  DATA_DIR,
  COMPANIES_DIR,
  DB_PATH,
  DEFAULT_BACKUP_DIR,
  ROOT_DIR,
} from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
initDatabase();

// ---------------- MULTI-COMPANY / BUSINESS ACCOUNT REGISTRY ----------------
const COMPANIES_FILE = path.join(DATA_DIR, 'companies.json');

function loadCompaniesRegistry() {
  let reg = null;
  if (fs.existsSync(COMPANIES_FILE)) {
    try {
      reg = JSON.parse(fs.readFileSync(COMPANIES_FILE, 'utf8'));
    } catch {
      reg = null;
    }
  }
  if (!reg || !Array.isArray(reg.companies) || reg.companies.length === 0) {
    let defaultName = 'Shree Swarna Jewellers';
    try {
      const row = db.prepare("SELECT value FROM settings WHERE key = 'shopName'").get();
      if (row?.value) defaultName = row.value;
    } catch {
      // ignore
    }
    reg = {
      activeCompanyId: 'default',
      companies: [
        {
          id: 'default',
          name: defaultName,
          city: '',
          tagline: 'Primary Business',
          dbFile: path.basename(DB_PATH),
          createdAt: new Date().toISOString(),
        },
      ],
    };
    fs.writeFileSync(COMPANIES_FILE, JSON.stringify(reg, null, 2), 'utf8');
  }
  return reg;
}

function saveCompaniesRegistry(reg) {
  fs.writeFileSync(COMPANIES_FILE, JSON.stringify(reg, null, 2), 'utf8');
}

function resolveCompanyDbPath(company) {
  if (!company) return DB_PATH;
  if (company.id === 'default' || company.dbFile === path.basename(DB_PATH)) return DB_PATH;
  return path.join(COMPANIES_DIR, path.basename(company.dbFile));
}

function safeCompanySlug(name) {
  const base = String(name || 'business')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'business';
  return `${base}-${Date.now().toString(36).slice(-4)}`;
}

// Re-open the last active company on server restart
const initialRegistry = loadCompaniesRegistry();
const initialCompany = initialRegistry.companies.find((c) => c.id === initialRegistry.activeCompanyId) || initialRegistry.companies[0];
if (initialCompany && resolveCompanyDbPath(initialCompany) !== getActiveDbPath()) {
  switchDatabase(resolveCompanyDbPath(initialCompany));
}

const app = express();
const PORT = Number(process.env.PORT || 3456);

const UPLOADS_DIR = path.join(path.dirname(DB_PATH), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
app.use(express.json({ limit: '25mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

const ownerSessions = new Map();

function hasOwnerPin() {
  return Boolean(getSetting('ownerPinHash', ''));
}

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32).toString('hex');
}

function isOwnerTokenValid(req) {
  const token = String(req.headers['x-owner-token'] || '').trim();
  return Boolean(token && ownerSessions.has(token));
}

function requireOwnerIfPinSet(req, res, next) {
  if (!hasOwnerPin() || isOwnerTokenValid(req)) return next();
  return res.status(401).json({ error: 'Owner PIN required for this action. Unlock Owner Mode from the top bar.' });
}

function xmlEscape(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const obj = {};
  for (const r of rows) {
    if (r.key === 'ownerPinHash' || r.key === 'ownerPinSalt') continue;
    obj[r.key] = r.value;
  }
  obj.hasOwnerPin = hasOwnerPin() ? 'true' : 'false';
  return obj;
}

function round3(n) {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const iface of Object.values(nets)) {
    for (const cfg of iface || []) {
      if (cfg.family === 'IPv4' && !cfg.internal) {
        ips.push(cfg.address);
      }
    }
  }
  return ips;
}

function localDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function nextSequenceNo(table, col, prefixWithDash, padLen = 4, minStart = 1) {
  const rows = db.prepare(`SELECT ${col} AS code FROM ${table} WHERE ${col} LIKE ?`).all(`${prefixWithDash}%`);
  let maxNum = minStart - 1;
  for (const r of rows) {
    const suffix = String(r.code || '').slice(prefixWithDash.length);
    const num = parseInt(suffix, 10);
    if (Number.isFinite(num) && num > maxNum) maxNum = num;
  }
  return `${prefixWithDash}${String(maxNum + 1).padStart(padLen, '0')}`;
}

function exportAllDataAsObject() {
  const tables = [
    'settings',
    'metal_rates',
    'metal_rate_history',
    'inventory_folders',
    'inventory',
    'customers',
    'customer_reminders',
    'invoices',
    'invoice_items',
    'invoice_payments',
    'credit_notes',
    'credit_note_items',
    'old_gold_stock',
    'stock_takes',
    'stock_take_items',
    'suppliers',
    'purchases',
    'karigars',
    'repairs_orders',
    'schemes',
    'scheme_installments',
    'ledger_transactions',
    'cashbook_entries',
    'metal_ledger_entries',
    'bank_accounts',
    'tally_accounts',
  ];
  const payload = {
    app: 'JewelFlow ERP',
    version: 1,
    exportedAt: new Date().toISOString(),
    tables: {},
  };
  for (const t of tables) {
    payload.tables[t] = db.prepare(`SELECT * FROM ${t}`).all();
  }
  return payload;
}

function createBackupSnapshot(reason = 'manual') {
  const syncDir = getSetting('syncFolder', DEFAULT_BACKUP_DIR) || DEFAULT_BACKUP_DIR;
  fs.mkdirSync(syncDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '');

  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');

  const activeCompId = loadCompaniesRegistry().activeCompanyId || 'default';
  const safeComp = activeCompId.replace(/[^a-zA-Z0-9_-]/g, '');
  const dbBackupName = `jewelflow-${safeComp}-${safeReason}-${stamp}.db`;
  const jsonBackupName = `jewelflow-${safeComp}-${safeReason}-${stamp}.json`;

  const dbDest = path.join(syncDir, dbBackupName);
  const jsonDest = path.join(syncDir, jsonBackupName);

  fs.copyFileSync(getActiveDbPath(), dbDest);
  fs.writeFileSync(jsonDest, JSON.stringify(exportAllDataAsObject(), null, 2), 'utf8');

  if (fs.existsSync(UPLOADS_DIR)) {
    const imgFiles = fs.readdirSync(UPLOADS_DIR);
    if (imgFiles.length > 0) {
      const imgDestDir = path.join(syncDir, 'uploads');
      fs.mkdirSync(imgDestDir, { recursive: true });
      for (const img of imgFiles) {
        try {
          const srcImg = path.join(UPLOADS_DIR, img);
          const dstImg = path.join(imgDestDir, img);
          if (!fs.existsSync(dstImg)) fs.copyFileSync(srcImg, dstImg);
        } catch {
          // ignore individual copy issue
        }
      }
    }
  }

  // Keep auto-backups tidy (retain up to 30 auto .db + 30 auto .json per company prefix)
  if (safeReason.startsWith('auto')) {
    const files = fs.readdirSync(syncDir)
      .filter((f) => f.startsWith(`jewelflow-${activeCompId}-auto-`) || f.startsWith('jewelflow-auto-'))
      .sort()
      .reverse();
    const toDelete = files.slice(60);
    for (const f of toDelete) {
      try {
        fs.unlinkSync(path.join(syncDir, f));
      } catch {
        // ignore cleanup errors
      }
    }
  }

  return { syncDir, dbBackupName, jsonBackupName };
}

function autoBackupIfEnabled(reason = 'auto') {
  try {
    if (getSetting('autoBackup', 'true') === 'true') {
      createBackupSnapshot(reason);
    }
  } catch (err) {
    console.error('Auto backup failed:', err.message);
  }
}

function restoreFromObject(payload) {
  if (!payload || !payload.tables || typeof payload.tables !== 'object') {
    throw new Error('Invalid backup format: missing tables object.');
  }
  // Safety snapshot before overwriting
  createBackupSnapshot('pre-restore');

  const orderedTables = [
    'settings',
    'metal_rates',
    'metal_rate_history',
    'suppliers',
    'karigars',
    'customers',
    'customer_reminders',
    'inventory_folders',
    'inventory',
    'invoices',
    'invoice_items',
    'invoice_payments',
    'credit_notes',
    'credit_note_items',
    'old_gold_stock',
    'stock_takes',
    'stock_take_items',
    'purchases',
    'repairs_orders',
    'schemes',
    'scheme_installments',
    'ledger_transactions',
    'cashbook_entries',
    'metal_ledger_entries',
    'bank_accounts',
    'tally_accounts',
  ];

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE;');
  try {
    for (const t of [...orderedTables].reverse()) {
      db.exec(`DELETE FROM ${t};`);
    }
    for (const t of orderedTables) {
      const rows = payload.tables[t];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const validCols = new Set(db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name));
      const cols = Object.keys(rows[0]).filter((c) => validCols.has(c));
      if (cols.length === 0) continue;
      const placeholders = cols.map(() => '?').join(', ');
      const stmt = db.prepare(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${placeholders})`);
      for (const row of rows) {
        stmt.run(...cols.map((c) => row[c] ?? null));
      }
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

// ---------------- SYSTEM ----------------
app.get('/api/system/info', (req, res) => {
  res.json({
    ok: true,
    port: PORT,
    lanAddresses: getLanAddresses(),
    dbPath: getActiveDbPath(),
    syncFolder: getSetting('syncFolder', DEFAULT_BACKUP_DIR),
  });
});

// ---------------- SETTINGS ----------------
app.get('/api/settings', (req, res) => {
  res.json(getAllSettings());
});

app.put('/api/settings', (req, res) => {
  const updates = req.body || {};
  if (hasOwnerPin() && !isOwnerTokenValid(req)) {
    return res.status(401).json({ error: 'Owner PIN required to change settings.' });
  }
  const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(updates)) {
    if (k === 'ownerPinHash' || k === 'ownerPinSalt' || k === 'hasOwnerPin') continue;
    stmt.run(k, String(v ?? ''));
  }
  res.json(getAllSettings());
});

// ---------------- MULTI-COMPANY / BUSINESS ACCOUNTS API ----------------
app.get('/api/companies', (req, res) => {
  const reg = loadCompaniesRegistry();
  res.json(reg);
});

app.post('/api/companies', (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Business name is required.' });
  const city = String(b.city || '').trim();
  const tagline = String(b.tagline || '').trim();
  const copyRates = b.copyRates !== false;

  const currentRates = copyRates ? db.prepare('SELECT * FROM metal_rates').all() : [];
  const reg = loadCompaniesRegistry();
  const id = safeCompanySlug(name);
  const dbFile = `${id}.db`;
  const targetPath = path.join(COMPANIES_DIR, dbFile);

  const company = {
    id,
    name,
    city,
    tagline: tagline || 'BIS Hallmarked Jewellery',
    dbFile,
    createdAt: new Date().toISOString(),
  };

  switchDatabase(targetPath, { skipDemoSeed: true });
  const setKv = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  setKv.run('shopName', name);
  if (tagline) setKv.run('tagline', tagline);
  if (city) setKv.run('address', city);
  if (copyRates && currentRates.length > 0) {
    const upRate = db.prepare(`
      INSERT INTO metal_rates (metal_code, metal_label, metal_group, purity_percent, rate_per_10g, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(metal_code) DO UPDATE SET rate_per_10g = excluded.rate_per_10g, updated_at = excluded.updated_at
    `);
    const now = new Date().toISOString();
    for (const r of currentRates) {
      upRate.run(r.metal_code, r.metal_label, r.metal_group, r.purity_percent, r.rate_per_10g, now);
    }
  }

  reg.companies.push(company);
  reg.activeCompanyId = id;
  saveCompaniesRegistry(reg);
  ownerSessions.clear();

  res.status(201).json({ company, activeCompanyId: id, companies: reg.companies });
});

app.post('/api/companies/select', (req, res) => {
  const { companyId } = req.body || {};
  const reg = loadCompaniesRegistry();
  const target = reg.companies.find((c) => c.id === companyId);
  if (!target) return res.status(404).json({ error: 'Business account not found.' });
  const targetPath = resolveCompanyDbPath(target);
  if (targetPath !== getActiveDbPath()) {
    switchDatabase(targetPath);
  }
  reg.activeCompanyId = target.id;
  saveCompaniesRegistry(reg);
  ownerSessions.clear();
  res.json({ company: target, activeCompanyId: target.id, companies: reg.companies });
});

app.put('/api/companies/:id', (req, res) => {
  const { id } = req.params;
  const reg = loadCompaniesRegistry();
  const target = reg.companies.find((c) => c.id === id);
  if (!target) return res.status(404).json({ error: 'Business account not found.' });
  const b = req.body || {};
  if (b.name !== undefined) target.name = String(b.name).trim() || target.name;
  if (b.city !== undefined) target.city = String(b.city).trim();
  if (b.tagline !== undefined) target.tagline = String(b.tagline).trim();
  saveCompaniesRegistry(reg);
  if (reg.activeCompanyId === target.id && b.name) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('shopName', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(target.name);
  }
  res.json({ company: target, companies: reg.companies });
});

app.delete('/api/companies/:id', (req, res) => {
  const { id } = req.params;
  const reg = loadCompaniesRegistry();
  if (reg.companies.length <= 1) {
    return res.status(400).json({ error: 'At least one business account must remain.' });
  }
  const idx = reg.companies.findIndex((c) => c.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Business account not found.' });
  const target = reg.companies[idx];
  if (reg.activeCompanyId === id) {
    return res.status(400).json({ error: 'Switch to another business before deleting the active one.' });
  }
  const dbFile = resolveCompanyDbPath(target);
  if (fs.existsSync(dbFile)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    try {
      fs.copyFileSync(dbFile, path.join(DEFAULT_BACKUP_DIR, `deleted-${target.id}-${stamp}.db`));
      fs.unlinkSync(dbFile);
    } catch {
      // ignore cleanup error
    }
  }
  reg.companies.splice(idx, 1);
  saveCompaniesRegistry(reg);
  res.json({ ok: true, companies: reg.companies });
});

// ---------------- AUTH / OWNER PIN ROLE LOCK ----------------
app.get('/api/auth/status', (req, res) => {
  const pinSet = hasOwnerPin();
  const isOwner = !pinSet || isOwnerTokenValid(req);
  res.json({ hasPin: pinSet, isOwner, role: isOwner ? 'OWNER' : 'STAFF' });
});

app.post('/api/auth/set-pin', (req, res) => {
  const { pin = '', current_pin = '' } = req.body || {};
  const cleanPin = String(pin).trim();
  if (cleanPin.length < 4 || cleanPin.length > 12) {
    return res.status(400).json({ error: 'PIN must be 4 to 12 characters.' });
  }
  if (hasOwnerPin() && !isOwnerTokenValid(req)) {
    const salt = getSetting('ownerPinSalt', '');
    const savedHash = getSetting('ownerPinHash', '');
    const checkHash = hashPin(current_pin, salt);
    if (!salt || !savedHash || !crypto.timingSafeEqual(Buffer.from(savedHash, 'hex'), Buffer.from(checkHash, 'hex'))) {
      return res.status(401).json({ error: 'Current Owner PIN is incorrect.' });
    }
  }
  const newSalt = crypto.randomBytes(16).toString('hex');
  const newHash = hashPin(cleanPin, newSalt);
  const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  stmt.run('ownerPinSalt', newSalt);
  stmt.run('ownerPinHash', newHash);
  const token = crypto.randomBytes(24).toString('hex');
  ownerSessions.clear();
  ownerSessions.set(token, Date.now());
  autoBackupIfEnabled('auto');
  res.json({ ok: true, hasPin: true, isOwner: true, role: 'OWNER', token });
});

app.post('/api/auth/verify-pin', (req, res) => {
  const { pin = '' } = req.body || {};
  if (!hasOwnerPin()) {
    return res.json({ ok: true, hasPin: false, isOwner: true, role: 'OWNER', token: '' });
  }
  const salt = getSetting('ownerPinSalt', '');
  const savedHash = getSetting('ownerPinHash', '');
  const checkHash = hashPin(pin, salt);
  const valid = salt && savedHash && crypto.timingSafeEqual(Buffer.from(savedHash, 'hex'), Buffer.from(checkHash, 'hex'));
  if (!valid) {
    return res.status(401).json({ error: 'Incorrect Owner PIN.' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  ownerSessions.set(token, Date.now());
  res.json({ ok: true, hasPin: true, isOwner: true, role: 'OWNER', token });
});

app.post('/api/auth/lock-staff', (req, res) => {
  const token = String(req.headers['x-owner-token'] || '').trim();
  if (token) ownerSessions.delete(token);
  res.json({ ok: true, hasPin: hasOwnerPin(), isOwner: !hasOwnerPin(), role: hasOwnerPin() ? 'STAFF' : 'OWNER' });
});

app.post('/api/auth/clear-pin', requireOwnerIfPinSet, (req, res) => {
  db.prepare("DELETE FROM settings WHERE key IN ('ownerPinHash', 'ownerPinSalt')").run();
  ownerSessions.clear();
  autoBackupIfEnabled('auto');
  res.json({ ok: true, hasPin: false, isOwner: true, role: 'OWNER' });
});

// ---------------- PHOTO UPLOADS (LOCAL DISK) ----------------
app.post('/api/uploads/photo', (req, res) => {
  try {
    const { dataUrl = '', label = 'item' } = req.body || {};
    const m = String(dataUrl).match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/i);
    if (!m) return res.status(400).json({ error: 'Please upload a PNG, JPG, or WEBP image.' });
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'Image must be smaller than 5 MB.' });
    }
    const safeLabel = String(label || 'item').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'item';
    const filename = `${safeLabel}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), buf);
    res.status(201).json({ path: `/uploads/${filename}`, filename });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------------- METAL RATES & PRICE HISTORY ----------------
app.get('/api/rates', (req, res) => {
  res.json(db.prepare('SELECT * FROM metal_rates ORDER BY id ASC').all());
});

app.put('/api/rates', (req, res) => {
  const { rates, recorded_date, notes = 'Rate board update' } = req.body || {};
  if (!Array.isArray(rates)) {
    return res.status(400).json({ error: 'rates array required' });
  }
  const now = new Date().toISOString();
  const dateStr = recorded_date || now.slice(0, 10);
  const existingRows = db.prepare('SELECT * FROM metal_rates').all();
  const existingMap = new Map(existingRows.map((x) => [x.metal_code, x]));

  const stmt = db.prepare('UPDATE metal_rates SET rate_per_10g = ?, updated_at = ? WHERE metal_code = ?');
  const histStmt = db.prepare(`
    INSERT INTO metal_rate_history (metal_code, metal_label, metal_group, rate_per_10g, recorded_date, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const r of rates) {
    const newRate = Number(r.rate_per_10g) || 0;
    const prev = existingMap.get(r.metal_code);
    stmt.run(newRate, now, r.metal_code);
    if (prev && Number(prev.rate_per_10g) !== newRate) {
      histStmt.run(prev.metal_code, prev.metal_label, prev.metal_group, newRate, dateStr, notes, now);
    }
  }
  res.json(db.prepare('SELECT * FROM metal_rates ORDER BY id ASC').all());
});

app.get('/api/rates/history', (req, res) => {
  const { metal_code = 'ALL' } = req.query;
  let sql = 'SELECT * FROM metal_rate_history';
  const params = [];
  if (metal_code && metal_code !== 'ALL') {
    sql += ' WHERE metal_code = ?';
    params.push(metal_code);
  }
  sql += ' ORDER BY recorded_date DESC, id DESC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/rates/history', (req, res) => {
  const b = req.body || {};
  const rateRow = db.prepare('SELECT * FROM metal_rates WHERE metal_code = ?').get(b.metal_code);
  const now = new Date().toISOString();
  const info = db.prepare(`
    INSERT INTO metal_rate_history (metal_code, metal_label, metal_group, rate_per_10g, recorded_date, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    b.metal_code || 'GOLD_22K',
    b.metal_label || rateRow?.metal_label || b.metal_code || 'Gold',
    b.metal_group || rateRow?.metal_group || 'GOLD',
    Number(b.rate_per_10g) || 0,
    b.recorded_date || now.slice(0, 10),
    b.notes || 'Logged rate',
    now
  );
  res.status(201).json(db.prepare('SELECT * FROM metal_rate_history WHERE id = ?').get(info.lastInsertRowid));
});

app.delete('/api/rates/history/:id', (req, res) => {
  db.prepare('DELETE FROM metal_rate_history WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

function computeStockFineSummary() {
  const liveRates = db.prepare('SELECT * FROM metal_rates').all();
  const rateMap = new Map(liveRates.map((r) => [r.metal_code, Number(r.rate_per_10g)]));
  const gold24Rate = rateMap.get('GOLD_24K') || 78500;
  const silver999Rate = rateMap.get('SILVER_999') || 960;

  const stockRows = db.prepare("SELECT * FROM inventory WHERE status = 'IN_STOCK'").all();
  const gold = { pcs: 0, grossWeight: 0, netWeight: 0, fineWeight: 0, ratePer10g: gold24Rate, currentValue: 0 };
  const silver = { pcs: 0, grossWeight: 0, netWeight: 0, fineWeight: 0, ratePer10g: silver999Rate, currentValue: 0 };
  const byPurityMap = new Map();

  for (const st of stockRows) {
    const isSilver = st.metal_group === 'SILVER';
    const pcs = st.quantity !== undefined && st.quantity !== null ? Math.max(0, Number(st.quantity) || 0) : 1;
    const grossWt = Number(st.gross_weight) || 0;
    const netWt = Number(st.net_weight) || 0;
    const purity = Number(st.purity_percent) || 0;
    const fineWt = netWt * (purity / 100);
    const fineRate10g = isSilver ? silver999Rate : gold24Rate;
    const val = (fineWt * fineRate10g) / 10;

    const bucket = isSilver ? silver : gold;
    bucket.pcs += pcs;
    bucket.grossWeight += grossWt;
    bucket.netWeight += netWt;
    bucket.fineWeight += fineWt;
    bucket.currentValue += val;

    const key = `${st.metal_group}_${purity}`;
    if (!byPurityMap.has(key)) {
      byPurityMap.set(key, {
        metal_group: st.metal_group,
        purity_percent: purity,
        pcs: 0,
        grossWeight: 0,
        netWeight: 0,
        fineWeight: 0,
        currentValue: 0,
      });
    }
    const row = byPurityMap.get(key);
    row.pcs += pcs;
    row.grossWeight += grossWt;
    row.netWeight += netWt;
    row.fineWeight += fineWt;
    row.currentValue += val;
  }

  for (const b of [gold, silver]) {
    b.grossWeight = round3(b.grossWeight);
    b.netWeight = round3(b.netWeight);
    b.fineWeight = round3(b.fineWeight);
    b.currentValue = round2(b.currentValue);
  }

  const byPurity = Array.from(byPurityMap.values())
    .map((r) => ({
      ...r,
      grossWeight: round3(r.grossWeight),
      netWeight: round3(r.netWeight),
      fineWeight: round3(r.fineWeight),
      currentValue: round2(r.currentValue),
    }))
    .sort((a, b) => {
      if (a.metal_group !== b.metal_group) return a.metal_group === 'GOLD' ? -1 : 1;
      return b.purity_percent - a.purity_percent;
    });

  return {
    gold,
    silver,
    byPurity,
    totalValue: round2(gold.currentValue + silver.currentValue),
  };
}

// ---------------- DASHBOARD ----------------
app.get('/api/dashboard', (req, res) => {
  const today = localDateStr();
  const in3 = localDateStr(new Date(Date.now() + 3 * 86400000));
  const in7 = localDateStr(new Date(Date.now() + 7 * 86400000));
  const deadDays = Math.max(1, Number(getSetting('deadStockDays', '90')) || 90);
  const deadCutoff = localDateStr(new Date(Date.now() - deadDays * 86400000));
  const rates = db.prepare('SELECT * FROM metal_rates ORDER BY id ASC').all();

  const todayTax = db.prepare(`
    SELECT COALESCE(SUM(grand_total), 0) as total, COUNT(*) as count
    FROM invoices WHERE bill_date = ? AND bill_type = 'TAX_INVOICE' AND status != 'VOIDED'
  `).get(today);

  const todayEst = db.prepare(`
    SELECT COALESCE(SUM(grand_total), 0) as total, COUNT(*) as count
    FROM invoices WHERE bill_date = ? AND bill_type = 'ESTIMATE' AND status != 'VOIDED'
  `).get(today);

  const stockSummary = db.prepare(`
    SELECT metal_group, COUNT(*) as items, COALESCE(SUM(gross_weight), 0) as gross, COALESCE(SUM(net_weight), 0) as net
    FROM inventory WHERE status = 'IN_STOCK' GROUP BY metal_group
  `).all();
  const stockFine = computeStockFineSummary();

  const udhaarTotal = db.prepare('SELECT COALESCE(SUM(udhaar_balance), 0) as total, COUNT(*) as count FROM customers WHERE udhaar_balance > 0').get();
  const udhaarList = db.prepare('SELECT * FROM customers WHERE udhaar_balance > 0 ORDER BY udhaar_balance DESC LIMIT 6').all();

  const pendingRepairs = db.prepare(`
    SELECT * FROM repairs_orders WHERE status IN ('PENDING', 'WITH_KARIGAR', 'READY') ORDER BY due_date ASC LIMIT 6
  `).all();

  const activeSchemes = db.prepare(`
    SELECT COUNT(*) as count, COALESCE(SUM(total_deposited), 0) as total FROM schemes WHERE status = 'ACTIVE'
  `).get();

  const recentBills = db.prepare(`
    SELECT * FROM invoices WHERE status != 'VOIDED' ORDER BY id DESC LIMIT 6
  `).all();

  const upcomingReminders = db.prepare(`
    SELECT r.*, c.name as customer_name, c.phone as customer_phone
    FROM customer_reminders r
    JOIN customers c ON c.id = r.customer_id
    WHERE r.status = 'PENDING' AND r.reminder_date <= ?
    ORDER BY r.reminder_date ASC LIMIT 8
  `).all(in7);

  const expiringBookings = db.prepare(`
    SELECT id, bill_no, customer_name, customer_phone, booked_until_date, total_paid
    FROM invoices
    WHERE bill_type = 'ADVANCE_BOOKING' AND status != 'VOIDED' AND booking_status != 'DELIVERED' AND booked_until_date != '' AND booked_until_date <= ?
    ORDER BY booked_until_date ASC LIMIT 8
  `).all(in3);

  const overdueRepairs = db.prepare(`
    SELECT id, order_no, customer_name, customer_phone, item_desc, due_date, status
    FROM repairs_orders
    WHERE status IN ('PENDING', 'WITH_KARIGAR', 'READY') AND due_date != '' AND due_date < ?
    ORDER BY due_date ASC LIMIT 8
  `).all(today);

  const deadStockCount = db.prepare(`
    SELECT COUNT(*) as c FROM inventory
    WHERE status = 'IN_STOCK' AND COALESCE(NULLIF(purchase_date, ''), SUBSTR(created_at, 1, 10)) <= ?
  `).get(deadCutoff).c;

  // Live Asset Balances (Cash, Bank, Fine Gold 24K, Fine Silver 999)
  const openCash = Number(getSetting('opening_cash', '0')) || 0;
  const openBank = Number(getSetting('opening_bank', '0')) || 0;
  const openGold = Number(getSetting('opening_gold_fine', '0')) || 0;
  const openSilver = Number(getSetting('opening_silver_fine', '0')) || 0;
  let cashNet = 0, bankNet = 0;
  for (const r of db.prepare('SELECT entry_type, payment_mode, amount FROM cashbook_entries').all()) {
    const sign = r.entry_type === 'INCOME' ? 1 : -1;
    if (String(r.payment_mode || '').toUpperCase() === 'CASH') cashNet += sign * (Number(r.amount) || 0);
    else bankNet += sign * (Number(r.amount) || 0);
  }
  let gold999Net = 0, gold995Net = 0, silverNet = 0;
  for (const r of db.prepare('SELECT metal_group, metal_code, gross_weight, entry_type, weight_fine FROM metal_ledger_entries').all()) {
    const sign = r.entry_type === 'IN' ? 1 : -1;
    if (String(r.metal_group).toUpperCase() === 'SILVER') {
      silverNet += sign * (Number(r.weight_fine) || 0);
    } else if (r.metal_code === 'GOLD_995') {
      gold995Net += sign * (Number(r.gross_weight) || Number(r.weight_fine) || 0);
    } else {
      gold999Net += sign * (Number(r.weight_fine) || 0);
    }
  }
  const openGold995 = Number(getSetting('opening_gold_995', '0')) || 0;
  const bankOpenTotal = openBank + (db.prepare('SELECT COALESCE(SUM(opening_balance), 0) as s FROM bank_accounts').get()?.s || 0);
  const assets = {
    cashClosing: round2(openCash + cashNet),
    bankClosing: round2(bankOpenTotal + bankNet),
    gold999Closing: round3(openGold + gold999Net),
    gold995Closing: round3(openGold995 + gold995Net),
    goldFineClosing: round3(openGold + gold999Net + ((openGold995 + gold995Net) * 0.995)),
    silverFineClosing: round3(openSilver + silverNet),
  };

  res.json({
    today,
    rates,
    todayTax,
    todayEst,
    stockSummary,
    stockFine,
    assets,
    udhaarTotal,
    udhaarList,
    pendingRepairs,
    activeSchemes,
    recentBills,
    alerts: {
      upcomingReminders,
      expiringBookings,
      overdueRepairs,
      deadStockCount,
      deadStockDays: deadDays,
    },
  });
});

app.get('/api/inventory/summary', (req, res) => {
  res.json(computeStockFineSummary());
});

// ---------------- INVENTORY FOLDERS & ITEMS ----------------
function getDescendantFolderIds(rootId, folders) {
  const result = [Number(rootId)];
  const queue = [Number(rootId)];
  while (queue.length > 0) {
    const curr = queue.shift();
    for (const f of folders) {
      if (f.parent_id === curr) {
        result.push(f.id);
        queue.push(f.id);
      }
    }
  }
  return result;
}

app.get('/api/inventory/folders', (req, res) => {
  const folders = db.prepare('SELECT * FROM inventory_folders ORDER BY parent_id ASC, name ASC').all();
  const items = db.prepare("SELECT folder_id, net_weight, status FROM inventory WHERE status = 'IN_STOCK'").all();

  const enriched = folders.map((f) => {
    const ids = new Set(getDescendantFolderIds(f.id, folders));
    let directCount = 0;
    let totalCount = 0;
    let totalNetWeight = 0;
    for (const it of items) {
      if (it.folder_id === f.id) directCount++;
      if (ids.has(it.folder_id)) {
        totalCount++;
        totalNetWeight += Number(it.net_weight) || 0;
      }
    }
    return {
      ...f,
      direct_count: directCount,
      total_count: totalCount,
      total_net_weight: round3(totalNetWeight),
    };
  });
  res.json(enriched);
});

app.post('/api/inventory/folders', (req, res) => {
  const b = req.body || {};
  const name = (b.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Folder name is required' });
  const parentId = b.parent_id ? Number(b.parent_id) : null;
  let metalGroup = b.metal_group || 'ALL';
  if (parentId && metalGroup === 'ALL') {
    const parent = db.prepare('SELECT metal_group FROM inventory_folders WHERE id = ?').get(parentId);
    if (parent && parent.metal_group !== 'ALL') metalGroup = parent.metal_group;
  }
  const info = db.prepare('INSERT INTO inventory_folders (name, parent_id, metal_group, created_at) VALUES (?, ?, ?, ?)')
    .run(name, parentId, metalGroup, new Date().toISOString());
  res.status(201).json(db.prepare('SELECT * FROM inventory_folders WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/inventory/folders/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM inventory_folders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Folder not found' });
  const b = req.body || {};
  const name = (b.name ?? existing.name).trim();
  if (!name) return res.status(400).json({ error: 'Folder name is required' });

  db.prepare('UPDATE inventory_folders SET name = ?, metal_group = ? WHERE id = ?')
    .run(name, b.metal_group ?? existing.metal_group, id);
  // Keep category text synced for items inside this folder
  db.prepare('UPDATE inventory SET category = ? WHERE folder_id = ?').run(name, id);
  res.json(db.prepare('SELECT * FROM inventory_folders WHERE id = ?').get(id));
});

app.delete('/api/inventory/folders/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM inventory_folders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Folder not found' });

  // Move child folders and items up to parent folder so nothing is lost
  db.prepare('UPDATE inventory_folders SET parent_id = ? WHERE parent_id = ?').run(existing.parent_id, id);
  db.prepare('UPDATE inventory SET folder_id = ? WHERE folder_id = ?').run(existing.parent_id, id);
  db.prepare('DELETE FROM inventory_folders WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.get('/api/inventory', (req, res) => {
  const { q = '', metal = 'ALL', status = 'ALL', folder_id = 'ALL', recursive = 'true' } = req.query;
  let sql = 'SELECT * FROM inventory WHERE 1=1';
  const params = [];
  if (metal && metal !== 'ALL') {
    sql += ' AND metal_group = ?';
    params.push(metal);
  }
  if (status && status !== 'ALL') {
    sql += ' AND status = ?';
    params.push(status);
  }
  if (folder_id === 'UNFILED') {
    sql += ' AND folder_id IS NULL';
  } else if (folder_id && folder_id !== 'ALL') {
    if (recursive === 'true') {
      const folders = db.prepare('SELECT id, parent_id FROM inventory_folders').all();
      const ids = getDescendantFolderIds(Number(folder_id), folders);
      sql += ` AND folder_id IN (${ids.map(() => '?').join(',')})`;
      params.push(...ids);
    } else {
      sql += ' AND folder_id = ?';
      params.push(Number(folder_id));
    }
  }
  if (q) {
    sql += ' AND (tag_code LIKE ? OR name LIKE ? OR category LIKE ? OR huid LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  sql += ' ORDER BY id DESC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/inventory', (req, res) => {
  const b = req.body || {};
  const now = new Date().toISOString();
  const metalGroup = b.metal_group || 'GOLD';
  const prefix = metalGroup === 'SILVER' ? 'SLV' : 'GLD';
  const autoTag = nextSequenceNo('inventory', 'tag_code', `${prefix}-`, 4, 1001);
  const tagCode = (b.tag_code || autoTag).trim().toUpperCase();

  const gross = Number(b.gross_weight) || 0;
  const stone = Number(b.stone_weight) || 0;
  const net = b.net_weight !== undefined && b.net_weight !== '' ? Number(b.net_weight) : round3(Math.max(0, gross - stone));

  const makingType = b.making_type || (metalGroup === 'SILVER' ? 'PER_GRAM' : 'PERCENT');
  const defaultMaking = metalGroup === 'SILVER'
    ? Number(getSetting('defaultSilverMakingPerGram', '25'))
    : Number(getSetting('defaultGoldMakingPct', '12'));
  const makingVal = b.making_value !== undefined && b.making_value !== '' ? Number(b.making_value) : defaultMaking;

  const folderId = b.folder_id ? Number(b.folder_id) : null;
  let categoryName = b.category || 'Other';
  if (folderId) {
    const f = db.prepare('SELECT name FROM inventory_folders WHERE id = ?').get(folderId);
    if (f) categoryName = f.name;
  }

  const purityNum = Number(b.purity_percent) || (metalGroup === 'SILVER' ? 92.5 : 91.6);
  const fineRateNum = Number(b.fine_rate_per_10g) || 0;
  const purchaseRateNum = fineRateNum > 0
    ? round2(fineRateNum * (purityNum / 100))
    : (Number(b.purchase_rate_per_10g) || 0);
  const unitVal = String(b.unit || 'PCS').toUpperCase() === 'PAIR' ? 'PAIR' : 'PCS';
  try {
    const info = db.prepare(`
      INSERT INTO inventory (
        tag_code, name, metal_group, metal_code, category, folder_id, purity_percent, huid,
        unit, quantity, gross_weight, stone_weight, net_weight, making_type, making_value,
        stone_charge, wastage_received_pct, purchase_rate_per_10g, fine_rate_per_10g, purchase_date,
        status, supplier_id, photo_path, notes, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      tagCode,
      b.name || 'Unnamed Jewellery Item',
      metalGroup,
      b.metal_code || (metalGroup === 'SILVER' ? 'SILVER_925' : 'GOLD_22K'),
      categoryName,
      folderId,
      purityNum,
      String(b.huid || '').trim(),
      unitVal,
      Math.max(1, Number(b.quantity) || 1),
      round3(gross),
      round3(stone),
      round3(net),
      makingType,
      Number(makingVal),
      Number(b.stone_charge) || 0,
      Number(b.wastage_received_pct) || 0,
      purchaseRateNum,
      fineRateNum,
      b.purchase_date || localDateStr(),
      b.status || 'IN_STOCK',
      b.supplier_id || null,
      b.photo_path || '',
      b.notes || '',
      now,
      now
    );
    const created = db.prepare('SELECT * FROM inventory WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/inventory/:id', (req, res) => {
  const { id } = req.params;
  const b = req.body || {};
  const existing = db.prepare('SELECT * FROM inventory WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Item not found' });

  const gross = b.gross_weight !== undefined ? Number(b.gross_weight) : existing.gross_weight;
  const stone = b.stone_weight !== undefined ? Number(b.stone_weight) : existing.stone_weight;
  const net = b.net_weight !== undefined && b.net_weight !== '' ? Number(b.net_weight) : round3(Math.max(0, gross - stone));

  const folderId = b.folder_id !== undefined ? (b.folder_id ? Number(b.folder_id) : null) : existing.folder_id;
  let categoryName = b.category ?? existing.category;
  if (b.folder_id !== undefined && folderId) {
    const f = db.prepare('SELECT name FROM inventory_folders WHERE id = ?').get(folderId);
    if (f) categoryName = f.name;
  }

  const nextPurity = Number(b.purity_percent ?? existing.purity_percent);
  const nextFineRate = Number(b.fine_rate_per_10g ?? existing.fine_rate_per_10g ?? 0);
  const nextPurchaseRate = b.fine_rate_per_10g !== undefined && Number(b.fine_rate_per_10g) > 0
    ? round2(Number(b.fine_rate_per_10g) * (nextPurity / 100))
    : Number(b.purchase_rate_per_10g ?? existing.purchase_rate_per_10g ?? 0);
  const nextUnit = String(b.unit ?? existing.unit ?? 'PCS').toUpperCase() === 'PAIR' ? 'PAIR' : 'PCS';
  db.prepare(`
    UPDATE inventory SET
      tag_code = ?, name = ?, metal_group = ?, metal_code = ?, category = ?, folder_id = ?,
      purity_percent = ?, huid = ?, unit = ?, quantity = ?, gross_weight = ?, stone_weight = ?, net_weight = ?,
      making_type = ?, making_value = ?, stone_charge = ?, wastage_received_pct = ?,
      purchase_rate_per_10g = ?, fine_rate_per_10g = ?, purchase_date = ?,
      status = ?, photo_path = ?, notes = ?, updated_at = ?
    WHERE id = ?
  `).run(
    (b.tag_code ?? existing.tag_code).trim().toUpperCase(),
    b.name ?? existing.name,
    b.metal_group ?? existing.metal_group,
    b.metal_code ?? existing.metal_code,
    categoryName,
    folderId,
    nextPurity,
    String(b.huid ?? existing.huid).trim(),
    nextUnit,
    Math.max(0, Number(b.quantity ?? existing.quantity ?? 1)),
    round3(gross),
    round3(stone),
    round3(net),
    b.making_type ?? existing.making_type,
    Number(b.making_value ?? existing.making_value),
    Number(b.stone_charge ?? existing.stone_charge),
    Number(b.wastage_received_pct ?? existing.wastage_received_pct),
    nextPurchaseRate,
    nextFineRate,
    b.purchase_date ?? existing.purchase_date ?? '',
    b.status ?? existing.status,
    b.photo_path !== undefined ? String(b.photo_path || '') : (existing.photo_path || ''),
    b.notes ?? existing.notes,
    new Date().toISOString(),
    id
  );
  res.json(db.prepare('SELECT * FROM inventory WHERE id = ?').get(id));
});

app.delete('/api/inventory/:id', (req, res) => {
  db.prepare('DELETE FROM inventory WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ---------------- CUSTOMERS & UDHAAR LEDGER ----------------
function upsertCustomerFromSlip({ customerId = null, name = '', phone = '', address = '', gstin = '', now = new Date().toISOString() }) {
  const cleanName = String(name || '').trim();
  const cleanPhone = String(phone || '').trim();
  const cleanAddr = String(address || '').trim();
  const cleanGstin = String(gstin || '').trim();
  const digits = cleanPhone.replace(/\D+/g, '');

  if (customerId) {
    const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(customerId));
    if (existing) {
      db.prepare('UPDATE customers SET phone = ?, address = ?, gstin = ? WHERE id = ?').run(
        existing.phone || cleanPhone,
        existing.address || cleanAddr,
        existing.gstin || cleanGstin,
        existing.id
      );
      return existing.id;
    }
  }

  if ((!cleanName || cleanName.toLowerCase() === 'walk-in customer') && !digits) {
    return null;
  }

  if (digits.length >= 10) {
    const last10 = digits.slice(-10);
    const allWithPhone = db.prepare("SELECT * FROM customers WHERE TRIM(COALESCE(phone, '')) != ''").all();
    const matched = allWithPhone.find((c) => {
      const cDigits = String(c.phone || '').replace(/\D+/g, '');
      return cDigits.length >= 10 && cDigits.slice(-10) === last10;
    });
    if (matched) {
      db.prepare('UPDATE customers SET name = ?, address = ?, gstin = ? WHERE id = ?').run(
        matched.name && matched.name.toLowerCase() !== 'walk-in customer' ? matched.name : (cleanName || matched.name),
        matched.address || cleanAddr,
        matched.gstin || cleanGstin,
        matched.id
      );
      return matched.id;
    }
  }

  if (cleanName && cleanName.toLowerCase() !== 'walk-in customer') {
    const byName = db.prepare('SELECT * FROM customers WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1').get(cleanName);
    if (byName) {
      db.prepare('UPDATE customers SET phone = ?, address = ?, gstin = ? WHERE id = ?').run(
        byName.phone || cleanPhone,
        byName.address || cleanAddr,
        byName.gstin || cleanGstin,
        byName.id
      );
      return byName.id;
    }
  }

  const finalName = cleanName && cleanName.toLowerCase() !== 'walk-in customer'
    ? cleanName
    : `Customer (${cleanPhone})`;
  const info = db.prepare(`
    INSERT INTO customers (name, phone, address, gstin, created_at) VALUES (?, ?, ?, ?, ?)
  `).run(finalName, cleanPhone, cleanAddr, cleanGstin, now);
  return Number(info.lastInsertRowid);
}

function syncCustomerNextReminder(customerId) {
  const next = db.prepare(`
    SELECT reminder_date, occasion FROM customer_reminders
    WHERE customer_id = ? AND status = 'PENDING'
    ORDER BY reminder_date ASC, id ASC LIMIT 1
  `).get(customerId);
  db.prepare('UPDATE customers SET reminder_date = ?, occasion_label = ? WHERE id = ?')
    .run(next ? next.reminder_date : '', next ? next.occasion : '', customerId);
}

function toPhoneE164(phone) {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function csvCell(val) {
  let str = val === null || val === undefined ? '' : String(val);
  // Neutralize Excel formula injection while leaving pure numbers and phone numbers intact
  if (/^[=+\-@\t\r]/.test(str) && !/^[+-]?\d+(\.\d+)?$/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function queryCustomersList({ q = '', filter = 'ALL' } = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  let sql = `
    SELECT
      c.*,
      (SELECT COUNT(*) FROM customer_reminders r WHERE r.customer_id = c.id AND r.status = 'PENDING') as reminder_count,
      (SELECT r.reminder_date FROM customer_reminders r WHERE r.customer_id = c.id AND r.status = 'PENDING' ORDER BY r.reminder_date ASC, r.id ASC LIMIT 1) as next_reminder_date,
      (SELECT r.occasion FROM customer_reminders r WHERE r.customer_id = c.id AND r.status = 'PENDING' ORDER BY r.reminder_date ASC, r.id ASC LIMIT 1) as next_reminder_occasion,
      (SELECT COUNT(*) FROM invoices i WHERE i.customer_id = c.id AND i.bill_type = 'TAX_INVOICE' AND i.status != 'VOIDED') as invoice_count,
      COALESCE((SELECT ROUND(SUM(i.grand_total), 2) FROM invoices i WHERE i.customer_id = c.id AND i.bill_type = 'TAX_INVOICE' AND i.status != 'VOIDED'), 0) as total_spent
    FROM customers c
    WHERE 1=1
  `;
  const params = [];
  if (q && q.trim()) {
    const like = `%${q.trim()}%`;
    sql += ' AND (c.name LIKE ? OR c.phone LIKE ? OR c.address LIKE ? OR c.notes LIKE ? OR c.tags LIKE ? OR c.occasion_label LIKE ?)';
    params.push(like, like, like, like, like, like);
  }
  if (filter === 'HAS_PHONE') {
    sql += " AND TRIM(COALESCE(c.phone, '')) != ''";
  } else if (filter === 'UDHAAR') {
    sql += ' AND c.udhaar_balance > 0';
  } else if (filter === 'UPCOMING') {
    sql += ' AND EXISTS (SELECT 1 FROM customer_reminders r WHERE r.customer_id = c.id AND r.status = \'PENDING\' AND r.reminder_date >= ? AND r.reminder_date <= ?)';
    params.push(today, in30);
  } else if (filter === 'OVERDUE') {
    sql += ' AND EXISTS (SELECT 1 FROM customer_reminders r WHERE r.customer_id = c.id AND r.status = \'PENDING\' AND r.reminder_date < ?)';
    params.push(today);
  }
  sql += ' ORDER BY c.id DESC';
  return db.prepare(sql).all(...params);
}

// ---------------- CUSTOMERS & CRM ----------------
app.get('/api/customers/export', requireOwnerIfPinSet, (req, res) => {
  const { q = '', filter = 'ALL' } = req.query;
  const rows = queryCustomersList({ q: String(q || ''), filter: String(filter || 'ALL') });
  const header = [
    'Name',
    'Phone',
    'Phone_E164',
    'Address',
    'GSTIN',
    'Tags',
    'Next_Reminder_Date',
    'Next_Occasion',
    'Notes',
    'Total_Spent',
    'Udhaar_Due',
    'Advance_Held',
  ];
  const lines = [header.join(',')];
  for (const c of rows) {
    lines.push([
      c.name,
      c.phone || '',
      toPhoneE164(c.phone),
      c.address || '',
      c.gstin || '',
      c.tags || '',
      c.next_reminder_date || c.reminder_date || '',
      c.next_reminder_occasion || c.occasion_label || '',
      c.notes || '',
      c.total_spent || 0,
      c.udhaar_balance || 0,
      c.advance_balance || 0,
    ].map(csvCell).join(','));
  }
  const csv = `\uFEFF${lines.join('\r\n')}`;
  const dateStamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="jewelflow-customers-${dateStamp}.csv"`);
  res.send(csv);
});

app.get('/api/customers', (req, res) => {
  const { q = '', filter = 'ALL' } = req.query;
  res.json(queryCustomersList({ q: String(q || ''), filter: String(filter || 'ALL') }));
});

app.post('/api/customers', (req, res) => {
  const b = req.body || {};
  const now = new Date().toISOString();
  const remDate = (b.reminder_date || '').trim();
  const occasion = (b.occasion_label || '').trim();
  const info = db.prepare(`
    INSERT INTO customers (name, phone, address, gstin, udhaar_balance, advance_balance, reminder_date, occasion_label, tags, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    (b.name || 'Walk-in Customer').trim(),
    (b.phone || '').trim(),
    (b.address || '').trim(),
    (b.gstin || '').trim(),
    round2(b.udhaar_balance || 0),
    round2(b.advance_balance || 0),
    remDate,
    occasion,
    (b.tags || '').trim(),
    (b.notes || '').trim(),
    now
  );
  const custId = Number(info.lastInsertRowid);
  if (remDate) {
    db.prepare(`
      INSERT INTO customer_reminders (customer_id, reminder_date, occasion, notes, status, created_at)
      VALUES (?, ?, ?, ?, 'PENDING', ?)
    `).run(custId, remDate, occasion || 'Upcoming Function', (b.notes || '').trim(), now);
    syncCustomerNextReminder(custId);
  }
  autoBackupIfEnabled('auto');
  res.status(201).json(queryCustomersList({}).find((x) => x.id === custId));
});

app.put('/api/customers/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Customer not found' });
  const b = req.body || {};
  db.prepare(`
    UPDATE customers SET name = ?, phone = ?, address = ?, gstin = ?, tags = ?, notes = ?, reminder_date = ?, occasion_label = ?
    WHERE id = ?
  `).run(
    b.name !== undefined ? String(b.name).trim() : existing.name,
    b.phone !== undefined ? String(b.phone).trim() : existing.phone,
    b.address !== undefined ? String(b.address).trim() : existing.address,
    b.gstin !== undefined ? String(b.gstin).trim() : existing.gstin,
    b.tags !== undefined ? String(b.tags).trim() : (existing.tags || ''),
    b.notes !== undefined ? String(b.notes).trim() : (existing.notes || ''),
    b.reminder_date !== undefined ? String(b.reminder_date).trim() : (existing.reminder_date || ''),
    b.occasion_label !== undefined ? String(b.occasion_label).trim() : (existing.occasion_label || ''),
    id
  );
  autoBackupIfEnabled('auto');
  res.json(queryCustomersList({}).find((x) => x.id === Number(id)));
});

app.delete('/api/customers/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Customer not found' });
  const invCount = db.prepare('SELECT COUNT(*) as c FROM invoices WHERE customer_id = ?').get(id).c;
  if (invCount > 0) {
    return res.status(403).json({ error: 'Cannot delete a customer with linked bills/bookings. Edit their details instead.' });
  }
  db.prepare('DELETE FROM customer_reminders WHERE customer_id = ?').run(id);
  db.prepare('DELETE FROM customers WHERE id = ?').run(id);
  autoBackupIfEnabled('auto');
  res.json({ deleted: true });
});

app.get('/api/customer-reminders', (req, res) => {
  const { scope = 'PENDING', customer_id = '' } = req.query;
  const today = new Date().toISOString().slice(0, 10);
  let sql = `
    SELECT r.*, c.name as customer_name, c.phone as customer_phone, c.address as customer_address, c.tags as customer_tags
    FROM customer_reminders r
    JOIN customers c ON c.id = r.customer_id
    WHERE 1=1
  `;
  const params = [];
  if (customer_id) {
    sql += ' AND r.customer_id = ?';
    params.push(Number(customer_id));
  }
  if (scope === 'UPCOMING') {
    sql += " AND r.status = 'PENDING' AND r.reminder_date >= ?";
    params.push(today);
  } else if (scope === 'TODAY') {
    sql += " AND r.status = 'PENDING' AND r.reminder_date = ?";
    params.push(today);
  } else if (scope === 'OVERDUE') {
    sql += " AND r.status = 'PENDING' AND r.reminder_date < ?";
    params.push(today);
  } else if (scope === 'DONE') {
    sql += " AND r.status = 'DONE'";
  } else if (scope === 'PENDING') {
    sql += " AND r.status = 'PENDING'";
  }
  sql += " ORDER BY CASE WHEN r.status = 'PENDING' THEN 0 ELSE 1 END, r.reminder_date ASC, r.id ASC";
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/customers/:id/reminders', (req, res) => {
  const custId = Number(req.params.id);
  const cust = db.prepare('SELECT * FROM customers WHERE id = ?').get(custId);
  if (!cust) return res.status(404).json({ error: 'Customer not found' });
  const b = req.body || {};
  const reminderDate = String(b.reminder_date || '').trim();
  const occasion = String(b.occasion || '').trim() || 'Upcoming Function';
  if (!reminderDate) return res.status(400).json({ error: 'Reminder date is required.' });
  const now = new Date().toISOString();
  const info = db.prepare(`
    INSERT INTO customer_reminders (customer_id, reminder_date, occasion, notes, status, created_at)
    VALUES (?, ?, ?, ?, 'PENDING', ?)
  `).run(custId, reminderDate, occasion, String(b.notes || '').trim(), now);
  syncCustomerNextReminder(custId);
  autoBackupIfEnabled('auto');
  res.status(201).json(db.prepare('SELECT * FROM customer_reminders WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/customer-reminders/:id', (req, res) => {
  const remId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM customer_reminders WHERE id = ?').get(remId);
  if (!existing) return res.status(404).json({ error: 'Reminder not found' });
  const b = req.body || {};
  const nextDate = b.reminder_date !== undefined ? String(b.reminder_date).trim() : existing.reminder_date;
  const nextOccasion = b.occasion !== undefined ? String(b.occasion).trim() : existing.occasion;
  const nextNotes = b.notes !== undefined ? String(b.notes).trim() : existing.notes;
  const nextStatus = ['PENDING', 'DONE'].includes(String(b.status || '').toUpperCase())
    ? String(b.status).toUpperCase()
    : existing.status;
  db.prepare(`
    UPDATE customer_reminders SET reminder_date = ?, occasion = ?, notes = ?, status = ?
    WHERE id = ?
  `).run(nextDate, nextOccasion || 'Upcoming Function', nextNotes, nextStatus, remId);
  syncCustomerNextReminder(existing.customer_id);
  autoBackupIfEnabled('auto');
  res.json(db.prepare('SELECT * FROM customer_reminders WHERE id = ?').get(remId));
});

app.delete('/api/customer-reminders/:id', (req, res) => {
  const remId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM customer_reminders WHERE id = ?').get(remId);
  if (!existing) return res.status(404).json({ error: 'Reminder not found' });
  db.prepare('DELETE FROM customer_reminders WHERE id = ?').run(remId);
  syncCustomerNextReminder(existing.customer_id);
  autoBackupIfEnabled('auto');
  res.json({ deleted: true });
});

app.get('/api/customers/:id/ledger', (req, res) => {
  const { id } = req.params;
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  const transactions = db.prepare("SELECT * FROM ledger_transactions WHERE party_type = 'CUSTOMER' AND party_id = ? ORDER BY id DESC").all(id);
  const invoices = db.prepare('SELECT * FROM invoices WHERE customer_id = ? ORDER BY id DESC').all(id);
  res.json({ customer, transactions, invoices });
});

app.post('/api/customers/:id/payment', (req, res) => {
  const { id } = req.params;
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  const { amount, tx_type = 'UDHAAR_PAYMENT', payment_mode = 'CASH', bank_account_id = null, notes = '', tx_date } = req.body || {};
  const amt = round2(amount);
  if (amt <= 0) return res.status(400).json({ error: 'Amount must be greater than 0' });

  const dateStr = tx_date || localDateStr();
  const now = new Date().toISOString();
  const bkId = payment_mode !== 'CASH' && bank_account_id ? Number(bank_account_id) : null;

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (tx_type === 'ADVANCE_DEPOSIT') {
      db.prepare('UPDATE customers SET advance_balance = ROUND(advance_balance + ?, 2) WHERE id = ?').run(amt, id);
    } else {
      const newUdhaar = Math.max(0, round2(customer.udhaar_balance - amt));
      const surplus = Math.max(0, round2(amt - customer.udhaar_balance));
      db.prepare('UPDATE customers SET udhaar_balance = ?, advance_balance = ROUND(advance_balance + ?, 2) WHERE id = ?').run(newUdhaar, surplus, id);

      // Allocate Udhaar recovery FIFO across open TAX_INVOICE rows so invoice balances stay in sync
      let rem = Math.min(amt, round2(customer.udhaar_balance));
      const openInvs = db.prepare(`
        SELECT id, grand_total, total_paid, balance_due
        FROM invoices
        WHERE customer_id = ? AND bill_type = 'TAX_INVOICE' AND status != 'VOIDED' AND balance_due > 0
        ORDER BY bill_date ASC, id ASC
      `).all(id);
      for (const inv of openInvs) {
        if (rem <= 0.005) break;
        const pay = round2(Math.min(rem, Number(inv.balance_due) || 0));
        if (pay <= 0) continue;
        const nextDue = Math.max(0, round2((Number(inv.balance_due) || 0) - pay));
        const nextPaid = round2((Number(inv.total_paid) || 0) + pay);
        const nextStatus = nextDue <= 0.01 ? 'PAID' : 'PARTIAL';
        db.prepare('UPDATE invoices SET total_paid = ?, balance_due = ?, status = ? WHERE id = ?')
          .run(nextPaid, nextDue, nextStatus, inv.id);
        rem = round2(rem - pay);
      }
    }

    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('CUSTOMER', id, customer.name, tx_type, amt, payment_mode, '', dateStr, notes, now);

    db.prepare(`
      INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, entry_date, reference_no, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('INCOME', tx_type === 'ADVANCE_DEPOSIT' ? 'Customer Advance' : 'Udhaar Recovery', amt, payment_mode, bkId, dateStr, customer.name, notes || `Payment from ${customer.name}`, now);

    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json(db.prepare('SELECT * FROM customers WHERE id = ?').get(id));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

function buildFullInvoice(id) {
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) return null;
  const items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC').all(inv.id);
  const oldGold = db.prepare('SELECT * FROM old_gold_stock WHERE invoice_id = ?').all(inv.id);
  const payments = db.prepare('SELECT * FROM invoice_payments WHERE invoice_id = ? ORDER BY payment_date ASC, id ASC').all(inv.id);
  let advancePayments = [];
  let sourceBookingNo = '';
  if (inv.source_booking_id) {
    const src = db.prepare('SELECT bill_no, bill_date, old_gold_amount FROM invoices WHERE id = ?').get(inv.source_booking_id);
    if (src) sourceBookingNo = src.bill_no;
    advancePayments = db.prepare('SELECT * FROM invoice_payments WHERE invoice_id = ? ORDER BY payment_date ASC, id ASC').all(inv.source_booking_id);
    if (src && Number(src.old_gold_amount) > 0) {
      const srcOg = db.prepare('SELECT metal_group, item_desc FROM old_gold_stock WHERE invoice_id = ? LIMIT 1').get(inv.source_booking_id);
      const ogMode = (srcOg?.metal_group === 'SILVER' || /silver/i.test(srcOg?.item_desc || '')) ? 'OLD SILVER' : 'OLD GOLD';
      advancePayments.push({
        id: `og-${inv.source_booking_id}`,
        payment_date: src.bill_date,
        amount: round2(Number(src.old_gold_amount)),
        payment_mode: ogMode,
        notes: 'Advance',
      });
    }
  }
  return {
    ...inv,
    items,
    oldGold,
    payments,
    advance_payments: advancePayments,
    source_booking_no: sourceBookingNo,
  };
}

function seedBookingPaymentsIfEmpty(invoiceId, billDate, calc, now) {
  const count = db.prepare('SELECT COUNT(*) as c FROM invoice_payments WHERE invoice_id = ?').get(invoiceId).c;
  if (count > 0) return;
  const insertPay = db.prepare(`
    INSERT INTO invoice_payments (invoice_id, payment_date, amount, payment_mode, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const modes = [
    ['CASH', Number(calc.paidCash) || 0],
    ['UPI', Number(calc.paidUpi) || 0],
    ['CARD', Number(calc.paidCard) || 0],
    ['BANK', Number(calc.paidBank) || 0],
  ];
  for (const [mode, amt] of modes) {
    if (amt > 0) {
      insertPay.run(invoiceId, billDate, round2(amt), mode, 'Initial booking advance', now);
    }
  }
}

function syncBookingPayments(invoiceId) {
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv || inv.bill_type !== 'ADVANCE_BOOKING') return null;

  const payments = db.prepare('SELECT * FROM invoice_payments WHERE invoice_id = ? ORDER BY payment_date ASC, id ASC').all(invoiceId);
  let paidCash = 0;
  let paidUpi = 0;
  let paidCard = 0;
  let paidBank = 0;
  for (const p of payments) {
    const amt = round2(Number(p.amount) || 0);
    if (p.payment_mode === 'UPI') paidUpi += amt;
    else if (p.payment_mode === 'CARD') paidCard += amt;
    else if (p.payment_mode === 'BANK') paidBank += amt;
    else paidCash += amt;
  }
  paidCash = round2(paidCash);
  paidUpi = round2(paidUpi);
  paidCard = round2(paidCard);
  paidBank = round2(paidBank);
  const oldGoldAmt = round2(Number(inv.old_gold_amount) || 0);
  const oldTotal = round2(Number(inv.total_paid) || 0);
  const totalPaid = round2(paidCash + paidUpi + paidCard + paidBank + oldGoldAmt);
  const balanceDue = Math.max(0, round2((Number(inv.grand_total) || 0) - totalPaid));
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE invoices SET paid_cash = ?, paid_upi = ?, paid_card = ?, paid_bank = ?, total_paid = ?, balance_due = ?
    WHERE id = ?
  `).run(paidCash, paidUpi, paidCard, paidBank, totalPaid, balanceDue, invoiceId);

  if (inv.customer_id) {
    const delta = round2(totalPaid - oldTotal);
    if (delta !== 0) {
      db.prepare('UPDATE customers SET advance_balance = MAX(0, ROUND(advance_balance + ?, 2)) WHERE id = ?').run(delta, inv.customer_id);
    }
  }

  db.prepare('DELETE FROM ledger_transactions WHERE reference_no = ?').run(inv.bill_no);
  db.prepare('DELETE FROM cashbook_entries WHERE reference_no = ?').run(inv.bill_no);

  const insLedger = db.prepare(`
    INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
    VALUES ('CUSTOMER', ?, ?, 'BOOKING_ADVANCE', ?, ?, ?, ?, ?, ?)
  `);
  const insCashbook = db.prepare(`
    INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, entry_date, reference_no, notes, created_at)
    VALUES ('INCOME', 'Order Booking Advance', ?, ?, ?, ?, ?, ?)
  `);

  for (const p of payments) {
    const amt = round2(Number(p.amount) || 0);
    if (amt <= 0) continue;
    const label = p.notes ? `${inv.customer_name} (${inv.bill_no} — ${p.notes})` : `${inv.customer_name} (${inv.bill_no})`;
    if (inv.customer_id) {
      insLedger.run(inv.customer_id, inv.customer_name, amt, p.payment_mode, inv.bill_no, p.payment_date, label, p.created_at || now);
    }
    insCashbook.run(amt, p.payment_mode, p.payment_date, inv.bill_no, label, p.created_at || now);
  }
  if (oldGoldAmt > 0 && inv.customer_id) {
    const ogRow = db.prepare('SELECT metal_group, item_desc FROM old_gold_stock WHERE invoice_id = ? LIMIT 1').get(invoiceId);
    const isSilver = ogRow?.metal_group === 'SILVER' || /silver/i.test(ogRow?.item_desc || '');
    const mode = isSilver ? 'OLD_SILVER' : 'OLD_GOLD';
    const label = `${inv.customer_name} (${inv.bill_no} — ${isSilver ? 'Old Silver Deduction' : 'Old Gold Deduction'})`;
    insLedger.run(inv.customer_id, inv.customer_name, oldGoldAmt, mode, inv.bill_no, inv.bill_date, label, inv.created_at || now);
  }

  return buildFullInvoice(invoiceId);
}

// ---------------- INVOICES & ROUGH ESTIMATES ----------------
app.get('/api/invoices', (req, res) => {
  const { type = 'ALL', q = '', include_voided = 'false' } = req.query;
  let sql = `
    SELECT i.*,
      (SELECT COUNT(*) FROM invoice_payments p WHERE p.invoice_id = i.id) as payment_count,
      (SELECT bill_no FROM invoices c WHERE c.id = i.converted_invoice_id) as converted_invoice_no,
      (SELECT bill_no FROM invoices s WHERE s.id = i.source_booking_id) as source_booking_no
    FROM invoices i WHERE 1=1
  `;
  const params = [];
  if (include_voided !== 'true') {
    sql += " AND i.status != 'VOIDED'";
  }
  if (type !== 'ALL') {
    sql += ' AND i.bill_type = ?';
    params.push(type);
  }
  if (q) {
    sql += ' AND (i.bill_no LIKE ? OR i.customer_name LIKE ? OR i.customer_phone LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  sql += ' ORDER BY i.id DESC';
  res.json(db.prepare(sql).all(...params));
});

app.get('/api/invoices/:id', (req, res) => {
  const full = buildFullInvoice(req.params.id);
  if (!full) return res.status(404).json({ error: 'Invoice not found' });
  res.json(full);
});

app.post('/api/invoices/:id/payments', (req, res) => {
  const invoiceId = Number(req.params.id);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv) return res.status(404).json({ error: 'Booking not found' });
  if (inv.bill_type !== 'ADVANCE_BOOKING') {
    return res.status(400).json({ error: 'Installment payments can only be added to Advance Order Bookings.' });
  }
  if (inv.booking_status === 'DELIVERED') {
    return res.status(403).json({ error: 'Cannot modify payments on a booking that has already been delivered.' });
  }

  const b = req.body || {};
  const entries = Array.isArray(b.payments) ? b.payments : [b];
  const valid = entries
    .map((e) => ({
      payment_date: (e.payment_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
      amount: round2(Number(e.amount) || 0),
      payment_mode: ['CASH', 'UPI', 'CARD', 'BANK'].includes(String(e.payment_mode || '').toUpperCase())
        ? String(e.payment_mode).toUpperCase()
        : 'CASH',
      notes: (e.notes || '').trim(),
    }))
    .filter((e) => e.amount > 0);

  if (valid.length === 0) return res.status(400).json({ error: 'Enter at least one payment amount greater than 0.' });

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const ins = db.prepare(`
      INSERT INTO invoice_payments (invoice_id, payment_date, amount, payment_mode, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const p of valid) {
      ins.run(invoiceId, p.payment_date, p.amount, p.payment_mode, p.notes, now);
    }
    const updated = syncBookingPayments(invoiceId);
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.status(201).json(updated);
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/invoices/:id/payments/:paymentId', (req, res) => {
  const invoiceId = Number(req.params.id);
  const paymentId = Number(req.params.paymentId);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv) return res.status(404).json({ error: 'Booking not found' });
  if (inv.booking_status === 'DELIVERED') {
    return res.status(403).json({ error: 'Cannot edit payments on a booking that has already been delivered.' });
  }
  const existing = db.prepare('SELECT * FROM invoice_payments WHERE id = ? AND invoice_id = ?').get(paymentId, invoiceId);
  if (!existing) return res.status(404).json({ error: 'Payment entry not found' });

  const b = req.body || {};
  const amount = round2(Number(b.amount) || 0);
  if (amount <= 0) return res.status(400).json({ error: 'Payment amount must be greater than 0.' });
  const paymentDate = (b.payment_date || existing.payment_date).slice(0, 10);
  const mode = ['CASH', 'UPI', 'CARD', 'BANK'].includes(String(b.payment_mode || '').toUpperCase())
    ? String(b.payment_mode).toUpperCase()
    : existing.payment_mode;
  const notes = b.notes !== undefined ? String(b.notes).trim() : existing.notes;

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      UPDATE invoice_payments SET payment_date = ?, amount = ?, payment_mode = ?, notes = ?
      WHERE id = ? AND invoice_id = ?
    `).run(paymentDate, amount, mode, notes, paymentId, invoiceId);
    const updated = syncBookingPayments(invoiceId);
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json(updated);
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/invoices/:id/payments/:paymentId', (req, res) => {
  const invoiceId = Number(req.params.id);
  const paymentId = Number(req.params.paymentId);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv) return res.status(404).json({ error: 'Booking not found' });
  if (inv.booking_status === 'DELIVERED') {
    return res.status(403).json({ error: 'Cannot delete payments on a booking that has already been delivered.' });
  }
  const existing = db.prepare('SELECT * FROM invoice_payments WHERE id = ? AND invoice_id = ?').get(paymentId, invoiceId);
  if (!existing) return res.status(404).json({ error: 'Payment entry not found' });

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('DELETE FROM invoice_payments WHERE id = ? AND invoice_id = ?').run(paymentId, invoiceId);
    const updated = syncBookingPayments(invoiceId);
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json(updated);
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

function computeInvoiceFields(b, billType, now) {
  const items = Array.isArray(b.items) ? b.items : [];
  let subtotal = 0;
  let makingTotal = 0;
  let stoneTotal = 0;

  const computedItems = items.map((it) => {
    const netWt = Number(it.net_weight) || 0;
    const ratePerGram = Number(it.rate_per_gram) || 0;
    const metalAmt = round2(netWt * ratePerGram);
    const makingType = it.making_type || (it.metal_group === 'SILVER' ? 'PER_GRAM' : 'PERCENT');
    const makingVal = Number(it.making_value) || 0;
    const makingAmt = it.exact_making_amount !== undefined && it.exact_making_amount !== null
      ? round2(it.exact_making_amount)
      : makingType === 'PER_GRAM'
        ? round2(netWt * makingVal)
        : makingType === 'FIXED'
          ? round2(makingVal)
          : round2(metalAmt * (makingVal / 100));
    const stoneCharge = round2(it.stone_charge || 0);
    const lineTotal = round2(metalAmt + makingAmt + stoneCharge);

    subtotal += metalAmt;
    makingTotal += makingAmt;
    stoneTotal += stoneCharge;

    return {
      ...it,
      net_weight: round3(netWt),
      gross_weight: round3(it.gross_weight || netWt),
      stone_weight: round3(it.stone_weight || 0),
      rate_per_gram: round2(ratePerGram),
      metal_amount: metalAmt,
      making_type: makingType,
      making_value: makingVal,
      making_amount: makingAmt,
      stone_charge: stoneCharge,
      line_total: lineTotal,
    };
  });

  const discount = round2(b.discount || 0);
  const oldGoldWt = round3(b.old_gold_weight || 0);
  const oldGoldPurity = Number(b.old_gold_purity || 0);
  const oldGoldAmt = round2(b.old_gold_amount || 0);

  const grossBeforeTax = round2(subtotal + makingTotal + stoneTotal - discount);
  const gstRate = billType === 'TAX_INVOICE' ? Number(getSetting('gstRate', '3')) : 0;
  const gstMode = b.gst_mode || 'CGST_SGST';

  const taxableAmount = Math.max(0, grossBeforeTax);
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (billType === 'TAX_INVOICE' && gstRate > 0) {
    const hasTarget = b.target_grand_total !== undefined && b.target_grand_total !== null && Number(b.target_grand_total) > 0;
    const totalGst = hasTarget
      ? Math.max(0, round2(Number(b.target_grand_total) - taxableAmount))
      : round2(taxableAmount * (gstRate / 100));
    if (gstMode === 'IGST') {
      igst = totalGst;
    } else {
      cgst = round2(totalGst / 2);
      sgst = round2(totalGst - cgst);
    }
  }

  const grandTotal = round2(Math.max(0, taxableAmount + cgst + sgst + igst - oldGoldAmt));

  const paidCash = round2(b.paid_cash || 0);
  const paidUpi = round2(b.paid_upi || 0);
  const paidCard = round2(b.paid_card || 0);
  const paidBank = round2(b.paid_bank || 0);
  const paidAdvance = round2(b.paid_advance || 0);
  const totalPaid = billType === 'ADVANCE_BOOKING'
    ? round2(paidCash + paidUpi + paidCard + paidBank + paidAdvance + oldGoldAmt)
    : round2(paidCash + paidUpi + paidCard + paidBank + paidAdvance);
  const balanceDue = Math.max(0, round2(grandTotal - totalPaid));
  const status = billType === 'ADVANCE_BOOKING'
    ? (b.booking_status || 'BOOKED')
    : balanceDue <= 0 ? 'PAID' : totalPaid > 0 ? 'PARTIAL' : 'UNPAID';
  const deductStock = b.deduct_stock !== undefined ? Boolean(b.deduct_stock) : billType === 'TAX_INVOICE';

  return {
    computedItems,
    subtotal: round2(subtotal),
    makingTotal: round2(makingTotal),
    stoneTotal: round2(stoneTotal),
    discount,
    oldGoldWt,
    oldGoldPurity,
    oldGoldAmt,
    taxableAmount,
    gstMode,
    cgst,
    sgst,
    igst,
    grandTotal,
    paidCash,
    paidUpi,
    paidCard,
    paidBank,
    paidAdvance,
    totalPaid,
    balanceDue,
    status,
    deductStock,
    now,
  };
}

function reverseInvoiceEffects(oldInv) {
  const now = new Date().toISOString();
  const oldItems = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(oldInv.id);
  if (oldInv.stock_deducted) {
    for (const it of oldItems) {
      if (!it.inventory_id) continue;
      const invRow = db.prepare('SELECT * FROM inventory WHERE id = ?').get(it.inventory_id);
      if (!invRow) continue;
      const restoredQty = (Number(invRow.quantity) || 0) + (Number(it.quantity) || 1);
      const restoredGross = round3(Number(invRow.gross_weight) + Number(it.gross_weight));
      const restoredStone = round3(Number(invRow.stone_weight) + Number(it.stone_weight || 0));
      const restoredNet = round3(Number(invRow.net_weight) + Number(it.net_weight));
      db.prepare(`
        UPDATE inventory SET quantity = ?, gross_weight = ?, stone_weight = ?, net_weight = ?, status = 'IN_STOCK', updated_at = ?
        WHERE id = ?
      `).run(restoredQty, restoredGross, restoredStone, restoredNet, now, invRow.id);
    }
  }

  if (oldInv.bill_type === 'TAX_INVOICE' && oldInv.customer_id) {
    if (Number(oldInv.balance_due) > 0) {
      db.prepare('UPDATE customers SET udhaar_balance = MAX(0, ROUND(udhaar_balance - ?, 2)) WHERE id = ?')
        .run(oldInv.balance_due, oldInv.customer_id);
    }
    if (Number(oldInv.paid_advance) > 0) {
      db.prepare('UPDATE customers SET advance_balance = ROUND(advance_balance + ?, 2) WHERE id = ?')
        .run(oldInv.paid_advance, oldInv.customer_id);
    }
  } else if (oldInv.bill_type === 'ADVANCE_BOOKING' && oldInv.customer_id) {
    const advAmt = round2((Number(oldInv.paid_cash) || 0) + (Number(oldInv.paid_upi) || 0) + (Number(oldInv.paid_card) || 0) + (Number(oldInv.paid_bank) || 0) + (Number(oldInv.old_gold_amount) || 0));
    if (advAmt > 0) {
      db.prepare('UPDATE customers SET advance_balance = MAX(0, ROUND(advance_balance - ?, 2)) WHERE id = ?')
        .run(advAmt, oldInv.customer_id);
    }
  }

  db.prepare('DELETE FROM ledger_transactions WHERE reference_no = ?').run(oldInv.bill_no);
  db.prepare('DELETE FROM old_gold_stock WHERE invoice_id = ?').run(oldInv.id);
  db.prepare('DELETE FROM cashbook_entries WHERE reference_no = ?').run(oldInv.bill_no);
  db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(oldInv.id);
}

function applyInvoiceEffects({ invoiceId, billNo, billType, billDate, customerId, custName, b, calc }) {
  const {
    computedItems, oldGoldWt, oldGoldPurity, oldGoldAmt,
    paidCash, paidUpi, paidCard, paidBank, paidAdvance, balanceDue, deductStock, now,
  } = calc;

  const insertItem = db.prepare(`
    INSERT INTO invoice_items (
      invoice_id, inventory_id, tag_code, item_name, metal_group, metal_code, purity_percent, huid, hsn,
      quantity, gross_weight, stone_weight, net_weight, rate_per_gram, cost_rate_per_gram, metal_amount,
      making_type, making_value, making_amount, stone_charge, line_total
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const it of computedItems) {
    const soldQty = Math.max(1, Number(it.quantity) || 1);
    const invRow = it.inventory_id ? db.prepare('SELECT * FROM inventory WHERE id = ?').get(it.inventory_id) : null;
    const costRatePerGram = Number(it.cost_rate_per_gram) > 0
      ? Number(it.cost_rate_per_gram)
      : (invRow && Number(invRow.purchase_rate_per_10g) > 0 ? round2(Number(invRow.purchase_rate_per_10g) / 10) : it.rate_per_gram);

    insertItem.run(
      invoiceId,
      it.inventory_id || null,
      it.tag_code || '',
      it.item_name,
      it.metal_group || 'GOLD',
      it.metal_code || 'GOLD_22K',
      Number(it.purity_percent) || 91.6,
      it.huid || '',
      it.hsn || '7113',
      soldQty,
      it.gross_weight,
      it.stone_weight,
      it.net_weight,
      it.rate_per_gram,
      costRatePerGram,
      it.metal_amount,
      it.making_type,
      it.making_value,
      it.making_amount,
      it.stone_charge,
      it.line_total
    );

    if (deductStock && invRow) {
      const remQty = Math.max(0, (Number(invRow.quantity) || 1) - soldQty);
      const remGross = round3(Math.max(0, Number(invRow.gross_weight) - Number(it.gross_weight)));
      const remStone = round3(Math.max(0, Number(invRow.stone_weight) - Number(it.stone_weight || 0)));
      const remNet = round3(Math.max(0, Number(invRow.net_weight) - Number(it.net_weight)));
      const nextStatus = (remQty <= 0 || remNet <= 0.001) ? 'SOLD' : 'IN_STOCK';
      db.prepare(`
        UPDATE inventory SET quantity = ?, gross_weight = ?, stone_weight = ?, net_weight = ?, status = ?, updated_at = ? WHERE id = ?
      `).run(remQty, remGross, remStone, remNet, nextStatus, now, invRow.id);
    }
  }

  if (oldGoldAmt > 0) {
    const ogMetal = String(b.old_gold_metal || '').toUpperCase() === 'SILVER'
      || /silver/i.test(String(b.old_gold_desc || ''))
      ? 'SILVER'
      : 'GOLD';
    const effRate10g = Number(b.old_gold_rate || 0) > 0
      ? Number(b.old_gold_rate)
      : (oldGoldWt > 0 ? round2((oldGoldAmt / oldGoldWt) * 10) : 0);
    const ogDed = Math.max(0, Math.min(100, Number(b.old_gold_deduction || 0)));
    const ogPur = oldGoldPurity || (ogMetal === 'SILVER' ? 92.5 : 75);
    db.prepare(`
      INSERT INTO old_gold_stock (invoice_id, metal_group, customer_name, item_desc, gross_weight, purity_percent, deduction_percent, net_fine_weight, rate_per_10g, amount, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'HELD', ?)
    `).run(
      invoiceId,
      ogMetal,
      custName,
      b.old_gold_desc || (ogMetal === 'SILVER' ? 'Old Silver Exchange' : 'Old Gold Exchange'),
      oldGoldWt,
      ogPur,
      ogDed,
      round3(oldGoldWt * (ogPur / 100) * (1 - ogDed / 100)),
      effRate10g,
      oldGoldAmt,
      `${billDate}T${now.slice(11)}`
    );
  }

  if (customerId && billType === 'TAX_INVOICE') {
    if (balanceDue > 0) {
      db.prepare('UPDATE customers SET udhaar_balance = ROUND(udhaar_balance + ?, 2) WHERE id = ?').run(balanceDue, customerId);
      db.prepare(`
        INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
        VALUES ('CUSTOMER', ?, ?, 'INVOICE_UDHAAR', ?, 'CREDIT', ?, ?, ?, ?)
      `).run(customerId, custName, balanceDue, billNo, billDate, `Balance due on ${billNo}`, now);
    }
    if (paidAdvance > 0) {
      db.prepare('UPDATE customers SET advance_balance = MAX(0, ROUND(advance_balance - ?, 2)) WHERE id = ?').run(paidAdvance, customerId);
    }
  }

  const cashInflow = round2(paidCash + paidUpi + paidCard + paidBank);
  const bookingAdvTotal = round2(cashInflow + oldGoldAmt);
  if (billType === 'ADVANCE_BOOKING' && customerId && bookingAdvTotal > 0) {
    db.prepare('UPDATE customers SET advance_balance = ROUND(advance_balance + ?, 2) WHERE id = ?').run(bookingAdvTotal, customerId);
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('CUSTOMER', ?, ?, 'BOOKING_ADVANCE', ?, 'ADVANCE', ?, ?, ?, ?)
    `).run(customerId, custName, bookingAdvTotal, billNo, billDate, `Order booking advance on ${billNo}`, now);
  }

  if (cashInflow > 0) {
    const category = billType === 'ADVANCE_BOOKING'
      ? 'Order Booking Advance'
      : billType === 'ESTIMATE'
        ? 'Estimate Advance/Sale'
        : 'Jewellery Sale';
    const bankAccountId = b.bank_account_id ? Number(b.bank_account_id) : null;
    const insCb = db.prepare(`
      INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, entry_date, reference_no, notes, created_at)
      VALUES ('INCOME', ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    // Write a separate cashbook line for each payment mode so Cash Drawer vs Bank stay exact
    if (paidCash > 0) insCb.run(category, paidCash, 'CASH', null, billDate, billNo, `${custName} (${billNo})`, now);
    if (paidUpi > 0) insCb.run(category, paidUpi, 'UPI', bankAccountId, billDate, billNo, `${custName} (${billNo})`, now);
    if (paidCard > 0) insCb.run(category, paidCard, 'CARD', bankAccountId, billDate, billNo, `${custName} (${billNo})`, now);
    if (paidBank > 0) insCb.run(category, paidBank, 'BANK', bankAccountId, billDate, billNo, `${custName} (${billNo})`, now);
  }
}

app.post('/api/invoices', (req, res) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) return res.status(400).json({ error: 'At least one item is required.' });

  const now = new Date().toISOString();
  const billDate = b.bill_date || now.slice(0, 10);
  const billType = b.bill_type === 'ESTIMATE'
    ? 'ESTIMATE'
    : b.bill_type === 'ADVANCE_BOOKING'
      ? 'ADVANCE_BOOKING'
      : 'TAX_INVOICE';
  const year = billDate.slice(0, 4);
  const prefix = billType === 'ESTIMATE'
    ? getSetting('estimatePrefix', 'EST')
    : billType === 'ADVANCE_BOOKING'
      ? 'ADV'
      : getSetting('invoicePrefix', 'INV');
  const billNo = b.bill_no || nextSequenceNo('invoices', 'bill_no', `${prefix}-${year}-`, 4, 1);

  const custName = (b.customer_name || 'Walk-in Customer').trim();
  const custPhone = (b.customer_phone || '').trim();
  const custAddr = (b.customer_address || '').trim();
  const custGstin = (b.customer_gstin || '').trim();

  const customerId = upsertCustomerFromSlip({
    customerId: b.customer_id ? Number(b.customer_id) : null,
    name: custName,
    phone: custPhone,
    address: custAddr,
    gstin: custGstin,
    now,
  });

  const sourceBookingId = b.source_booking_id ? Number(b.source_booking_id) : null;
  const bookingPayload = { ...b };
  if (billType === 'TAX_INVOICE' && sourceBookingId) {
    const srcBk = db.prepare('SELECT * FROM invoices WHERE id = ?').get(sourceBookingId);
    if (!srcBk || srcBk.bill_type !== 'ADVANCE_BOOKING') {
      return res.status(400).json({ error: 'Selected advance booking was not found.' });
    }
    if (srcBk.booking_status === 'DELIVERED' && srcBk.converted_invoice_id) {
      const existingInv = db.prepare('SELECT bill_no FROM invoices WHERE id = ?').get(srcBk.converted_invoice_id);
      return res.status(400).json({ error: `This booking is already transferred to ${existingInv?.bill_no || 'a Tax Invoice'}.` });
    }
    const paySum = db.prepare('SELECT COALESCE(SUM(amount), 0) as s FROM invoice_payments WHERE invoice_id = ?').get(sourceBookingId).s;
    const bookingOldMetal = round2(Number(srcBk.old_gold_amount || 0));
    const cashAdv = round2(paySum > 0 ? paySum : Math.max(0, Number(srcBk.total_paid || 0) - bookingOldMetal));
    const bookingAdv = round2(cashAdv + bookingOldMetal);
    if ((Number(bookingPayload.paid_advance) || 0) <= 0 && bookingAdv > 0) {
      bookingPayload.paid_advance = bookingAdv;
    }
  }
  const calc = computeInvoiceFields(bookingPayload, billType, now);
  const rateLockDays = billType === 'ADVANCE_BOOKING' ? Math.max(1, Number(b.rate_lock_days) || 7) : 0;
  let bookedUntilDate = b.booked_until_date || '';
  if (billType === 'ADVANCE_BOOKING' && !bookedUntilDate) {
    const d = new Date(billDate);
    d.setDate(d.getDate() + rateLockDays);
    bookedUntilDate = d.toISOString().slice(0, 10);
  }
  const bookingStatus = billType === 'ADVANCE_BOOKING' ? 'BOOKED' : '';

  db.exec('BEGIN IMMEDIATE;');
  try {
    const invInfo = db.prepare(`
      INSERT INTO invoices (
        bill_no, bill_type, customer_id, customer_name, customer_phone, customer_address, customer_gstin,
        bill_date, subtotal, making_total, stone_total, discount,
        old_gold_weight, old_gold_purity, old_gold_amount,
        taxable_amount, gst_mode, cgst_amount, sgst_amount, igst_amount, grand_total,
        paid_cash, paid_upi, paid_card, paid_bank, paid_advance, total_paid, balance_due,
        status, stock_deducted, rate_lock_days, booked_until_date, booking_status, source_booking_id, photo_path, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      billNo, billType, customerId, custName, custPhone, custAddr, custGstin,
      billDate, calc.subtotal, calc.makingTotal, calc.stoneTotal, calc.discount,
      calc.oldGoldWt, calc.oldGoldPurity, calc.oldGoldAmt,
      calc.taxableAmount, calc.gstMode, calc.cgst, calc.sgst, calc.igst, calc.grandTotal,
      calc.paidCash, calc.paidUpi, calc.paidCard, calc.paidBank, calc.paidAdvance, calc.totalPaid, calc.balanceDue,
      calc.status, calc.deductStock ? 1 : 0, rateLockDays, bookedUntilDate, bookingStatus, sourceBookingId, b.photo_path || '', b.notes || '', now
    );

    const invoiceId = Number(invInfo.lastInsertRowid);
    applyInvoiceEffects({ invoiceId, billNo, billType, billDate, customerId, custName, b, calc });

    if (billType === 'ADVANCE_BOOKING') {
      seedBookingPaymentsIfEmpty(invoiceId, billDate, calc, now);
      syncBookingPayments(invoiceId);
    }

    if (sourceBookingId && billType === 'TAX_INVOICE') {
      db.prepare(`
        UPDATE invoices SET booking_status = 'DELIVERED', status = 'DELIVERED', converted_invoice_id = ? WHERE id = ?
      `).run(invoiceId, sourceBookingId);
    }

    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');

    res.status(201).json(buildFullInvoice(invoiceId));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/invoices/:id', (req, res) => {
  const { id } = req.params;
  const oldInv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!oldInv) return res.status(404).json({ error: 'Invoice not found' });
  if (oldInv.bill_type === 'TAX_INVOICE' && hasOwnerPin() && !isOwnerTokenValid(req)) {
    return res.status(401).json({ error: 'Owner PIN required to edit finalized Tax Invoices.' });
  }

  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) return res.status(400).json({ error: 'At least one item is required.' });

  const now = new Date().toISOString();
  const billDate = b.bill_date || oldInv.bill_date;
  const billType = oldInv.bill_type;

  const custName = (b.customer_name ?? oldInv.customer_name ?? 'Walk-in Customer').trim();
  const custPhone = (b.customer_phone ?? oldInv.customer_phone ?? '').trim();
  const custAddr = (b.customer_address ?? oldInv.customer_address ?? '').trim();
  const custGstin = (b.customer_gstin ?? oldInv.customer_gstin ?? '').trim();

  const customerId = upsertCustomerFromSlip({
    customerId: b.customer_id !== undefined ? (b.customer_id ? Number(b.customer_id) : null) : oldInv.customer_id,
    name: custName,
    phone: custPhone,
    address: custAddr,
    gstin: custGstin,
    now,
  });

  const putPayload = { ...b };
  if (billType === 'TAX_INVOICE' && oldInv.source_booking_id && (Number(putPayload.paid_advance) || 0) <= 0) {
    const paySum = db.prepare('SELECT COALESCE(SUM(amount), 0) as s FROM invoice_payments WHERE invoice_id = ?').get(oldInv.source_booking_id).s;
    const srcBk = db.prepare('SELECT total_paid, old_gold_amount FROM invoices WHERE id = ?').get(oldInv.source_booking_id);
    const bookingOldMetal = round2(Number(srcBk?.old_gold_amount || 0));
    const cashAdv = round2(paySum > 0 ? paySum : Math.max(0, Number(srcBk?.total_paid || 0) - bookingOldMetal));
    const bookingAdv = round2(cashAdv + bookingOldMetal);
    if (bookingAdv > 0) putPayload.paid_advance = bookingAdv;
  }
  const calc = computeInvoiceFields(putPayload, billType, now);
  const rateLockDays = billType === 'ADVANCE_BOOKING' ? Math.max(1, Number(b.rate_lock_days ?? oldInv.rate_lock_days) || 7) : 0;
  let bookedUntilDate = b.booked_until_date ?? oldInv.booked_until_date ?? '';
  if (billType === 'ADVANCE_BOOKING' && (b.bill_date || b.rate_lock_days)) {
    const d = new Date(billDate);
    d.setDate(d.getDate() + rateLockDays);
    bookedUntilDate = d.toISOString().slice(0, 10);
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    reverseInvoiceEffects(oldInv);

    db.prepare(`
      UPDATE invoices SET
        bill_type = ?, customer_id = ?, customer_name = ?, customer_phone = ?, customer_address = ?, customer_gstin = ?,
        bill_date = ?, subtotal = ?, making_total = ?, stone_total = ?, discount = ?,
        old_gold_weight = ?, old_gold_purity = ?, old_gold_amount = ?,
        taxable_amount = ?, gst_mode = ?, cgst_amount = ?, sgst_amount = ?, igst_amount = ?, grand_total = ?,
        paid_cash = ?, paid_upi = ?, paid_card = ?, paid_bank = ?, paid_advance = ?, total_paid = ?, balance_due = ?,
        status = ?, stock_deducted = ?, rate_lock_days = ?, booked_until_date = ?, photo_path = ?, notes = ?
      WHERE id = ?
    `).run(
      billType, customerId, custName, custPhone, custAddr, custGstin,
      billDate, calc.subtotal, calc.makingTotal, calc.stoneTotal, calc.discount,
      calc.oldGoldWt, calc.oldGoldPurity, calc.oldGoldAmt,
      calc.taxableAmount, calc.gstMode, calc.cgst, calc.sgst, calc.igst, calc.grandTotal,
      calc.paidCash, calc.paidUpi, calc.paidCard, calc.paidBank, calc.paidAdvance, calc.totalPaid, calc.balanceDue,
      calc.status, calc.deductStock ? 1 : 0, rateLockDays, bookedUntilDate, b.photo_path !== undefined ? String(b.photo_path || '') : (oldInv.photo_path || ''), b.notes ?? oldInv.notes, id
    );

    applyInvoiceEffects({
      invoiceId: Number(id),
      billNo: oldInv.bill_no,
      billType,
      billDate,
      customerId,
      custName,
      b,
      calc,
    });

    if (billType === 'ADVANCE_BOOKING') {
      // Refresh booking payment rows from edited form values so edits aren't overwritten by stale installments
      db.prepare('DELETE FROM invoice_payments WHERE invoice_id = ?').run(Number(id));
      seedBookingPaymentsIfEmpty(Number(id), billDate, calc, now);
      syncBookingPayments(Number(id));
    }

    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');

    res.json(buildFullInvoice(id));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/invoices/:id/void', requireOwnerIfPinSet, (req, res) => {
  const { id } = req.params;
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  if (inv.status === 'VOIDED') return res.status(400).json({ error: 'Invoice is already voided.' });
  const existingCn = db.prepare('SELECT credit_note_no FROM credit_notes WHERE invoice_id = ? LIMIT 1').get(id);
  if (existingCn) {
    return res.status(400).json({ error: `Cannot void invoice because Credit Note ${existingCn.credit_note_no} was already issued against it.` });
  }
  const reason = String(req.body?.reason || '').trim() || 'Cancelled / Voided';
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    reverseInvoiceEffects(inv);
    db.prepare('DELETE FROM invoice_payments WHERE invoice_id = ?').run(id);
    if (inv.source_booking_id) {
      db.prepare(`
        UPDATE invoices SET booking_status = 'READY', status = 'READY', converted_invoice_id = NULL
        WHERE id = ? AND bill_type = 'ADVANCE_BOOKING'
      `).run(inv.source_booking_id);
    }
    const nextNotes = `${inv.notes || ''} [VOIDED ${now.slice(0, 10)}: ${reason}]`.trim();
    db.prepare("UPDATE invoices SET status = 'VOIDED', booking_status = CASE WHEN bill_type = 'ADVANCE_BOOKING' THEN 'VOIDED' ELSE booking_status END, balance_due = 0, notes = ? WHERE id = ?").run(nextNotes, id);
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json(buildFullInvoice(id));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/invoices/:id', (req, res) => {
  const { id } = req.params;
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  if (inv.bill_type === 'TAX_INVOICE' || inv.booking_status === 'DELIVERED') {
    return res.status(403).json({ error: 'Finalized or delivered Tax Invoices cannot be deleted. Use Edit instead.' });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    reverseInvoiceEffects(inv);
    db.prepare('DELETE FROM invoice_payments WHERE invoice_id = ?').run(id);
    db.prepare('DELETE FROM invoices WHERE id = ?').run(id);
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

// ---------------- SUPPLIERS & PURCHASES (WITH WASTAGE) ----------------
app.get('/api/suppliers', (req, res) => {
  res.json(db.prepare('SELECT * FROM suppliers ORDER BY id DESC').all());
});

app.post('/api/suppliers', (req, res) => {
  const b = req.body || {};
  const info = db.prepare(`
    INSERT INTO suppliers (name, phone, city, gstin, pan, state, address, metal_balance_gold_fine, metal_balance_silver_fine, cash_balance, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    b.name || 'Supplier',
    b.phone || '',
    b.city || '',
    String(b.gstin || '').trim().toUpperCase(),
    String(b.pan || '').trim().toUpperCase(),
    String(b.state || '').trim(),
    String(b.address || '').trim(),
    round3(b.metal_balance_gold_fine || 0),
    round3(b.metal_balance_silver_fine || 0),
    round2(b.cash_balance || 0),
    b.notes || '',
    new Date().toISOString()
  );
  res.status(201).json(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/suppliers/:id', (req, res) => {
  const sup = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(req.params.id);
  if (!sup) return res.status(404).json({ error: 'Supplier not found' });
  const b = req.body || {};
  const name = String(b.name ?? sup.name).trim() || sup.name;
  db.prepare('UPDATE suppliers SET name = ?, phone = ?, city = ?, gstin = ?, pan = ?, state = ?, address = ?, notes = ? WHERE id = ?')
    .run(
      name,
      String(b.phone ?? sup.phone).trim(),
      String(b.city ?? sup.city).trim(),
      String(b.gstin ?? sup.gstin ?? '').trim().toUpperCase(),
      String(b.pan ?? sup.pan ?? '').trim().toUpperCase(),
      String(b.state ?? sup.state ?? '').trim(),
      String(b.address ?? sup.address ?? '').trim(),
      String(b.notes ?? sup.notes).trim(),
      sup.id
    );
  autoBackupIfEnabled('auto');
  res.json(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(sup.id));
});

app.delete('/api/suppliers/:id', requireOwnerIfPinSet, (req, res) => {
  const sup = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(req.params.id);
  if (!sup) return res.status(404).json({ error: 'Supplier not found' });
  const hasPur = db.prepare('SELECT COUNT(*) as c FROM purchases WHERE supplier_id = ?').get(sup.id).c;
  const hasBal = Math.abs(Number(sup.metal_balance_gold_fine || 0)) > 0.002 || Math.abs(Number(sup.metal_balance_silver_fine || 0)) > 0.002 || Math.abs(Number(sup.cash_balance || 0)) > 1;
  if (hasPur > 0 || hasBal) {
    return res.status(400).json({ error: 'Cannot delete supplier with existing purchase bills or open balance.' });
  }
  db.prepare('DELETE FROM suppliers WHERE id = ?').run(sup.id);
  autoBackupIfEnabled('auto');
  res.json({ ok: true });
});

app.post('/api/purchases/:id/return', (req, res) => {
  const p = db.prepare('SELECT * FROM purchases WHERE id = ?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Purchase receipt not found' });
  const b = req.body || {};
  const retNet = round3(Math.max(0, Number(b.net_weight) || 0));
  if (retNet <= 0 || retNet > Number(p.net_weight || 0) + 0.001) {
    return res.status(400).json({ error: `Return weight must be between 0.001g and ${p.net_weight}g.` });
  }
  const retQty = Math.max(0, Number(b.pieces) || 0);
  const ratio = Number(p.net_weight) > 0 ? Math.min(1, retNet / Number(p.net_weight)) : 1;
  const retFine = round3(Number(p.total_fine_payable || 0) * ratio);
  const retCash = round2(Number(p.cash_total || 0) * ratio);
  const isFine = (p.settlement_mode || 'FINE_LEDGER') === 'FINE_LEDGER';
  const isSilver = p.metal_group === 'SILVER';
  const dateStr = b.tx_date || localDateStr();
  const reason = String(b.reason || 'Returned to supplier').trim();
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const newNet = round3(Math.max(0, Number(p.net_weight || 0) - retNet));
    const newGross = round3(Math.max(0, Number(p.gross_weight || 0) - retNet));
    const newPieces = Math.max(0, Number(p.pieces || 1) - retQty);
    const newFine = round3(Math.max(0, Number(p.total_fine_payable || 0) - retFine));
    const newCash = round2(Math.max(0, Number(p.cash_total || 0) - retCash));
    const noteAdd = `[Returned ${retNet}g on ${dateStr}: ${reason}]`;
    const nextNotes = `${p.notes || ''} ${noteAdd}`.trim();
    const dueGold = isFine && !isSilver ? Math.max(0, newFine - Number(p.settled_gold_fine || 0)) : 0;
    const dueSilver = isFine && isSilver ? Math.max(0, newFine - Number(p.settled_silver_fine || 0)) : 0;
    const dueCash = Math.max(0, newCash - Number(p.settled_cash || 0));
    const nextStatus = (dueGold <= 0.002 && dueSilver <= 0.002 && dueCash <= 1) ? 'SETTLED' : ((Number(p.settled_gold_fine || 0) > 0 || Number(p.settled_silver_fine || 0) > 0 || Number(p.settled_cash || 0) > 0) ? 'PARTIAL' : 'UNPAID');

    db.prepare(`
      UPDATE purchases SET
        pieces = ?, gross_weight = ?, net_weight = ?, total_fine_payable = ?, cash_total = ?,
        settlement_status = ?, notes = ?
      WHERE id = ?
    `).run(newPieces || 0, newGross, newNet, newFine, newCash, nextStatus, nextNotes, p.id);

    if (p.supplier_id) {
      if (isFine) {
        const col = isSilver ? 'metal_balance_silver_fine' : 'metal_balance_gold_fine';
        db.prepare(`UPDATE suppliers SET ${col} = ROUND(${col} - ?, 3), cash_balance = ROUND(cash_balance - ?, 2) WHERE id = ?`)
          .run(retFine, retCash, p.supplier_id);
      } else {
        db.prepare('UPDATE suppliers SET cash_balance = ROUND(cash_balance - ?, 2) WHERE id = ?')
          .run(retCash, p.supplier_id);
      }
      db.prepare(`
        INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
        VALUES ('SUPPLIER', ?, ?, 'SUPPLIER_RETURN', ?, ?, ?, ?, ?, ?)
      `).run(p.supplier_id, p.supplier_name, isFine ? retFine : retCash, isFine ? (isSilver ? 'SILVER_999' : 'GOLD_999') : 'RETURN', p.receipt_no, dateStr, `Returned ${retNet}g: ${reason}`, now);
    } else if (p.karigar_id) {
      const col = isSilver ? 'silver_fine_balance' : 'gold_fine_balance';
      db.prepare(`UPDATE karigars SET ${col} = ROUND(${col} + ?, 3), cash_balance = ROUND(cash_balance - ?, 2) WHERE id = ?`)
        .run(retFine, retCash, p.karigar_id);
    }

    // Deduct from linked inventory item created from this receipt if present
    const invItem = db.prepare("SELECT * FROM inventory WHERE notes LIKE ? AND status = 'IN_STOCK' LIMIT 1").get(`From ${p.receipt_no}%`);
    if (invItem) {
      const rQty = Math.max(0, Number(invItem.quantity || 1) - (retQty || 0));
      const rNet = round3(Math.max(0, Number(invItem.net_weight || 0) - retNet));
      const rGross = round3(Math.max(0, Number(invItem.gross_weight || 0) - retNet));
      const rStatus = rNet <= 0.001 ? 'RETURNED' : 'IN_STOCK';
      db.prepare('UPDATE inventory SET quantity = ?, gross_weight = ?, net_weight = ?, status = ?, updated_at = ? WHERE id = ?')
        .run(rQty, rGross, rNet, rStatus, now, invItem.id);
    }

    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json(db.prepare('SELECT * FROM purchases WHERE id = ?').get(p.id));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/suppliers/:id/settle', (req, res) => {
  const { id } = req.params;
  const sup = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  if (!sup) return res.status(404).json({ error: 'Supplier not found' });

  const b = req.body || {};
  const goldPaidGross = round3(Math.max(0, Number(b.gold_fine_paid) || 0));
  const goldMetalCode = b.gold_metal_code === 'GOLD_995' ? 'GOLD_995' : 'GOLD_999';
  const goldPurity = goldMetalCode === 'GOLD_995' ? 99.5 : 99.9;
  const goldFineEq = goldMetalCode === 'GOLD_995' ? round3(goldPaidGross * 0.995) : goldPaidGross;
  const silverPaid = round3(Math.max(0, Number(b.silver_fine_paid) || 0));
  const cashPaid = round2(Math.max(0, Number(b.cash_paid) || 0));
  const cashConvGold = round3(Math.max(0, Number(b.cash_converted_gold_fine) || 0));
  const cashConvSilver = round3(Math.max(0, Number(b.cash_converted_silver_fine) || 0));
  const mode = b.payment_mode || 'BANK';
  const bankAccountId = mode !== 'CASH' && b.bank_account_id ? Number(b.bank_account_id) : null;
  const dateStr = b.tx_date || localDateStr();
  const now = new Date().toISOString();

  const totalGoldSettled = round3(goldFineEq + cashConvGold);
  const totalSilverSettled = round3(silverPaid + cashConvSilver);
  // If user paid cash for a rate-cut on fine metal, only apply remaining cash (beyond metal rate-cut value) to cash_balance
  const cashConvAmount = round2(Math.max(0, Number(b.cash_converted_amount) || 0));
  const cashAppliedToBalance = cashConvAmount > 0 ? round2(Math.max(0, cashPaid - cashConvAmount)) : cashPaid;

  db.prepare(`
    UPDATE suppliers SET
      metal_balance_gold_fine = ROUND(metal_balance_gold_fine - ?, 3),
      metal_balance_silver_fine = ROUND(metal_balance_silver_fine - ?, 3),
      cash_balance = ROUND(cash_balance - ?, 2)
    WHERE id = ?
  `).run(totalGoldSettled, totalSilverSettled, cashAppliedToBalance, id);

  // Allocate payment FIFO across this supplier's open receipts so receipt statuses stay in sync
  let remGold = totalGoldSettled;
  let remSilver = totalSilverSettled;
  let remCash = cashAppliedToBalance;
  const openPurchases = db.prepare("SELECT * FROM purchases WHERE supplier_id = ? AND COALESCE(settlement_status, 'UNPAID') != 'SETTLED' ORDER BY id ASC").all(id);
  for (const p of openPurchases) {
    if (remGold <= 0.0005 && remSilver <= 0.0005 && remCash <= 0.01) break;
    const isFine = (p.settlement_mode || 'FINE_LEDGER') === 'FINE_LEDGER';
    const isSilver = p.metal_group === 'SILVER';
    const dueGold = isFine && !isSilver ? round3(Math.max(0, Number(p.total_fine_payable || 0) - Number(p.settled_gold_fine || 0))) : 0;
    const dueSilver = isFine && isSilver ? round3(Math.max(0, Number(p.total_fine_payable || 0) - Number(p.settled_silver_fine || 0))) : 0;
    const dueCash = round2(Math.max(0, Number(p.cash_total || 0) - Number(p.settled_cash || 0)));

    const addGold = Math.min(remGold, dueGold);
    const addSilver = Math.min(remSilver, dueSilver);
    const addCash = Math.min(remCash, dueCash);
    if (addGold <= 0 && addSilver <= 0 && addCash <= 0) continue;

    remGold = round3(remGold - addGold);
    remSilver = round3(remSilver - addSilver);
    remCash = round2(remCash - addCash);

    const nextGold = round3(Number(p.settled_gold_fine || 0) + addGold);
    const nextSilver = round3(Number(p.settled_silver_fine || 0) + addSilver);
    const nextCash = round2(Number(p.settled_cash || 0) + addCash);
    const leftGold = isFine && !isSilver ? Math.max(0, Number(p.total_fine_payable || 0) - nextGold) : 0;
    const leftSilver = isFine && isSilver ? Math.max(0, Number(p.total_fine_payable || 0) - nextSilver) : 0;
    const leftCash = Math.max(0, Number(p.cash_total || 0) - nextCash);
    const nextStatus = (leftGold <= 0.002 && leftSilver <= 0.002 && leftCash <= 1) ? 'SETTLED' : 'PARTIAL';

    db.prepare(`
      UPDATE purchases SET settled_gold_fine = ?, settled_silver_fine = ?, settled_cash = ?, settlement_status = ?
      WHERE id = ?
    `).run(nextGold, nextSilver, nextCash, nextStatus, p.id);
  }

  const rateCutNote = (cashConvGold > 0 || cashConvSilver > 0)
    ? ` (Rate-cut: ${cashConvGold > 0 ? `${cashConvGold}g gold ` : ''}${cashConvSilver > 0 ? `${cashConvSilver}g silver ` : ''}settled in ${mode})`
    : '';

  if (cashPaid > 0) {
    db.prepare(`
      INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, entry_date, reference_no, notes, created_at)
      VALUES ('EXPENSE', 'Supplier Payment', ?, ?, ?, ?, ?, ?, ?)
    `).run(cashPaid, mode, bankAccountId, dateStr, sup.name, (b.notes || `Paid to ${sup.name}`) + rateCutNote, now);
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('SUPPLIER', ?, ?, 'SUPPLIER_PAYMENT', ?, ?, ?, ?, ?, ?)
    `).run(id, sup.name, cashPaid, mode, sup.name, dateStr, (b.notes || `Paid to ${sup.name}`) + rateCutNote, now);
  }
  if (goldPaidGross > 0) {
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('SUPPLIER', ?, ?, 'FINE_GOLD_PAYMENT', ?, ?, ?, ?, ?, ?)
    `).run(id, sup.name, goldFineEq, goldMetalCode, sup.name, dateStr, b.notes || `${goldMetalCode === 'GOLD_995' ? `Gold 995 paid (${goldPaidGross}g = ${goldFineEq}g fine)` : `Fine gold paid (${goldPaidGross}g)`}`, now);
    db.prepare(`
      INSERT INTO metal_ledger_entries (metal_group, metal_code, purity_percent, gross_weight, entry_type, weight_fine, category, entry_date, reference_no, supplier_id, notes, created_at)
      VALUES ('GOLD', ?, ?, ?, 'OUT', ?, 'Supplier Payment', ?, ?, ?, ?, ?)
    `).run(goldMetalCode, goldPurity, goldPaidGross, goldFineEq, dateStr, sup.name, Number(id), b.notes || `Gold paid to ${sup.name}`, now);
  }
  if (silverPaid > 0) {
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('SUPPLIER', ?, ?, 'FINE_SILVER_PAYMENT', ?, 'SILVER_999', ?, ?, ?, ?)
    `).run(id, sup.name, silverPaid, sup.name, dateStr, b.notes || `Fine silver paid (${silverPaid}g)`, now);
    db.prepare(`
      INSERT INTO metal_ledger_entries (metal_group, metal_code, purity_percent, gross_weight, entry_type, weight_fine, category, entry_date, reference_no, supplier_id, notes, created_at)
      VALUES ('SILVER', 'SILVER_999', 99.9, ?, 'OUT', ?, 'Supplier Payment', ?, ?, ?, ?, ?)
    `).run(silverPaid, silverPaid, dateStr, sup.name, Number(id), b.notes || `Fine silver paid to ${sup.name}`, now);
  }

  autoBackupIfEnabled('auto');
  res.json(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id));
});

app.post('/api/purchases/:id/settle', (req, res) => {
  const { id } = req.params;
  const p = db.prepare('SELECT * FROM purchases WHERE id = ?').get(id);
  if (!p) return res.status(404).json({ error: 'Receipt not found' });

  const b = req.body || {};
  const goldPaidGross = round3(Math.max(0, Number(b.gold_fine_paid) || 0));
  const goldMetalCode = b.gold_metal_code === 'GOLD_995' ? 'GOLD_995' : 'GOLD_999';
  const goldPurity = goldMetalCode === 'GOLD_995' ? 99.5 : 99.9;
  const goldFineEq = goldMetalCode === 'GOLD_995' ? round3(goldPaidGross * 0.995) : goldPaidGross;
  const silverPaid = round3(Math.max(0, Number(b.silver_fine_paid) || 0));
  const cashPaid = round2(Math.max(0, Number(b.cash_paid) || 0));
  const cashConvGold = round3(Math.max(0, Number(b.cash_converted_gold_fine) || 0));
  const cashConvSilver = round3(Math.max(0, Number(b.cash_converted_silver_fine) || 0));
  const cashConvAmount = round2(Math.max(0, Number(b.cash_converted_amount) || 0));
  const mode = b.payment_mode || 'BANK';
  const bankAccountId = mode !== 'CASH' && b.bank_account_id ? Number(b.bank_account_id) : null;
  const dateStr = b.tx_date || localDateStr();
  const now = new Date().toISOString();

  const isFine = (p.settlement_mode || 'FINE_LEDGER') === 'FINE_LEDGER';
  const isSilver = p.metal_group === 'SILVER';
  const totalGoldSettled = round3(goldFineEq + cashConvGold);
  const totalSilverSettled = round3(silverPaid + cashConvSilver);
  const cashAppliedToCharges = cashConvAmount > 0 ? round2(Math.max(0, cashPaid - cashConvAmount)) : cashPaid;

  const nextGold = round3(Number(p.settled_gold_fine || 0) + totalGoldSettled);
  const nextSilver = round3(Number(p.settled_silver_fine || 0) + totalSilverSettled);
  const nextCash = round2(Number(p.settled_cash || 0) + cashAppliedToCharges);

  const leftGold = isFine && !isSilver ? Math.max(0, Number(p.total_fine_payable || 0) - nextGold) : 0;
  const leftSilver = isFine && isSilver ? Math.max(0, Number(p.total_fine_payable || 0) - nextSilver) : 0;
  const leftCash = Math.max(0, Number(p.cash_total || 0) - nextCash);
  const hasAnyPaid = nextGold > 0 || nextSilver > 0 || nextCash > 0;
  const nextStatus = (leftGold <= 0.002 && leftSilver <= 0.002 && leftCash <= 1)
    ? 'SETTLED'
    : (hasAnyPaid ? 'PARTIAL' : 'UNPAID');

  db.prepare(`
    UPDATE purchases SET settled_gold_fine = ?, settled_silver_fine = ?, settled_cash = ?, settlement_status = ?
    WHERE id = ?
  `).run(nextGold, nextSilver, nextCash, nextStatus, p.id);

  if (p.supplier_id) {
    db.prepare(`
      UPDATE suppliers SET
        metal_balance_gold_fine = ROUND(metal_balance_gold_fine - ?, 3),
        metal_balance_silver_fine = ROUND(metal_balance_silver_fine - ?, 3),
        cash_balance = ROUND(cash_balance - ?, 2)
      WHERE id = ?
    `).run(totalGoldSettled, totalSilverSettled, cashAppliedToCharges, p.supplier_id);
  } else if (p.karigar_id) {
    db.prepare(`
      UPDATE karigars SET
        gold_fine_balance = ROUND(gold_fine_balance - ?, 3),
        silver_fine_balance = ROUND(silver_fine_balance - ?, 3),
        cash_balance = ROUND(cash_balance - ?, 2)
      WHERE id = ?
    `).run(totalGoldSettled, totalSilverSettled, cashAppliedToCharges, p.karigar_id);
  }

  const refLabel = `${p.receipt_no} · ${p.supplier_name}`;
  const rateCutNote = (cashConvGold > 0 || cashConvSilver > 0)
    ? ` (Rate-cut: ${cashConvGold > 0 ? `${cashConvGold}g gold ` : ''}${cashConvSilver > 0 ? `${cashConvSilver}g silver ` : ''}settled in ${mode})`
    : '';
  const baseNote = b.notes ? `${b.notes} (${p.receipt_no})` : `Settled ${p.receipt_no} — ${p.supplier_name}`;

  if (cashPaid > 0) {
    db.prepare(`
      INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, entry_date, reference_no, notes, created_at)
      VALUES ('EXPENSE', 'Supplier Payment', ?, ?, ?, ?, ?, ?, ?)
    `).run(cashPaid, mode, bankAccountId, dateStr, p.receipt_no, baseNote + rateCutNote, now);
    if (p.supplier_id) {
      db.prepare(`
        INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
        VALUES ('SUPPLIER', ?, ?, 'SUPPLIER_PAYMENT', ?, ?, ?, ?, ?, ?)
      `).run(p.supplier_id, p.supplier_name, cashPaid, mode, p.receipt_no, dateStr, baseNote + rateCutNote, now);
    }
  }
  if (goldPaidGross > 0) {
    if (p.supplier_id) {
      db.prepare(`
        INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
        VALUES ('SUPPLIER', ?, ?, 'FINE_GOLD_PAYMENT', ?, ?, ?, ?, ?, ?)
      `).run(p.supplier_id, p.supplier_name, goldFineEq, goldMetalCode, p.receipt_no, dateStr, b.notes || `${goldMetalCode === 'GOLD_995' ? `Gold 995 paid (${goldPaidGross}g = ${goldFineEq}g fine)` : `Fine gold paid (${goldPaidGross}g)`} for ${p.receipt_no}`, now);
    }
    db.prepare(`
      INSERT INTO metal_ledger_entries (metal_group, metal_code, purity_percent, gross_weight, entry_type, weight_fine, category, entry_date, reference_no, supplier_id, notes, created_at)
      VALUES ('GOLD', ?, ?, ?, 'OUT', ?, 'Supplier Payment', ?, ?, ?, ?, ?)
    `).run(goldMetalCode, goldPurity, goldPaidGross, goldFineEq, dateStr, refLabel, p.supplier_id ? Number(p.supplier_id) : null, b.notes || `Gold paid for ${p.receipt_no} (${p.supplier_name})`, now);
  }
  if (silverPaid > 0) {
    if (p.supplier_id) {
      db.prepare(`
        INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
        VALUES ('SUPPLIER', ?, ?, 'FINE_SILVER_PAYMENT', ?, 'SILVER_999', ?, ?, ?, ?)
      `).run(p.supplier_id, p.supplier_name, silverPaid, p.receipt_no, dateStr, b.notes || `Fine silver paid (${silverPaid}g) for ${p.receipt_no}`, now);
    }
    db.prepare(`
      INSERT INTO metal_ledger_entries (metal_group, metal_code, purity_percent, gross_weight, entry_type, weight_fine, category, entry_date, reference_no, supplier_id, notes, created_at)
      VALUES ('SILVER', 'SILVER_999', 99.9, ?, 'OUT', ?, 'Supplier Payment', ?, ?, ?, ?, ?)
    `).run(silverPaid, silverPaid, dateStr, refLabel, p.supplier_id ? Number(p.supplier_id) : null, b.notes || `Fine silver paid for ${p.receipt_no} (${p.supplier_name})`, now);
  }

  autoBackupIfEnabled('auto');
  res.json(db.prepare('SELECT * FROM purchases WHERE id = ?').get(p.id));
});

app.get('/api/karigars/:id/ledger', (req, res) => {
  const { id } = req.params;
  const karigar = db.prepare('SELECT * FROM karigars WHERE id = ?').get(id);
  if (!karigar) return res.status(404).json({ error: 'Karigar not found' });
  const transactions = db.prepare("SELECT * FROM ledger_transactions WHERE party_type = 'KARIGAR' AND party_id = ? ORDER BY id DESC").all(id);
  const orders = db.prepare('SELECT * FROM repairs_orders WHERE karigar_id = ? ORDER BY id DESC').all(id);
  res.json({ karigar, transactions, orders });
});

app.get('/api/suppliers/:id/ledger', (req, res) => {
  const { id } = req.params;
  const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  if (!supplier) return res.status(404).json({ error: 'Supplier not found' });
  const transactions = db.prepare("SELECT * FROM ledger_transactions WHERE party_type = 'SUPPLIER' AND party_id = ? ORDER BY id DESC").all(id);
  const purchases = db.prepare('SELECT * FROM purchases WHERE supplier_id = ? ORDER BY id DESC').all(id);
  res.json({ supplier, transactions, purchases });
});

app.post('/api/karigars/:id/settle', (req, res) => {
  const { id } = req.params;
  const k = db.prepare('SELECT * FROM karigars WHERE id = ?').get(id);
  if (!k) return res.status(404).json({ error: 'Karigar not found' });

  const b = req.body || {};
  const goldPaidGross = round3(b.gold_fine_paid || 0);
  const goldMetalCode = b.gold_metal_code === 'GOLD_995' ? 'GOLD_995' : 'GOLD_999';
  const goldPurity = goldMetalCode === 'GOLD_995' ? 99.5 : 99.9;
  const goldFineEq = goldMetalCode === 'GOLD_995' ? round3(goldPaidGross * 0.995) : goldPaidGross;
  const silverPaid = round3(b.silver_fine_paid || 0);
  const cashPaid = round2(b.cash_paid || 0);
  const direction = String(b.metal_direction || '').toUpperCase() === 'RETURNED' ? 'RETURNED' : 'ISSUED';
  const sign = direction === 'RETURNED' ? -1 : 1;
  const vaultType = direction === 'RETURNED' ? 'IN' : 'OUT';
  const txTypeGold = direction === 'RETURNED' ? 'FINE_GOLD_RETURNED' : 'FINE_GOLD_ISSUED';
  const txTypeSilver = direction === 'RETURNED' ? 'FINE_SILVER_RETURNED' : 'FINE_SILVER_ISSUED';
  const verbLabel = direction === 'RETURNED' ? 'returned by' : 'issued to';
  const catLabel = direction === 'RETURNED' ? 'Karigar Return' : 'Karigar Issue';

  const mode = b.payment_mode || 'RTGS';
  const bankAccountId = mode !== 'CASH' && b.bank_account_id ? Number(b.bank_account_id) : null;
  const dateStr = b.tx_date || localDateStr();
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE karigars SET
      gold_fine_balance = ROUND(gold_fine_balance + ?, 3),
      silver_fine_balance = ROUND(silver_fine_balance + ?, 3),
      cash_balance = ROUND(cash_balance - ?, 2)
    WHERE id = ?
  `).run(sign * goldFineEq, sign * silverPaid, cashPaid, id);

  if (cashPaid > 0) {
    db.prepare(`
      INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, entry_date, reference_no, notes, created_at)
      VALUES ('EXPENSE', 'Karigar Payment', ?, ?, ?, ?, ?, ?, ?)
    `).run(cashPaid, mode, bankAccountId, dateStr, k.name, b.notes || `Paid to Karigar ${k.name}`, now);
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('KARIGAR', ?, ?, 'KARIGAR_PAYMENT', ?, ?, ?, ?, ?, ?)
    `).run(id, k.name, cashPaid, mode, k.name, dateStr, b.notes || `Paid to Karigar ${k.name}`, now);
  }
  if (goldPaidGross > 0) {
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('KARIGAR', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, k.name, txTypeGold, goldFineEq, goldMetalCode, k.name, dateStr, b.notes || `${goldMetalCode === 'GOLD_995' ? `Gold 995 ${verbLabel} ${k.name} (${goldPaidGross}g = ${goldFineEq}g fine)` : `Fine gold ${verbLabel} ${k.name} (${goldPaidGross}g)`}`, now);
    db.prepare(`
      INSERT INTO metal_ledger_entries (metal_group, metal_code, purity_percent, gross_weight, entry_type, weight_fine, category, entry_date, reference_no, notes, created_at)
      VALUES ('GOLD', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(goldMetalCode, goldPurity, goldPaidGross, vaultType, goldFineEq, catLabel, dateStr, k.name, b.notes || `Gold ${verbLabel} ${k.name}`, now);
  }
  if (silverPaid > 0) {
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('KARIGAR', ?, ?, ?, ?, 'SILVER_999', ?, ?, ?, ?)
    `).run(id, k.name, txTypeSilver, silverPaid, k.name, dateStr, b.notes || `Fine silver ${verbLabel} ${k.name} (${silverPaid}g)`, now);
    db.prepare(`
      INSERT INTO metal_ledger_entries (metal_group, metal_code, purity_percent, gross_weight, entry_type, weight_fine, category, entry_date, reference_no, notes, created_at)
      VALUES ('SILVER', 'SILVER_999', 99.9, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(silverPaid, vaultType, silverPaid, catLabel, dateStr, k.name, b.notes || `Fine silver ${verbLabel} ${k.name}`, now);
  }

  autoBackupIfEnabled('auto');
  res.json(db.prepare('SELECT * FROM karigars WHERE id = ?').get(id));
});

app.get('/api/purchases', (req, res) => {
  res.json(db.prepare('SELECT * FROM purchases ORDER BY id DESC').all());
});

app.get('/api/purchase-bills', (req, res) => {
  const purchases = db.prepare(`
    SELECT p.*, s.gstin AS supplier_gstin, s.state AS supplier_state, s.address AS supplier_address
    FROM purchases p
    LEFT JOIN suppliers s ON s.id = p.supplier_id
    ORDER BY p.receipt_date DESC, p.id DESC
  `).all().map((p) => ({
    ...p,
    bill_kind: 'JEWELLERY',
    bill_no: p.receipt_no,
    bill_date: p.receipt_date,
    book_type: p.book_type || 'INTERNAL',
    supplier_bill_no: p.supplier_bill_no || '',
    supplier_gstin: p.supplier_gstin || '',
    supplier_state: p.supplier_state || '',
    supplier_address: p.supplier_address || '',
    gst_amount: Number(p.gst_amount || 0),
    gst_rate: Number(p.gst_rate || 0),
    gst_mode: p.gst_mode || 'CGST_SGST',
    cgst_amount: Number(p.cgst_amount || 0),
    sgst_amount: Number(p.sgst_amount || 0),
    igst_amount: Number(p.igst_amount || 0),
    taxable_value: Number(p.taxable_value || 0),
  }));

  const bullionRows = db.prepare(`
    SELECT m.*, s.name AS sup_name, s.gstin AS supplier_gstin, s.state AS supplier_state, s.address AS supplier_address
    FROM metal_ledger_entries m
    LEFT JOIN suppliers s ON s.id = m.supplier_id
    WHERE m.entry_type = 'IN' AND m.reference_no LIKE 'BUL-%'
    ORDER BY m.entry_date DESC, m.id DESC
  `).all().map((m) => ({
    id: `bul-${m.id}`,
    raw_id: m.id,
    bill_kind: 'BULLION',
    bill_no: m.reference_no,
    supplier_bill_no: '',
    bill_date: m.entry_date,
    supplier_id: m.supplier_id,
    supplier_name: m.sup_name || 'Bullion Dealer / Vault',
    supplier_gstin: m.supplier_gstin || '',
    supplier_state: m.supplier_state || '',
    supplier_address: m.supplier_address || '',
    item_desc: `${m.metal_code === 'GOLD_995' ? 'Gold Bullion (995)' : m.metal_group === 'SILVER' ? 'Fine Silver (999)' : 'Fine Gold (999)'} Purchase`,
    metal_group: m.metal_group,
    metal_code: m.metal_code || (m.metal_group === 'SILVER' ? 'SILVER_999' : 'GOLD_999'),
    gross_weight: Number(m.gross_weight || m.weight_fine || 0),
    net_weight: Number(m.gross_weight || m.weight_fine || 0),
    purity_percent: Number(m.purity_percent || 99.9),
    wastage_percent: 0,
    total_fine_payable: Number(m.weight_fine || 0),
    cash_total: Number(m.cash_amount || 0),
    payment_mode: m.payment_mode || 'CASH',
    book_type: m.book_type || 'INTERNAL',
    gst_amount: 0,
    gst_rate: 0,
    gst_mode: 'CGST_SGST',
    cgst_amount: 0,
    sgst_amount: 0,
    igst_amount: 0,
    taxable_value: Number(m.cash_amount || 0),
    settlement_mode: 'CASH',
    settlement_status: (m.payment_mode === 'CREDIT' || m.payment_mode === 'SUPPLIER_CREDIT') ? 'UNPAID' : 'SETTLED',
    settled_cash: (m.payment_mode === 'CREDIT' || m.payment_mode === 'SUPPLIER_CREDIT') ? 0 : Number(m.cash_amount || 0),
    notes: m.notes || '',
  }));

  const combined = [...purchases, ...bullionRows].sort((a, b) => String(b.bill_date || '').localeCompare(String(a.bill_date || '')));
  res.json(combined);
});

app.put('/api/purchases/:id/meta', (req, res) => {
  const { id } = req.params;
  const p = db.prepare('SELECT * FROM purchases WHERE id = ?').get(id);
  if (!p) return res.status(404).json({ error: 'Purchase bill not found' });
  const b = req.body || {};
  const supplierBillNo = b.supplier_bill_no !== undefined ? String(b.supplier_bill_no).trim() : (p.supplier_bill_no || '');
  const bookType = b.book_type === 'GST' ? 'GST' : (b.book_type === 'INTERNAL' ? 'INTERNAL' : (p.book_type || 'INTERNAL'));
  const gstMode = b.gst_mode === 'IGST' ? 'IGST' : 'CGST_SGST';
  const gstRate = bookType === 'GST' ? Number(b.gst_rate ?? p.gst_rate ?? getSetting('gstRate', '3')) : 0;
  const taxableValue = b.taxable_value !== undefined ? round2(Math.max(0, Number(b.taxable_value) || 0)) : Number(p.taxable_value || 0);
  let gstAmount = 0, cgst = 0, sgst = 0, igst = 0;
  if (bookType === 'GST') {
    gstAmount = b.gst_amount !== undefined && b.gst_amount !== ''
      ? round2(Math.max(0, Number(b.gst_amount) || 0))
      : round2((taxableValue * gstRate) / 100);
    if (gstMode === 'IGST') igst = gstAmount;
    else { cgst = round2(gstAmount / 2); sgst = round2(gstAmount - cgst); }
  }
  const notes = b.notes !== undefined ? String(b.notes).trim() : (p.notes || '');
  const oldGst = round2(Number(p.gst_amount || 0));
  const gstDelta = round2(gstAmount - oldGst);

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      UPDATE purchases SET
        supplier_bill_no = ?, book_type = ?, taxable_value = ?, gst_rate = ?, gst_mode = ?,
        cgst_amount = ?, sgst_amount = ?, igst_amount = ?, gst_amount = ?,
        cash_total = ROUND(cash_total + ?, 2), notes = ?
      WHERE id = ?
    `).run(supplierBillNo, bookType, taxableValue, gstRate, gstMode, cgst, sgst, igst, gstAmount, gstDelta, notes, id);

    if (p.supplier_id && gstDelta !== 0) {
      db.prepare('UPDATE suppliers SET cash_balance = ROUND(cash_balance + ?, 2) WHERE id = ?').run(gstDelta, p.supplier_id);
    }
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json(db.prepare('SELECT * FROM purchases WHERE id = ?').get(id));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/purchases', (req, res) => {
  const b = req.body || {};
  const now = new Date().toISOString();
  const receiptDate = b.receipt_date || localDateStr();
  const receiptNo = b.receipt_no || nextSequenceNo('purchases', 'receipt_no', `PUR-${receiptDate.slice(0, 4)}-`, 3, 1);

  const pieces = Math.max(1, Number(b.pieces) || 1);
  const gross = Number(b.gross_weight) || 0;
  const stone = Number(b.stone_weight) || 0;
  const net = round3(Math.max(0, gross - stone));
  const purity = b.purity_percent !== undefined && b.purity_percent !== '' ? Number(b.purity_percent) : 91.6;
  const wastagePct = b.wastage_percent !== undefined && b.wastage_percent !== ''
    ? Number(b.wastage_percent)
    : Number(getSetting('defaultWastagePct', '3.0'));

  const pureFine = round3(net * (purity / 100));
  const wastageWt = round3(net * (wastagePct / 100));
  const totalFinePayable = round3(pureFine + wastageWt);

  const labourType = b.labour_type || 'FIXED';
  const labourRate = Number(b.labour_rate ?? b.cash_making ?? 0);
  const labourAmount = labourType === 'PER_KG'
    ? round2((net / 1000) * labourRate)
    : labourType === 'PER_GRAM'
      ? round2(net * labourRate)
      : round2(labourRate);

  const unitVal = String(b.unit || 'PCS').toUpperCase() === 'PAIR' ? 'PAIR' : 'PCS';
  const totalActualPieces = unitVal === 'PAIR' ? pieces * 2 : pieces;
  const huidCodes = String(b.huid_codes ?? b.huid ?? '').trim();
  const huidChargeType = b.huid_charge_type || 'FIXED';
  const huidRate = Number(b.huid_rate || 0);
  const huidAmount = huidChargeType === 'PER_PIECE'
    ? round2(totalActualPieces * huidRate)
    : huidChargeType === 'PER_UNIT'
      ? round2(pieces * huidRate)
      : round2(huidRate);

  const metalGroup = b.metal_group || 'GOLD';
  const fineRate10g = Number(b.fine_rate_per_10g) || 0;
  const ratePer10g = fineRate10g > 0
    ? round2(fineRate10g * (purity / 100))
    : (Number(b.rate_per_10g) || 0);
  const effectiveFineRate10g = fineRate10g > 0
    ? fineRate10g
    : (purity > 0 && ratePer10g > 0 ? round2(ratePer10g / (purity / 100)) : ratePer10g);
  const totalCashCharges = round2(labourAmount + huidAmount);
  const bookType = String(b.book_type || 'INTERNAL').toUpperCase() === 'GST' ? 'GST' : 'INTERNAL';
  const gstMode = String(b.gst_mode || 'CGST_SGST').toUpperCase() === 'IGST' ? 'IGST' : 'CGST_SGST';
  const defaultTaxable = b.settlement_mode === 'CASH'
    ? round2(((totalFinePayable * effectiveFineRate10g) / 10) + totalCashCharges)
    : totalCashCharges;
  const taxableValue = b.taxable_value !== undefined && b.taxable_value !== ''
    ? round2(Math.max(0, Number(b.taxable_value) || 0))
    : defaultTaxable;
  const gstRate = bookType === 'GST' ? Number(b.gst_rate ?? getSetting('gstRate', '3')) : 0;
  let gstAmount = 0, cgstAmt = 0, sgstAmt = 0, igstAmt = 0;
  if (bookType === 'GST') {
    gstAmount = b.gst_amount !== undefined && b.gst_amount !== '' && Number(b.gst_amount) > 0
      ? round2(Number(b.gst_amount))
      : round2((taxableValue * gstRate) / 100);
    if (gstMode === 'IGST') igstAmt = gstAmount;
    else { cgstAmt = round2(gstAmount / 2); sgstAmt = round2(gstAmount - cgstAmt); }
  }
  const cashTotal = b.settlement_mode === 'CASH'
    ? round2(((totalFinePayable * effectiveFineRate10g) / 10) + totalCashCharges + gstAmount)
    : round2(totalCashCharges + gstAmount);

  const isKarigarSource = String(b.source || 'SUPPLIER').toUpperCase() === 'KARIGAR';
  const karigarIdVal = isKarigarSource && b.karigar_id ? Number(b.karigar_id) : null;
  let supplierName = b.supplier_name || (isKarigarSource ? 'Karigar' : 'Direct Supplier');
  if (karigarIdVal) {
    const k = db.prepare('SELECT * FROM karigars WHERE id = ?').get(karigarIdVal);
    if (k) supplierName = `${k.name} (Karigar)`;
  } else if (b.supplier_id) {
    const sup = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(b.supplier_id);
    if (sup) supplierName = sup.name;
  }

  const sourceBookingId = b.source_booking_id ? Number(b.source_booking_id) : null;
  const supplierBillNo = String(b.supplier_bill_no || '').trim();
  const info = db.prepare(`
    INSERT INTO purchases (
      receipt_no, supplier_id, karigar_id, supplier_name, receipt_date, item_desc, metal_group, metal_code, unit, pieces,
      gross_weight, stone_weight, net_weight, purity_percent, wastage_percent,
      pure_fine_weight, wastage_weight, total_fine_payable,
      labour_type, labour_rate, labour_amount, huid_charge_type, huid_rate, huid_amount, huid_codes,
      cash_making, rate_per_10g, fine_rate_per_10g, cash_total, settlement_mode, source_booking_id,
      supplier_bill_no, book_type, taxable_value, gst_rate, gst_mode, cgst_amount, sgst_amount, igst_amount, gst_amount, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    receiptNo, isKarigarSource ? null : (b.supplier_id || null), karigarIdVal, supplierName, receiptDate, b.item_desc || 'Jewellery Lot',
    metalGroup, b.metal_code || (metalGroup === 'SILVER' ? 'SILVER_925' : 'GOLD_22K'),
    unitVal, pieces, round3(gross), round3(stone), net, purity, wastagePct,
    pureFine, wastageWt, totalFinePayable,
    labourType, labourRate, labourAmount, huidChargeType, huidRate, huidAmount, huidCodes,
    totalCashCharges, ratePer10g, fineRate10g, cashTotal, b.settlement_mode || 'FINE_LEDGER', sourceBookingId,
    supplierBillNo, bookType, taxableValue, gstRate, gstMode, cgstAmt, sgstAmt, igstAmt, gstAmount, b.notes || '', now
  );

  if (sourceBookingId) {
    db.prepare(`
      UPDATE invoices SET booking_status = 'READY'
      WHERE id = ? AND bill_type = 'ADVANCE_BOOKING' AND COALESCE(booking_status, '') != 'DELIVERED'
    `).run(sourceBookingId);
  }

  if (karigarIdVal) {
    const col = metalGroup === 'SILVER' ? 'silver_fine_balance' : 'gold_fine_balance';
    db.prepare(`UPDATE karigars SET ${col} = ROUND(${col} - ?, 3), cash_balance = ROUND(cash_balance + ?, 2) WHERE id = ?`)
      .run(totalFinePayable, round2(totalCashCharges + gstAmount), karigarIdVal);
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('KARIGAR', ?, ?, 'ORDER_RECEIVED', ?, ?, ?, ?, ?, ?)
    `).run(karigarIdVal, supplierName, totalFinePayable, metalGroup === 'SILVER' ? 'SILVER_999' : 'GOLD_999', receiptNo, receiptDate, `Stock receipt ${receiptNo}: ${b.item_desc || ''} (${totalFinePayable}g fine)`, now);
  } else if (b.supplier_id) {
    if ((b.settlement_mode || 'FINE_LEDGER') === 'FINE_LEDGER') {
      const col = metalGroup === 'SILVER' ? 'metal_balance_silver_fine' : 'metal_balance_gold_fine';
      db.prepare(`UPDATE suppliers SET ${col} = ROUND(${col} + ?, 3), cash_balance = ROUND(cash_balance + ?, 2) WHERE id = ?`)
        .run(totalFinePayable, round2(totalCashCharges + gstAmount), b.supplier_id);
    } else {
      db.prepare('UPDATE suppliers SET cash_balance = ROUND(cash_balance + ?, 2) WHERE id = ?')
        .run(cashTotal, b.supplier_id);
    }
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('SUPPLIER', ?, ?, 'PURCHASE_BILL', ?, ?, ?, ?, ?, ?)
    `).run(b.supplier_id, supplierName, cashTotal, b.settlement_mode || 'FINE_LEDGER', receiptNo, receiptDate, `${receiptNo}: ${b.item_desc || ''} (${totalFinePayable}g fine)`, now);
  }

  if (b.add_to_inventory) {
    const prefix = metalGroup === 'SILVER' ? 'SLV' : 'GLD';
    const nextTag = (b.tag_code || '').trim().toUpperCase() || nextSequenceNo('inventory', 'tag_code', `${prefix}-`, 4, 1001);
    const makingType = b.making_type || (metalGroup === 'SILVER' ? 'PER_GRAM' : 'PERCENT');
    const makingVal = b.making_value !== undefined && b.making_value !== ''
      ? Number(b.making_value)
      : (metalGroup === 'SILVER'
        ? Number(getSetting('defaultSilverMakingPerGram', '25'))
        : Number(getSetting('defaultGoldMakingPct', '12')));
    const folderId = b.folder_id ? Number(b.folder_id) : null;
    let catName = b.category || 'Other';
    if (folderId) {
      const f = db.prepare('SELECT name FROM inventory_folders WHERE id = ?').get(folderId);
      if (f) catName = f.name;
    }
    db.prepare(`
      INSERT INTO inventory (
        tag_code, name, metal_group, metal_code, category, folder_id, purity_percent, huid,
        unit, quantity, gross_weight, stone_weight, net_weight, making_type, making_value,
        stone_charge, wastage_received_pct, purchase_rate_per_10g, fine_rate_per_10g, purchase_date,
        status, supplier_id, photo_path, notes, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'IN_STOCK', ?, ?, ?, ?, ?)
    `).run(
      nextTag,
      b.item_desc || 'Received Jewellery',
      metalGroup,
      b.metal_code || (metalGroup === 'SILVER' ? 'SILVER_925' : 'GOLD_22K'),
      catName,
      folderId,
      purity,
      huidCodes,
      unitVal,
      pieces,
      round3(gross),
      round3(stone),
      net,
      makingType,
      makingVal,
      wastagePct,
      ratePer10g,
      fineRate10g,
      receiptDate,
      isKarigarSource ? null : (b.supplier_id || null),
      b.photo_path || '',
      `From ${receiptNo} (${supplierName}, Wastage ${wastagePct}%)`,
      now,
      now
    );
  }

  autoBackupIfEnabled('auto');
  res.status(201).json(db.prepare('SELECT * FROM purchases WHERE id = ?').get(info.lastInsertRowid));
});

// ---------------- KARIGARS & REPAIRS/CUSTOM ORDERS ----------------
app.get('/api/karigars', (req, res) => {
  res.json(db.prepare('SELECT * FROM karigars ORDER BY id DESC').all());
});

app.post('/api/karigars', (req, res) => {
  const b = req.body || {};
  const info = db.prepare(`
    INSERT INTO karigars (name, phone, specialty, gold_fine_balance, silver_fine_balance, cash_balance, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    b.name || 'Karigar',
    b.phone || '',
    b.specialty || '',
    round3(b.gold_fine_balance || 0),
    round3(b.silver_fine_balance || 0),
    round2(b.cash_balance || 0),
    b.notes || '',
    new Date().toISOString()
  );
  res.status(201).json(db.prepare('SELECT * FROM karigars WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/karigars/:id', (req, res) => {
  const k = db.prepare('SELECT * FROM karigars WHERE id = ?').get(req.params.id);
  if (!k) return res.status(404).json({ error: 'Karigar not found' });
  const b = req.body || {};
  const name = String(b.name ?? k.name).trim() || k.name;
  db.prepare('UPDATE karigars SET name = ?, phone = ?, specialty = ?, notes = ? WHERE id = ?')
    .run(name, String(b.phone ?? k.phone).trim(), String(b.specialty ?? k.specialty).trim(), String(b.notes ?? k.notes).trim(), k.id);
  autoBackupIfEnabled('auto');
  res.json(db.prepare('SELECT * FROM karigars WHERE id = ?').get(k.id));
});

app.delete('/api/karigars/:id', requireOwnerIfPinSet, (req, res) => {
  const k = db.prepare('SELECT * FROM karigars WHERE id = ?').get(req.params.id);
  if (!k) return res.status(404).json({ error: 'Karigar not found' });
  const hasOrd = db.prepare('SELECT COUNT(*) as c FROM repairs_orders WHERE karigar_id = ?').get(k.id).c;
  const hasBal = Math.abs(Number(k.gold_fine_balance || 0)) > 0.002 || Math.abs(Number(k.silver_fine_balance || 0)) > 0.002 || Math.abs(Number(k.cash_balance || 0)) > 1;
  if (hasOrd > 0 || hasBal) {
    return res.status(400).json({ error: 'Cannot delete karigar with existing orders or open balance.' });
  }
  db.prepare('DELETE FROM karigars WHERE id = ?').run(k.id);
  autoBackupIfEnabled('auto');
  res.json({ ok: true });
});

app.get('/api/repairs', (req, res) => {
  res.json(db.prepare('SELECT * FROM repairs_orders ORDER BY id DESC').all());
});

app.post('/api/repairs', (req, res) => {
  const b = req.body || {};
  const now = new Date().toISOString();
  const orderNo = b.order_no || nextSequenceNo('repairs_orders', 'order_no', `ORD-${localDateStr().slice(0, 4)}-`, 3, 1);

  let karigarName = b.karigar_name || '';
  if (b.karigar_id) {
    const k = db.prepare('SELECT * FROM karigars WHERE id = ?').get(b.karigar_id);
    if (k) karigarName = k.name;
  }

  const savedCustId = upsertCustomerFromSlip({
    customerId: b.customer_id || null,
    name: b.customer_name || 'Walk-in Customer',
    phone: b.customer_phone || '',
    address: b.customer_address || '',
    now,
  });

  const metalIssued = round3(b.metal_issued_weight || 0);
  const issuedCodeRaw = String(b.issued_metal_code || '').toUpperCase();
  const issuedMetalCode = ['GOLD_995', 'GOLD_999', 'SILVER_999'].includes(issuedCodeRaw)
    ? issuedCodeRaw
    : ((b.metal_group || 'GOLD') === 'SILVER' ? 'SILVER_999' : 'GOLD_999');
  const issuedPurity = issuedMetalCode === 'GOLD_995' ? 99.5 : 99.9;
  const issuedFineEq = issuedMetalCode === 'GOLD_995' ? round3(metalIssued * 0.995) : metalIssued;
  const issuedGroup = issuedMetalCode === 'SILVER_999' ? 'SILVER' : 'GOLD';
  // Keep order metal_group synced with issued metal so receiving & inventory always match
  const metalGroup = issuedGroup;
  const initLabour = round2(b.labour_charge || 0);
  const initAdvance = round2(b.customer_advance || 0);
  const sourceBookingId = b.source_booking_id ? Number(b.source_booking_id) : null;
  const info = db.prepare(`
    INSERT INTO repairs_orders (
      order_no, order_type, customer_id, customer_name, customer_phone,
      karigar_id, karigar_name, item_desc, metal_group, purity_percent,
      metal_issued_weight, issued_metal_code, metal_received_gross, stone_weight, metal_received_net,
      wastage_percent, wastage_weight, total_fine_accounted,
      labour_charge, customer_estimate, customer_advance, due_date, status, source_booking_id, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    orderNo, b.order_type || 'REPAIR', savedCustId, b.customer_name || 'Walk-in Customer', b.customer_phone || '',
    b.karigar_id || null, karigarName, b.item_desc || 'Repair / Order', metalGroup, Number(b.purity_percent) || (metalGroup === 'SILVER' ? 92.5 : 91.6),
    metalIssued, issuedMetalCode, Number(b.wastage_percent) || Number(getSetting('defaultWastagePct', '3.0')),
    initLabour, round2(b.customer_estimate || 0), initAdvance,
    b.due_date || '', b.status || 'PENDING', sourceBookingId, b.notes || '', now, now
  );

  if (b.karigar_id && initLabour > 0) {
    db.prepare('UPDATE karigars SET cash_balance = ROUND(cash_balance + ?, 2) WHERE id = ?').run(initLabour, b.karigar_id);
  }
  // Only record customer_advance in Cashbook/Customer Ledger for standalone orders (bookings already logged their advance)
  if (!sourceBookingId && initAdvance > 0) {
    if (savedCustId) {
      db.prepare('UPDATE customers SET advance_balance = ROUND(advance_balance + ?, 2) WHERE id = ?').run(initAdvance, savedCustId);
      db.prepare(`
        INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
        VALUES ('CUSTOMER', ?, ?, 'ORDER_ADVANCE', ?, 'CASH', ?, ?, ?, ?)
      `).run(savedCustId, b.customer_name || 'Customer', initAdvance, orderNo, localDateStr(), `Advance for order ${orderNo}`, now);
    }
    db.prepare(`
      INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, entry_date, reference_no, notes, created_at)
      VALUES ('INCOME', 'Order / Repair Advance', ?, 'CASH', ?, ?, ?, ?)
    `).run(initAdvance, localDateStr(), orderNo, `${b.customer_name || 'Customer'} (${orderNo})`, now);
  }

  if (sourceBookingId) {
    db.prepare(`
      UPDATE invoices SET booking_status = 'WITH_KARIGAR'
      WHERE id = ? AND bill_type = 'ADVANCE_BOOKING' AND COALESCE(booking_status, '') != 'DELIVERED'
    `).run(sourceBookingId);
  }

  if (b.karigar_id && metalIssued > 0) {
    const col = issuedGroup === 'SILVER' ? 'silver_fine_balance' : 'gold_fine_balance';
    db.prepare(`UPDATE karigars SET ${col} = ROUND(${col} + ?, 3) WHERE id = ?`).run(issuedFineEq, b.karigar_id);
    const issueLabel = issuedMetalCode === 'GOLD_995'
      ? `Gold 995 issued for ${orderNo} (${metalIssued}g = ${issuedFineEq}g fine)`
      : `Fine ${issuedGroup === 'SILVER' ? 'silver' : 'gold'} issued for ${orderNo} (${metalIssued}g)`;
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('KARIGAR', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      b.karigar_id,
      karigarName || 'Karigar',
      issuedGroup === 'SILVER' ? 'FINE_SILVER_ISSUED' : 'FINE_GOLD_ISSUED',
      issuedFineEq,
      issuedMetalCode,
      orderNo,
      localDateStr(),
      issueLabel,
      now
    );
    db.prepare(`
      INSERT INTO metal_ledger_entries (metal_group, metal_code, purity_percent, gross_weight, entry_type, weight_fine, category, entry_date, reference_no, notes, created_at)
      VALUES (?, ?, ?, ?, 'OUT', ?, 'Karigar Order Issue', ?, ?, ?, ?)
    `).run(
      issuedGroup,
      issuedMetalCode,
      issuedPurity,
      metalIssued,
      issuedFineEq,
      localDateStr(),
      orderNo,
      `${issueLabel} — ${karigarName}`,
      now
    );
  }

  autoBackupIfEnabled('auto');
  res.status(201).json(db.prepare('SELECT * FROM repairs_orders WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/repairs/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM repairs_orders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Order not found' });

  const b = req.body || {};
  const recGross = round3(b.metal_received_gross ?? existing.metal_received_gross);
  const stone = round3(b.stone_weight ?? existing.stone_weight);
  const recNet = round3(Math.max(0, recGross - stone));
  const purity = Number(b.purity_percent ?? existing.purity_percent);
  const wastagePct = Number(b.wastage_percent ?? existing.wastage_percent);
  const wastageWt = round3(recNet * (wastagePct / 100));
  const fineAccounted = round3((recNet * (purity / 100)) + wastageWt);
  const newStatus = b.status ?? existing.status;
  const now = new Date().toISOString();

  // Adjust karigar fine balance by delta so both first receive and subsequent weight edits stay exact
  const fineDelta = round3(fineAccounted - (Number(existing.total_fine_accounted) || 0));
  if (existing.karigar_id && fineDelta !== 0) {
    const col = existing.metal_group === 'SILVER' ? 'silver_fine_balance' : 'gold_fine_balance';
    db.prepare(`UPDATE karigars SET ${col} = ROUND(${col} - ?, 3) WHERE id = ?`).run(fineDelta, existing.karigar_id);
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('KARIGAR', ?, ?, 'ORDER_RECEIVED', ?, ?, ?, ?, ?, ?)
    `).run(
      existing.karigar_id,
      existing.karigar_name || 'Karigar',
      fineDelta,
      existing.metal_group === 'SILVER' ? 'SILVER_999' : 'GOLD_999',
      existing.order_no,
      localDateStr(),
      `Received ${recNet}g net (${purity}% + ${wastagePct}% wastage, Δ ${fineDelta}g fine) for ${existing.order_no}`,
      now
    );
  }
  const newLabour = round2(b.labour_charge ?? existing.labour_charge);
  const labourDelta = round2(newLabour - (Number(existing.labour_charge) || 0));
  if (existing.karigar_id && labourDelta !== 0) {
    db.prepare('UPDATE karigars SET cash_balance = ROUND(cash_balance + ?, 2) WHERE id = ?').run(labourDelta, existing.karigar_id);
  }

  let invAdded = Number(existing.inventory_added) ? 1 : 0;
  let addedTag = '';
  if (b.add_to_inventory && !invAdded && recNet > 0) {
    const mGroup = existing.metal_group === 'SILVER' ? 'SILVER' : 'GOLD';
    const prefix = mGroup === 'SILVER' ? 'SLV' : 'GLD';
    addedTag = nextSequenceNo('inventory', 'tag_code', `${prefix}-`, 4, 1001);
    const fineRateRow = db.prepare('SELECT rate_per_10g FROM metal_rates WHERE metal_code = ?')
      .get(mGroup === 'SILVER' ? 'SILVER_999' : 'GOLD_24K');
    const fineRate10g = Number(fineRateRow?.rate_per_10g || 0);
    const purityRate10g = fineRate10g > 0 ? round2(fineRate10g * (purity / 100)) : 0;
    const folderId = b.folder_id ? Number(b.folder_id) : null;
    let catName = mGroup === 'SILVER' ? 'Silver Jewellery' : 'Gold Jewellery';
    if (folderId) {
      const f = db.prepare('SELECT name FROM inventory_folders WHERE id = ?').get(folderId);
      if (f) catName = f.name;
    }
    const makingType = mGroup === 'SILVER' ? 'PER_GRAM' : 'PERCENT';
    const makingVal = mGroup === 'SILVER'
      ? Number(getSetting('defaultSilverMakingPerGram', '25'))
      : Number(getSetting('defaultGoldMakingPct', '12'));
    db.prepare(`
      INSERT INTO inventory (
        tag_code, name, metal_group, metal_code, category, folder_id, purity_percent, huid,
        unit, quantity, gross_weight, stone_weight, net_weight, making_type, making_value,
        stone_charge, wastage_received_pct, purchase_rate_per_10g, fine_rate_per_10g, purchase_date,
        status, supplier_id, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, '', 'PCS', 1, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'IN_STOCK', NULL, ?, ?, ?)
    `).run(
      addedTag,
      existing.item_desc,
      mGroup,
      mGroup === 'SILVER'
        ? (purity >= 99 ? 'SILVER_999' : 'SILVER_925')
        : (purity >= 99 ? 'GOLD_24K' : purity >= 88 ? 'GOLD_22K' : purity >= 72 ? 'GOLD_18K' : 'GOLD_14K'),
      catName,
      folderId,
      purity,
      recGross,
      stone,
      recNet,
      makingType,
      makingVal,
      wastagePct,
      purityRate10g,
      fineRate10g,
      localDateStr(),
      `From Karigar Order ${existing.order_no} (${existing.karigar_name || 'In-house'})`,
      now,
      now
    );
    invAdded = 1;
  }

  db.prepare(`
    UPDATE repairs_orders SET
      metal_received_gross = ?, stone_weight = ?, metal_received_net = ?,
      wastage_percent = ?, wastage_weight = ?, total_fine_accounted = ?,
      labour_charge = ?, status = ?, inventory_added = ?, notes = ?, updated_at = ?
    WHERE id = ?
  `).run(
    recGross, stone, recNet, wastagePct, wastageWt, fineAccounted,
    newLabour,
    newStatus,
    invAdded,
    b.notes ?? existing.notes,
    now,
    id
  );
  if (existing.source_booking_id && newStatus === 'READY') {
    db.prepare(`
      UPDATE invoices SET booking_status = 'READY'
      WHERE id = ? AND bill_type = 'ADVANCE_BOOKING' AND COALESCE(booking_status, '') != 'DELIVERED'
    `).run(existing.source_booking_id);
  }
  autoBackupIfEnabled('auto');
  res.json({ ...db.prepare('SELECT * FROM repairs_orders WHERE id = ?').get(id), added_inventory_tag: addedTag });
});

// ---------------- ACTIVE ORDERS (CUSTOM BOOKINGS -> KARIGAR/SUPPLIER -> INVOICE) ----------------
app.get('/api/active-orders', (req, res) => {
  const { scope = 'ACTIVE' } = req.query;
  const rows = db.prepare("SELECT * FROM invoices WHERE bill_type = 'ADVANCE_BOOKING' AND status != 'VOIDED' ORDER BY id DESC").all();
  const getItems = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC');
  const getPayments = db.prepare('SELECT * FROM invoice_payments WHERE invoice_id = ? ORDER BY payment_date ASC, id ASC');
  const getOldGold = db.prepare('SELECT * FROM old_gold_stock WHERE invoice_id = ?');
  const getRepair = db.prepare('SELECT * FROM repairs_orders WHERE source_booking_id = ? ORDER BY id DESC LIMIT 1');
  const getPurchase = db.prepare('SELECT * FROM purchases WHERE source_booking_id = ? ORDER BY id DESC LIMIT 1');
  const getInvNo = db.prepare('SELECT bill_no FROM invoices WHERE id = ?');

  const enriched = rows.map((inv) => {
    const items = getItems.all(inv.id);
    const payments = getPayments.all(inv.id);
    const oldGold = getOldGold.all(inv.id);
    const linkedRepair = getRepair.get(inv.id) || null;
    const linkedPurchase = getPurchase.get(inv.id) || null;
    const convertedInv = inv.converted_invoice_id ? getInvNo.get(inv.converted_invoice_id) : null;

    let stage = 'BOOKED';
    if (inv.converted_invoice_id || inv.booking_status === 'DELIVERED') stage = 'INVOICED';
    else if (inv.booking_status === 'READY' || linkedRepair?.status === 'READY' || linkedPurchase) stage = 'READY';
    else if (inv.booking_status === 'WITH_KARIGAR' || (linkedRepair && linkedRepair.status !== 'DELIVERED')) stage = 'WITH_KARIGAR';
    else if (inv.booking_status === 'WITH_SUPPLIER') stage = 'WITH_SUPPLIER';

    return {
      ...inv,
      items,
      payments,
      oldGold,
      linked_repair: linkedRepair,
      linked_purchase: linkedPurchase,
      converted_invoice_no: convertedInv?.bill_no || '',
      order_stage: stage,
    };
  });

  if (scope === 'COMPLETED') return res.json(enriched.filter((o) => o.order_stage === 'INVOICED'));
  if (scope === 'ALL') return res.json(enriched);
  return res.json(enriched.filter((o) => o.order_stage !== 'INVOICED'));
});

app.post('/api/active-orders/:id/forward-supplier', (req, res) => {
  const { id } = req.params;
  const inv = db.prepare("SELECT * FROM invoices WHERE id = ? AND bill_type = 'ADVANCE_BOOKING'").get(id);
  if (!inv) return res.status(404).json({ error: 'Booking not found' });
  if (inv.booking_status === 'DELIVERED' || inv.converted_invoice_id) {
    return res.status(400).json({ error: 'Booking is already invoiced.' });
  }
  const b = req.body || {};
  let supId = b.supplier_id ? Number(b.supplier_id) : null;
  let supName = String(b.supplier_name || '').trim();
  if (supId) {
    const existingSup = db.prepare('SELECT id, name FROM suppliers WHERE id = ?').get(supId);
    if (existingSup) supName = existingSup.name;
    else supId = null;
  }
  if (!supId && supName) {
    const byName = db.prepare('SELECT id, name FROM suppliers WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1').get(supName);
    if (byName) {
      supId = byName.id;
      supName = byName.name;
    } else {
      const info = db.prepare(`
        INSERT INTO suppliers (name, phone, city, metal_balance_gold_fine, metal_balance_silver_fine, cash_balance, notes, created_at)
        VALUES (?, ?, ?, 0, 0, 0, ?, ?)
      `).run(supName, String(b.supplier_phone || '').trim(), String(b.supplier_city || '').trim(), 'Auto-saved from Active Order', new Date().toISOString());
      supId = Number(info.lastInsertRowid);
    }
  }
  const noteSuffix = supName ? ` [Sent to Supplier: ${supName}${b.notes ? ` — ${b.notes}` : ''}]` : '';
  const nextNotes = noteSuffix ? `${inv.notes || ''}${noteSuffix}`.trim() : inv.notes;
  db.prepare("UPDATE invoices SET booking_status = 'WITH_SUPPLIER', notes = ? WHERE id = ?").run(nextNotes, id);
  autoBackupIfEnabled('auto');
  res.json({ ok: true, id: Number(id), booking_status: 'WITH_SUPPLIER', supplier_id: supId, supplier_name: supName });
});

app.post('/api/active-orders/:id/stage', (req, res) => {
  const { id } = req.params;
  const { stage } = req.body || {};
  const allowed = ['BOOKED', 'WITH_KARIGAR', 'WITH_SUPPLIER', 'READY'];
  if (!allowed.includes(stage)) return res.status(400).json({ error: 'Invalid order stage.' });
  const inv = db.prepare("SELECT * FROM invoices WHERE id = ? AND bill_type = 'ADVANCE_BOOKING'").get(id);
  if (!inv) return res.status(404).json({ error: 'Booking not found' });
  if (inv.booking_status === 'DELIVERED' || inv.converted_invoice_id) {
    return res.status(400).json({ error: 'Booking is already invoiced.' });
  }
  db.prepare('UPDATE invoices SET booking_status = ? WHERE id = ?').run(stage, id);
  autoBackupIfEnabled('auto');
  res.json({ ok: true, id: Number(id), booking_status: stage });
});

// ---------------- ACTIVE UDHAAR (ONLY PENDING BALANCES) ----------------
app.get('/api/active-udhaar', (req, res) => {
  const { q = '' } = req.query;
  const like = `%${String(q || '').trim()}%`;
  const customers = db.prepare(`
    SELECT * FROM customers
    WHERE udhaar_balance > 0.005
      AND (name LIKE ? OR phone LIKE ? OR address LIKE ?)
    ORDER BY udhaar_balance DESC, name ASC
  `).all(like, like, like);

  const getUnpaidInvoices = db.prepare(`
    SELECT id, bill_no, bill_date, grand_total, total_paid, balance_due, status
    FROM invoices
    WHERE customer_id = ? AND bill_type = 'TAX_INVOICE' AND status != 'VOIDED' AND balance_due > 0.005
    ORDER BY bill_date ASC, id ASC
  `);

  let totalUdhaar = 0;
  let unpaidInvoicesCount = 0;
  const rows = customers.map((c) => {
    const unpaid = getUnpaidInvoices.all(c.id);
    totalUdhaar += Number(c.udhaar_balance) || 0;
    unpaidInvoicesCount += unpaid.length;
    return {
      ...c,
      unpaid_invoices: unpaid,
      unpaid_count: unpaid.length,
      oldest_due_date: unpaid[0]?.bill_date || '',
    };
  });

  res.json({
    rows,
    summary: {
      total_udhaar: round2(totalUdhaar),
      pending_customers: rows.length,
      unpaid_invoices_count: unpaidInvoicesCount,
    },
  });
});

// ---------------- GOLD SCHEMES / KITTY ----------------
app.get('/api/schemes', (req, res) => {
  const schemes = db.prepare('SELECT * FROM schemes ORDER BY id DESC').all();
  const installments = db.prepare('SELECT * FROM scheme_installments ORDER BY installment_no ASC').all();
  const map = new Map();
  for (const s of schemes) map.set(s.id, { ...s, installments: [] });
  for (const ins of installments) {
    if (map.has(ins.scheme_id)) map.get(ins.scheme_id).installments.push(ins);
  }
  res.json(Array.from(map.values()));
});

app.post('/api/schemes', (req, res) => {
  const b = req.body || {};
  const now = new Date().toISOString();
  const startDate = b.start_date || now.slice(0, 10);
  const totalMonths = Number(b.total_months) || 11;
  const monthlyAmt = round2(b.monthly_amount || 5000);
  const d = new Date(startDate);
  d.setMonth(d.getMonth() + totalMonths);
  const maturityDate = b.maturity_date || d.toISOString().slice(0, 10);

  const schemeNo = b.scheme_no || nextSequenceNo('schemes', 'scheme_no', `KIT-${startDate.slice(0, 4)}-`, 3, 1);

  const savedCustId = upsertCustomerFromSlip({
    customerId: b.customer_id || null,
    name: b.customer_name || 'Customer',
    phone: b.customer_phone || '',
    address: b.customer_address || '',
    now,
  });

  const info = db.prepare(`
    INSERT INTO schemes (scheme_no, customer_id, customer_name, customer_phone, plan_name, monthly_amount, total_months, bonus_amount, start_date, maturity_date, months_paid, total_deposited, status, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'ACTIVE', ?, ?)
  `).run(
    schemeNo, savedCustId, b.customer_name || 'Customer', b.customer_phone || '',
    b.plan_name || 'Swarna Labh 11+1', monthlyAmt, totalMonths, round2(b.bonus_amount ?? monthlyAmt),
    startDate, maturityDate, b.notes || '', now
  );
  res.status(201).json(db.prepare('SELECT * FROM schemes WHERE id = ?').get(info.lastInsertRowid));
});

app.post('/api/schemes/:id/installment', (req, res) => {
  const { id } = req.params;
  const scheme = db.prepare('SELECT * FROM schemes WHERE id = ?').get(id);
  if (!scheme) return res.status(404).json({ error: 'Scheme not found' });
  if (scheme.status === 'REDEEMED') {
    return res.status(400).json({ error: 'Cannot add installments to an already redeemed scheme.' });
  }

  const b = req.body || {};
  const amt = round2(b.amount || scheme.monthly_amount);
  const mode = b.payment_mode || 'UPI';
  const bankAccountId = mode !== 'CASH' && b.bank_account_id ? Number(b.bank_account_id) : null;
  const paidDate = b.paid_date || localDateStr();
  const nextNo = scheme.months_paid + 1;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO scheme_installments (scheme_id, installment_no, amount, payment_mode, paid_date, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, nextNo, amt, mode, paidDate, b.notes || `Month ${nextNo}`);

  const newStatus = nextNo >= scheme.total_months ? 'MATURED' : 'ACTIVE';
  db.prepare(`
    UPDATE schemes SET months_paid = ?, total_deposited = ROUND(total_deposited + ?, 2), status = ? WHERE id = ?
  `).run(nextNo, amt, newStatus, id);

  if (scheme.customer_id) {
    db.prepare(`
      INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
      VALUES ('CUSTOMER', ?, ?, 'SCHEME_INSTALLMENT', ?, ?, ?, ?, ?, ?)
    `).run(scheme.customer_id, scheme.customer_name, amt, mode, scheme.scheme_no, paidDate, `Scheme ${scheme.scheme_no} Inst #${nextNo}`, now);
  }

  db.prepare(`
    INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, entry_date, reference_no, notes, created_at)
    VALUES ('INCOME', 'Scheme Installment', ?, ?, ?, ?, ?, ?, ?)
  `).run(amt, mode, bankAccountId, paidDate, scheme.scheme_no, `${scheme.customer_name} - Inst #${nextNo}`, now);

  autoBackupIfEnabled('auto');
  res.json(db.prepare('SELECT * FROM schemes WHERE id = ?').get(id));
});

app.post('/api/schemes/:id/redeem', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM schemes WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Scheme not found' });
  if (existing.status === 'REDEEMED') {
    return res.status(400).json({ error: 'Scheme is already redeemed.' });
  }
  const now = new Date().toISOString();
  const dateStr = localDateStr();
  const deposited = round2(existing.total_deposited || 0);
  const bonus = round2(existing.bonus_amount || 0);
  const creditTotal = round2(deposited + bonus);

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare("UPDATE schemes SET status = 'REDEEMED' WHERE id = ?").run(id);
    if (existing.customer_id && creditTotal > 0) {
      db.prepare('UPDATE customers SET advance_balance = ROUND(advance_balance + ?, 2) WHERE id = ?').run(creditTotal, existing.customer_id);
      db.prepare(`
        INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
        VALUES ('CUSTOMER', ?, ?, 'SCHEME_REDEEMED', ?, 'ADVANCE', ?, ?, ?, ?)
      `).run(existing.customer_id, existing.customer_name, creditTotal, existing.scheme_no, dateStr, `Redeemed ${existing.scheme_no} (Deposited ₹${deposited} + Bonus ₹${bonus})`, now);
    }
    if (bonus > 0) {
      db.prepare(`
        INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, entry_date, reference_no, notes, created_at)
        VALUES ('EXPENSE', 'Scheme Bonus', ?, 'ADJUSTMENT', ?, ?, ?, ?)
      `).run(bonus, dateStr, existing.scheme_no, `Bonus on ${existing.scheme_no} — ${existing.customer_name}`, now);
    }
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json(db.prepare('SELECT * FROM schemes WHERE id = ?').get(id));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

// ---------------- REPORTS & CASHBOOK ----------------
app.get('/api/cashbook', (req, res) => {
  res.json(db.prepare('SELECT * FROM cashbook_entries ORDER BY id DESC').all());
});

app.post('/api/cashbook', (req, res) => {
  const b = req.body || {};
  const bankAccountId = b.payment_mode !== 'CASH' && b.bank_account_id ? Number(b.bank_account_id) : null;
  const accountId = b.account_id ? Number(b.account_id) : null;
  let category = String(b.category || '').trim();
  if (accountId && !category) {
    const acc = db.prepare('SELECT name FROM tally_accounts WHERE id = ?').get(accountId);
    if (acc) category = acc.name;
  }
  const info = db.prepare(`
    INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, account_id, entry_date, reference_no, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    b.entry_type === 'INCOME' ? 'INCOME' : 'EXPENSE',
    category || 'General',
    round2(b.amount || 0),
    b.payment_mode || 'CASH',
    bankAccountId,
    accountId,
    b.entry_date || localDateStr(),
    b.reference_no || '',
    b.notes || '',
    new Date().toISOString()
  );
  autoBackupIfEnabled('auto');
  res.status(201).json(db.prepare('SELECT * FROM cashbook_entries WHERE id = ?').get(info.lastInsertRowid));
});

app.delete('/api/cashbook/:id', requireOwnerIfPinSet, (req, res) => {
  const row = db.prepare('SELECT * FROM cashbook_entries WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Cashbook entry not found' });
  db.exec('BEGIN IMMEDIATE;');
  try {
    // Delete both legs of an internal Cash<->Bank or Bank<->Bank transfer
    if (row.reference_no && row.reference_no.startsWith('TRF-')) {
      db.prepare('DELETE FROM cashbook_entries WHERE reference_no = ?').run(row.reference_no);
    } else if (row.reference_no && row.reference_no.startsWith('BUL-')) {
      // Reverse paired bullion purchase/sale from Metal Vault & Supplier ledger too
      const ml = db.prepare('SELECT * FROM metal_ledger_entries WHERE reference_no = ?').get(row.reference_no);
      if (ml) {
        db.prepare('DELETE FROM metal_ledger_entries WHERE id = ?').run(ml.id);
      }
      db.prepare('DELETE FROM ledger_transactions WHERE reference_no = ?').run(row.reference_no);
      db.prepare('DELETE FROM cashbook_entries WHERE reference_no = ?').run(row.reference_no);
    } else {
      db.prepare('DELETE FROM cashbook_entries WHERE id = ?').run(req.params.id);
    }
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/reports/summary', requireOwnerIfPinSet, (req, res) => {
  const { from = '2000-01-01', to = '2099-12-31' } = req.query;

  const salesByType = db.prepare(`
    SELECT bill_type, COUNT(*) as count,
      COALESCE(SUM(subtotal), 0) as metal_total,
      COALESCE(SUM(making_total), 0) as making_total,
      COALESCE(SUM(cgst_amount), 0) as cgst_total,
      COALESCE(SUM(sgst_amount), 0) as sgst_total,
      COALESCE(SUM(igst_amount), 0) as igst_total,
      COALESCE(SUM(old_gold_amount), 0) as old_gold_total,
      COALESCE(SUM(grand_total), 0) as grand_total,
      COALESCE(SUM(total_paid), 0) as paid_total,
      COALESCE(SUM(balance_due), 0) as due_total
    FROM invoices WHERE bill_date BETWEEN ? AND ? AND status != 'VOIDED'
    GROUP BY bill_type
  `).all(from, to);

  const gstInvoices = db.prepare(`
    SELECT id, bill_no, bill_date, customer_name, customer_gstin, taxable_amount, cgst_amount, sgst_amount, igst_amount, grand_total
    FROM invoices WHERE bill_type = 'TAX_INVOICE' AND status != 'VOIDED' AND bill_date BETWEEN ? AND ?
    ORDER BY bill_date DESC, id DESC
  `).all(from, to);

  const wastageSummary = db.prepare(`
    SELECT metal_group, COUNT(*) as receipts,
      COALESCE(SUM(net_weight), 0) as total_net,
      COALESCE(SUM(pure_fine_weight), 0) as total_pure,
      COALESCE(SUM(wastage_weight), 0) as total_wastage,
      COALESCE(SUM(total_fine_payable), 0) as total_payable_fine
    FROM purchases WHERE receipt_date BETWEEN ? AND ?
    GROUP BY metal_group
  `).all(from, to);

  const cashbookTotals = db.prepare(`
    SELECT entry_type, COALESCE(SUM(amount), 0) as total
    FROM cashbook_entries WHERE entry_date BETWEEN ? AND ?
    GROUP BY entry_type
  `).all(from, to);

  // Only true operating showroom expenses count toward P&L (excludes transfers, bullion swaps, supplier/karigar payments already in COGS/labour, refunds, capital/drawings)
  const nonPnlCats = new Set([
    'Transfer to Bank', 'Withdrawal to Cash', 'Bank Transfer Out',
    'Transfer from Cash', 'Deposit from Bank', 'Bank Transfer In',
    'Bullion Purchase', 'Bullion Sale',
    'Supplier Payment', 'Karigar Payment',
    'Sales Return Refund',
    'Old Gold Purchase', 'Old Silver Purchase',
    'Owner Capital', 'Owner Drawings',
  ]);
  const expRows = db.prepare(`
    SELECT category, COALESCE(SUM(amount), 0) as total
    FROM cashbook_entries WHERE entry_type = 'EXPENSE' AND entry_date BETWEEN ? AND ?
    GROUP BY category
  `).all(from, to);
  const operatingExpense = round2(expRows.reduce((s, r) => (nonPnlCats.has(r.category) ? s : s + Number(r.total || 0)), 0));

  const oldGoldHeld = db.prepare("SELECT * FROM old_gold_stock ORDER BY id DESC").all();

  // Profit & Loss & Stock Appreciation Analytics (TAX_INVOICE only — excludes Estimates & Advance Bookings)
  const soldLines = db.prepare(`
    SELECT ii.*, i.bill_type, i.bill_date
    FROM invoice_items ii
    JOIN invoices i ON i.id = ii.invoice_id
    WHERE i.bill_type = 'TAX_INVOICE' AND i.status != 'VOIDED' AND i.bill_date BETWEEN ? AND ?
  `).all(from, to);

  const discountsRow = db.prepare(`
    SELECT COALESCE(SUM(discount), 0) as total_discount
    FROM invoices WHERE bill_type = 'TAX_INVOICE' AND status != 'VOIDED' AND bill_date BETWEEN ? AND ?
  `).get(from, to);

  let soldMetalRevenue = 0;
  let soldMetalCost = 0;
  let soldMakingEarned = 0;
  let soldStoneEarned = 0;
  for (const line of soldLines) {
    soldMetalRevenue += Number(line.metal_amount) || 0;
    const costRate = Number(line.cost_rate_per_gram) > 0 ? Number(line.cost_rate_per_gram) : Number(line.rate_per_gram);
    soldMetalCost += (Number(line.net_weight) || 0) * costRate;
    soldMakingEarned += Number(line.making_amount) || 0;
    soldStoneEarned += Number(line.stone_charge) || 0;
  }

  const karigarLabourRow = db.prepare(`
    SELECT COALESCE(SUM(labour_charge), 0) as total_labour
    FROM repairs_orders WHERE created_at BETWEEN ? AND ?
  `).get(`${from}T00:00:00`, `${to}T23:59:59`);

  const liveRates = db.prepare('SELECT * FROM metal_rates').all();
  const rateMap = new Map(liveRates.map((r) => [r.metal_code, Number(r.rate_per_10g)]));
  const gold24Rate = rateMap.get('GOLD_24K') || 78500;
  const silver999Rate = rateMap.get('SILVER_999') || 960;

  function currentRate10g(metalCode, metalGroup, purityPct) {
    if (rateMap.has(metalCode)) return rateMap.get(metalCode);
    return metalGroup === 'SILVER'
      ? round2(silver999Rate * (Number(purityPct) / 100))
      : round2(gold24Rate * (Number(purityPct) / 100));
  }

  const purchaseLots = db.prepare('SELECT * FROM purchases WHERE receipt_date BETWEEN ? AND ? ORDER BY receipt_date DESC, id DESC').all(from, to);
  const lotComparisons = purchaseLots.map((p) => {
    const todayRate = currentRate10g(p.metal_code, p.metal_group, p.purity_percent);
    const purityPct = Number(p.purity_percent) || 0;
    const wastagePct = Number(p.wastage_percent) || 0;
    const baseBoughtRate = Number(p.rate_per_10g) || 0;
    const effBoughtRate = baseBoughtRate > 0 && purityPct > 0
      ? round2(baseBoughtRate * ((purityPct + wastagePct) / purityPct))
      : baseBoughtRate;
    const diffPer10g = effBoughtRate > 0 ? round2(todayRate - effBoughtRate) : 0;
    const netWt = Number(p.net_weight) || 0;
    const totalGain = effBoughtRate > 0 ? round2((diffPer10g / 10) * netWt) : 0;
    const pctChange = effBoughtRate > 0 ? round2((diffPer10g / effBoughtRate) * 100) : 0;
    return {
      id: p.id,
      receipt_no: p.receipt_no,
      receipt_date: p.receipt_date,
      item_desc: p.item_desc,
      metal_group: p.metal_group,
      metal_code: p.metal_code,
      net_weight: netWt,
      purity_percent: purityPct,
      wastage_percent: wastagePct,
      bought_rate_10g: effBoughtRate,
      today_rate_10g: todayRate,
      diff_per_10g: diffPer10g,
      total_gain: totalGain,
      pct_change: pctChange,
    };
  });

  // Use consistent 24K / 999 fine equivalent valuation so P&L matches Stock Fine Summary exactly
  const stockRows = db.prepare("SELECT * FROM inventory WHERE status = 'IN_STOCK'").all();
  let stockCurrentValue = 0;
  let stockPurchaseCost = 0;
  for (const st of stockRows) {
    const netWt = Number(st.net_weight) || 0;
    const pur = Number(st.purity_percent) || (st.metal_group === 'SILVER' ? 92.5 : 91.6);
    const fineWt = netWt * (pur / 100);
    const todayFineRate = st.metal_group === 'SILVER' ? silver999Rate : gold24Rate;
    const boughtRate10g = Number(st.purchase_rate_per_10g) > 0
      ? Number(st.purchase_rate_per_10g)
      : (todayFineRate * (pur / 100));
    stockCurrentValue += (fineWt * todayFineRate) / 10;
    stockPurchaseCost += (netWt * boughtRate10g) / 10;
  }

  const creditNotesRows = db.prepare(`
    SELECT * FROM credit_notes WHERE return_date BETWEEN ? AND ? ORDER BY return_date DESC, id DESC
  `).all(from, to);
  const returnsTaxable = round2(creditNotesRows.reduce((s, c) => s + Number(c.taxable_amount || 0), 0));
  const returnsMaking = round2(creditNotesRows.reduce((s, c) => s + Number(c.making_total || 0), 0));
  const returnsStone = round2(creditNotesRows.reduce((s, c) => s + Number(c.stone_total || 0), 0));
  const returnsGrand = round2(creditNotesRows.reduce((s, c) => s + Number(c.grand_total || 0), 0));

  // Reverse metal margin on returned items too (comparing returned metal_amount vs original cost_rate_per_gram)
  let returnsMetalMargin = 0;
  const cnItemRows = db.prepare(`
    SELECT cni.metal_amount, cni.net_weight, ii.cost_rate_per_gram, ii.rate_per_gram
    FROM credit_note_items cni
    JOIN credit_notes cn ON cn.id = cni.credit_note_id
    LEFT JOIN invoice_items ii ON ii.id = cni.invoice_item_id
    WHERE cn.return_date BETWEEN ? AND ?
  `).all(from, to);
  for (const r of cnItemRows) {
    const costPerG = Number(r.cost_rate_per_gram) > 0 ? Number(r.cost_rate_per_gram) : Number(r.rate_per_gram || 0);
    if (costPerG > 0) {
      returnsMetalMargin += (Number(r.metal_amount || 0) - (Number(r.net_weight || 0) * costPerG));
    }
  }
  returnsMetalMargin = round2(returnsMetalMargin);

  const nonRefundExpense = operatingExpense;
  const grossSalesProfit = round2((soldMetalRevenue - soldMetalCost - returnsMetalMargin) + (soldMakingEarned - returnsMaking) + (soldStoneEarned - returnsStone) - (discountsRow?.total_discount || 0));
  const netRealizedProfit = round2(grossSalesProfit - nonRefundExpense - (karigarLabourRow?.total_labour || 0));

  const pnl = {
    soldMetalRevenue: round2(soldMetalRevenue),
    soldMetalCost: round2(soldMetalCost),
    metalMargin: round2(soldMetalRevenue - soldMetalCost - returnsMetalMargin),
    soldMakingEarned: round2(soldMakingEarned),
    soldStoneEarned: round2(soldStoneEarned),
    returnsMetalMargin,
    returnsMaking,
    returnsStone,
    returnsTaxable,
    returnsGrand,
    discountsGiven: round2(discountsRow?.total_discount || 0),
    cashExpenses: nonRefundExpense,
    karigarLabour: round2(karigarLabourRow?.total_labour || 0),
    grossSalesProfit,
    netRealizedProfit,
    stockCurrentValue: round2(stockCurrentValue),
    stockPurchaseCost: round2(stockPurchaseCost),
    stockUnrealizedGain: round2(stockCurrentValue - stockPurchaseCost),
  };

  const stockFine = computeStockFineSummary();

  res.json({ salesByType, gstInvoices, creditNotes: creditNotesRows, wastageSummary, cashbookTotals, oldGoldHeld, pnl, lotComparisons, stockFine });
});

// ---------------- BACKUP & SYNC ----------------
app.get('/api/backups', (req, res) => {
  const syncDir = getSetting('syncFolder', DEFAULT_BACKUP_DIR) || DEFAULT_BACKUP_DIR;
  fs.mkdirSync(syncDir, { recursive: true });
  let files = [];
  try {
    files = fs.readdirSync(syncDir)
      .filter((f) => f.endsWith('.json') || f.endsWith('.db'))
      .map((name) => {
        const st = fs.statSync(path.join(syncDir, name));
        return { name, size: st.size, modifiedAt: st.mtime.toISOString(), type: name.endsWith('.db') ? 'SQLite DB' : 'JSON Snapshot' };
      })
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
  res.json({ syncDir, files });
});

app.post('/api/backups/now', (req, res) => {
  try {
    const result = createBackupSnapshot('manual');
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/backups/export-json', (req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  const companyTag = loadCompaniesRegistry().activeCompanyId || 'default';
  res.setHeader('Content-Disposition', `attachment; filename="jewelflow-${companyTag}-backup-${stamp}.json"`);
  res.setHeader('Content-Type', 'application/json');
  res.send(JSON.stringify(exportAllDataAsObject(), null, 2));
});

app.get('/api/backups/export-db', (req, res) => {
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  const stamp = new Date().toISOString().slice(0, 10);
  const companyTag = loadCompaniesRegistry().activeCompanyId || 'default';
  res.download(getActiveDbPath(), `jewelflow-${companyTag}-backup-${stamp}.db`);
});

app.post('/api/backups/restore-json', requireOwnerIfPinSet, (req, res) => {
  try {
    restoreFromObject(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/backups/restore-file', requireOwnerIfPinSet, (req, res) => {
  try {
    const { filename } = req.body || {};
    const syncDir = getSetting('syncFolder', DEFAULT_BACKUP_DIR) || DEFAULT_BACKUP_DIR;
    const safeName = path.basename(filename || '');
    const fullPath = path.join(syncDir, safeName);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Backup file not found in sync folder.' });
    }
    if (safeName.endsWith('.json')) {
      const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      restoreFromObject(data);
    } else if (safeName.endsWith('.db')) {
      createBackupSnapshot('pre-restore');
      try { db.close(); } catch { /* ignore */ }
      fs.copyFileSync(fullPath, getActiveDbPath());
      reopenDatabase();
      initDatabase({ skipDemoSeed: true });
    } else {
      return res.status(400).json({ error: 'Unsupported backup file type.' });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------------- OLD GOLD TESTING & MELTING RECOVERY ----------------
app.get('/api/old-gold', (req, res) => {
  const rows = db.prepare('SELECT * FROM old_gold_stock ORDER BY id DESC').all();
  const gold24Row = db.prepare("SELECT rate_per_10g FROM metal_rates WHERE metal_code = 'GOLD_24K'").get();
  const live24k = Number(gold24Row?.rate_per_10g || 78500);

  const silverRateRow = db.prepare("SELECT rate_per_10g FROM metal_rates WHERE metal_code = 'SILVER_999'").get();
  const liveSilver = Number(silverRateRow?.rate_per_10g || 960);

  let heldGross = 0;
  let heldEstFine = 0;
  let heldEstValue = 0;
  let meltedExpectedFine = 0;
  let meltedActualFine = 0;
  let meltedVarianceValue = 0;
  for (const r of rows) {
    const isSil = String(r.metal_group || '').toUpperCase() === 'SILVER';
    const liveRate = isSil ? liveSilver : live24k;
    if (r.status === 'MELTED') {
      const exp = Number(r.net_fine_weight) || 0;
      const act = Number(r.melted_fine_weight) || 0;
      meltedExpectedFine += exp;
      meltedActualFine += act;
      meltedVarianceValue += ((act - exp) * liveRate) / 10;
    } else {
      heldGross += Number(r.gross_weight) || 0;
      const effPurity = Number(r.tested_purity) > 0 ? Number(r.tested_purity) : Number(r.purity_percent);
      const ded = Math.max(0, Math.min(100, Number(r.deduction_percent) || 0));
      const fine = (Number(r.gross_weight) || 0) * (effPurity / 100) * (1 - ded / 100);
      heldEstFine += fine;
      heldEstValue += (fine * liveRate) / 10;
    }
  }
  const varianceFine = round3(meltedActualFine - meltedExpectedFine);
  res.json({
    items: rows,
    summary: {
      heldCount: rows.filter((r) => r.status !== 'MELTED').length,
      meltedCount: rows.filter((r) => r.status === 'MELTED').length,
      heldGross: round3(heldGross),
      heldEstFine: round3(heldEstFine),
      heldEstValue: round2(heldEstValue),
      meltedExpectedFine: round3(meltedExpectedFine),
      meltedActualFine: round3(meltedActualFine),
      varianceFine,
      varianceValue: round2(meltedVarianceValue),
      live24kRate: live24k,
      liveSilverRate: liveSilver,
    },
  });
});

app.post('/api/old-gold', (req, res) => {
  const b = req.body || {};
  const gross = round3(b.gross_weight || 0);
  const purity = Number(b.purity_percent || 75);
  const deduction = Math.max(0, Math.min(100, Number(b.deduction_percent || 0)));
  if (gross <= 0) return res.status(400).json({ error: 'Gross weight must be greater than 0.' });
  const fine = round3(gross * (purity / 100) * (1 - deduction / 100));
  const rate10g = Number(b.rate_per_10g || 0);
  const amt = round2(b.amount !== undefined ? b.amount : (fine * rate10g) / 10);
  const metalGroup = String(b.metal_group || '').toUpperCase() === 'SILVER' ? 'SILVER' : 'GOLD';
  const payMode = b.payment_mode || 'CASH';
  const bankAccountId = payMode !== 'CASH' && b.bank_account_id ? Number(b.bank_account_id) : null;
  const now = new Date().toISOString();
  const dateStr = localDateStr();
  const info = db.prepare(`
    INSERT INTO old_gold_stock (invoice_id, metal_group, customer_name, item_desc, gross_weight, purity_percent, deduction_percent, net_fine_weight, rate_per_10g, amount, status, created_at)
    VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'HELD', ?)
  `).run(
    metalGroup,
    (b.customer_name || 'Walk-in Purchase').trim(),
    (b.item_desc || (metalGroup === 'SILVER' ? 'Old Silver Purchase' : 'Old Gold Purchase')).trim(),
    gross, purity, deduction, fine, rate10g, amt, now
  );
  // Record direct old metal payout in Cashbook so Cash/Bank stays accurate
  if (amt > 0) {
    db.prepare(`
      INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, entry_date, reference_no, notes, created_at)
      VALUES ('EXPENSE', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      metalGroup === 'SILVER' ? 'Old Silver Purchase' : 'Old Gold Purchase',
      amt, payMode, bankAccountId, dateStr, `OG-${info.lastInsertRowid}`,
      `Direct ${metalGroup === 'SILVER' ? 'old silver' : 'old gold'} purchase from ${(b.customer_name || 'Walk-in').trim()} (${gross}g)`,
      now
    );
  }
  autoBackupIfEnabled('auto');
  res.status(201).json(db.prepare('SELECT * FROM old_gold_stock WHERE id = ?').get(info.lastInsertRowid));
});

app.post('/api/old-gold/:id/test', (req, res) => {
  const existing = db.prepare('SELECT * FROM old_gold_stock WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Old gold record not found.' });
  if (existing.status === 'MELTED') return res.status(400).json({ error: 'Cannot re-test an already melted batch.' });
  const testedPurity = Math.max(0, Math.min(100, Number(req.body?.tested_purity ?? existing.purity_percent)));
  const deduction = Math.max(0, Math.min(50, Number(req.body?.deduction_percent ?? existing.deduction_percent)));
  const recalculatedFine = round3(Number(existing.gross_weight) * (testedPurity / 100) * (1 - deduction / 100));
  db.prepare(`
    UPDATE old_gold_stock SET tested_purity = ?, deduction_percent = ?, net_fine_weight = ?, status = 'TESTED', melt_notes = ?
    WHERE id = ?
  `).run(testedPurity, deduction, recalculatedFine, String(req.body?.notes ?? existing.melt_notes ?? '').trim(), existing.id);
  autoBackupIfEnabled('auto');
  res.json(db.prepare('SELECT * FROM old_gold_stock WHERE id = ?').get(existing.id));
});

app.post('/api/old-gold/melt', (req, res) => {
  const { ids = [], melted_fine_weight = 0, melted_date, notes = '' } = req.body || {};
  const idList = Array.isArray(ids) ? ids.map(Number).filter(Boolean) : [];
  if (idList.length === 0) return res.status(400).json({ error: 'Select at least one old gold item to melt.' });
  const totalRecovered = round3(Number(melted_fine_weight) || 0);
  if (totalRecovered <= 0) return res.status(400).json({ error: 'Enter recovered fine weight greater than 0.' });

  const dateStr = (melted_date || localDateStr()).slice(0, 10);
  const batchNo = nextSequenceNo('old_gold_stock', 'melt_batch_no', `MELT-${dateStr.slice(0, 4)}-`, 3, 1);
  const rows = idList.map((id) => db.prepare('SELECT * FROM old_gold_stock WHERE id = ?').get(id)).filter((r) => r && r.status !== 'MELTED');
  if (rows.length === 0) return res.status(400).json({ error: 'No un-melted old gold records selected.' });

  const metalGroups = new Set(rows.map((r) => (String(r.metal_group || '').toUpperCase() === 'SILVER' ? 'SILVER' : 'GOLD')));
  if (metalGroups.size > 1) {
    return res.status(400).json({ error: 'Cannot mix Old Gold and Old Silver in the same melting batch. Melt them separately.' });
  }
  const batchGroup = metalGroups.has('SILVER') ? 'SILVER' : 'GOLD';

  const expectedSum = rows.reduce((s, r) => s + (Number(r.net_fine_weight) || 0), 0);
  let allocated = 0;
  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE;');
  try {
    rows.forEach((r, idx) => {
      const share = expectedSum > 0 ? (Number(r.net_fine_weight) || 0) / expectedSum : 1 / rows.length;
      const itemRecovered = idx === rows.length - 1 ? round3(totalRecovered - allocated) : round3(totalRecovered * share);
      allocated += itemRecovered;
      db.prepare(`
        UPDATE old_gold_stock SET status = 'MELTED', melted_fine_weight = ?, melted_date = ?, melt_batch_no = ?, melt_notes = ?
        WHERE id = ?
      `).run(itemRecovered, dateStr, batchNo, String(notes || '').trim(), r.id);
    });
    // Credit recovered 24K / 999 fine metal directly into the Metal Vault
    db.prepare(`
      INSERT INTO metal_ledger_entries (metal_group, metal_code, purity_percent, gross_weight, entry_type, weight_fine, category, entry_date, reference_no, notes, created_at)
      VALUES (?, ?, 99.9, ?, 'IN', ?, ?, ?, ?, ?, ?)
    `).run(
      batchGroup,
      batchGroup === 'SILVER' ? 'SILVER_999' : 'GOLD_999',
      totalRecovered,
      totalRecovered,
      batchGroup === 'SILVER' ? 'Old Silver Melting' : 'Old Gold Melting',
      dateStr,
      batchNo,
      `Recovered ${totalRecovered}g fine from ${rows.length} item(s) (Expected ${round3(expectedSum)}g) ${String(notes || '').trim()}`.trim(),
      now
    );
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json({ ok: true, batchNo, metalGroup: batchGroup, meltedCount: rows.length, expectedFine: round3(expectedSum), recoveredFine: totalRecovered, varianceFine: round3(totalRecovered - expectedSum) });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

// ---------------- RETURN / EXCHANGE CREDIT NOTES ----------------
function buildFullCreditNote(id) {
  const cn = db.prepare('SELECT * FROM credit_notes WHERE id = ?').get(id);
  if (!cn) return null;
  const items = db.prepare('SELECT * FROM credit_note_items WHERE credit_note_id = ? ORDER BY id ASC').all(cn.id);
  return { ...cn, items };
}

app.get('/api/credit-notes', (req, res) => {
  const rows = db.prepare('SELECT * FROM credit_notes ORDER BY id DESC').all();
  res.json(rows.map((cn) => ({
    ...cn,
    items: db.prepare('SELECT * FROM credit_note_items WHERE credit_note_id = ? ORDER BY id ASC').all(cn.id),
  })));
});

app.post('/api/credit-notes', (req, res) => {
  const b = req.body || {};
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(Number(b.invoice_id));
  if (!inv || inv.bill_type !== 'TAX_INVOICE' || inv.status === 'VOIDED') {
    return res.status(400).json({ error: 'Select an active finalized Tax Invoice to issue a Credit Note.' });
  }
  const returnItems = Array.isArray(b.items) ? b.items : [];
  if (returnItems.length === 0) return res.status(400).json({ error: 'Select at least one item to return.' });

  // Guard against returning the exact same invoice line item more than once
  for (const it of returnItems) {
    if (it.invoice_item_id) {
      const prevRet = db.prepare('SELECT COALESCE(SUM(quantity), 0) as q FROM credit_note_items WHERE invoice_item_id = ?').get(it.invoice_item_id).q;
      const origLine = db.prepare('SELECT quantity FROM invoice_items WHERE id = ?').get(it.invoice_item_id);
      if (origLine && (prevRet + Math.max(1, Number(it.quantity) || 1)) > Number(origLine.quantity || 1)) {
        return res.status(400).json({ error: `"${it.item_name}" has already been returned on a previous Credit Note.` });
      }
    }
  }

  const returnDate = (b.return_date || localDateStr()).slice(0, 10);
  const cnNo = nextSequenceNo('credit_notes', 'credit_note_no', `CN-${returnDate.slice(0, 4)}-`, 4, 1);
  const refundMode = ['CASH', 'UPI', 'BANK', 'UDHAAR_ADJUST', 'ADVANCE_CREDIT'].includes(String(b.refund_mode || '').toUpperCase())
    ? String(b.refund_mode).toUpperCase()
    : 'CASH';
  const restoreStock = b.restore_stock !== undefined ? Boolean(b.restore_stock) : true;
  const now = new Date().toISOString();

  let subtotal = 0;
  let makingTotal = 0;
  let stoneTotal = 0;
  const normalized = returnItems.map((it) => {
    const metalAmt = round2(it.metal_amount || 0);
    const makingAmt = round2(it.making_amount || 0);
    const stoneAmt = round2(it.stone_charge || 0);
    subtotal += metalAmt;
    makingTotal += makingAmt;
    stoneTotal += stoneAmt;
    return {
      ...it,
      quantity: Math.max(1, Number(it.quantity) || 1),
      gross_weight: round3(it.gross_weight || it.net_weight || 0),
      stone_weight: round3(it.stone_weight || 0),
      net_weight: round3(it.net_weight || 0),
      metal_amount: metalAmt,
      making_amount: makingAmt,
      stone_charge: stoneAmt,
      line_total: round2(metalAmt + makingAmt + stoneAmt),
    };
  });

  // Pro-rate invoice-level discount & use the original invoice's effective GST rate
  const grossLineSum = round2(subtotal + makingTotal + stoneTotal);
  const origPreDiscount = round2(Number(inv.subtotal || 0) + Number(inv.making_total || 0) + Number(inv.stone_total || 0));
  const discountRatio = (origPreDiscount > 0 && Number(inv.discount || 0) > 0)
    ? Math.max(0, 1 - (Number(inv.discount) / origPreDiscount))
    : 1;
  const taxable = round2(grossLineSum * discountRatio);
  const origTax = round2(Number(inv.cgst_amount || 0) + Number(inv.sgst_amount || 0) + Number(inv.igst_amount || 0));
  const gstRate = (Number(inv.taxable_amount || 0) > 0 && origTax >= 0)
    ? (origTax / Number(inv.taxable_amount)) * 100
    : (Number(getSetting('gstRate', '3')) || 3);
  const totalGst = round2(taxable * (gstRate / 100));
  const gstMode = inv.gst_mode || 'CGST_SGST';
  const cgst = gstMode === 'IGST' ? 0 : round2(totalGst / 2);
  const sgst = gstMode === 'IGST' ? 0 : round2(totalGst - cgst);
  const igst = gstMode === 'IGST' ? totalGst : 0;
  const grandTotal = round2(taxable + cgst + sgst + igst);

  db.exec('BEGIN IMMEDIATE;');
  try {
    const cnInfo = db.prepare(`
      INSERT INTO credit_notes (
        credit_note_no, invoice_id, invoice_bill_no, return_date, customer_id, customer_name, customer_phone,
        reason, refund_mode, subtotal, making_total, stone_total, taxable_amount, gst_mode, cgst_amount, sgst_amount, igst_amount,
        grand_total, stock_restored, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cnNo, inv.id, inv.bill_no, returnDate, inv.customer_id || null, inv.customer_name, inv.customer_phone || '',
      String(b.reason || 'Sales Return / Exchange').trim(), refundMode,
      round2(subtotal), round2(makingTotal), round2(stoneTotal), taxable, gstMode, cgst, sgst, igst,
      grandTotal, restoreStock ? 1 : 0, String(b.notes || '').trim(), now
    );
    const cnId = Number(cnInfo.lastInsertRowid);

    const insItem = db.prepare(`
      INSERT INTO credit_note_items (
        credit_note_id, invoice_item_id, inventory_id, tag_code, item_name, metal_group, purity_percent,
        quantity, gross_weight, stone_weight, net_weight, metal_amount, making_amount, stone_charge, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const it of normalized) {
      insItem.run(
        cnId, it.invoice_item_id || null, it.inventory_id || null, it.tag_code || '', it.item_name,
        it.metal_group || 'GOLD', Number(it.purity_percent || 91.6),
        it.quantity, it.gross_weight, it.stone_weight, it.net_weight,
        it.metal_amount, it.making_amount, it.stone_charge, it.line_total
      );
      if (restoreStock && it.inventory_id) {
        const invRow = db.prepare('SELECT * FROM inventory WHERE id = ?').get(it.inventory_id);
        if (invRow) {
          db.prepare(`
            UPDATE inventory SET quantity = ?, gross_weight = ?, stone_weight = ?, net_weight = ?, status = 'IN_STOCK', updated_at = ?
            WHERE id = ?
          `).run(
            (Number(invRow.quantity) || 0) + it.quantity,
            round3((Number(invRow.gross_weight) || 0) + it.gross_weight),
            round3((Number(invRow.stone_weight) || 0) + it.stone_weight),
            round3((Number(invRow.net_weight) || 0) + it.net_weight),
            now,
            invRow.id
          );
        }
      }
    }

    if (refundMode === 'UDHAAR_ADJUST' && inv.customer_id) {
      const cust = db.prepare('SELECT * FROM customers WHERE id = ?').get(inv.customer_id);
      if (cust) {
        const newUdhaar = Math.max(0, round2(cust.udhaar_balance - grandTotal));
        const surplus = Math.max(0, round2(grandTotal - cust.udhaar_balance));
        db.prepare('UPDATE customers SET udhaar_balance = ?, advance_balance = ROUND(advance_balance + ?, 2) WHERE id = ?').run(newUdhaar, surplus, cust.id);
        db.prepare(`
          INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
          VALUES ('CUSTOMER', ?, ?, 'CREDIT_NOTE', ?, 'UDHAAR_ADJUST', ?, ?, ?, ?)
        `).run(cust.id, cust.name, grandTotal, cnNo, returnDate, `Return against ${inv.bill_no}`, now);
      }
    } else if (refundMode === 'ADVANCE_CREDIT' && inv.customer_id) {
      db.prepare('UPDATE customers SET advance_balance = ROUND(advance_balance + ?, 2) WHERE id = ?').run(grandTotal, inv.customer_id);
      db.prepare(`
        INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
        VALUES ('CUSTOMER', ?, ?, 'CREDIT_NOTE', ?, 'ADVANCE_CREDIT', ?, ?, ?, ?)
      `).run(inv.customer_id, inv.customer_name, grandTotal, cnNo, returnDate, `Store credit for return on ${inv.bill_no}`, now);
    } else {
      db.prepare(`
        INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, entry_date, reference_no, notes, created_at)
        VALUES ('EXPENSE', 'Sales Return Refund', ?, ?, ?, ?, ?, ?)
      `).run(grandTotal, refundMode === 'CASH' || refundMode === 'UPI' || refundMode === 'BANK' ? refundMode : 'CASH', returnDate, cnNo, `Refund to ${inv.customer_name} (${inv.bill_no})`, now);
    }

    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.status(201).json(buildFullCreditNote(cnId));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/credit-notes/:id', (req, res) => {
  res.status(403).json({ error: 'Finalized Credit Notes cannot be deleted for GST audit safety.' });
});

// ---------------- PHYSICAL STOCK TAKE & DEAD STOCK ----------------
app.get('/api/inventory/dead-stock', (req, res) => {
  const days = Math.max(1, Number(req.query.days ?? getSetting('deadStockDays', '90')) || 90);
  const cutoff = localDateStr(new Date(Date.now() - days * 86400000));
  const rows = db.prepare(`
    SELECT *, COALESCE(NULLIF(purchase_date, ''), SUBSTR(created_at, 1, 10)) as stock_since
    FROM inventory
    WHERE status = 'IN_STOCK' AND COALESCE(NULLIF(purchase_date, ''), SUBSTR(created_at, 1, 10)) <= ?
    ORDER BY stock_since ASC
  `).all(cutoff);
  const todayMs = new Date(`${localDateStr()}T00:00:00`).getTime();
  res.json({
    days,
    items: rows.map((r) => ({
      ...r,
      age_days: Math.max(0, Math.round((todayMs - new Date(`${r.stock_since}T00:00:00`).getTime()) / 86400000)),
    })),
  });
});

function buildFullStockTake(id) {
  const st = db.prepare('SELECT * FROM stock_takes WHERE id = ?').get(id);
  if (!st) return null;
  const items = db.prepare('SELECT * FROM stock_take_items WHERE stock_take_id = ? ORDER BY tag_code ASC').all(st.id);
  return { ...st, items };
}

app.get('/api/stock-takes', (req, res) => {
  res.json(db.prepare('SELECT * FROM stock_takes ORDER BY id DESC').all());
});

app.get('/api/stock-takes/:id', (req, res) => {
  const full = buildFullStockTake(req.params.id);
  if (!full) return res.status(404).json({ error: 'Stock take session not found.' });
  res.json(full);
});

app.post('/api/stock-takes', (req, res) => {
  const b = req.body || {};
  const auditDate = (b.audit_date || localDateStr()).slice(0, 10);
  const auditNo = nextSequenceNo('stock_takes', 'audit_no', `AUD-${auditDate.slice(0, 4)}-`, 3, 1);
  const stock = db.prepare("SELECT * FROM inventory WHERE status = 'IN_STOCK' ORDER BY tag_code ASC").all();
  const expectedPcs = stock.reduce((s, x) => s + Math.max(0, Number(x.quantity) || 0), 0);
  const expectedNet = round3(stock.reduce((s, x) => s + (Number(x.net_weight) || 0), 0));
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const info = db.prepare(`
      INSERT INTO stock_takes (audit_no, audit_date, title, status, total_expected_pcs, total_counted_pcs, total_expected_net, total_counted_net, variance_net, notes, created_at)
      VALUES (?, ?, ?, 'IN_PROGRESS', ?, 0, ?, 0, ?, ?, ?)
    `).run(auditNo, auditDate, String(b.title || `Day-End Stock Take (${auditDate})`).trim(), expectedPcs, expectedNet, round3(-expectedNet), String(b.notes || '').trim(), now);
    const stId = Number(info.lastInsertRowid);
    const ins = db.prepare(`
      INSERT INTO stock_take_items (stock_take_id, inventory_id, tag_code, item_name, metal_group, purity_percent, expected_qty, expected_net, counted_qty, counted_net, is_counted, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, '')
    `);
    for (const x of stock) {
      ins.run(stId, x.id, x.tag_code, x.name, x.metal_group, x.purity_percent, Math.max(0, Number(x.quantity) || 0), round3(x.net_weight || 0));
    }
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.status(201).json(buildFullStockTake(stId));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/stock-takes/:id/items/:itemId', (req, res) => {
  const stId = Number(req.params.id);
  const itemId = Number(req.params.itemId);
  const st = db.prepare('SELECT * FROM stock_takes WHERE id = ?').get(stId);
  if (!st) return res.status(404).json({ error: 'Stock take session not found.' });
  if (st.status === 'COMPLETED') return res.status(400).json({ error: 'Completed stock take cannot be edited.' });
  const item = db.prepare('SELECT * FROM stock_take_items WHERE id = ? AND stock_take_id = ?').get(itemId, stId);
  if (!item) return res.status(404).json({ error: 'Stock take item not found.' });

  const b = req.body || {};
  const isCounted = b.is_counted !== undefined ? (b.is_counted ? 1 : 0) : item.is_counted;
  const countedQty = b.counted_qty !== undefined ? Math.max(0, Number(b.counted_qty) || 0) : (isCounted ? item.expected_qty : 0);
  const countedNet = b.counted_net !== undefined ? round3(Math.max(0, Number(b.counted_net) || 0)) : (isCounted ? item.expected_net : 0);
  db.prepare(`
    UPDATE stock_take_items SET is_counted = ?, counted_qty = ?, counted_net = ?, notes = ? WHERE id = ?
  `).run(isCounted, countedQty, countedNet, b.notes !== undefined ? String(b.notes).trim() : item.notes, itemId);

  const sums = db.prepare('SELECT COALESCE(SUM(counted_qty),0) as cp, COALESCE(SUM(counted_net),0) as cn FROM stock_take_items WHERE stock_take_id = ?').get(stId);
  const variance = round3(Number(sums.cn) - Number(st.total_expected_net));
  db.prepare('UPDATE stock_takes SET total_counted_pcs = ?, total_counted_net = ?, variance_net = ? WHERE id = ?').run(sums.cp, round3(sums.cn), variance, stId);
  res.json(buildFullStockTake(stId));
});

app.post('/api/stock-takes/:id/complete', (req, res) => {
  const stId = Number(req.params.id);
  const st = db.prepare('SELECT * FROM stock_takes WHERE id = ?').get(stId);
  if (!st) return res.status(404).json({ error: 'Stock take session not found.' });
  db.prepare("UPDATE stock_takes SET status = 'COMPLETED', completed_at = ? WHERE id = ?").run(new Date().toISOString(), stId);
  autoBackupIfEnabled('auto');
  res.json(buildFullStockTake(stId));
});

app.delete('/api/stock-takes/:id', (req, res) => {
  const st = db.prepare('SELECT * FROM stock_takes WHERE id = ?').get(req.params.id);
  if (!st) return res.status(404).json({ error: 'Not found' });
  if (st.status === 'COMPLETED') return res.status(403).json({ error: 'Completed stock take audits are locked.' });
  db.prepare('DELETE FROM stock_take_items WHERE stock_take_id = ?').run(st.id);
  db.prepare('DELETE FROM stock_takes WHERE id = ?').run(st.id);
  res.json({ ok: true });
});

// ---------------- MULTIPLE BANK ACCOUNTS ----------------
app.get('/api/bank-accounts', (req, res) => {
  res.json(db.prepare('SELECT * FROM bank_accounts ORDER BY is_default DESC, id ASC').all());
});

app.post('/api/bank-accounts', requireOwnerIfPinSet, (req, res) => {
  const b = req.body || {};
  const name = String(b.bank_name || '').trim();
  if (!name) return res.status(400).json({ error: 'Bank account name is required.' });
  const isDefault = b.is_default ? 1 : 0;
  if (isDefault) db.prepare('UPDATE bank_accounts SET is_default = 0').run();
  const info = db.prepare(`
    INSERT INTO bank_accounts (bank_name, account_no_last4, ifsc, opening_balance, is_default, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(name, String(b.account_no_last4 || '').trim().slice(-6), String(b.ifsc || '').trim().toUpperCase(), round2(Number(b.opening_balance) || 0), isDefault, new Date().toISOString());
  autoBackupIfEnabled('auto');
  res.status(201).json(db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/bank-accounts/:id', requireOwnerIfPinSet, (req, res) => {
  const { id } = req.params;
  const ex = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Bank account not found.' });
  const b = req.body || {};
  const isDefault = b.is_default !== undefined ? (b.is_default ? 1 : 0) : ex.is_default;
  if (isDefault) db.prepare('UPDATE bank_accounts SET is_default = 0').run();
  db.prepare(`
    UPDATE bank_accounts SET bank_name = ?, account_no_last4 = ?, ifsc = ?, opening_balance = ?, is_default = ?
    WHERE id = ?
  `).run(String(b.bank_name ?? ex.bank_name).trim(), String(b.account_no_last4 ?? ex.account_no_last4).trim().slice(-6), String(b.ifsc ?? ex.ifsc).trim().toUpperCase(), round2(Number(b.opening_balance ?? ex.opening_balance) || 0), isDefault, id);
  autoBackupIfEnabled('auto');
  res.json(db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(id));
});

app.delete('/api/bank-accounts/:id', requireOwnerIfPinSet, (req, res) => {
  db.prepare('UPDATE cashbook_entries SET bank_account_id = NULL WHERE bank_account_id = ?').run(req.params.id);
  db.prepare('DELETE FROM bank_accounts WHERE id = ?').run(req.params.id);
  autoBackupIfEnabled('auto');
  res.json({ ok: true });
});

// ---------------- TALLY-STYLE ACCOUNTS / LEDGERS ----------------
function computeTallyAccounts() {
  const accs = db.prepare('SELECT * FROM tally_accounts ORDER BY account_group ASC, name ASC').all();
  const cbs = db.prepare('SELECT account_id, category, entry_type, amount FROM cashbook_entries').all();
  return accs.map((a) => {
    let totalIn = 0, totalOut = 0;
    const nmLow = a.name.trim().toLowerCase();
    for (const r of cbs) {
      const matched = r.account_id ? Number(r.account_id) === a.id : String(r.category || '').trim().toLowerCase() === nmLow;
      if (!matched) continue;
      if (r.entry_type === 'INCOME') totalIn += Number(r.amount) || 0;
      else totalOut += Number(r.amount) || 0;
    }
    const open = round2(Number(a.opening_balance) || 0);
    return {
      ...a,
      opening: open,
      totalIn: round2(totalIn),
      totalOut: round2(totalOut),
      closing: round2(open + totalIn - totalOut),
    };
  });
}

app.get('/api/accounts/ledgers', requireOwnerIfPinSet, (req, res) => {
  res.json(computeTallyAccounts());
});

app.post('/api/accounts/ledgers', requireOwnerIfPinSet, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Account name is required.' });
  const allowedGroups = ['EXPENSE', 'INCOME', 'CAPITAL', 'ASSET', 'LIABILITY'];
  const grp = allowedGroups.includes(String(b.account_group || '').toUpperCase())
    ? String(b.account_group).toUpperCase()
    : 'EXPENSE';
  try {
    const info = db.prepare(`
      INSERT INTO tally_accounts (name, account_group, opening_balance, notes, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(name, grp, round2(Number(b.opening_balance) || 0), String(b.notes || '').trim(), new Date().toISOString());
    autoBackupIfEnabled('auto');
    res.status(201).json(db.prepare('SELECT * FROM tally_accounts WHERE id = ?').get(info.lastInsertRowid));
  } catch (err) {
    res.status(400).json({ error: /UNIQUE/i.test(err.message) ? 'An account with this name already exists.' : err.message });
  }
});

app.put('/api/accounts/ledgers/:id', requireOwnerIfPinSet, (req, res) => {
  const { id } = req.params;
  const ex = db.prepare('SELECT * FROM tally_accounts WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Account not found.' });
  const b = req.body || {};
  const allowedGroups = ['EXPENSE', 'INCOME', 'CAPITAL', 'ASSET', 'LIABILITY'];
  const grp = b.account_group && allowedGroups.includes(String(b.account_group).toUpperCase())
    ? String(b.account_group).toUpperCase()
    : ex.account_group;
  try {
    db.prepare(`
      UPDATE tally_accounts SET name = ?, account_group = ?, opening_balance = ?, notes = ?
      WHERE id = ?
    `).run(String(b.name ?? ex.name).trim(), grp, round2(Number(b.opening_balance ?? ex.opening_balance) || 0), String(b.notes ?? ex.notes).trim(), id);
    autoBackupIfEnabled('auto');
    res.json(db.prepare('SELECT * FROM tally_accounts WHERE id = ?').get(id));
  } catch (err) {
    res.status(400).json({ error: /UNIQUE/i.test(err.message) ? 'An account with this name already exists.' : err.message });
  }
});

app.delete('/api/accounts/ledgers/:id', requireOwnerIfPinSet, (req, res) => {
  db.prepare('UPDATE cashbook_entries SET account_id = NULL WHERE account_id = ?').run(req.params.id);
  db.prepare('DELETE FROM tally_accounts WHERE id = ?').run(req.params.id);
  autoBackupIfEnabled('auto');
  res.json({ ok: true });
});

// ---------------- CASH, BANK & METAL (BULLION) OPENING / CLOSING LEDGER ----------------
app.get('/api/accounts/summary', requireOwnerIfPinSet, (req, res) => {
  const openingDate = getSetting('opening_balance_date', '');
  const openingCash = round2(Number(getSetting('opening_cash', '0')) || 0);
  const openingBankLegacy = round2(Number(getSetting('opening_bank', '0')) || 0);
  const openingGold999 = round3(Number(getSetting('opening_gold_fine', '0')) || 0);
  const openingGold995 = round3(Number(getSetting('opening_gold_995', '0')) || 0);
  const openingSilverFine = round3(Number(getSetting('opening_silver_fine', '0')) || 0);

  const bankAccounts = db.prepare('SELECT * FROM bank_accounts ORDER BY is_default DESC, id ASC').all();
  const bankStatsMap = new Map(
    bankAccounts.map((bk) => [bk.id, { ...bk, opening: round2(bk.opening_balance || 0), totalIn: 0, totalOut: 0, closing: round2(bk.opening_balance || 0) }])
  );
  const cbRows = db.prepare('SELECT * FROM cashbook_entries ORDER BY entry_date DESC, id DESC').all();
  let cashIn = 0, cashOut = 0, bankIn = 0, bankOut = 0, unassignedBankIn = 0, unassignedBankOut = 0;
  for (const r of cbRows) {
    const amt = Number(r.amount) || 0;
    const isCash = String(r.payment_mode || '').toUpperCase() === 'CASH';
    if (isCash) {
      if (r.entry_type === 'INCOME') cashIn += amt;
      else cashOut += amt;
    } else {
      if (r.entry_type === 'INCOME') bankIn += amt;
      else bankOut += amt;
      if (r.bank_account_id && bankStatsMap.has(Number(r.bank_account_id))) {
        const st = bankStatsMap.get(Number(r.bank_account_id));
        if (r.entry_type === 'INCOME') st.totalIn += amt;
        else st.totalOut += amt;
      } else {
        if (r.entry_type === 'INCOME') unassignedBankIn += amt;
        else unassignedBankOut += amt;
      }
    }
  }
  const banks = Array.from(bankStatsMap.values()).map((st) => ({
    ...st,
    totalIn: round2(st.totalIn),
    totalOut: round2(st.totalOut),
    closing: round2(st.opening + st.totalIn - st.totalOut),
  }));
  const bankOpeningTotal = round2(openingBankLegacy + bankAccounts.reduce((s, b) => s + (Number(b.opening_balance) || 0), 0));

  const mlRows = db.prepare('SELECT * FROM metal_ledger_entries ORDER BY entry_date DESC, id DESC').all();
  let gold999In = 0, gold999Out = 0, gold995In = 0, gold995Out = 0, silverIn = 0, silverOut = 0;
  for (const r of mlRows) {
    const fineWt = Number(r.weight_fine) || 0;
    const grossWt = Number(r.gross_weight) || fineWt;
    if (String(r.metal_group).toUpperCase() === 'SILVER') {
      if (r.entry_type === 'IN') silverIn += fineWt;
      else silverOut += fineWt;
    } else if (r.metal_code === 'GOLD_995') {
      if (r.entry_type === 'IN') gold995In += grossWt;
      else gold995Out += grossWt;
    } else {
      if (r.entry_type === 'IN') gold999In += fineWt;
      else gold999Out += fineWt;
    }
  }
  const gold999Close = round3(openingGold999 + gold999In - gold999Out);
  const gold995Close = round3(openingGold995 + gold995In - gold995Out);

  const bankNameMap = new Map(bankAccounts.map((bk) => [bk.id, bk.bank_name]));
  const suppliers = db.prepare('SELECT id, name, phone, city, metal_balance_gold_fine, metal_balance_silver_fine, cash_balance FROM suppliers ORDER BY name ASC').all();
  const rates = db.prepare('SELECT * FROM metal_rates ORDER BY id ASC').all();

  const tallyAccounts = computeTallyAccounts();

  res.json({
    openingDate,
    cash: {
      opening: openingCash,
      totalIn: round2(cashIn),
      totalOut: round2(cashOut),
      closing: round2(openingCash + cashIn - cashOut),
    },
    bank: {
      opening: bankOpeningTotal,
      totalIn: round2(bankIn),
      totalOut: round2(bankOut),
      closing: round2(bankOpeningTotal + bankIn - bankOut),
      unassignedClosing: round2(openingBankLegacy + unassignedBankIn - unassignedBankOut),
    },
    banks,
    bankAccounts,
    tallyAccounts,
    gold999: {
      opening: openingGold999,
      totalIn: round3(gold999In),
      totalOut: round3(gold999Out),
      closing: gold999Close,
    },
    gold995: {
      opening: openingGold995,
      totalIn: round3(gold995In),
      totalOut: round3(gold995Out),
      closing: gold995Close,
    },
    gold: {
      opening: round3(openingGold999 + (openingGold995 * 0.995)),
      totalIn: round3(gold999In + (gold995In * 0.995)),
      totalOut: round3(gold999Out + (gold995Out * 0.995)),
      closing: round3(gold999Close + (gold995Close * 0.995)),
    },
    silver: {
      opening: openingSilverFine,
      totalIn: round3(silverIn),
      totalOut: round3(silverOut),
      closing: round3(openingSilverFine + silverIn - silverOut),
    },
    suppliers,
    rates,
    cashbook: cbRows.map((r) => ({ ...r, bank_name: r.bank_account_id ? (bankNameMap.get(Number(r.bank_account_id)) || '') : '' })),
    metalLedger: mlRows.map((r) => ({
      ...r,
      metal_code: r.metal_code || (r.metal_group === 'SILVER' ? 'SILVER_999' : 'GOLD_999'),
      bank_name: r.bank_account_id ? (bankNameMap.get(Number(r.bank_account_id)) || '') : '',
    })),
  });
});

app.put('/api/accounts/opening', requireOwnerIfPinSet, (req, res) => {
  const b = req.body || {};
  const setKv = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  setKv.run('opening_cash', String(round2(Number(b.opening_cash) || 0)));
  setKv.run('opening_bank', String(round2(Number(b.opening_bank) || 0)));
  setKv.run('opening_gold_fine', String(round3(Number(b.opening_gold_fine) || 0)));
  setKv.run('opening_gold_995', String(round3(Number(b.opening_gold_995) || 0)));
  setKv.run('opening_silver_fine', String(round3(Number(b.opening_silver_fine) || 0)));
  setKv.run('opening_balance_date', String(b.opening_balance_date || localDateStr()));
  autoBackupIfEnabled('auto');
  res.json({ ok: true });
});

app.post('/api/accounts/transfer', requireOwnerIfPinSet, (req, res) => {
  const b = req.body || {};
  const amount = round2(Number(b.amount) || 0);
  if (amount <= 0) return res.status(400).json({ error: 'Amount must be greater than 0' });
  const direction = ['BANK_TO_CASH', 'BANK_TO_BANK'].includes(b.direction) ? b.direction : 'CASH_TO_BANK';
  const entryDate = b.entry_date || localDateStr();
  const note = String(b.notes || '').trim();
  const fromBankId = b.from_bank_id ? Number(b.from_bank_id) : null;
  const toBankId = b.to_bank_id ? Number(b.to_bank_id) : null;
  const now = new Date().toISOString();
  const ref = `TRF-${Date.now().toString().slice(-6)}`;
  const ins = db.prepare(`
    INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, entry_date, reference_no, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  if (direction === 'CASH_TO_BANK') {
    ins.run('EXPENSE', 'Transfer to Bank', amount, 'CASH', null, entryDate, ref, note || 'Cash deposited to Bank', now);
    ins.run('INCOME', 'Deposit from Cash', amount, 'BANK', toBankId, entryDate, ref, note || 'Cash deposited to Bank', now);
  } else if (direction === 'BANK_TO_CASH') {
    ins.run('EXPENSE', 'Withdrawal to Cash', amount, 'BANK', fromBankId, entryDate, ref, note || 'Withdrawn from Bank to Cash', now);
    ins.run('INCOME', 'Cash from Bank', amount, 'CASH', null, entryDate, ref, note || 'Withdrawn from Bank to Cash', now);
  } else {
    ins.run('EXPENSE', 'Bank Transfer Out', amount, 'BANK', fromBankId, entryDate, ref, note || 'Transfer to another bank', now);
    ins.run('INCOME', 'Bank Transfer In', amount, 'BANK', toBankId, entryDate, ref, note || 'Transfer from another bank', now);
  }
  autoBackupIfEnabled('auto');
  res.status(201).json({ ok: true, ref });
});

app.post('/api/metal-ledger', requireOwnerIfPinSet, (req, res) => {
  const b = req.body || {};
  const metalCode = ['GOLD_995', 'SILVER_999'].includes(String(b.metal_code || '').toUpperCase())
    ? String(b.metal_code).toUpperCase()
    : (String(b.metal_group || '').toUpperCase() === 'SILVER' ? 'SILVER_999' : 'GOLD_999');
  const metalGroup = metalCode === 'SILVER_999' ? 'SILVER' : 'GOLD';
  const purity = metalCode === 'GOLD_995' ? 99.5 : 99.9;
  const grossWt = round3(Number(b.gross_weight ?? b.weight_fine) || 0);
  if (grossWt <= 0) return res.status(400).json({ error: 'Weight must be greater than 0' });
  const fineWt = metalCode === 'GOLD_995' ? round3(grossWt * 0.995) : grossWt;

  const entryType = String(b.entry_type || 'IN').toUpperCase() === 'OUT' ? 'OUT' : 'IN';
  const entryDate = b.entry_date || localDateStr();
  const supplierId = b.supplier_id ? Number(b.supplier_id) : null;
  let supplierName = String(b.supplier_name || '').trim();
  if (supplierId) {
    const sup = db.prepare('SELECT name FROM suppliers WHERE id = ?').get(supplierId);
    if (sup) supplierName = sup.name;
  }
  const recordPayment = Boolean(b.record_payment);
  const payMode = String(b.payment_mode || 'CASH').toUpperCase();
  const cashAmount = recordPayment ? round2(Number(b.cash_amount) || 0) : 0;
  const bankAccountId = recordPayment && !['CASH', 'CREDIT'].includes(payMode) && b.bank_account_id ? Number(b.bank_account_id) : null;
  const bookType = String(b.book_type || 'INTERNAL').toUpperCase() === 'GST' ? 'GST' : 'INTERNAL';
  const ref = String(b.reference_no || '').trim() || `BUL-${Date.now().toString().slice(-6)}`;
  const catLabel = String(b.category || (entryType === 'IN' ? 'Bullion Purchase' : 'Bullion Sale / Issue')).trim();
  const now = new Date().toISOString();
  const noteBase = String(b.notes || '').trim();
  const fullNote = [
    noteBase || `${catLabel}${supplierName ? ` — ${supplierName}` : ''}`,
    metalCode === 'GOLD_995' ? `(${grossWt.toFixed(3)}g 995 = ${fineWt.toFixed(3)}g fine)` : `(${fineWt.toFixed(3)}g)`,
    bookType === 'INTERNAL' ? '[Non-GST]' : '[GST]',
  ].join(' ');

  db.exec('BEGIN IMMEDIATE;');
  try {
    const info = db.prepare(`
      INSERT INTO metal_ledger_entries (
        metal_group, metal_code, purity_percent, gross_weight, entry_type, weight_fine,
        category, entry_date, reference_no, supplier_id, payment_mode, cash_amount, bank_account_id, book_type, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      metalGroup, metalCode, purity, grossWt, entryType, fineWt,
      catLabel, entryDate, ref, supplierId, recordPayment ? payMode : '', cashAmount, bankAccountId, bookType, fullNote, now
    );

    if (recordPayment && cashAmount > 0) {
      if (payMode === 'CREDIT' && supplierId) {
        const cashDelta = entryType === 'IN' ? cashAmount : -cashAmount;
        db.prepare('UPDATE suppliers SET cash_balance = ROUND(cash_balance + ?, 2) WHERE id = ?').run(cashDelta, supplierId);
      } else {
        const cbType = entryType === 'IN' ? 'EXPENSE' : 'INCOME';
        const cbCat = entryType === 'IN' ? 'Bullion Purchase' : 'Bullion Sale';
        db.prepare(`
          INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, entry_date, reference_no, notes, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(cbType, cbCat, cashAmount, payMode, bankAccountId, entryDate, ref, fullNote, now);
      }
      if (supplierId) {
        db.prepare(`
          INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
          VALUES ('SUPPLIER', ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(supplierId, supplierName, entryType === 'IN' ? 'BULLION_BUY' : 'BULLION_SELL', cashAmount, payMode, ref, entryDate, fullNote, now);
      }
    } else if (supplierId && !recordPayment) {
      // Pure metal ledger account with supplier
      const col = metalGroup === 'SILVER' ? 'metal_balance_silver_fine' : 'metal_balance_gold_fine';
      const metalDelta = entryType === 'IN' ? fineWt : -fineWt;
      db.prepare(`UPDATE suppliers SET ${col} = ROUND(${col} + ?, 3) WHERE id = ?`).run(metalDelta, supplierId);
      db.prepare(`
        INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
        VALUES ('SUPPLIER', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(supplierId, supplierName, entryType === 'IN' ? 'METAL_RECEIVED' : 'METAL_ISSUED', fineWt, metalCode, ref, entryDate, fullNote, now);
    }

    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.status(201).json(db.prepare('SELECT * FROM metal_ledger_entries WHERE id = ?').get(info.lastInsertRowid));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/metal-ledger/:id/settle', (req, res) => {
  const row = db.prepare('SELECT * FROM metal_ledger_entries WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Bullion purchase not found' });
  const b = req.body || {};
  const payMode = ['CASH', 'UPI', 'BANK', 'RTGS'].includes(String(b.payment_mode || '').toUpperCase())
    ? String(b.payment_mode).toUpperCase()
    : 'BANK';
  const bankAccountId = payMode !== 'CASH' && b.bank_account_id ? Number(b.bank_account_id) : null;
  const amt = round2(Number(b.amount || row.cash_amount || 0));
  const dateStr = b.tx_date || localDateStr();
  const now = new Date().toISOString();
  if (amt <= 0) return res.status(400).json({ error: 'Amount must be greater than 0.' });

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('UPDATE metal_ledger_entries SET payment_mode = ?, bank_account_id = ? WHERE id = ?')
      .run(payMode, bankAccountId, row.id);
    if (row.supplier_id) {
      db.prepare('UPDATE suppliers SET cash_balance = ROUND(cash_balance - ?, 2) WHERE id = ?')
        .run(amt, row.supplier_id);
      const sup = db.prepare('SELECT name FROM suppliers WHERE id = ?').get(row.supplier_id);
      db.prepare(`
        INSERT INTO ledger_transactions (party_type, party_id, party_name, tx_type, amount, payment_mode, reference_no, tx_date, notes, created_at)
        VALUES ('SUPPLIER', ?, ?, 'SUPPLIER_PAYMENT', ?, ?, ?, ?, ?, ?)
      `).run(row.supplier_id, sup?.name || 'Supplier', amt, payMode, row.reference_no, dateStr, b.notes || `Settled bullion bill ${row.reference_no}`, now);
    }
    db.prepare(`
      INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, bank_account_id, entry_date, reference_no, notes, created_at)
      VALUES ('EXPENSE', 'Supplier Payment', ?, ?, ?, ?, ?, ?, ?)
    `).run(amt, payMode, bankAccountId, dateStr, row.reference_no, b.notes || `Paid bullion purchase ${row.reference_no}`, now);
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json(db.prepare('SELECT * FROM metal_ledger_entries WHERE id = ?').get(row.id));
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/day-end', (req, res) => {
  const date = String(req.query.date || localDateStr()).slice(0, 10);
  const openCash = Number(getSetting('opening_cash', '0')) || 0;
  const openBank = Number(getSetting('opening_bank', '0')) || 0;
  const bankOpenSum = db.prepare('SELECT COALESCE(SUM(opening_balance), 0) as s FROM bank_accounts').get().s || 0;
  const totalOpenBank = openBank + bankOpenSum;

  const priorCash = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN entry_type='INCOME' AND payment_mode='CASH' THEN amount WHEN entry_type='EXPENSE' AND payment_mode='CASH' THEN -amount ELSE 0 END), 0) as cash_net,
      COALESCE(SUM(CASE WHEN entry_type='INCOME' AND payment_mode!='CASH' THEN amount WHEN entry_type='EXPENSE' AND payment_mode!='CASH' THEN -amount ELSE 0 END), 0) as bank_net
    FROM cashbook_entries WHERE entry_date < ?
  `).get(date);

  const dayRows = db.prepare('SELECT * FROM cashbook_entries WHERE entry_date = ? ORDER BY id DESC').all(date);
  let inCash = 0, inUpi = 0, inCard = 0, inBank = 0, outCash = 0, outBank = 0;
  for (const r of dayRows) {
    const a = Number(r.amount || 0);
    const m = String(r.payment_mode || 'CASH').toUpperCase();
    if (r.entry_type === 'INCOME') {
      if (m === 'CASH') inCash += a;
      else if (m === 'UPI') inUpi += a;
      else if (m === 'CARD') inCard += a;
      else inBank += a;
    } else if (r.entry_type === 'EXPENSE') {
      if (m === 'CASH') outCash += a;
      else outBank += a;
    }
  }
  const openingCashToday = round2(openCash + (priorCash.cash_net || 0));
  const openingBankToday = round2(totalOpenBank + (priorCash.bank_net || 0));
  const closingCashToday = round2(openingCashToday + inCash - outCash);
  const closingBankToday = round2(openingBankToday + inUpi + inCard + inBank - outBank);

  const taxSales = db.prepare("SELECT COUNT(*) as c, COALESCE(SUM(grand_total),0) as t, COALESCE(SUM(balance_due),0) as d FROM invoices WHERE bill_type='TAX_INVOICE' AND status!='VOIDED' AND bill_date=?").get(date);
  const estSales = db.prepare("SELECT COUNT(*) as c, COALESCE(SUM(grand_total),0) as t FROM invoices WHERE bill_type='ESTIMATE' AND status!='VOIDED' AND bill_date=?").get(date);
  const bookings = db.prepare("SELECT COUNT(*) as c, COALESCE(SUM(total_paid),0) as t FROM invoices WHERE bill_type='ADVANCE_BOOKING' AND status!='VOIDED' AND bill_date=?").get(date);
  const purchasesDay = db.prepare('SELECT COUNT(*) as c, COALESCE(SUM(total_fine_payable),0) as f, COALESCE(SUM(cash_total),0) as t FROM purchases WHERE receipt_date=?').get(date);
  const soldWt = db.prepare(`
    SELECT ii.metal_group, COALESCE(SUM(ii.net_weight),0) as wt
    FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
    WHERE i.bill_type='TAX_INVOICE' AND i.status!='VOIDED' AND i.bill_date=?
    GROUP BY ii.metal_group
  `).all(date);
  const oldMetalDay = db.prepare(`
    SELECT metal_group, COALESCE(SUM(gross_weight),0) as wt, COALESCE(SUM(amount),0) as amt
    FROM old_gold_stock WHERE SUBSTR(created_at,1,10)=?
    GROUP BY metal_group
  `).all(date);

  res.json({
    date,
    openingCash: openingCashToday,
    openingBank: openingBankToday,
    inCash: round2(inCash),
    inUpi: round2(inUpi),
    inCard: round2(inCard),
    inBank: round2(inBank),
    outCash: round2(outCash),
    outBank: round2(outBank),
    closingCash: closingCashToday,
    closingBank: closingBankToday,
    taxSales: { count: taxSales.c, total: round2(taxSales.t), due: round2(taxSales.d) },
    estSales: { count: estSales.c, total: round2(estSales.t) },
    bookings: { count: bookings.c, total: round2(bookings.t) },
    purchases: { count: purchasesDay.c, fineWt: round3(purchasesDay.f), total: round2(purchasesDay.t) },
    soldGoldWt: round3(soldWt.find((x) => x.metal_group === 'GOLD')?.wt || 0),
    soldSilverWt: round3(soldWt.find((x) => x.metal_group === 'SILVER')?.wt || 0),
    oldMetal: oldMetalDay,
    transactions: dayRows,
  });
});

app.delete('/api/metal-ledger/:id', requireOwnerIfPinSet, (req, res) => {
  const row = db.prepare('SELECT * FROM metal_ledger_entries WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Entry not found' });
  db.exec('BEGIN IMMEDIATE;');
  try {
    if (row.reference_no && row.reference_no.startsWith('BUL-')) {
      db.prepare('DELETE FROM cashbook_entries WHERE reference_no = ?').run(row.reference_no);
      db.prepare('DELETE FROM ledger_transactions WHERE reference_no = ?').run(row.reference_no);
      if (row.supplier_id && row.payment_mode === 'CREDIT' && Number(row.cash_amount) > 0) {
        const revCash = row.entry_type === 'IN' ? -Number(row.cash_amount) : Number(row.cash_amount);
        db.prepare('UPDATE suppliers SET cash_balance = ROUND(cash_balance + ?, 2) WHERE id = ?').run(revCash, row.supplier_id);
      } else if (row.supplier_id && !row.payment_mode && Number(row.weight_fine) > 0) {
        const col = row.metal_group === 'SILVER' ? 'metal_balance_silver_fine' : 'metal_balance_gold_fine';
        const revWt = row.entry_type === 'IN' ? -Number(row.weight_fine) : Number(row.weight_fine);
        db.prepare(`UPDATE suppliers SET ${col} = ROUND(${col} + ?, 3) WHERE id = ?`).run(revWt, row.supplier_id);
      }
    }
    db.prepare('DELETE FROM metal_ledger_entries WHERE id = ?').run(req.params.id);
    db.exec('COMMIT;');
    autoBackupIfEnabled('auto');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message });
  }
});

// ---------------- CA / GSTR-1, GSTR-3B, HSN & TALLY XML EXPORT ----------------
app.get('/api/reports/gstr-export', requireOwnerIfPinSet, (req, res) => {
  const { from = '2000-01-01', to = '2099-12-31', format = 'gstr1-csv' } = req.query;
  const invs = db.prepare(`
    SELECT * FROM invoices WHERE bill_type = 'TAX_INVOICE' AND status != 'VOIDED' AND bill_date BETWEEN ? AND ? ORDER BY bill_date ASC, id ASC
  `).all(from, to);
  const cns = db.prepare(`
    SELECT * FROM credit_notes WHERE return_date BETWEEN ? AND ? ORDER BY return_date ASC, id ASC
  `).all(from, to);
  const shopName = getSetting('shopName', 'Jewellery Showroom');

  if (format === 'gstr3b-csv') {
    const taxable = round2(invs.reduce((s, i) => s + Number(i.taxable_amount || 0), 0) - cns.reduce((s, c) => s + Number(c.taxable_amount || 0), 0));
    const cgst = round2(invs.reduce((s, i) => s + Number(i.cgst_amount || 0), 0) - cns.reduce((s, c) => s + Number(c.cgst_amount || 0), 0));
    const sgst = round2(invs.reduce((s, i) => s + Number(i.sgst_amount || 0), 0) - cns.reduce((s, c) => s + Number(c.sgst_amount || 0), 0));
    const igst = round2(invs.reduce((s, i) => s + Number(i.igst_amount || 0), 0) - cns.reduce((s, c) => s + Number(c.igst_amount || 0), 0));
    const gstPurs = db.prepare("SELECT * FROM purchases WHERE book_type = 'GST' AND receipt_date BETWEEN ? AND ?").all(from, to);
    const itcTaxable = round2(gstPurs.reduce((s, p) => s + Number(p.taxable_value || 0), 0));
    const itcCgst = round2(gstPurs.reduce((s, p) => s + Number(p.cgst_amount || 0), 0));
    const itcSgst = round2(gstPurs.reduce((s, p) => s + Number(p.sgst_amount || 0), 0));
    const itcIgst = round2(gstPurs.reduce((s, p) => s + Number(p.igst_amount || 0), 0));
    const itcTotal = round2(itcCgst + itcSgst + itcIgst);
    const netPayable = round2((cgst + sgst + igst) - itcTotal);
    const lines = [
      ['Section', 'Period_From', 'Period_To', 'Tax_Invoices', 'Credit_Notes', 'Net_Taxable_Value', 'CGST', 'SGST', 'IGST', 'Total_GST'].join(','),
      ['3.1(a) Outward Taxable Supplies (Sales net of returns)', from, to, invs.length, cns.length, taxable, cgst, sgst, igst, round2(cgst + sgst + igst)].map(csvCell).join(','),
      ['4(A)(5) Eligible ITC (GST Purchase Bills)', from, to, gstPurs.length, 0, itcTaxable, itcCgst, itcSgst, itcIgst, itcTotal].map(csvCell).join(','),
      ['Net GST Payable (Sales GST - Purchase ITC)', from, to, '', '', '', round2(cgst - itcCgst), round2(sgst - itcSgst), round2(igst - itcIgst), netPayable].map(csvCell).join(','),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="GSTR3B-${from}-to-${to}.csv"`);
    return res.send(`\uFEFF${lines.join('\r\n')}`);
  }

  if (format === 'hsn-csv') {
    const sold = db.prepare(`
      SELECT ii.hsn, ii.metal_group, SUM(ii.quantity) as qty, SUM(ii.net_weight) as net_wt, SUM(ii.line_total) as val
      FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
      WHERE i.bill_type = 'TAX_INVOICE' AND i.status != 'VOIDED' AND i.bill_date BETWEEN ? AND ?
      GROUP BY ii.hsn, ii.metal_group
    `).all(from, to);
    const returned = db.prepare(`
      SELECT COALESCE(ii.hsn, '7113') as hsn, cni.metal_group, SUM(cni.quantity) as qty, SUM(cni.net_weight) as net_wt, SUM(cni.line_total) as val
      FROM credit_note_items cni
      JOIN credit_notes cn ON cn.id = cni.credit_note_id
      LEFT JOIN invoice_items ii ON ii.id = cni.invoice_item_id
      WHERE cn.return_date BETWEEN ? AND ?
      GROUP BY COALESCE(ii.hsn, '7113'), cni.metal_group
    `).all(from, to);
    const map = new Map();
    for (const r of sold) {
      const k = `${r.hsn || '7113'}|${r.metal_group}`;
      map.set(k, { hsn: r.hsn || '7113', metal_group: r.metal_group, qty: Number(r.qty || 0), net_wt: Number(r.net_wt || 0), val: Number(r.val || 0) });
    }
    for (const r of returned) {
      const k = `${r.hsn || '7113'}|${r.metal_group}`;
      const cur = map.get(k) || { hsn: r.hsn || '7113', metal_group: r.metal_group, qty: 0, net_wt: 0, val: 0 };
      cur.qty -= Number(r.qty || 0);
      cur.net_wt -= Number(r.net_wt || 0);
      cur.val -= Number(r.val || 0);
      map.set(k, cur);
    }
    const lines = [['HSN', 'Description', 'UQC', 'Total_Qty_Pcs', 'Total_Net_Wt_g', 'Taxable_Value', 'GST_Rate_Pct', 'Est_GST'].join(',')];
    const rate = Number(getSetting('gstRate', '3')) || 3;
    for (const r of map.values()) {
      const val = round2(r.val);
      lines.push([r.hsn, `${r.metal_group} Jewellery`, 'GMS', r.qty, round3(r.net_wt), val, rate, round2(val * (rate / 100))].map(csvCell).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="HSN-Summary-${from}-to-${to}.csv"`);
    return res.send(`\uFEFF${lines.join('\r\n')}`);
  }

  if (format === 'tally-xml') {
    const vouchers = invs.map((i) => {
      const dt = String(i.bill_date || '').replace(/-/g, '');
      const cust = xmlEscape(i.customer_name || 'Cash Sales');
      const total = round2(i.grand_total || 0);
      const oldGold = round2(i.old_gold_amount || 0);
      const taxable = round2(i.taxable_amount || 0);
      const cgst = round2(i.cgst_amount || 0);
      const sgst = round2(i.sgst_amount || 0);
      const igst = round2(i.igst_amount || 0);
      return `<TALLYMESSAGE xmlns:UDF="TallyUDF">
  <VOUCHER VCHTYPE="Sales" ACTION="Create">
    <DATE>${dt}</DATE>
    <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
    <VOUCHERNUMBER>${xmlEscape(i.bill_no)}</VOUCHERNUMBER>
    <PARTYLEDGERNAME>${cust}</PARTYLEDGERNAME>
    <NARRATION>JewelFlow Sale ${xmlEscape(i.bill_no)}</NARRATION>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>${cust}</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-${total.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>
    ${oldGold > 0 ? `<ALLLEDGERENTRIES.LIST><LEDGERNAME>Old Gold / Silver Exchange</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-${oldGold.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>` : ''}
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Jewellery Sales</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>${taxable.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>
    ${cgst > 0 ? `<ALLLEDGERENTRIES.LIST><LEDGERNAME>Output CGST</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>${cgst.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>` : ''}
    ${sgst > 0 ? `<ALLLEDGERENTRIES.LIST><LEDGERNAME>Output SGST</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>${sgst.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>` : ''}
    ${igst > 0 ? `<ALLLEDGERENTRIES.LIST><LEDGERNAME>Output IGST</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>${igst.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>` : ''}
  </VOUCHER>
</TALLYMESSAGE>`;
    }).join('\n');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${xmlEscape(shopName)}</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC>
      <REQUESTDATA>${vouchers}</REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Tally-Sales-${from}-to-${to}.xml"`);
    return res.send(xml);
  }

  const lines = [['Doc_Type', 'Supply_Type', 'Invoice_No', 'Date', 'Customer_Name', 'GSTIN', 'Taxable_Value', 'CGST', 'SGST', 'IGST', 'Invoice_Value', 'Ref_Invoice'].join(',')];
  for (const i of invs) {
    lines.push([
      'TAX_INVOICE',
      (i.customer_gstin || '').trim() ? 'B2B' : 'B2C',
      i.bill_no,
      i.bill_date,
      i.customer_name,
      i.customer_gstin || '',
      round2(i.taxable_amount || 0),
      round2(i.cgst_amount || 0),
      round2(i.sgst_amount || 0),
      round2(i.igst_amount || 0),
      round2(i.grand_total || 0),
      '',
    ].map(csvCell).join(','));
  }
  const invGstinMap = new Map(invs.map((i) => [i.id, i.customer_gstin || '']));
  for (const c of cns) {
    const cnGstin = invGstinMap.get(c.invoice_id) || (db.prepare('SELECT customer_gstin FROM invoices WHERE id = ?').get(c.invoice_id)?.customer_gstin || '');
    lines.push([
      'CREDIT_NOTE',
      cnGstin ? 'CDNR' : 'CDNUR',
      c.credit_note_no,
      c.return_date,
      c.customer_name,
      cnGstin,
      -round2(c.taxable_amount || 0),
      -round2(c.cgst_amount || 0),
      -round2(c.sgst_amount || 0),
      -round2(c.igst_amount || 0),
      -round2(c.grand_total || 0),
      c.invoice_bill_no,
    ].map(csvCell).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="GSTR1-${from}-to-${to}.csv"`);
  return res.send(`\uFEFF${lines.join('\r\n')}`);
});

// Serve built frontend in production
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-store');
      }
    },
  }));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  const lans = getLanAddresses();
  console.log(`JewelFlow ERP running at http://localhost:${PORT}`);
  if (lans.length > 0) {
    console.log(`LAN / Wi-Fi URL: http://${lans[0]}:${PORT}`);
  }
});
