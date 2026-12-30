import fs from 'node:fs';
import path from 'node:path';
import type { SyncPayload } from './mysqlDb.ts';

const ROOT_DIR = process.env.WCS_DATA_DIR
  ? path.resolve(process.env.WCS_DATA_DIR)
  : process.cwd();

export const SQLITE_DATA_DIR = path.resolve(ROOT_DIR, 'local_data');
export const SQLITE_DB_PATH = path.join(SQLITE_DATA_DIR, 'wcs_inventory.db');

type SqliteModule = typeof import('node:sqlite');
let cachedSqliteMod: SqliteModule | null | undefined = undefined;
let dbInstance: InstanceType<SqliteModule['DatabaseSync']> | null = null;
let schemaReady = false;

async function getSqliteModule(): Promise<SqliteModule | null> {
  if (cachedSqliteMod !== undefined) {
    return cachedSqliteMod;
  }
  try {
    cachedSqliteMod = await import('node:sqlite');
  } catch {
    cachedSqliteMod = null;
  }
  return cachedSqliteMod;
}

function getSchemaSqlStatements(): string[] {
  const candidates = [
    path.resolve(process.cwd(), 'database', 'sqlite_schema.sql'),
    path.resolve(ROOT_DIR, 'database', 'sqlite_schema.sql'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const raw = fs.readFileSync(p, 'utf8');
      return raw
        .split(';')
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith('--'));
    }
  }

  // Fallback embedded DDL so SQLite initializes even without external .sql file
  return [
    `PRAGMA journal_mode = WAL`,
    `CREATE TABLE IF NOT EXISTS app_snapshot (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, device_id TEXT NOT NULL DEFAULT '', device_name TEXT NOT NULL DEFAULT '', payload_json TEXT NOT NULL, saved_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', phone TEXT, email TEXT, avatar_url TEXT, created_at TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS app_settings (id INTEGER PRIMARY KEY CHECK (id = 1), company_name TEXT NOT NULL, company_tagline TEXT, address TEXT, phone TEXT, email TEXT, website TEXT, tax_reg_no TEXT, currency_symbol TEXT NOT NULL DEFAULT 'Rs.', gold_rate_24k REAL NOT NULL DEFAULT 0, gold_rate_22k REAL NOT NULL DEFAULT 0, gold_rate_18k REAL NOT NULL DEFAULT 0, logo_jpg_url TEXT, invoice_bg_jpg_url TEXT, certificate_bg_jpg_url TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS product_categories (name TEXT PRIMARY KEY, sort_order INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS gem_measurement_units (id TEXT PRIMARY KEY, name TEXT NOT NULL, symbol TEXT NOT NULL, conversion_factor_to_carats REAL NOT NULL DEFAULT 1.0, description TEXT, is_default INTEGER NOT NULL DEFAULT 0, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, item_code TEXT NOT NULL, barcode TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, gold_purity TEXT, gross_weight_grams REAL NOT NULL DEFAULT 0, net_gold_weight_grams REAL NOT NULL DEFAULT 0, gemstone_type TEXT, gem_weight_carats REAL NOT NULL DEFAULT 0, cost_price_lkr REAL NOT NULL DEFAULT 0, selling_price_lkr REAL NOT NULL DEFAULT 0, stock_quantity INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', image_url TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, whatsapp TEXT, email TEXT, nic TEXT, address TEXT, is_vip INTEGER NOT NULL DEFAULT 0, total_spent_lkr REAL NOT NULL DEFAULT 0, notes TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS invoices (id TEXT PRIMARY KEY, invoice_number TEXT NOT NULL, date TEXT NOT NULL, customer_id TEXT, customer_name TEXT NOT NULL, customer_phone TEXT, subtotal_lkr REAL NOT NULL DEFAULT 0, discount_lkr REAL NOT NULL DEFAULT 0, grand_total_lkr REAL NOT NULL DEFAULT 0, paid_amount_lkr REAL NOT NULL DEFAULT 0, balance_due_lkr REAL NOT NULL DEFAULT 0, payment_method TEXT, status TEXT NOT NULL DEFAULT 'paid', is_return INTEGER NOT NULL DEFAULT 0, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS invoice_items (id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL, product_id TEXT NOT NULL, item_code TEXT, description TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 1, unit_price_lkr REAL NOT NULL DEFAULT 0, total_lkr REAL NOT NULL DEFAULT 0, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS certificates (id TEXT PRIMARY KEY, certificate_number TEXT NOT NULL, invoice_number TEXT, invoice_id TEXT, date TEXT NOT NULL, customer_name TEXT, item_code TEXT, barcode TEXT, jewelry_name TEXT, gemstone_type TEXT, gemstone_carat_weight REAL NOT NULL DEFAULT 0, gemstone_cut TEXT, gemstone_color TEXT, gemstone_clarity TEXT, gemstone_origin TEXT, gold_purity TEXT, gross_weight_grams REAL NOT NULL DEFAULT 0, appraised_value_lkr REAL NOT NULL DEFAULT 0, product_image_url TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS workshops (id TEXT PRIMARY KEY, name TEXT NOT NULL, master_artisan TEXT, phone TEXT, specialty TEXT, gold_balance_grams REAL NOT NULL DEFAULT 0, cash_balance_lkr REAL NOT NULL DEFAULT 0, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS workshop_orders (id TEXT PRIMARY KEY, order_number TEXT NOT NULL, workshop_id TEXT NOT NULL, customer_name TEXT, item_description TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', gold_issued_grams REAL NOT NULL DEFAULT 0, labor_charge_lkr REAL NOT NULL DEFAULT 0, due_date TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS workshop_employees (id TEXT PRIMARY KEY, name TEXT NOT NULL, workshop_id TEXT, role TEXT, phone TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS workshop_advances (id TEXT PRIMARY KEY, workshop_id TEXT NOT NULL, date TEXT NOT NULL, amount_lkr REAL NOT NULL DEFAULT 0, gold_grams REAL NOT NULL DEFAULT 0, note TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS employee_payments (id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, date TEXT NOT NULL, amount_lkr REAL NOT NULL DEFAULT 0, payment_type TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS purchase_orders (id TEXT PRIMARY KEY, po_number TEXT NOT NULL, supplier_name TEXT NOT NULL, date TEXT NOT NULL, total_amount_lkr REAL NOT NULL DEFAULT 0, paid_amount_lkr REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending', raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS purchase_returns (id TEXT PRIMARY KEY, return_number TEXT NOT NULL, supplier_name TEXT, date TEXT NOT NULL, total_amount_lkr REAL NOT NULL DEFAULT 0, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS expenses (id TEXT PRIMARY KEY, date TEXT NOT NULL, category TEXT NOT NULL, description TEXT, amount_lkr REAL NOT NULL DEFAULT 0, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS payouts (id TEXT PRIMARY KEY, date TEXT NOT NULL, payee TEXT NOT NULL, purpose TEXT, amount_lkr REAL NOT NULL DEFAULT 0, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS customer_greetings (id TEXT PRIMARY KEY, customer_id TEXT, customer_name TEXT, occasion TEXT, date TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS promotions (id TEXT PRIMARY KEY, title TEXT NOT NULL, channel TEXT, status TEXT, raw_json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS backup_logs (id TEXT PRIMARY KEY, date TEXT NOT NULL, action TEXT NOT NULL, details TEXT, raw_json TEXT NOT NULL)`,
  ];
}

