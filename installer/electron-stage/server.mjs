// server.ts
import "dotenv/config";
import express from "express";
import http from "node:http";
import fs2 from "node:fs";
import path2 from "node:path";
import { fileURLToPath } from "node:url";

// server/mysqlDb.ts
import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";
var ROOT_DIR = process.env.WCS_DATA_DIR ? path.resolve(process.env.WCS_DATA_DIR) : process.cwd();
var LOCAL_DATA_DIR = path.resolve(ROOT_DIR, "local_data");
var LOCAL_BACKUP_DIR = path.resolve(ROOT_DIR, "local_backups");
var MYSQL_CONFIG_FILE = path.join(LOCAL_DATA_DIR, "mysql_config.json");
var LOCAL_STATE_FILE = path.join(LOCAL_DATA_DIR, "wcs_local_db.json");
var LEGACY_SYNC_FILE = path.resolve(ROOT_DIR, "multi_device_store.json");
function ensureDirs() {
  if (!fs.existsSync(LOCAL_DATA_DIR)) {
    fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(LOCAL_BACKUP_DIR)) {
    fs.mkdirSync(LOCAL_BACKUP_DIR, { recursive: true });
  }
}
function getMySqlConfig() {
  ensureDirs();
  let fileCfg = {};
  if (fs.existsSync(MYSQL_CONFIG_FILE)) {
    try {
      fileCfg = JSON.parse(fs.readFileSync(MYSQL_CONFIG_FILE, "utf8"));
    } catch {
      fileCfg = {};
    }
  }
  return {
    host: fileCfg.host || process.env.MYSQL_HOST || "127.0.0.1",
    port: Number(fileCfg.port || process.env.MYSQL_PORT || 3306),
    user: fileCfg.user || process.env.MYSQL_USER || "root",
    password: fileCfg.password !== void 0 ? fileCfg.password : process.env.MYSQL_PASSWORD || "",
    database: fileCfg.database || process.env.MYSQL_DATABASE || "wcs_inventory"
  };
}
var activePool = null;
var schemaInitializedForKey = "";
function resetPool() {
  if (activePool) {
    activePool.end().catch(() => {
    });
    activePool = null;
  }
  schemaInitializedForKey = "";
}
function saveMySqlConfig(config) {
  ensureDirs();
  fs.writeFileSync(MYSQL_CONFIG_FILE, JSON.stringify(config, null, 2), "utf8");
  resetPool();
}
function getSchemaStatements() {
  return [
    `CREATE TABLE IF NOT EXISTS \`app_snapshot\` (
      \`id\` TINYINT UNSIGNED NOT NULL PRIMARY KEY,
      \`version\` BIGINT NOT NULL DEFAULT 0,
      \`updated_at\` VARCHAR(64) NOT NULL,
      \`device_id\` VARCHAR(100) NOT NULL DEFAULT '',
      \`device_name\` VARCHAR(150) NOT NULL DEFAULT '',
      \`payload_json\` LONGTEXT NOT NULL,
      \`saved_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`users\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`name\` VARCHAR(200) NOT NULL,
      \`username\` VARCHAR(120) NOT NULL,
      \`password_hash\` VARCHAR(255) NOT NULL,
      \`role\` VARCHAR(40) NOT NULL DEFAULT 'user',
      \`phone\` VARCHAR(60) NULL,
      \`email\` VARCHAR(180) NULL,
      \`avatar_url\` LONGTEXT NULL,
      \`created_at\` VARCHAR(64) NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`app_settings\` (
      \`id\` TINYINT UNSIGNED NOT NULL PRIMARY KEY,
      \`company_name\` VARCHAR(255) NOT NULL,
      \`company_tagline\` VARCHAR(255) NULL,
      \`address\` TEXT NULL,
      \`phone\` VARCHAR(120) NULL,
      \`email\` VARCHAR(180) NULL,
      \`website\` VARCHAR(255) NULL,
      \`tax_reg_no\` VARCHAR(120) NULL,
      \`currency_symbol\` VARCHAR(20) NOT NULL DEFAULT 'Rs.',
      \`gold_rate_24k\` DECIMAL(14,2) NOT NULL DEFAULT 0,
      \`gold_rate_22k\` DECIMAL(14,2) NOT NULL DEFAULT 0,
      \`gold_rate_18k\` DECIMAL(14,2) NOT NULL DEFAULT 0,
      \`logo_jpg_url\` LONGTEXT NULL,
      \`invoice_bg_jpg_url\` LONGTEXT NULL,
      \`certificate_bg_jpg_url\` LONGTEXT NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`product_categories\` (
      \`name\` VARCHAR(150) NOT NULL PRIMARY KEY,
      \`sort_order\` INT NOT NULL DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`gem_measurement_units\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`name\` VARCHAR(120) NOT NULL,
      \`symbol\` VARCHAR(40) NOT NULL,
      \`conversion_factor_to_carats\` DECIMAL(12,4) NOT NULL DEFAULT 1.0000,
      \`description\` TEXT NULL,
      \`is_default\` TINYINT(1) NOT NULL DEFAULT 0,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`products\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`item_code\` VARCHAR(100) NOT NULL,
      \`barcode\` VARCHAR(120) NOT NULL,
      \`name\` VARCHAR(255) NOT NULL,
      \`category\` VARCHAR(150) NOT NULL,
      \`gold_purity\` VARCHAR(80) NULL,
      \`gross_weight_grams\` DECIMAL(12,3) NOT NULL DEFAULT 0,
      \`net_gold_weight_grams\` DECIMAL(12,3) NOT NULL DEFAULT 0,
      \`gemstone_type\` VARCHAR(120) NULL,
      \`gem_weight_carats\` DECIMAL(12,3) NOT NULL DEFAULT 0,
      \`cost_price_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`selling_price_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`stock_quantity\` INT NOT NULL DEFAULT 0,
      \`status\` VARCHAR(40) NOT NULL DEFAULT 'active',
      \`image_url\` LONGTEXT NULL,
      \`raw_json\` LONGTEXT NOT NULL,
      INDEX \`idx_products_code\` (\`item_code\`),
      INDEX \`idx_products_barcode\` (\`barcode\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`customers\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`name\` VARCHAR(200) NOT NULL,
      \`phone\` VARCHAR(60) NULL,
      \`whatsapp\` VARCHAR(60) NULL,
      \`email\` VARCHAR(180) NULL,
      \`nic\` VARCHAR(60) NULL,
      \`address\` TEXT NULL,
      \`is_vip\` TINYINT(1) NOT NULL DEFAULT 0,
      \`total_spent_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`notes\` TEXT NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`invoices\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`invoice_number\` VARCHAR(100) NOT NULL,
      \`date\` VARCHAR(40) NOT NULL,
      \`customer_id\` VARCHAR(100) NULL,
      \`customer_name\` VARCHAR(200) NOT NULL,
      \`customer_phone\` VARCHAR(60) NULL,
      \`subtotal_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`discount_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`grand_total_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`paid_amount_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`balance_due_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`payment_method\` VARCHAR(80) NULL,
      \`status\` VARCHAR(40) NOT NULL DEFAULT 'paid',
      \`is_return\` TINYINT(1) NOT NULL DEFAULT 0,
      \`raw_json\` LONGTEXT NOT NULL,
      INDEX \`idx_invoices_number\` (\`invoice_number\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`invoice_items\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`invoice_id\` VARCHAR(100) NOT NULL,
      \`product_id\` VARCHAR(100) NULL,
      \`item_code\` VARCHAR(100) NULL,
      \`name\` VARCHAR(255) NOT NULL,
      \`quantity\` INT NOT NULL DEFAULT 1,
      \`weight_grams\` DECIMAL(12,3) NOT NULL DEFAULT 0,
      \`unit_price_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`total_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      INDEX \`idx_invoice_items_invoice\` (\`invoice_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`certificates\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`certificate_number\` VARCHAR(100) NOT NULL,
      \`invoice_number\` VARCHAR(100) NULL,
      \`invoice_id\` VARCHAR(100) NULL,
      \`date\` VARCHAR(40) NOT NULL,
      \`customer_name\` VARCHAR(200) NOT NULL,
      \`item_code\` VARCHAR(100) NULL,
      \`barcode\` VARCHAR(120) NULL,
      \`jewelry_name\` VARCHAR(255) NOT NULL,
      \`gemstone_type\` VARCHAR(120) NULL,
      \`gemstone_carat_weight\` DECIMAL(12,3) NOT NULL DEFAULT 0,
      \`gemstone_cut\` VARCHAR(120) NULL,
      \`gemstone_color\` VARCHAR(120) NULL,
      \`gemstone_clarity\` VARCHAR(120) NULL,
      \`gemstone_origin\` VARCHAR(120) NOT NULL DEFAULT 'Sri Lanka',
      \`gold_purity\` VARCHAR(120) NULL,
      \`gross_weight_grams\` DECIMAL(12,3) NOT NULL DEFAULT 0,
      \`appraised_value_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`product_image_url\` LONGTEXT NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`workshops\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`name\` VARCHAR(200) NOT NULL,
      \`owner_name\` VARCHAR(200) NULL,
      \`phone\` VARCHAR(60) NULL,
      \`address\` TEXT NULL,
      \`specialty\` VARCHAR(200) NULL,
      \`balance_due_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`workshop_employees\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`workshop_id\` VARCHAR(100) NULL,
      \`name\` VARCHAR(200) NOT NULL,
      \`phone\` VARCHAR(60) NULL,
      \`specialty\` VARCHAR(200) NULL,
      \`daily_rate_lkr\` DECIMAL(14,2) NOT NULL DEFAULT 0,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`workshop_orders\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`order_number\` VARCHAR(100) NOT NULL,
      \`workshop_id\` VARCHAR(100) NULL,
      \`customer_id\` VARCHAR(100) NULL,
      \`customer_name\` VARCHAR(200) NULL,
      \`title\` VARCHAR(255) NOT NULL,
      \`category\` VARCHAR(150) NULL,
      \`status\` VARCHAR(60) NOT NULL,
      \`order_date\` VARCHAR(40) NULL,
      \`due_date\` VARCHAR(40) NULL,
      \`estimated_cost_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`advance_paid_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`workshop_advances\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`workshop_id\` VARCHAR(100) NULL,
      \`date\` VARCHAR(40) NULL,
      \`amount_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`payment_method\` VARCHAR(80) NULL,
      \`notes\` TEXT NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`employee_payments\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`employee_id\` VARCHAR(100) NULL,
      \`workshop_id\` VARCHAR(100) NULL,
      \`date\` VARCHAR(40) NULL,
      \`amount_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`notes\` TEXT NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`purchase_orders\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`po_number\` VARCHAR(100) NOT NULL,
      \`supplier_name\` VARCHAR(200) NOT NULL,
      \`date\` VARCHAR(40) NULL,
      \`total_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`paid_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`status\` VARCHAR(60) NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`purchase_returns\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`return_number\` VARCHAR(100) NOT NULL,
      \`supplier_name\` VARCHAR(200) NULL,
      \`date\` VARCHAR(40) NULL,
      \`total_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`reason\` TEXT NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`expenses\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`title\` VARCHAR(255) NOT NULL,
      \`category\` VARCHAR(120) NULL,
      \`date\` VARCHAR(40) NULL,
      \`amount_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`payment_method\` VARCHAR(80) NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`payouts\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`recipient\` VARCHAR(200) NOT NULL,
      \`date\` VARCHAR(40) NULL,
      \`amount_lkr\` DECIMAL(16,2) NOT NULL DEFAULT 0,
      \`purpose\` TEXT NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`customer_greetings\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`customer_id\` VARCHAR(100) NULL,
      \`occasion\` VARCHAR(150) NULL,
      \`date\` VARCHAR(40) NULL,
      \`message\` TEXT NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`promotions\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`title\` VARCHAR(255) NOT NULL,
      \`channel\` VARCHAR(80) NULL,
      \`created_at\` VARCHAR(64) NULL,
      \`raw_json\` LONGTEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`backup_logs\` (
      \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,
      \`date\` VARCHAR(80) NOT NULL,
      \`size_bytes\` BIGINT NOT NULL DEFAULT 0,
      \`record_count\` INT NOT NULL DEFAULT 0,
      \`performed_by\` VARCHAR(150) NULL,
      \`filename\` VARCHAR(255) NULL,
      \`type\` VARCHAR(40) NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  ];
}
function safeIdentifier(name) {
  return name.replace(/[^a-zA-Z0-9_]/g, "_") || "wcs_inventory";
}
async function getReadyMySqlPool(customCfg) {
  const cfg = customCfg || getMySqlConfig();
  const dbName = safeIdentifier(cfg.database);
  const configKey = `${cfg.host}:${cfg.port}:${cfg.user}:${dbName}`;
  if (customCfg || !activePool || schemaInitializedForKey !== configKey) {
    const adminConn = await mysql.createConnection({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      connectTimeout: 2500
    });
    try {
      await adminConn.query(
        `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
    } finally {
      await adminConn.end();
    }
    if (activePool && schemaInitializedForKey !== configKey) {
      await activePool.end().catch(() => {
      });
      activePool = null;
    }
    if (!activePool) {
      activePool = mysql.createPool({
        host: cfg.host,
        port: cfg.port,
        user: cfg.user,
        password: cfg.password,
        database: dbName,
        waitForConnections: true,
        connectionLimit: 10,
        connectTimeout: 2500,
        charset: "utf8mb4"
      });
    }
    const conn = await activePool.getConnection();
    try {
      for (const ddl of getSchemaStatements()) {
        await conn.query(ddl);
      }
      schemaInitializedForKey = configKey;
    } finally {
      conn.release();
    }
  }
  return activePool;
}
async function replaceTableRows(conn, table, rows, insertSql, mapRow) {
  await conn.query(`DELETE FROM \`${table}\``);
  for (let i = 0; i < rows.length; i++) {
    await conn.query(insertSql, mapRow(rows[i], i));
  }
}
async function syncPayloadToMySQL(payload) {
  saveLocalDiskState(payload);
  try {
    const pool = await getReadyMySqlPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `INSERT INTO \`app_snapshot\` (\`id\`, \`version\`, \`updated_at\`, \`device_id\`, \`device_name\`, \`payload_json\`)
         VALUES (1, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           \`version\` = VALUES(\`version\`),
           \`updated_at\` = VALUES(\`updated_at\`),
           \`device_id\` = VALUES(\`device_id\`),
           \`device_name\` = VALUES(\`device_name\`),
           \`payload_json\` = VALUES(\`payload_json\`)`,
        [
          payload.version || Date.now(),
          payload.updatedAt || (/* @__PURE__ */ new Date()).toISOString(),
          payload.deviceId || "local-pc",
          payload.deviceName || "Windows Offline PC",
          JSON.stringify(payload)
        ]
      );
      const d = payload.data || {};
      if (Array.isArray(d.users)) {
        await replaceTableRows(
          conn,
          "users",
          d.users,
          `INSERT INTO \`users\` (\`id\`, \`name\`, \`username\`, \`password_hash\`, \`role\`, \`phone\`, \`email\`, \`avatar_url\`, \`created_at\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (u) => [
            String(u.id),
            String(u.name || ""),
            String(u.username || u.name || ""),
            String(u.password || ""),
            String(u.role || "user"),
            u.phone || null,
            u.email || null,
            u.avatarUrl || null,
            u.createdAt || null,
            JSON.stringify(u)
          ]
        );
      }
      if (d.settings) {
        const s = d.settings;
        await conn.query(`DELETE FROM \`app_settings\``);
        await conn.query(
          `INSERT INTO \`app_settings\` (\`id\`, \`company_name\`, \`company_tagline\`, \`address\`, \`phone\`, \`email\`, \`website\`, \`tax_reg_no\`, \`currency_symbol\`, \`gold_rate_24k\`, \`gold_rate_22k\`, \`gold_rate_18k\`, \`logo_jpg_url\`, \`invoice_bg_jpg_url\`, \`certificate_bg_jpg_url\`, \`raw_json\`) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(s.companyName || "Jewelry & Gemstone Stock Inventory"),
            s.companyTagline || null,
            s.address || null,
            s.phone || null,
            s.email || null,
            s.website || null,
            s.taxRegNo || null,
            String(s.currencySymbol || "Rs."),
            Number(s.goldRate24K || 0),
            Number(s.goldRate22K || 0),
            Number(s.goldRate18K || 0),
            s.logoJpgUrl || null,
            s.invoiceBackgroundJpgUrl || null,
            s.certificateBackgroundJpgUrl || null,
            JSON.stringify(s)
          ]
        );
      }
      if (Array.isArray(d.categories)) {
        const uniqueCats = Array.from(new Set(d.categories.map((c) => String(c).trim()).filter(Boolean)));
        await replaceTableRows(
          conn,
          "product_categories",
          uniqueCats,
          `INSERT INTO \`product_categories\` (\`name\`, \`sort_order\`) VALUES (?, ?)`,
          (name, idx) => [name, idx]
        );
      }
      if (Array.isArray(d.gemUnits)) {
        await replaceTableRows(
          conn,
          "gem_measurement_units",
          d.gemUnits,
          `INSERT INTO \`gem_measurement_units\` (\`id\`, \`name\`, \`symbol\`, \`conversion_factor_to_carats\`, \`description\`, \`is_default\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          (u) => [
            String(u.id),
            String(u.name || ""),
            String(u.symbol || ""),
            Number(u.conversionFactorToCarats || 1),
            u.description || null,
            u.isDefault ? 1 : 0,
            JSON.stringify(u)
          ]
        );
      }
      if (Array.isArray(d.products)) {
        await replaceTableRows(
          conn,
          "products",
          d.products,
          `INSERT INTO \`products\` (\`id\`, \`item_code\`, \`barcode\`, \`name\`, \`category\`, \`gold_purity\`, \`gross_weight_grams\`, \`net_gold_weight_grams\`, \`gemstone_type\`, \`gem_weight_carats\`, \`cost_price_lkr\`, \`selling_price_lkr\`, \`stock_quantity\`, \`status\`, \`image_url\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (p) => [
            String(p.id),
            String(p.itemCode || ""),
            String(p.barcode || ""),
            String(p.name || ""),
            String(p.category || "Rings"),
            p.goldPurity || null,
            Number(p.grossWeightGrams || 0),
            Number(p.netGoldWeightGrams || 0),
            p.gemstoneType || null,
            Number(p.gemWeightCarats || p.gemstoneDetails?.carats || 0),
            Number(p.costPriceLKR || 0),
            Number(p.sellingPriceLKR || 0),
            Number(p.stockQuantity || 0),
            String(p.status || "active"),
            p.imageUrl || null,
            JSON.stringify(p)
          ]
        );
      }
      if (Array.isArray(d.customers)) {
        await replaceTableRows(
          conn,
          "customers",
          d.customers,
          `INSERT INTO \`customers\` (\`id\`, \`name\`, \`phone\`, \`whatsapp\`, \`email\`, \`nic\`, \`address\`, \`is_vip\`, \`total_spent_lkr\`, \`notes\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (c) => [
            String(c.id),
            String(c.name || ""),
            c.phone || null,
            c.whatsapp || null,
            c.email || null,
            c.nic || null,
            c.address || null,
            c.isVip ? 1 : 0,
            Number(c.totalSpentLKR || 0),
            c.notes || null,
            JSON.stringify(c)
          ]
        );
      }
      if (Array.isArray(d.invoices)) {
        await conn.query(`DELETE FROM \`invoice_items\``);
        await replaceTableRows(
          conn,
          "invoices",
          d.invoices,
          `INSERT INTO \`invoices\` (\`id\`, \`invoice_number\`, \`date\`, \`customer_id\`, \`customer_name\`, \`customer_phone\`, \`subtotal_lkr\`, \`discount_lkr\`, \`grand_total_lkr\`, \`paid_amount_lkr\`, \`balance_due_lkr\`, \`payment_method\`, \`status\`, \`is_return\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (inv) => [
            String(inv.id),
            String(inv.invoiceNumber || ""),
            String(inv.date || ""),
            inv.customerId || null,
            String(inv.customerName || "Walk-in Customer"),
            inv.customerPhone || null,
            Number(inv.subtotalLKR || 0),
            Number(inv.discountLKR || 0),
            Number(inv.grandTotalLKR || 0),
            Number(inv.paidAmountLKR || 0),
            Number(inv.balanceDueLKR || 0),
            inv.paymentMethod || null,
            String(inv.status || "paid"),
            inv.isReturn ? 1 : 0,
            JSON.stringify(inv)
          ]
        );
        for (const inv of d.invoices) {
          if (Array.isArray(inv.items)) {
            for (const item of inv.items) {
              await conn.query(
                `INSERT INTO \`invoice_items\` (\`invoice_id\`, \`product_id\`, \`item_code\`, \`name\`, \`quantity\`, \`weight_grams\`, \`unit_price_lkr\`, \`total_lkr\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  String(inv.id),
                  item.productId || null,
                  item.itemCode || null,
                  String(item.name || ""),
                  Number(item.quantity || 1),
                  Number(item.weightGrams || 0),
                  Number(item.unitPriceLKR || 0),
                  Number(item.totalLKR || 0)
                ]
              );
            }
          }
        }
      }
      if (Array.isArray(d.certificates)) {
        await replaceTableRows(
          conn,
          "certificates",
          d.certificates,
          `INSERT INTO \`certificates\` (\`id\`, \`certificate_number\`, \`invoice_number\`, \`invoice_id\`, \`date\`, \`customer_name\`, \`item_code\`, \`barcode\`, \`jewelry_name\`, \`gemstone_type\`, \`gemstone_carat_weight\`, \`gemstone_cut\`, \`gemstone_color\`, \`gemstone_clarity\`, \`gemstone_origin\`, \`gold_purity\`, \`gross_weight_grams\`, \`appraised_value_lkr\`, \`product_image_url\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (c) => [
            String(c.id),
            String(c.certificateNumber || ""),
            c.invoiceNumber || null,
            c.invoiceId || null,
            String(c.date || ""),
            String(c.customerName || ""),
            c.itemCode || null,
            c.barcode || null,
            String(c.jewelryName || ""),
            c.gemstoneType || null,
            Number(c.gemstoneCaratWeight || 0),
            c.gemstoneCut || null,
            c.gemstoneColor || null,
            c.gemstoneClarity || null,
            String(c.gemstoneOrigin || "Sri Lanka"),
            c.goldPurity || null,
            Number(c.grossWeightGrams || 0),
            Number(c.appraisedValueLKR || 0),
            c.productImageUrl || null,
            JSON.stringify(c)
          ]
        );
      }
      if (Array.isArray(d.workshops)) {
        await replaceTableRows(
          conn,
          "workshops",
          d.workshops,
          `INSERT INTO \`workshops\` (\`id\`, \`name\`, \`owner_name\`, \`phone\`, \`address\`, \`specialty\`, \`balance_due_lkr\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          (w) => [
            String(w.id),
            String(w.name || ""),
            w.ownerName || null,
            w.phone || null,
            w.address || null,
            w.specialty || null,
            Number(w.balanceDueLKR || 0),
            JSON.stringify(w)
          ]
        );
      }
      if (Array.isArray(d.workshopEmployees)) {
        await replaceTableRows(
          conn,
          "workshop_employees",
          d.workshopEmployees,
          `INSERT INTO \`workshop_employees\` (\`id\`, \`workshop_id\`, \`name\`, \`phone\`, \`specialty\`, \`daily_rate_lkr\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          (e) => [
            String(e.id),
            e.workshopId || null,
            String(e.name || ""),
            e.phone || null,
            e.specialty || null,
            Number(e.dailyRateLKR || 0),
            JSON.stringify(e)
          ]
        );
      }
      if (Array.isArray(d.workshopOrders)) {
        await replaceTableRows(
          conn,
          "workshop_orders",
          d.workshopOrders,
          `INSERT INTO \`workshop_orders\` (\`id\`, \`order_number\`, \`workshop_id\`, \`customer_id\`, \`customer_name\`, \`title\`, \`category\`, \`status\`, \`order_date\`, \`due_date\`, \`estimated_cost_lkr\`, \`advance_paid_lkr\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          (o) => [
            String(o.id),
            String(o.orderNumber || ""),
            o.workshopId || null,
            o.customerId || null,
            o.customerName || null,
            String(o.title || o.jewelryType || "Custom Order"),
            o.category || null,
            String(o.status || "Pending"),
            o.orderDate || null,
            o.dueDate || null,
            Number(o.estimatedCostLKR || 0),
            Number(o.advancePaidLKR || 0),
            JSON.stringify(o)
          ]
        );
      }
      if (Array.isArray(d.workshopAdvances)) {
        await replaceTableRows(
          conn,
          "workshop_advances",
          d.workshopAdvances,
          `INSERT INTO \`workshop_advances\` (\`id\`, \`workshop_id\`, \`date\`, \`amount_lkr\`, \`payment_method\`, \`notes\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          (a) => [
            String(a.id),
            a.workshopId || null,
            a.date || null,
            Number(a.amountLKR || 0),
            a.paymentMethod || null,
            a.notes || null,
            JSON.stringify(a)
          ]
        );
      }
      if (Array.isArray(d.employeePayments)) {
        await replaceTableRows(
          conn,
          "employee_payments",
          d.employeePayments,
          `INSERT INTO \`employee_payments\` (\`id\`, \`employee_id\`, \`workshop_id\`, \`date\`, \`amount_lkr\`, \`notes\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          (p) => [
            String(p.id),
            p.employeeId || null,
            p.workshopId || null,
            p.date || null,
            Number(p.amountLKR || 0),
            p.notes || null,
            JSON.stringify(p)
          ]
        );
      }
      if (Array.isArray(d.purchaseOrders)) {
        await replaceTableRows(
          conn,
          "purchase_orders",
          d.purchaseOrders,
          `INSERT INTO \`purchase_orders\` (\`id\`, \`po_number\`, \`supplier_name\`, \`date\`, \`total_lkr\`, \`paid_lkr\`, \`status\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          (po) => [
            String(po.id),
            String(po.poNumber || ""),
            String(po.supplierName || ""),
            po.date || null,
            Number(po.totalLKR || 0),
            Number(po.paidLKR || 0),
            po.status || null,
            JSON.stringify(po)
          ]
        );
      }
      if (Array.isArray(d.purchaseReturns)) {
        await replaceTableRows(
          conn,
          "purchase_returns",
          d.purchaseReturns,
          `INSERT INTO \`purchase_returns\` (\`id\`, \`return_number\`, \`supplier_name\`, \`date\`, \`total_lkr\`, \`reason\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          (pr) => [
            String(pr.id),
            String(pr.returnNumber || ""),
            pr.supplierName || null,
            pr.date || null,
            Number(pr.totalLKR || 0),
            pr.reason || null,
            JSON.stringify(pr)
          ]
        );
      }
      if (Array.isArray(d.expenses)) {
        await replaceTableRows(
          conn,
          "expenses",
          d.expenses,
          `INSERT INTO \`expenses\` (\`id\`, \`title\`, \`category\`, \`date\`, \`amount_lkr\`, \`payment_method\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          (ex) => [
            String(ex.id),
            String(ex.title || ""),
            ex.category || null,
            ex.date || null,
            Number(ex.amountLKR || 0),
            ex.paymentMethod || null,
            JSON.stringify(ex)
          ]
        );
      }
      if (Array.isArray(d.payouts)) {
        await replaceTableRows(
          conn,
          "payouts",
          d.payouts,
          `INSERT INTO \`payouts\` (\`id\`, \`recipient\`, \`date\`, \`amount_lkr\`, \`purpose\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?)`,
          (py) => [
            String(py.id),
            String(py.recipient || ""),
            py.date || null,
            Number(py.amountLKR || 0),
            py.purpose || null,
            JSON.stringify(py)
          ]
        );
      }
      if (Array.isArray(d.customerGreetings)) {
        await replaceTableRows(
          conn,
          "customer_greetings",
          d.customerGreetings,
          `INSERT INTO \`customer_greetings\` (\`id\`, \`customer_id\`, \`occasion\`, \`date\`, \`message\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?, ?)`,
          (g) => [
            String(g.id),
            g.customerId || null,
            g.occasion || null,
            g.date || null,
            g.message || null,
            JSON.stringify(g)
          ]
        );
      }
      if (Array.isArray(d.promotions)) {
        await replaceTableRows(
          conn,
          "promotions",
          d.promotions,
          `INSERT INTO \`promotions\` (\`id\`, \`title\`, \`channel\`, \`created_at\`, \`raw_json\`) VALUES (?, ?, ?, ?, ?)`,
          (pm) => [
            String(pm.id),
            String(pm.title || ""),
            pm.channel || null,
            pm.createdAt || null,
            JSON.stringify(pm)
          ]
        );
      }
      if (Array.isArray(d.backupLogs)) {
        await replaceTableRows(
          conn,
          "backup_logs",
          d.backupLogs,
          `INSERT INTO \`backup_logs\` (\`id\`, \`date\`, \`size_bytes\`, \`record_count\`, \`performed_by\`, \`filename\`, \`type\`) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          (b) => [
            String(b.id),
            String(b.date || ""),
            Number(b.sizeBytes || 0),
            Number(b.recordCount || 0),
            b.performedBy || null,
            b.filename || null,
            b.type || null
          ]
        );
      }
      await conn.commit();
      return true;
    } catch (err) {
      await conn.rollback().catch(() => {
      });
      throw err;
    } finally {
      conn.release();
    }
  } catch {
    return false;
  }
}
function saveLocalDiskState(payload) {
  ensureDirs();
  const serialized = JSON.stringify(payload, null, 2);
  fs.writeFileSync(LOCAL_STATE_FILE, serialized, "utf8");
  fs.writeFileSync(LEGACY_SYNC_FILE, serialized, "utf8");
}
function loadLocalDiskState() {
  ensureDirs();
  for (const filePath of [LOCAL_STATE_FILE, LEGACY_SYNC_FILE]) {
    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed && parsed.data) {
          return parsed;
        }
      } catch {
      }
    }
  }
  return null;
}
async function loadPayloadFromMySQL() {
  try {
    const pool = await getReadyMySqlPool();
    const [rows] = await pool.query(
      `SELECT \`version\`, \`updated_at\`, \`device_id\`, \`device_name\`, \`payload_json\` FROM \`app_snapshot\` WHERE \`id\` = 1 LIMIT 1`
    );
    if (rows && rows.length > 0 && rows[0].payload_json) {
      return JSON.parse(rows[0].payload_json);
    }
  } catch {
  }
  return loadLocalDiskState();
}
async function getMySqlStatus() {
  const cfg = getMySqlConfig();
  const tableNames = [
    "products",
    "invoices",
    "certificates",
    "customers",
    "workshops",
    "workshop_orders",
    "purchase_orders",
    "users"
  ];
  const tableCounts = {};
  try {
    const pool = await getReadyMySqlPool();
    const [verRows] = await pool.query(`SELECT VERSION() AS ver, @@datadir AS datadir`);
    for (const tbl of tableNames) {
      const [cntRows] = await pool.query(`SELECT COUNT(*) AS cnt FROM \`${tbl}\``);
      tableCounts[tbl] = Number(cntRows?.[0]?.cnt || 0);
    }
    return {
      connected: true,
      storageEngine: "mysql",
      host: cfg.host,
      port: cfg.port,
      database: cfg.database,
      user: cfg.user,
      serverVersion: verRows?.[0]?.ver || "MySQL",
      mysqlDataDir: verRows?.[0]?.datadir || "",
      localDataDir: LOCAL_DATA_DIR,
      localBackupDir: LOCAL_BACKUP_DIR,
      tableCounts
    };
  } catch (err) {
    const localState = loadLocalDiskState();
    const d = localState?.data || {};
    tableCounts.products = Array.isArray(d.products) ? d.products.length : 0;
    tableCounts.invoices = Array.isArray(d.invoices) ? d.invoices.length : 0;
    tableCounts.certificates = Array.isArray(d.certificates) ? d.certificates.length : 0;
    tableCounts.customers = Array.isArray(d.customers) ? d.customers.length : 0;
    tableCounts.workshops = Array.isArray(d.workshops) ? d.workshops.length : 0;
    tableCounts.workshop_orders = Array.isArray(d.workshopOrders) ? d.workshopOrders.length : 0;
    tableCounts.purchase_orders = Array.isArray(d.purchaseOrders) ? d.purchaseOrders.length : 0;
    tableCounts.users = Array.isArray(d.users) ? d.users.length : 0;
    return {
      connected: false,
      storageEngine: "local-disk",
      host: cfg.host,
      port: cfg.port,
      database: cfg.database,
      user: cfg.user,
      localDataDir: LOCAL_DATA_DIR,
      localBackupDir: LOCAL_BACKUP_DIR,
      error: err instanceof Error ? err.message : "MySQL service not reachable",
      tableCounts
    };
  }
}
async function testAndSaveMySqlConfig(cfg, payloadToMigrate) {
  const pool = await getReadyMySqlPool(cfg);
  await pool.query("SELECT 1");
  saveMySqlConfig(cfg);
  if (payloadToMigrate && payloadToMigrate.data) {
    await syncPayloadToMySQL(payloadToMigrate);
  }
  return getMySqlStatus();
}
function sqlEscape(val) {
  if (val === null || val === void 0) return "NULL";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "0";
  if (typeof val === "boolean") return val ? "1" : "0";
  const str = String(val).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\r/g, "\\r");
  return `'${str}'`;
}
function generateSqlDump(payload) {
  const cfg = getMySqlConfig();
  const dbName = safeIdentifier(cfg.database);
  const schemaPath = path.resolve(ROOT_DIR, "database", "mysql_schema.sql");
  const schemaHeader = fs.existsSync(schemaPath) ? fs.readFileSync(schemaPath, "utf8") : `CREATE DATABASE IF NOT EXISTS \`${dbName}\`; USE \`${dbName}\`;`;
  const lines = [
    `-- WCS Jewelry & Gemstone Offline PC MySQL Dump`,
    `-- Generated At: ${(/* @__PURE__ */ new Date()).toISOString()}`,
    schemaHeader,
    `USE \`${dbName}\`;`,
    ""
  ];
  if (!payload || !payload.data) {
    return lines.join("\n");
  }
  lines.push(
    `INSERT INTO \`app_snapshot\` (\`id\`, \`version\`, \`updated_at\`, \`device_id\`, \`device_name\`, \`payload_json\`) VALUES (1, ${sqlEscape(
      payload.version || Date.now()
    )}, ${sqlEscape(payload.updatedAt || (/* @__PURE__ */ new Date()).toISOString())}, ${sqlEscape(
      payload.deviceId || "local-pc"
    )}, ${sqlEscape(payload.deviceName || "Windows PC")}, ${sqlEscape(
      JSON.stringify(payload)
    )}) ON DUPLICATE KEY UPDATE \`version\`=VALUES(\`version\`), \`payload_json\`=VALUES(\`payload_json\`);`
  );
  const d = payload.data;
  if (Array.isArray(d.products)) {
    for (const p of d.products) {
      lines.push(
        `REPLACE INTO \`products\` (\`id\`, \`item_code\`, \`barcode\`, \`name\`, \`category\`, \`gold_purity\`, \`gross_weight_grams\`, \`net_gold_weight_grams\`, \`gemstone_type\`, \`gem_weight_carats\`, \`cost_price_lkr\`, \`selling_price_lkr\`, \`stock_quantity\`, \`status\`, \`image_url\`, \`raw_json\`) VALUES (${sqlEscape(
          p.id
        )}, ${sqlEscape(p.itemCode)}, ${sqlEscape(p.barcode)}, ${sqlEscape(p.name)}, ${sqlEscape(
          p.category
        )}, ${sqlEscape(p.goldPurity)}, ${sqlEscape(Number(p.grossWeightGrams || 0))}, ${sqlEscape(
          Number(p.netGoldWeightGrams || 0)
        )}, ${sqlEscape(p.gemstoneType)}, ${sqlEscape(
          Number(p.gemWeightCarats || 0)
        )}, ${sqlEscape(Number(p.costPriceLKR || 0))}, ${sqlEscape(
          Number(p.sellingPriceLKR || 0)
        )}, ${sqlEscape(Number(p.stockQuantity || 0))}, ${sqlEscape(
          p.status || "active"
        )}, ${sqlEscape(p.imageUrl || null)}, ${sqlEscape(JSON.stringify(p))});`
      );
    }
  }
  if (Array.isArray(d.customers)) {
    for (const c of d.customers) {
      lines.push(
        `REPLACE INTO \`customers\` (\`id\`, \`name\`, \`phone\`, \`whatsapp\`, \`email\`, \`nic\`, \`address\`, \`is_vip\`, \`total_spent_lkr\`, \`notes\`, \`raw_json\`) VALUES (${sqlEscape(
          c.id
        )}, ${sqlEscape(c.name)}, ${sqlEscape(c.phone)}, ${sqlEscape(c.whatsapp)}, ${sqlEscape(
          c.email
        )}, ${sqlEscape(c.nic)}, ${sqlEscape(c.address)}, ${c.isVip ? 1 : 0}, ${sqlEscape(
          Number(c.totalSpentLKR || 0)
        )}, ${sqlEscape(c.notes)}, ${sqlEscape(JSON.stringify(c))});`
      );
    }
  }
  if (Array.isArray(d.invoices)) {
    for (const inv of d.invoices) {
      lines.push(
        `REPLACE INTO \`invoices\` (\`id\`, \`invoice_number\`, \`date\`, \`customer_id\`, \`customer_name\`, \`customer_phone\`, \`subtotal_lkr\`, \`discount_lkr\`, \`grand_total_lkr\`, \`paid_amount_lkr\`, \`balance_due_lkr\`, \`payment_method\`, \`status\`, \`is_return\`, \`raw_json\`) VALUES (${sqlEscape(
          inv.id
        )}, ${sqlEscape(inv.invoiceNumber)}, ${sqlEscape(inv.date)}, ${sqlEscape(
          inv.customerId
        )}, ${sqlEscape(inv.customerName)}, ${sqlEscape(inv.customerPhone)}, ${sqlEscape(
          Number(inv.subtotalLKR || 0)
        )}, ${sqlEscape(Number(inv.discountLKR || 0))}, ${sqlEscape(
          Number(inv.grandTotalLKR || 0)
        )}, ${sqlEscape(Number(inv.paidAmountLKR || 0))}, ${sqlEscape(
          Number(inv.balanceDueLKR || 0)
        )}, ${sqlEscape(inv.paymentMethod)}, ${sqlEscape(inv.status || "paid")}, ${inv.isReturn ? 1 : 0}, ${sqlEscape(JSON.stringify(inv))});`
      );
    }
  }
  if (Array.isArray(d.certificates)) {
    for (const cert of d.certificates) {
      lines.push(
        `REPLACE INTO \`certificates\` (\`id\`, \`certificate_number\`, \`invoice_number\`, \`invoice_id\`, \`date\`, \`customer_name\`, \`item_code\`, \`barcode\`, \`jewelry_name\`, \`gemstone_type\`, \`gemstone_carat_weight\`, \`gemstone_cut\`, \`gemstone_color\`, \`gemstone_clarity\`, \`gemstone_origin\`, \`gold_purity\`, \`gross_weight_grams\`, \`appraised_value_lkr\`, \`product_image_url\`, \`raw_json\`) VALUES (${sqlEscape(
          cert.id
        )}, ${sqlEscape(cert.certificateNumber)}, ${sqlEscape(cert.invoiceNumber)}, ${sqlEscape(
          cert.invoiceId
        )}, ${sqlEscape(cert.date)}, ${sqlEscape(cert.customerName)}, ${sqlEscape(
          cert.itemCode
        )}, ${sqlEscape(cert.barcode)}, ${sqlEscape(cert.jewelryName)}, ${sqlEscape(
          cert.gemstoneType
        )}, ${sqlEscape(Number(cert.gemstoneCaratWeight || 0))}, ${sqlEscape(
          cert.gemstoneCut
        )}, ${sqlEscape(cert.gemstoneColor)}, ${sqlEscape(cert.gemstoneClarity)}, ${sqlEscape(
          cert.gemstoneOrigin || "Sri Lanka"
        )}, ${sqlEscape(cert.goldPurity)}, ${sqlEscape(
          Number(cert.grossWeightGrams || 0)
        )}, ${sqlEscape(Number(cert.appraisedValueLKR || 0))}, ${sqlEscape(
          cert.productImageUrl || null
        )}, ${sqlEscape(JSON.stringify(cert))});`
      );
    }
  }
  return lines.join("\n");
}
async function saveLocalDiskBackup(payloadOverride) {
  ensureDirs();
  const payload = payloadOverride || await loadPayloadFromMySQL() || loadLocalDiskState();
  const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const jsonPath = path.join(LOCAL_BACKUP_DIR, `wcs_backup_${stamp}.json`);
  const sqlPath = path.join(LOCAL_BACKUP_DIR, `wcs_mysql_backup_${stamp}.sql`);
  fs.writeFileSync(
    jsonPath,
    JSON.stringify(payload || { version: Date.now(), updatedAt: (/* @__PURE__ */ new Date()).toISOString(), data: {} }, null, 2),
    "utf8"
  );
  fs.writeFileSync(sqlPath, generateSqlDump(payload), "utf8");
  return { jsonPath, sqlPath, timestamp: stamp };
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
async function startServer(options = {}) {
  const app = express();
  const httpServer = http.createServer(app);
  const appRoot = options.appRoot ? path2.resolve(options.appRoot) : __dirname;
  const port = options.port !== void 0 ? options.port : Number(process.env.PORT || 3e3);
  const host = options.host || "0.0.0.0";
  const isProd = process.env.NODE_ENV === "production";
  app.use(express.json({ limit: "50mb" }));
  app.use("/assets/aistudio", (req, res, next) => {
    try {
      const rawPath = (req.url || "/").split("?")[0].split("#")[0];
      const decodedPath = decodeURIComponent(rawPath).replace(/^\/+/, "");
      const aistudioDir = path2.resolve(appRoot, "public", "assets", "aistudio");
      const filePath = path2.resolve(aistudioDir, decodedPath);
      if ((filePath === aistudioDir || filePath.startsWith(aistudioDir + path2.sep)) && fs2.existsSync(filePath) && fs2.statSync(filePath).isFile()) {
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(filePath);
        return;
      }
    } catch {
    }
    next();
  });
  app.get("/api/health", async (_req, res) => {
    const status = await getMySqlStatus();
    res.json({
      ok: true,
      platform: process.platform,
      offlineReady: true,
      ...status
    });
  });
  app.get("/api/sync", async (_req, res) => {
    try {
      const payload = await loadPayloadFromMySQL();
      if (!payload) {
        res.json({
          version: 0,
          updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
          data: null
        });
        return;
      }
      res.json(payload);
    } catch (err) {
      console.error("Error in GET /api/sync:", err);
      res.status(500).json({ error: "Failed to load database state" });
    }
  });
  app.post("/api/sync", async (req, res) => {
    try {
      const payload = req.body;
      if (!payload || typeof payload !== "object") {
        res.status(400).json({ error: "Invalid sync payload" });
        return;
      }
      const savedToMySql = await syncPayloadToMySQL(payload);
      res.json({
        success: true,
        savedToMySql,
        savedToLocalDisk: true,
        timestamp: Date.now()
      });
    } catch (err) {
      console.error("Error in POST /api/sync:", err);
      res.status(500).json({ error: "Failed to persist data" });
    }
  });
  app.get("/api/mysql/status", async (_req, res) => {
    try {
      const status = await getMySqlStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({
        connected: false,
        storageEngine: "local-disk",
        localDataDir: LOCAL_DATA_DIR,
        localBackupDir: LOCAL_BACKUP_DIR,
        error: err instanceof Error ? err.message : "Status check failed",
        tableCounts: {}
      });
    }
  });
  app.post("/api/mysql/test", async (req, res) => {
    try {
      const body = req.body || {};
      const cfg = {
        host: String(body.host || "127.0.0.1").trim(),
        port: Number(body.port || 3306),
        user: String(body.user || "root").trim(),
        password: String(body.password ?? ""),
        database: String(body.database || "wcs_inventory").trim()
      };
      const payloadToMigrate = body.currentPayload || loadLocalDiskState();
      const status = await testAndSaveMySqlConfig(cfg, payloadToMigrate);
      res.json(status);
    } catch (err) {
      res.status(400).json({
        connected: false,
        storageEngine: "local-disk",
        error: err instanceof Error ? err.message : "MySQL connection failed"
      });
    }
  });
  app.post("/api/mysql/backup-local", async (req, res) => {
    try {
      const payload = req.body?.payload;
      if (payload && payload.data) {
        await syncPayloadToMySQL(payload);
      }
      const result = await saveLocalDiskBackup(payload || null);
      res.json({
        success: true,
        ...result
      });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : "Local backup failed"
      });
    }
  });
  app.get("/api/mysql/download-sql", async (_req, res) => {
    try {
      const payload = await loadPayloadFromMySQL() || loadLocalDiskState();
      const sql = generateSqlDump(payload);
      const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      res.setHeader("Content-Type", "application/sql; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="wcs_inventory_mysql_${stamp}.sql"`
      );
      res.send(sql);
    } catch (err) {
      res.status(500).json({ error: "Failed to generate SQL dump" });
    }
  });
  const resolveWindowsInstallerPath = () => {
    const candidates = [
      path2.resolve(appRoot, "dist-electron", "setup.exe"),
      path2.resolve(appRoot, "dist-electron", "WCS-Gems-POS-Setup.exe"),
      path2.resolve(appRoot, "public", "downloads", "WCS-Gems-POS-Setup.exe")
    ];
    return candidates.find((p) => fs2.existsSync(p)) || candidates[0];
  };
  app.get("/api/windows-installer/info", (_req, res) => {
    const exePath = resolveWindowsInstallerPath();
    if (fs2.existsSync(exePath)) {
      const stat = fs2.statSync(exePath);
      res.json({
        available: true,
        filename: "setup.exe",
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString()
      });
    } else {
      res.json({
        available: false,
        filename: "setup.exe",
        sizeBytes: 0
      });
    }
  });
  app.get("/api/windows-installer/download", (req, res) => {
    const exePath = resolveWindowsInstallerPath();
    if (!fs2.existsSync(exePath)) {
      res.status(404).json({ error: "Windows installer not built yet" });
      return;
    }
    const requestedName = req.query.filename === "WCS-Gems-POS-Setup.exe" ? "WCS-Gems-POS-Setup.exe" : "setup.exe";
    res.download(exePath, requestedName);
  });
  app.get("/downloads/setup.exe", (_req, res) => {
    const exePath = resolveWindowsInstallerPath();
    if (!fs2.existsSync(exePath)) {
      res.status(404).json({ error: "Windows installer not built yet" });
      return;
    }
    res.download(exePath, "setup.exe");
  });
  const distCandidates = [
    path2.resolve(appRoot, "app-dist"),
    path2.resolve(appRoot, "dist")
  ];
  const distDir = distCandidates.find((p) => fs2.existsSync(p)) || distCandidates[1];
  if (isProd && fs2.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path2.join(distDir, "index.html"));
    });
  } else {
    const disableHmr = process.env.DISABLE_HMR === "true";
    if (disableHmr) {
      app.get("/@vite/client", (_req, res) => {
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.send(
          [
            "const sheetsMap = new Map();",
            "if (typeof document !== 'undefined') {",
            "  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {",
            "    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);",
            "  });",
            "}",
            "export class ErrorOverlay {}",
            "export function createHotContext() {",
            "  return {",
            "    data: {},",
            "    accept() {},",
            "    acceptExports() {},",
            "    dispose() {},",
            "    prune() {},",
            "    decline() {},",
            "    invalidate() {},",
            "    on() {},",
            "    off() {},",
            "    send() {},",
            "  };",
            "}",
            "export function injectQuery(url) {",
            "  return url;",
            "}",
            "export function updateStyle(id, content) {",
            "  let style = sheetsMap.get(id);",
            "  if (!style) {",
            "    style = document.createElement('style');",
            "    style.setAttribute('type', 'text/css');",
            "    style.setAttribute('data-vite-dev-id', id);",
            "    style.textContent = content;",
            "    document.head.appendChild(style);",
            "  } else {",
            "    style.textContent = content;",
            "  }",
            "  sheetsMap.set(id, style);",
            "}",
            "export function removeStyle(id) {",
            "  const style = sheetsMap.get(id);",
            "  if (style) {",
            "    style.remove();",
            "    sheetsMap.delete(id);",
            "  }",
            "}"
          ].join("\n")
        );
      });
    }
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : void 0
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  const actualPort = await new Promise((resolve) => {
    httpServer.listen(port, host, () => {
      const addr = httpServer.address();
      const boundPort = typeof addr === "object" && addr ? addr.port : port;
      console.log(
        `[WCS Offline Server] Running at http://localhost:${boundPort} (${isProd ? "production" : "development"})`
      );
      resolve(boundPort);
    });
  });
  return {
    port: actualPort,
    close: () => new Promise((resolve) => {
      httpServer.close(() => resolve());
    })
  };
}
if (process.env.WCS_EMBEDDED !== "true") {
  startServer().catch((err) => {
    console.error("Fatal server startup error:", err);
    process.exit(1);
  });
}
export {
  startServer
};
