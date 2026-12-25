import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const COMPANIES_DIR = path.join(DATA_DIR, 'companies');
export const DEFAULT_BACKUP_DIR = path.join(ROOT_DIR, 'backups');
export const DB_PATH = path.join(DATA_DIR, 'jewel-erp.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(COMPANIES_DIR, { recursive: true });
fs.mkdirSync(DEFAULT_BACKUP_DIR, { recursive: true });

let activeDbPath = DB_PATH;
export let db = new DatabaseSync(activeDbPath);

export function getActiveDbPath() {
  return activeDbPath;
}

export function initDatabase({ skipDemoSeed = false } = {}) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS metal_rates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      metal_code TEXT UNIQUE NOT NULL,
      metal_label TEXT NOT NULL,
      metal_group TEXT NOT NULL,
      purity_percent REAL NOT NULL,
      rate_per_10g REAL NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS metal_rate_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      metal_code TEXT NOT NULL,
      metal_label TEXT NOT NULL,
      metal_group TEXT NOT NULL,
      rate_per_10g REAL NOT NULL,
      recorded_date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      parent_id INTEGER REFERENCES inventory_folders(id) ON DELETE SET NULL,
      metal_group TEXT DEFAULT 'ALL',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tag_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      metal_group TEXT NOT NULL,
      metal_code TEXT NOT NULL,
      category TEXT NOT NULL,
      folder_id INTEGER REFERENCES inventory_folders(id) ON DELETE SET NULL,
      purity_percent REAL NOT NULL,
      huid TEXT DEFAULT '',
      quantity INTEGER DEFAULT 1,
      gross_weight REAL NOT NULL,
      stone_weight REAL DEFAULT 0,
      net_weight REAL NOT NULL,
      making_type TEXT NOT NULL,
      making_value REAL NOT NULL,
      stone_charge REAL DEFAULT 0,
      wastage_received_pct REAL DEFAULT 0,
      purchase_rate_per_10g REAL DEFAULT 0,
      purchase_date TEXT DEFAULT '',
      status TEXT DEFAULT 'IN_STOCK',
      supplier_id INTEGER,
      photo_path TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      gstin TEXT DEFAULT '',
      udhaar_balance REAL DEFAULT 0,
      advance_balance REAL DEFAULT 0,
      reminder_date TEXT DEFAULT '',
      occasion_label TEXT DEFAULT '',
      tags TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customer_reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      reminder_date TEXT NOT NULL,
      occasion TEXT NOT NULL,
      notes TEXT DEFAULT '',
      status TEXT DEFAULT 'PENDING',
      created_at TEXT NOT NULL,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_no TEXT UNIQUE NOT NULL,
      bill_type TEXT NOT NULL,
      customer_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_phone TEXT DEFAULT '',
      customer_address TEXT DEFAULT '',
      customer_gstin TEXT DEFAULT '',
      bill_date TEXT NOT NULL,
      subtotal REAL NOT NULL,
      making_total REAL NOT NULL,
      stone_total REAL NOT NULL,
      discount REAL DEFAULT 0,
      old_gold_weight REAL DEFAULT 0,
      old_gold_purity REAL DEFAULT 0,
      old_gold_amount REAL DEFAULT 0,
      taxable_amount REAL NOT NULL,
      gst_mode TEXT DEFAULT 'CGST_SGST',
      cgst_amount REAL DEFAULT 0,
      sgst_amount REAL DEFAULT 0,
      igst_amount REAL DEFAULT 0,
      grand_total REAL NOT NULL,
      paid_cash REAL DEFAULT 0,
      paid_upi REAL DEFAULT 0,
      paid_card REAL DEFAULT 0,
      paid_bank REAL DEFAULT 0,
      paid_advance REAL DEFAULT 0,
      total_paid REAL NOT NULL,
      balance_due REAL NOT NULL,
      status TEXT NOT NULL,
      stock_deducted INTEGER DEFAULT 1,
      rate_lock_days INTEGER DEFAULT 0,
      booked_until_date TEXT DEFAULT '',
      booking_status TEXT DEFAULT '',
      converted_invoice_id INTEGER,
      source_booking_id INTEGER,
      photo_path TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      inventory_id INTEGER,
      tag_code TEXT DEFAULT '',
      item_name TEXT NOT NULL,
      metal_group TEXT NOT NULL,
      metal_code TEXT NOT NULL,
      purity_percent REAL NOT NULL,
      huid TEXT DEFAULT '',
      hsn TEXT DEFAULT '7113',
      quantity INTEGER DEFAULT 1,
      gross_weight REAL NOT NULL,
      stone_weight REAL DEFAULT 0,
      net_weight REAL NOT NULL,
      rate_per_gram REAL NOT NULL,
      cost_rate_per_gram REAL DEFAULT 0,
      metal_amount REAL NOT NULL,
      making_type TEXT NOT NULL,
      making_value REAL NOT NULL,
      making_amount REAL NOT NULL,
      stone_charge REAL DEFAULT 0,
      line_total REAL NOT NULL,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS invoice_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      payment_date TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS old_gold_stock (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER,
      metal_group TEXT DEFAULT 'GOLD',
      customer_name TEXT NOT NULL,
      item_desc TEXT NOT NULL,
      gross_weight REAL NOT NULL,
      purity_percent REAL NOT NULL,
      deduction_percent REAL DEFAULT 0,
      net_fine_weight REAL NOT NULL,
      rate_per_10g REAL NOT NULL,
      amount REAL NOT NULL,
      status TEXT DEFAULT 'HELD',
      tested_purity REAL DEFAULT 0,
      melted_fine_weight REAL DEFAULT 0,
      melted_date TEXT DEFAULT '',
      melt_batch_no TEXT DEFAULT '',
      melt_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS credit_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      credit_note_no TEXT UNIQUE NOT NULL,
      invoice_id INTEGER NOT NULL,
      invoice_bill_no TEXT NOT NULL,
      return_date TEXT NOT NULL,
      customer_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_phone TEXT DEFAULT '',
      reason TEXT DEFAULT 'Sales Return / Exchange',
      refund_mode TEXT DEFAULT 'CASH',
      subtotal REAL NOT NULL,
      making_total REAL NOT NULL,
      stone_total REAL DEFAULT 0,
      taxable_amount REAL NOT NULL,
      gst_mode TEXT DEFAULT 'CGST_SGST',
      cgst_amount REAL DEFAULT 0,
      sgst_amount REAL DEFAULT 0,
      igst_amount REAL DEFAULT 0,
      grand_total REAL NOT NULL,
      stock_restored INTEGER DEFAULT 1,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS credit_note_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      credit_note_id INTEGER NOT NULL,
      invoice_item_id INTEGER,
      inventory_id INTEGER,
      tag_code TEXT DEFAULT '',
      item_name TEXT NOT NULL,
      metal_group TEXT NOT NULL,
      purity_percent REAL NOT NULL,
      quantity INTEGER DEFAULT 1,
      gross_weight REAL NOT NULL,
      stone_weight REAL DEFAULT 0,
      net_weight REAL NOT NULL,
      metal_amount REAL NOT NULL,
      making_amount REAL NOT NULL,
      stone_charge REAL DEFAULT 0,
      line_total REAL NOT NULL,
      FOREIGN KEY (credit_note_id) REFERENCES credit_notes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stock_takes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      audit_no TEXT UNIQUE NOT NULL,
      audit_date TEXT NOT NULL,
      title TEXT DEFAULT 'Physical Stock Take',
      status TEXT DEFAULT 'IN_PROGRESS',
      total_expected_pcs INTEGER DEFAULT 0,
      total_counted_pcs INTEGER DEFAULT 0,
      total_expected_net REAL DEFAULT 0,
      total_counted_net REAL DEFAULT 0,
      variance_net REAL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      completed_at TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS stock_take_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stock_take_id INTEGER NOT NULL,
      inventory_id INTEGER,
      tag_code TEXT NOT NULL,
      item_name TEXT NOT NULL,
      metal_group TEXT NOT NULL,
      purity_percent REAL NOT NULL,
      expected_qty INTEGER DEFAULT 1,
      expected_net REAL DEFAULT 0,
      counted_qty INTEGER DEFAULT 0,
      counted_net REAL DEFAULT 0,
      is_counted INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      FOREIGN KEY (stock_take_id) REFERENCES stock_takes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      city TEXT DEFAULT '',
      metal_balance_gold_fine REAL DEFAULT 0,
      metal_balance_silver_fine REAL DEFAULT 0,
      cash_balance REAL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_no TEXT UNIQUE NOT NULL,
      supplier_id INTEGER,
      supplier_name TEXT NOT NULL,
      receipt_date TEXT NOT NULL,
      item_desc TEXT NOT NULL,
      metal_group TEXT NOT NULL,
      metal_code TEXT NOT NULL,
      pieces INTEGER DEFAULT 1,
      gross_weight REAL NOT NULL,
      stone_weight REAL DEFAULT 0,
      net_weight REAL NOT NULL,
      purity_percent REAL NOT NULL,
      wastage_percent REAL NOT NULL,
      pure_fine_weight REAL NOT NULL,
      wastage_weight REAL NOT NULL,
      total_fine_payable REAL NOT NULL,
      labour_type TEXT DEFAULT 'FIXED',
      labour_rate REAL DEFAULT 0,
      labour_amount REAL DEFAULT 0,
      huid_charge_type TEXT DEFAULT 'FIXED',
      huid_rate REAL DEFAULT 0,
      huid_amount REAL DEFAULT 0,
      cash_making REAL DEFAULT 0,
      rate_per_10g REAL DEFAULT 0,
      cash_total REAL DEFAULT 0,
      settlement_mode TEXT DEFAULT 'FINE_LEDGER',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS karigars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      specialty TEXT DEFAULT '',
      gold_fine_balance REAL DEFAULT 0,
      silver_fine_balance REAL DEFAULT 0,
      cash_balance REAL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS repairs_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT UNIQUE NOT NULL,
      order_type TEXT NOT NULL,
      customer_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_phone TEXT DEFAULT '',
      karigar_id INTEGER,
      karigar_name TEXT DEFAULT '',
      item_desc TEXT NOT NULL,
      metal_group TEXT NOT NULL,
      purity_percent REAL NOT NULL,
      metal_issued_weight REAL DEFAULT 0,
      metal_received_gross REAL DEFAULT 0,
      stone_weight REAL DEFAULT 0,
      metal_received_net REAL DEFAULT 0,
      wastage_percent REAL DEFAULT 0,
      wastage_weight REAL DEFAULT 0,
      total_fine_accounted REAL DEFAULT 0,
      labour_charge REAL DEFAULT 0,
      customer_estimate REAL DEFAULT 0,
      customer_advance REAL DEFAULT 0,
      due_date TEXT DEFAULT '',
      status TEXT DEFAULT 'PENDING',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schemes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scheme_no TEXT UNIQUE NOT NULL,
      customer_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_phone TEXT DEFAULT '',
      plan_name TEXT NOT NULL,
      monthly_amount REAL NOT NULL,
      total_months INTEGER NOT NULL,
      bonus_amount REAL DEFAULT 0,
      start_date TEXT NOT NULL,
      maturity_date TEXT NOT NULL,
      months_paid INTEGER DEFAULT 0,
      total_deposited REAL DEFAULT 0,
      status TEXT DEFAULT 'ACTIVE',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scheme_installments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scheme_id INTEGER NOT NULL,
      installment_no INTEGER NOT NULL,
      amount REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      paid_date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      FOREIGN KEY (scheme_id) REFERENCES schemes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ledger_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      party_type TEXT NOT NULL,
      party_id INTEGER NOT NULL,
      party_name TEXT NOT NULL,
      tx_type TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      reference_no TEXT DEFAULT '',
      tx_date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cashbook_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_type TEXT NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      reference_no TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS metal_ledger_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      metal_group TEXT NOT NULL,
      metal_code TEXT DEFAULT '',
      purity_percent REAL DEFAULT 99.9,
      gross_weight REAL DEFAULT 0,
      entry_type TEXT NOT NULL,
      weight_fine REAL NOT NULL,
      category TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      reference_no TEXT DEFAULT '',
      supplier_id INTEGER,
      payment_mode TEXT DEFAULT '',
      cash_amount REAL DEFAULT 0,
      bank_account_id INTEGER,
      book_type TEXT DEFAULT 'INTERNAL',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bank_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bank_name TEXT NOT NULL,
      account_no_last4 TEXT DEFAULT '',
      ifsc TEXT DEFAULT '',
      opening_balance REAL DEFAULT 0,
      is_default INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tally_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      account_group TEXT NOT NULL,
      opening_balance REAL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  const invCols = db.prepare('PRAGMA table_info(inventory)').all().map((c) => c.name);
  if (!invCols.includes('folder_id')) {
    db.exec('ALTER TABLE inventory ADD COLUMN folder_id INTEGER;');
  }
  if (!invCols.includes('quantity')) {
    db.exec('ALTER TABLE inventory ADD COLUMN quantity INTEGER DEFAULT 1;');
  }
  if (!invCols.includes('purchase_rate_per_10g')) {
    db.exec('ALTER TABLE inventory ADD COLUMN purchase_rate_per_10g REAL DEFAULT 0;');
  }
  if (!invCols.includes('purchase_date')) {
    db.exec("ALTER TABLE inventory ADD COLUMN purchase_date TEXT DEFAULT '';");
  }

  const itemCols = db.prepare('PRAGMA table_info(invoice_items)').all().map((c) => c.name);
  if (!itemCols.includes('quantity')) {
    db.exec('ALTER TABLE invoice_items ADD COLUMN quantity INTEGER DEFAULT 1;');
  }
  if (!itemCols.includes('cost_rate_per_gram')) {
    db.exec('ALTER TABLE invoice_items ADD COLUMN cost_rate_per_gram REAL DEFAULT 0;');
  }

  const invHeaderCols = db.prepare('PRAGMA table_info(invoices)').all().map((c) => c.name);
  if (!invHeaderCols.includes('stock_deducted')) {
    db.exec('ALTER TABLE invoices ADD COLUMN stock_deducted INTEGER DEFAULT 1;');
  }
  if (!invHeaderCols.includes('rate_lock_days')) {
    db.exec('ALTER TABLE invoices ADD COLUMN rate_lock_days INTEGER DEFAULT 0;');
    db.exec("ALTER TABLE invoices ADD COLUMN booked_until_date TEXT DEFAULT '';");
    db.exec("ALTER TABLE invoices ADD COLUMN booking_status TEXT DEFAULT '';");
    db.exec('ALTER TABLE invoices ADD COLUMN converted_invoice_id INTEGER;');
    db.exec('ALTER TABLE invoices ADD COLUMN source_booking_id INTEGER;');
  }

  const purCols = db.prepare('PRAGMA table_info(purchases)').all().map((c) => c.name);
  if (!purCols.includes('labour_type')) {
    db.exec("ALTER TABLE purchases ADD COLUMN labour_type TEXT DEFAULT 'FIXED';");
    db.exec('ALTER TABLE purchases ADD COLUMN labour_rate REAL DEFAULT 0;');
    db.exec('ALTER TABLE purchases ADD COLUMN labour_amount REAL DEFAULT 0;');
    db.exec("ALTER TABLE purchases ADD COLUMN huid_charge_type TEXT DEFAULT 'FIXED';");
    db.exec('ALTER TABLE purchases ADD COLUMN huid_rate REAL DEFAULT 0;');
    db.exec('ALTER TABLE purchases ADD COLUMN huid_amount REAL DEFAULT 0;');
  }

  const custCols = db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name);
  if (!custCols.includes('occasion_label')) {
    db.exec("ALTER TABLE customers ADD COLUMN occasion_label TEXT DEFAULT '';");
  }
  if (!custCols.includes('tags')) {
    db.exec("ALTER TABLE customers ADD COLUMN tags TEXT DEFAULT '';");
  }

  if (!invCols.includes('photo_path')) {
    db.exec("ALTER TABLE inventory ADD COLUMN photo_path TEXT DEFAULT '';");
  }
  if (!invHeaderCols.includes('photo_path')) {
    db.exec("ALTER TABLE invoices ADD COLUMN photo_path TEXT DEFAULT '';");
  }
  const ogCols = db.prepare('PRAGMA table_info(old_gold_stock)').all().map((c) => c.name);
  if (!ogCols.includes('metal_group')) {
    db.exec("ALTER TABLE old_gold_stock ADD COLUMN metal_group TEXT DEFAULT 'GOLD';");
  }
  if (!ogCols.includes('tested_purity')) {
    db.exec('ALTER TABLE old_gold_stock ADD COLUMN tested_purity REAL DEFAULT 0;');
    db.exec('ALTER TABLE old_gold_stock ADD COLUMN melted_fine_weight REAL DEFAULT 0;');
    db.exec("ALTER TABLE old_gold_stock ADD COLUMN melted_date TEXT DEFAULT '';");
    db.exec("ALTER TABLE old_gold_stock ADD COLUMN melt_batch_no TEXT DEFAULT '';");
    db.exec("ALTER TABLE old_gold_stock ADD COLUMN melt_notes TEXT DEFAULT '';");
  }

  const repairCols = db.prepare('PRAGMA table_info(repairs_orders)').all().map((c) => c.name);
  if (!repairCols.includes('source_booking_id')) {
    db.exec('ALTER TABLE repairs_orders ADD COLUMN source_booking_id INTEGER;');
  }
  if (!repairCols.includes('issued_metal_code')) {
    db.exec("ALTER TABLE repairs_orders ADD COLUMN issued_metal_code TEXT DEFAULT '';");
  }
  if (!repairCols.includes('inventory_added')) {
    db.exec('ALTER TABLE repairs_orders ADD COLUMN inventory_added INTEGER DEFAULT 0;');
  }
  const purchaseCols = db.prepare('PRAGMA table_info(purchases)').all().map((c) => c.name);
  if (!purchaseCols.includes('source_booking_id')) {
    db.exec('ALTER TABLE purchases ADD COLUMN source_booking_id INTEGER;');
  }
  if (!purchaseCols.includes('unit')) {
    db.exec("ALTER TABLE purchases ADD COLUMN unit TEXT DEFAULT 'PCS';");
  }
  if (!purchaseCols.includes('huid_codes')) {
    db.exec("ALTER TABLE purchases ADD COLUMN huid_codes TEXT DEFAULT '';");
  }
  if (!purchaseCols.includes('fine_rate_per_10g')) {
    db.exec('ALTER TABLE purchases ADD COLUMN fine_rate_per_10g REAL DEFAULT 0;');
  }
  if (!purchaseCols.includes('settled_gold_fine')) {
    db.exec('ALTER TABLE purchases ADD COLUMN settled_gold_fine REAL DEFAULT 0;');
  }
  if (!purchaseCols.includes('settled_silver_fine')) {
    db.exec('ALTER TABLE purchases ADD COLUMN settled_silver_fine REAL DEFAULT 0;');
  }
  if (!purchaseCols.includes('settled_cash')) {
    db.exec('ALTER TABLE purchases ADD COLUMN settled_cash REAL DEFAULT 0;');
  }
  if (!purchaseCols.includes('settlement_status')) {
    db.exec("ALTER TABLE purchases ADD COLUMN settlement_status TEXT DEFAULT 'UNPAID';");
  }
  if (!purchaseCols.includes('supplier_bill_no')) {
    db.exec("ALTER TABLE purchases ADD COLUMN supplier_bill_no TEXT DEFAULT '';");
  }
  if (!purchaseCols.includes('book_type')) {
    db.exec("ALTER TABLE purchases ADD COLUMN book_type TEXT DEFAULT 'INTERNAL';");
  }
  if (!purchaseCols.includes('gst_amount')) {
    db.exec('ALTER TABLE purchases ADD COLUMN gst_amount REAL DEFAULT 0;');
  }
  if (!purchaseCols.includes('karigar_id')) {
    db.exec('ALTER TABLE purchases ADD COLUMN karigar_id INTEGER;');
  }
  if (!purchaseCols.includes('taxable_value')) {
    db.exec('ALTER TABLE purchases ADD COLUMN taxable_value REAL DEFAULT 0;');
  }
  if (!purchaseCols.includes('gst_rate')) {
    db.exec('ALTER TABLE purchases ADD COLUMN gst_rate REAL DEFAULT 0;');
  }
  if (!purchaseCols.includes('gst_mode')) {
    db.exec("ALTER TABLE purchases ADD COLUMN gst_mode TEXT DEFAULT 'CGST_SGST';");
  }
  if (!purchaseCols.includes('cgst_amount')) {
    db.exec('ALTER TABLE purchases ADD COLUMN cgst_amount REAL DEFAULT 0;');
  }
  if (!purchaseCols.includes('sgst_amount')) {
    db.exec('ALTER TABLE purchases ADD COLUMN sgst_amount REAL DEFAULT 0;');
  }
  if (!purchaseCols.includes('igst_amount')) {
    db.exec('ALTER TABLE purchases ADD COLUMN igst_amount REAL DEFAULT 0;');
  }
  const supCols = db.prepare('PRAGMA table_info(suppliers)').all().map((c) => c.name);
  if (!supCols.includes('gstin')) {
    db.exec("ALTER TABLE suppliers ADD COLUMN gstin TEXT DEFAULT '';");
  }
  if (!supCols.includes('pan')) {
    db.exec("ALTER TABLE suppliers ADD COLUMN pan TEXT DEFAULT '';");
  }
  if (!supCols.includes('state')) {
    db.exec("ALTER TABLE suppliers ADD COLUMN state TEXT DEFAULT '';");
  }
  if (!supCols.includes('address')) {
    db.exec("ALTER TABLE suppliers ADD COLUMN address TEXT DEFAULT '';");
  }
  if (!invCols.includes('unit')) {
    db.exec("ALTER TABLE inventory ADD COLUMN unit TEXT DEFAULT 'PCS';");
  }
  if (!invCols.includes('fine_rate_per_10g')) {
    db.exec('ALTER TABLE inventory ADD COLUMN fine_rate_per_10g REAL DEFAULT 0;');
  }

  const cbCols = db.prepare('PRAGMA table_info(cashbook_entries)').all().map((c) => c.name);
  if (!cbCols.includes('bank_account_id')) {
    db.exec('ALTER TABLE cashbook_entries ADD COLUMN bank_account_id INTEGER;');
  }
  if (!cbCols.includes('account_id')) {
    db.exec('ALTER TABLE cashbook_entries ADD COLUMN account_id INTEGER;');
  }

  // Seed starter Tally-style accounts only if empty
  const tallyCount = db.prepare('SELECT COUNT(*) as c FROM tally_accounts').get().c;
  if (tallyCount === 0) {
    const insAcc = db.prepare('INSERT OR IGNORE INTO tally_accounts (name, account_group, opening_balance, notes, created_at) VALUES (?, ?, 0, ?, ?)');
    const tNow = new Date().toISOString();
    insAcc.run('Shop Rent', 'EXPENSE', 'Monthly showroom rent', tNow);
    insAcc.run('Electricity Bill', 'EXPENSE', 'Power & AC bill', tNow);
    insAcc.run('Staff Salary', 'EXPENSE', 'Employee salaries', tNow);
    insAcc.run('Packaging & Misc', 'EXPENSE', 'Boxes, bags, tea, daily expenses', tNow);
    insAcc.run('Owner Capital', 'CAPITAL', 'Funds put into business', tNow);
    insAcc.run('Owner Drawings', 'CAPITAL', 'Personal withdrawals', tNow);
    insAcc.run('Repair / Misc Income', 'INCOME', 'Small repairs & polish income', tNow);
  }
  const mlCols = db.prepare('PRAGMA table_info(metal_ledger_entries)').all().map((c) => c.name);
  if (!mlCols.includes('metal_code')) {
    db.exec("ALTER TABLE metal_ledger_entries ADD COLUMN metal_code TEXT DEFAULT '';");
    db.exec('ALTER TABLE metal_ledger_entries ADD COLUMN purity_percent REAL DEFAULT 99.9;');
    db.exec('ALTER TABLE metal_ledger_entries ADD COLUMN gross_weight REAL DEFAULT 0;');
    db.exec('ALTER TABLE metal_ledger_entries ADD COLUMN supplier_id INTEGER;');
    db.exec("ALTER TABLE metal_ledger_entries ADD COLUMN payment_mode TEXT DEFAULT '';");
    db.exec('ALTER TABLE metal_ledger_entries ADD COLUMN cash_amount REAL DEFAULT 0;');
    db.exec('ALTER TABLE metal_ledger_entries ADD COLUMN bank_account_id INTEGER;');
    db.exec("ALTER TABLE metal_ledger_entries ADD COLUMN book_type TEXT DEFAULT 'INTERNAL';");
  }

  // Ensure GOLD_995 bullion rate exists in metal_rates
  const has995 = db.prepare("SELECT id FROM metal_rates WHERE metal_code = 'GOLD_995'").get();
  if (!has995) {
    const g24 = db.prepare("SELECT rate_per_10g FROM metal_rates WHERE metal_code = 'GOLD_24K'").get();
    const rate995 = g24 ? Math.round(Number(g24.rate_per_10g) * 0.995) : 78100;
    db.prepare(`
      INSERT INTO metal_rates (metal_code, metal_label, metal_group, purity_percent, rate_per_10g, updated_at)
      VALUES ('GOLD_995', 'Gold Bullion (995)', 'GOLD', 99.5, ?, ?)
    `).run(rate995, new Date().toISOString());
  }

  // Backfill customer_reminders for any existing customer with reminder_date set
  const existingRemCusts = db.prepare("SELECT * FROM customers WHERE TRIM(COALESCE(reminder_date, '')) != ''").all();
  const countRem = db.prepare('SELECT COUNT(*) as c FROM customer_reminders WHERE customer_id = ?');
  const insertRem = db.prepare(`
    INSERT INTO customer_reminders (customer_id, reminder_date, occasion, notes, status, created_at)
    VALUES (?, ?, ?, ?, 'PENDING', ?)
  `);
  for (const cu of existingRemCusts) {
    if (countRem.get(cu.id).c > 0) continue;
    insertRem.run(
      cu.id,
      cu.reminder_date,
      cu.occasion_label || 'Upcoming Function',
      cu.notes || '',
      cu.created_at || new Date().toISOString()
    );
  }

  // Backfill initial invoice_payments rows for any existing ADVANCE_BOOKING invoices that have none yet
  const bookings = db.prepare("SELECT * FROM invoices WHERE bill_type = 'ADVANCE_BOOKING'").all();
  const countPay = db.prepare('SELECT COUNT(*) as c FROM invoice_payments WHERE invoice_id = ?');
  const insertPay = db.prepare(`
    INSERT INTO invoice_payments (invoice_id, payment_date, amount, payment_mode, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const bk of bookings) {
    if (countPay.get(bk.id).c > 0) continue;
    const modes = [
      ['CASH', Number(bk.paid_cash) || 0],
      ['UPI', Number(bk.paid_upi) || 0],
      ['CARD', Number(bk.paid_card) || 0],
      ['BANK', Number(bk.paid_bank) || 0],
    ];
    for (const [mode, amt] of modes) {
      if (amt > 0) {
        insertPay.run(bk.id, bk.bill_date, Math.round(amt * 100) / 100, mode, 'Initial booking advance', bk.created_at || new Date().toISOString());
      }
    }
  }

  if (skipDemoSeed) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('demo_seeded', '1') ON CONFLICT(key) DO UPDATE SET value = '1'").run();
  }
  seedInitialData();
  seedDefaultFolders();
}

function seedDefaultFolders() {
  const folderCount = db.prepare('SELECT COUNT(*) as c FROM inventory_folders').get().c;
  const now = new Date().toISOString();
  if (folderCount === 0) {
    const ins = db.prepare('INSERT INTO inventory_folders (name, parent_id, metal_group, created_at) VALUES (?, ?, ?, ?)');
    const goldId = Number(ins.run('Gold Jewellery', null, 'GOLD', now).lastInsertRowid);
    const silverId = Number(ins.run('Silver Jewellery', null, 'SILVER', now).lastInsertRowid);

    const goldCats = ['Chains', 'Rings', 'Bangles', 'Necklaces', 'Pendants', 'Earrings'];
    for (const name of goldCats) ins.run(name, goldId, 'GOLD', now);

    const silverCats = ['Payal', 'Coins', 'Utensils & Puja', 'Rings & Chains'];
    for (const name of silverCats) ins.run(name, silverId, 'SILVER', now);
  }

  // Assign any unfiled items to matching default folder
  const unfiled = db.prepare('SELECT id, metal_group, category FROM inventory WHERE folder_id IS NULL').all();
  if (unfiled.length > 0) {
    const folders = db.prepare('SELECT * FROM inventory_folders').all();
    const updateInv = db.prepare('UPDATE inventory SET folder_id = ? WHERE id = ?');
    for (const it of unfiled) {
      const catLow = String(it.category || '').toLowerCase();
      const match =
        folders.find((f) => f.metal_group === it.metal_group && f.name.toLowerCase().startsWith(catLow) && catLow.length > 0) ||
        folders.find((f) => f.metal_group === it.metal_group && f.parent_id === null);
      if (match) {
        updateInv.run(match.id, it.id);
      }
    }
  }
}

function seedInitialData() {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  const defaultSettings = {
    shopName: 'Shree Swarna Jewellers',
    tagline: 'BIS Hallmarked 916 Gold & Sterling Silver',
    address: '142, Sarafa Bazaar, Main Road, Jaipur - 302003',
    phone: '+91 98290 12345',
    gstin: '08AABCS1234F1Z5',
    upiId: 'shreeswarna@upi',
    bankDetails: 'HDFC Bank · A/C 50200012345678 · IFSC HDFC0000123',
    invoicePrefix: 'INV',
    estimatePrefix: 'EST',
    defaultGoldMakingPct: '12',
    defaultSilverMakingPerGram: '25',
    defaultWastagePct: '3.0',
    gstRate: '3',
    syncFolder: DEFAULT_BACKUP_DIR,
    autoBackup: 'true',
    terms: '1. Goods once sold can be exchanged as per prevailing showroom policy.\n2. Subject to local jurisdiction. E. & O.E.',
    printShowHuid: 'true',
    printShowMaking: 'true',
    printMakingDisplay: 'ADD_MC',
    printShowBank: 'true',
    printShowBalance: 'true',
  };

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }

  const insertRate = db.prepare(`
    INSERT OR IGNORE INTO metal_rates (metal_code, metal_label, metal_group, purity_percent, rate_per_10g, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertRate.run('GOLD_24K', 'Gold 24K (999)', 'GOLD', 99.9, 78500, now);
  insertRate.run('GOLD_23K', 'Gold 23K (958)', 'GOLD', 95.8, 75200, now);
  insertRate.run('GOLD_22K', 'Gold 22K (916)', 'GOLD', 91.6, 72000, now);
  insertRate.run('GOLD_20K', 'Gold 20K (833)', 'GOLD', 83.3, 65400, now);
  insertRate.run('GOLD_18K', 'Gold 18K (750)', 'GOLD', 75.0, 59000, now);
  insertRate.run('GOLD_14K', 'Gold 14K (585)', 'GOLD', 58.5, 46000, now);
  insertRate.run('SILVER_999', 'Silver Fine (999)', 'SILVER', 99.9, 960, now);
  insertRate.run('SILVER_925', 'Silver Sterling (925)', 'SILVER', 92.5, 900, now);
  insertRate.run('SILVER_800', 'Silver 800 (80%)', 'SILVER', 80.0, 780, now);

  const histCount = db.prepare('SELECT COUNT(*) as c FROM metal_rate_history').get().c;
  if (histCount === 0) {
    const insHist = db.prepare(`
      INSERT INTO metal_rate_history (metal_code, metal_label, metal_group, rate_per_10g, recorded_date, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const daysAgo = (n) => {
      const d = new Date();
      d.setDate(d.getDate() - n);
      return d.toISOString().slice(0, 10);
    };
    insHist.run('GOLD_24K', 'Gold 24K (999)', 'GOLD', 75200, daysAgo(14), 'Opening rate', now);
    insHist.run('GOLD_24K', 'Gold 24K (999)', 'GOLD', 76800, daysAgo(7), 'Weekly market update', now);
    insHist.run('GOLD_24K', 'Gold 24K (999)', 'GOLD', 78500, today, 'Current rate', now);
    insHist.run('GOLD_22K', 'Gold 22K (916)', 'GOLD', 69000, daysAgo(14), 'Opening rate', now);
    insHist.run('GOLD_22K', 'Gold 22K (916)', 'GOLD', 70400, daysAgo(7), 'Weekly market update', now);
    insHist.run('GOLD_22K', 'Gold 22K (916)', 'GOLD', 72000, today, 'Current rate', now);
    insHist.run('SILVER_999', 'Silver Fine (999)', 'SILVER', 910, daysAgo(14), 'Opening rate', now);
    insHist.run('SILVER_999', 'Silver Fine (999)', 'SILVER', 960, today, 'Current rate', now);
  }

  const alreadySeeded = db.prepare("SELECT value FROM settings WHERE key = 'demo_seeded'").get()?.value === '1';
  const invCount = db.prepare('SELECT COUNT(*) as c FROM inventory').get().c;
  if (!alreadySeeded && invCount === 0) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('demo_seeded', '1') ON CONFLICT(key) DO UPDATE SET value = '1'").run();
    const insertSup = db.prepare(`
      INSERT INTO suppliers (name, phone, city, metal_balance_gold_fine, metal_balance_silver_fine, cash_balance, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertSup.run('Mahalaxmi Bullion & Ornaments', '+91 98201 44556', 'Mumbai', 14.52, 0, 0, 'Primary 22K chain & bangle supplier', now);
    insertSup.run('Agra Silver Arts', '+91 97190 33221', 'Agra', 0, 450.0, 12500, 'Payal, bichhiya & puja articles', now);

    const insertKar = db.prepare(`
      INSERT INTO karigars (name, phone, specialty, gold_fine_balance, silver_fine_balance, cash_balance, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertKar.run('Ramesh Soni (Karigar)', '+91 98281 77889', '22K Necklace & Casting', 25.0, 0, 3500, 'Experienced temple & bridal work', now);
    insertKar.run('Irfan Bhai Setting', '+91 99280 55443', 'Diamond & Stone Setting / Repairs', 5.2, 0, 0, 'Fast ring sizing & soldering', now);

    const insertCust = db.prepare(`
      INSERT INTO customers (name, phone, address, gstin, udhaar_balance, advance_balance, reminder_date, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertCust.run('Ananya Sharma', '9829111222', 'Malviya Nagar, Jaipur', '', 18500, 0, today, 'Promised balance payment this week', now);
    insertCust.run('Rajeshwari Devi', '9829333444', 'Vaishali Nagar, Jaipur', '', 0, 15000, '', 'Gold scheme member', now);
    insertCust.run('Vikram Mehta', '9928123456', 'C-Scheme, Jaipur', '08AAACV9988K1Z1', 4200, 0, today, 'Regular corporate gifting buyer', now);

    const insertInv = db.prepare(`
      INSERT INTO inventory (tag_code, name, metal_group, metal_code, category, purity_percent, huid, gross_weight, stone_weight, net_weight, making_type, making_value, stone_charge, wastage_received_pct, status, supplier_id, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertInv.run('GLD-1001', '22K Royal Box Chain', 'GOLD', 'GOLD_22K', 'Chain', 91.6, 'HUID8A42B1', 12.45, 0, 12.45, 'PERCENT', 12, 0, 3.0, 'IN_STOCK', 1, '20 inch Italian finish', now, now);
    insertInv.run('GLD-1002', '22K Kundan Bridal Ring', 'GOLD', 'GOLD_22K', 'Ring', 91.6, 'HUID9C11X4', 6.80, 0.95, 5.85, 'PERCENT', 14, 1800, 3.5, 'IN_STOCK', 1, 'Adjustable bridal ring', now, now);
    insertInv.run('GLD-1003', '22K Antique Gold Bangles (Pair)', 'GOLD', 'GOLD_22K', 'Bangle', 91.6, 'HUID7K88M2', 24.60, 0, 24.60, 'PERCENT', 11, 0, 2.8, 'IN_STOCK', 1, 'Size 2.4 matte gold', now, now);
    insertInv.run('GLD-1004', '18K Solitaire Look Pendant', 'GOLD', 'GOLD_18K', 'Pendant', 75.0, 'HUID3F09P7', 4.10, 0.45, 3.65, 'PERCENT', 15, 2200, 4.0, 'IN_STOCK', 1, 'CZ American diamond stone', now, now);
    insertInv.run('SLV-2001', '925 Fancy Bridal Payal (Pair)', 'SILVER', 'SILVER_925', 'Payal', 92.5, '', 64.50, 2.50, 62.00, 'PER_GRAM', 28, 350, 4.5, 'IN_STOCK', 2, 'Ghunghroo heavy anklet', now, now);
    insertInv.run('SLV-2002', '999 Silver Laxmi Ganesh Coin (20g)', 'SILVER', 'SILVER_999', 'Coin', 99.9, '', 20.00, 0, 20.00, 'PER_GRAM', 15, 0, 1.5, 'IN_STOCK', 2, 'Gift box packed', now, now);

    const insertPur = db.prepare(`
      INSERT INTO purchases (receipt_no, supplier_id, supplier_name, receipt_date, item_desc, metal_group, metal_code, pieces, gross_weight, stone_weight, net_weight, purity_percent, wastage_percent, pure_fine_weight, wastage_weight, total_fine_payable, cash_making, rate_per_10g, cash_total, settlement_mode, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertPur.run('PUR-2026-001', 1, 'Mahalaxmi Bullion & Ornaments', today, '22K Box Chains & Bangles Lot', 'GOLD', 'GOLD_22K', 4, 42.90, 0.95, 41.95, 91.6, 3.0, 38.426, 1.259, 39.685, 0, 72000, 0, 'FINE_LEDGER', 'Received with 3% wastage on net wt', now);

    const insertRep = db.prepare(`
      INSERT INTO repairs_orders (order_no, order_type, customer_id, customer_name, customer_phone, karigar_id, karigar_name, item_desc, metal_group, purity_percent, metal_issued_weight, metal_received_gross, stone_weight, metal_received_net, wastage_percent, wastage_weight, total_fine_accounted, labour_charge, customer_estimate, customer_advance, due_date, status, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertRep.run('ORD-2026-001', 'CUSTOM_ORDER', 1, 'Ananya Sharma', '9829111222', 1, 'Ramesh Soni (Karigar)', 'Custom 22K Mangalsutra Pendant', 'GOLD', 91.6, 15.0, 0, 0, 0, 3.2, 0, 0, 3500, 125000, 25000, today, 'WITH_KARIGAR', 'Customer wants black beads & 3.2% karigar wastage agreed', now, now);

    const insertScheme = db.prepare(`
      INSERT INTO schemes (scheme_no, customer_id, customer_name, customer_phone, plan_name, monthly_amount, total_months, bonus_amount, start_date, maturity_date, months_paid, total_deposited, status, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertScheme.run('KIT-2026-001', 2, 'Rajeshwari Devi', '9829333444', 'Swarna Labh 11+1 Plan', 5000, 11, 5000, today, '2027-11-19', 3, 15000, 'ACTIVE', '12th month free bonus by showroom', now);
    db.prepare('INSERT INTO scheme_installments (scheme_id, installment_no, amount, payment_mode, paid_date, notes) VALUES (?, ?, ?, ?, ?, ?)').run(1, 1, 5000, 'UPI', today, 'Month 1');
    db.prepare('INSERT INTO scheme_installments (scheme_id, installment_no, amount, payment_mode, paid_date, notes) VALUES (?, ?, ?, ?, ?, ?)').run(1, 2, 5000, 'CASH', today, 'Month 2');
    db.prepare('INSERT INTO scheme_installments (scheme_id, installment_no, amount, payment_mode, paid_date, notes) VALUES (?, ?, ?, ?, ?, ?)').run(1, 3, 5000, 'UPI', today, 'Month 3');

    db.prepare(`
      INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, entry_date, reference_no, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run('INCOME', 'Scheme Installment', 15000, 'UPI', today, 'KIT-2026-001', 'Rajeshwari Devi 3 installments', now);
    db.prepare(`
      INSERT INTO cashbook_entries (entry_type, category, amount, payment_mode, entry_date, reference_no, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run('EXPENSE', 'Showroom Electricity & Chai', 2400, 'CASH', today, 'EXP-01', 'Monthly utility & hospitality', now);
  }
}

export function switchDatabase(targetPath, { skipDemoSeed = false } = {}) {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // ignore checkpoint error if new/empty
  }
  try {
    db.close();
  } catch {
    // ignore if already closed
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  activeDbPath = targetPath;
  db = new DatabaseSync(activeDbPath);
  initDatabase({ skipDemoSeed });
}

export function reopenDatabase() {
  try {
    db.close();
  } catch {
    // ignore if already closed
  }
  db = new DatabaseSync(activeDbPath);
  initDatabase();
}