export async function getReadySqliteDb(): Promise<InstanceType<SqliteModule['DatabaseSync']> | null> {
  const mod = await getSqliteModule();
  if (!mod) return null;

  if (!fs.existsSync(SQLITE_DATA_DIR)) {
    fs.mkdirSync(SQLITE_DATA_DIR, { recursive: true });
  }

  if (!dbInstance) {
    dbInstance = new mod.DatabaseSync(SQLITE_DB_PATH);
  }

  if (!schemaReady) {
    for (const stmt of getSchemaSqlStatements()) {
      dbInstance.exec(stmt);
    }
    schemaReady = true;
  }

  return dbInstance;
}

function replaceRows(
  db: InstanceType<SqliteModule['DatabaseSync']>,
  tableName: string,
  rows: unknown[],
  insertSql: string,
  mapper: (row: any, idx: number) => Array<string | number | null>
): void {
  db.exec(`DELETE FROM "${tableName}"`);
  if (!rows || rows.length === 0) return;
  const stmt = db.prepare(insertSql);
  rows.forEach((row, idx) => {
    stmt.run(...mapper(row, idx));
  });
}

export async function syncPayloadToSqlite(payload: SyncPayload): Promise<boolean> {
  try {
    const db = await getReadySqliteDb();
    if (!db || !payload || !payload.data) return false;

    const d = payload.data;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO app_snapshot (id, version, updated_at, device_id, device_name, payload_json, saved_at)
         VALUES (1, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(id) DO UPDATE SET
           version = excluded.version,
           updated_at = excluded.updated_at,
           device_id = excluded.device_id,
           device_name = excluded.device_name,
           payload_json = excluded.payload_json,
           saved_at = datetime('now')`
      ).run(
        Number(payload.version || Date.now()),
        String(payload.updatedAt || new Date().toISOString()),
        String(payload.deviceId || 'local-pc'),
        String(payload.deviceName || 'Windows PC'),
        JSON.stringify(payload)
      );

      if (Array.isArray(d.users)) {
        replaceRows(
          db,
          'users',
          d.users,
          `INSERT INTO users (id, name, username, password_hash, role, phone, email, avatar_url, created_at, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (u) => [
            String(u.id),
            String(u.name || ''),
            String(u.username || ''),
            String(u.password || u.passwordHash || ''),
            String(u.role || 'user'),
            u.phone || null,
            u.email || null,
            u.avatarUrl || null,
            u.createdAt || null,
            JSON.stringify(u),
          ]
        );
      }

      if (d.settings && typeof d.settings === 'object') {
        const s = d.settings;
        db.exec(`DELETE FROM app_settings`);
        db.prepare(
          `INSERT INTO app_settings (id, company_name, company_tagline, address, phone, email, website, tax_reg_no, currency_symbol, gold_rate_24k, gold_rate_22k, gold_rate_18k, logo_jpg_url, invoice_bg_jpg_url, certificate_bg_jpg_url, raw_json)
           VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          String(s.companyName || 'WCS Gems & Jewelry'),
          s.companyTagline || null,
          s.address || null,
          s.phone || null,
          s.email || null,
          s.website || null,
          s.taxRegNo || null,
          String(s.currencySymbol || 'Rs.'),
          Number(s.goldRate24k || 0),
          Number(s.goldRate22k || 0),
          Number(s.goldRate18k || 0),
          s.logoJpgUrl || null,
          s.invoiceBgJpgUrl || null,
          s.certificateBgJpgUrl || null,
          JSON.stringify(s)
        );
      }

      if (Array.isArray(d.categories)) {
        const uniqueCats = Array.from(
          new Set(d.categories.map((c) => String(c).trim()).filter(Boolean))
        );
        replaceRows(
          db,
          'product_categories',
          uniqueCats,
          `INSERT INTO product_categories (name, sort_order) VALUES (?, ?)`,
          (name, idx) => [name, idx]
        );
      }

      if (Array.isArray(d.gemUnits)) {
        replaceRows(
          db,
          'gem_measurement_units',
          d.gemUnits,
          `INSERT INTO gem_measurement_units (id, name, symbol, conversion_factor_to_carats, description, is_default, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          (u) => [
            String(u.id),
            String(u.name || ''),
            String(u.symbol || ''),
            Number(u.conversionFactorToCarats || 1),
            u.description || null,
            u.isDefault ? 1 : 0,
            JSON.stringify(u),
          ]
        );
      }

      if (Array.isArray(d.products)) {
        replaceRows(
          db,
          'products',
          d.products,
          `INSERT INTO products (id, item_code, barcode, name, category, gold_purity, gross_weight_grams, net_gold_weight_grams, gemstone_type, gem_weight_carats, cost_price_lkr, selling_price_lkr, stock_quantity, status, image_url, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (p) => [
            String(p.id),
            String(p.itemCode || ''),
            String(p.barcode || ''),
            String(p.name || ''),
            String(p.category || 'Rings'),
            p.goldPurity || null,
            Number(p.grossWeightGrams || 0),
            Number(p.netGoldWeightGrams || 0),
            p.gemstoneType || null,
            Number(p.gemWeightCarats || p.gemstoneDetails?.carats || 0),
            Number(p.costPriceLKR || 0),
            Number(p.sellingPriceLKR || 0),
            Number(p.stockQuantity || 0),
            String(p.status || 'active'),
            p.imageUrl || null,
            JSON.stringify(p),
          ]
        );
      }

      if (Array.isArray(d.customers)) {
        replaceRows(
          db,
          'customers',
          d.customers,
          `INSERT INTO customers (id, name, phone, whatsapp, email, nic, address, is_vip, total_spent_lkr, notes, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (c) => [
            String(c.id),
            String(c.name || ''),
            c.phone || null,
            c.whatsapp || null,
            c.email || null,
            c.nic || null,
            c.address || null,
            c.isVip ? 1 : 0,
            Number(c.totalSpentLKR || 0),
            c.notes || null,
            JSON.stringify(c),
          ]
        );
      }

      if (Array.isArray(d.invoices)) {
        db.exec(`DELETE FROM invoice_items`);
        replaceRows(
          db,
          'invoices',
          d.invoices,
          `INSERT INTO invoices (id, invoice_number, date, customer_id, customer_name, customer_phone, subtotal_lkr, discount_lkr, grand_total_lkr, paid_amount_lkr, balance_due_lkr, payment_method, status, is_return, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (inv) => [
            String(inv.id),
            String(inv.invoiceNumber || ''),
            String(inv.date || ''),
            inv.customerId || null,
            String(inv.customerName || 'Walk-in Customer'),
            inv.customerPhone || null,
            Number(inv.subtotalLKR || 0),
            Number(inv.discountLKR || 0),
            Number(inv.grandTotalLKR || 0),
            Number(inv.paidAmountLKR || 0),
            Number(inv.balanceDueLKR || 0),
            inv.paymentMethod || null,
            String(inv.status || 'paid'),
            inv.isReturn ? 1 : 0,
            JSON.stringify(inv),
          ]
        );

        const itemStmt = db.prepare(
          `INSERT INTO invoice_items (id, invoice_id, product_id, item_code, description, quantity, unit_price_lkr, total_lkr, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        d.invoices.forEach((inv) => {
          if (Array.isArray(inv.items)) {
            inv.items.forEach((item: any, idx: number) => {
              itemStmt.run(
                String(item.id || `${inv.id}-item-${idx}`),
                String(inv.id),
                String(item.productId || ''),
                item.itemCode || null,
                String(item.name || item.description || 'Jewelry Item'),
                Number(item.quantity || 1),
                Number(item.unitPriceLKR || item.priceLKR || 0),
                Number(item.totalLKR || 0),
                JSON.stringify(item)
              );
            });
          }
        });
      }

      if (Array.isArray(d.certificates)) {
        replaceRows(
          db,
          'certificates',
          d.certificates,
          `INSERT INTO certificates (id, certificate_number, invoice_number, invoice_id, date, customer_name, item_code, barcode, jewelry_name, gemstone_type, gemstone_carat_weight, gemstone_cut, gemstone_color, gemstone_clarity, gemstone_origin, gold_purity, gross_weight_grams, appraised_value_lkr, product_image_url, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (cert) => [
            String(cert.id),
            String(cert.certificateNumber || ''),
            cert.invoiceNumber || null,
            cert.invoiceId || null,
            String(cert.date || ''),
            cert.customerName || null,
            cert.itemCode || null,
            cert.barcode || null,
            cert.jewelryName || null,
            cert.gemstoneType || null,
            Number(cert.gemstoneCaratWeight || 0),
            cert.gemstoneCut || null,
            cert.gemstoneColor || null,
            cert.gemstoneClarity || null,
            cert.gemstoneOrigin || 'Sri Lanka',
            cert.goldPurity || null,
            Number(cert.grossWeightGrams || 0),
            Number(cert.appraisedValueLKR || 0),
            cert.productImageUrl || null,
            JSON.stringify(cert),
          ]
        );
      }

      if (Array.isArray(d.workshops)) {
        replaceRows(
          db,
          'workshops',
          d.workshops,
          `INSERT INTO workshops (id, name, master_artisan, phone, specialty, gold_balance_grams, cash_balance_lkr, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          (w) => [
            String(w.id),
            String(w.name || ''),
            w.masterArtisan || null,
            w.phone || null,
            w.specialty || null,
            Number(w.goldBalanceGrams || 0),
            Number(w.cashBalanceLKR || 0),
            JSON.stringify(w),
          ]
        );
      }

      if (Array.isArray(d.workshopOrders)) {
        replaceRows(
          db,
          'workshop_orders',
          d.workshopOrders,
          `INSERT INTO workshop_orders (id, order_number, workshop_id, customer_name, item_description, status, gold_issued_grams, labor_charge_lkr, due_date, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (o) => [
            String(o.id),
            String(o.orderNumber || ''),
            String(o.workshopId || ''),
            o.customerName || null,
            String(o.itemDescription || o.description || ''),
            String(o.status || 'pending'),
            Number(o.goldIssuedGrams || 0),
            Number(o.laborChargeLKR || 0),
            o.dueDate || null,
            JSON.stringify(o),
          ]
        );
      }

      if (Array.isArray(d.workshopEmployees)) {
        replaceRows(
          db,
          'workshop_employees',
          d.workshopEmployees,
          `INSERT INTO workshop_employees (id, name, workshop_id, role, phone, raw_json) VALUES (?, ?, ?, ?, ?, ?)`,
          (emp) => [
            String(emp.id),
            String(emp.name || ''),
            emp.workshopId || null,
            emp.role || null,
            emp.phone || null,
            JSON.stringify(emp),
          ]
        );
      }

      if (Array.isArray(d.workshopAdvances)) {
        replaceRows(
          db,
          'workshop_advances',
          d.workshopAdvances,
          `INSERT INTO workshop_advances (id, workshop_id, date, amount_lkr, gold_grams, note, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          (a) => [
            String(a.id),
            String(a.workshopId || ''),
            String(a.date || ''),
            Number(a.amountLKR || 0),
            Number(a.goldGrams || 0),
            a.note || null,
            JSON.stringify(a),
          ]
        );
      }

      if (Array.isArray(d.employeePayments)) {
        replaceRows(
          db,
          'employee_payments',
          d.employeePayments,
          `INSERT INTO employee_payments (id, employee_id, date, amount_lkr, payment_type, raw_json) VALUES (?, ?, ?, ?, ?, ?)`,
          (ep) => [
            String(ep.id),
            String(ep.employeeId || ''),
            String(ep.date || ''),
            Number(ep.amountLKR || 0),
            ep.paymentType || null,
            JSON.stringify(ep),
          ]
        );
      }

      if (Array.isArray(d.purchaseOrders)) {
        replaceRows(
          db,
          'purchase_orders',
          d.purchaseOrders,
          `INSERT INTO purchase_orders (id, po_number, supplier_name, date, total_amount_lkr, paid_amount_lkr, status, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          (po) => [
            String(po.id),
            String(po.poNumber || ''),
            String(po.supplierName || ''),
            String(po.date || ''),
            Number(po.totalAmountLKR || 0),
            Number(po.paidAmountLKR || 0),
            String(po.status || 'pending'),
            JSON.stringify(po),
          ]
        );
      }

      if (Array.isArray(d.purchaseReturns)) {
        replaceRows(
          db,
          'purchase_returns',
          d.purchaseReturns,
          `INSERT INTO purchase_returns (id, return_number, supplier_name, date, total_amount_lkr, raw_json) VALUES (?, ?, ?, ?, ?, ?)`,
          (pr) => [
            String(pr.id),
            String(pr.returnNumber || ''),
            pr.supplierName || null,
            String(pr.date || ''),
            Number(pr.totalAmountLKR || 0),
            JSON.stringify(pr),
          ]
        );
      }

      if (Array.isArray(d.expenses)) {
        replaceRows(
          db,
          'expenses',
          d.expenses,
          `INSERT INTO expenses (id, date, category, description, amount_lkr, raw_json) VALUES (?, ?, ?, ?, ?, ?)`,
          (ex) => [
            String(ex.id),
            String(ex.date || ''),
            String(ex.category || 'General'),
            ex.description || null,
            Number(ex.amountLKR || 0),
            JSON.stringify(ex),
          ]
        );
      }

      if (Array.isArray(d.payouts)) {
        replaceRows(
          db,
          'payouts',
          d.payouts,
          `INSERT INTO payouts (id, date, payee, purpose, amount_lkr, raw_json) VALUES (?, ?, ?, ?, ?, ?)`,
          (py) => [
            String(py.id),
            String(py.date || ''),
            String(py.payee || ''),
            py.purpose || null,
            Number(py.amountLKR || 0),
            JSON.stringify(py),
          ]
        );
      }

      if (Array.isArray(d.customerGreetings)) {
        replaceRows(
          db,
          'customer_greetings',
          d.customerGreetings,
          `INSERT INTO customer_greetings (id, customer_id, customer_name, occasion, date, raw_json) VALUES (?, ?, ?, ?, ?, ?)`,
          (g) => [
            String(g.id),
            g.customerId || null,
            g.customerName || null,
            g.occasion || null,
            g.date || null,
            JSON.stringify(g),
          ]
        );
      }

      if (Array.isArray(d.promotions)) {
        replaceRows(
          db,
          'promotions',
          d.promotions,
          `INSERT INTO promotions (id, title, channel, status, raw_json) VALUES (?, ?, ?, ?, ?)`,
          (pm) => [
            String(pm.id),
            String(pm.title || ''),
            pm.channel || null,
            pm.status || null,
            JSON.stringify(pm),
          ]
        );
      }

      if (Array.isArray(d.backupLogs)) {
        replaceRows(
          db,
          'backup_logs',
          d.backupLogs,
          `INSERT INTO backup_logs (id, date, action, details, raw_json) VALUES (?, ?, ?, ?, ?)`,
          (bl) => [
            String(bl.id),
            String(bl.date || ''),
            String(bl.action || ''),
            bl.details || null,
            JSON.stringify(bl),
          ]
        );
      }

      db.exec('COMMIT');
      return true;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } catch (err) {
    console.warn('[SQLite] Sync error:', err instanceof Error ? err.message : err);
    return false;
  }
}

export async function loadPayloadFromSqlite(): Promise<SyncPayload | null> {
  try {
    const db = await getReadySqliteDb();
    if (!db) return null;
    const row = db.prepare(`SELECT payload_json FROM app_snapshot WHERE id = 1 LIMIT 1`).get() as
      | { payload_json?: string }
      | undefined;
    if (row && row.payload_json) {
      return JSON.parse(row.payload_json) as SyncPayload;
    }
  } catch {
    // ignore read failure
  }
  return null;
}

export async function getSqliteStatus(): Promise<{
  available: boolean;
  dbPath: string;
  sizeBytes: number;
  tableCounts: Record<string, number>;
}> {
  const tableNames = [
    'products',
    'invoices',
    'certificates',
    'customers',
    'workshops',
    'workshop_orders',
    'purchase_orders',
    'users',
  ];
  const tableCounts: Record<string, number> = {};
  try {
    const db = await getReadySqliteDb();
    if (!db) {
      return { available: false, dbPath: SQLITE_DB_PATH, sizeBytes: 0, tableCounts };
    }
    for (const tbl of tableNames) {
      const row = db.prepare(`SELECT COUNT(*) AS cnt FROM "${tbl}"`).get() as { cnt?: number } | undefined;
      tableCounts[tbl] = Number(row?.cnt || 0);
    }
    const sizeBytes = fs.existsSync(SQLITE_DB_PATH) ? fs.statSync(SQLITE_DB_PATH).size : 0;
    return { available: true, dbPath: SQLITE_DB_PATH, sizeBytes, tableCounts };
  } catch {
    return { available: false, dbPath: SQLITE_DB_PATH, sizeBytes: 0, tableCounts };
  }
}

export async function copySqliteDatabaseFile(destPath: string): Promise<boolean> {
  try {
    const db = await getReadySqliteDb();
    if (!db) return false;
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch {
      // ignore checkpoint error
    }
    if (fs.existsSync(SQLITE_DB_PATH)) {
      fs.copyFileSync(SQLITE_DB_PATH, destPath);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}
