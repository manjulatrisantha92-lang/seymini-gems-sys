-- ============================================================================
-- Jewelry & Gemstone Stock Inventory (Offline Windows 10/11 MySQL Schema)
-- Compatible with MySQL 8.0+, MySQL 8.4, MariaDB 10.4+ (XAMPP / WampServer)
-- Character Set: utf8mb4 (Supports Sinhala, Tamil, English & Emoji Symbols)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `wcs_inventory`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `wcs_inventory`;

-- 1. Full Atomic Sync Snapshot Table
CREATE TABLE IF NOT EXISTS `app_snapshot` (
  `id` TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  `version` BIGINT NOT NULL DEFAULT 0,
  `updated_at` VARCHAR(64) NOT NULL,
  `device_id` VARCHAR(100) NOT NULL DEFAULT '',
  `device_name` VARCHAR(150) NOT NULL DEFAULT '',
  `payload_json` LONGTEXT NOT NULL,
  `saved_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Staff Users & Authentication
CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `name` VARCHAR(200) NOT NULL,
  `username` VARCHAR(120) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` VARCHAR(40) NOT NULL DEFAULT 'user',
  `phone` VARCHAR(60) NULL,
  `email` VARCHAR(180) NULL,
  `avatar_url` LONGTEXT NULL,
  `created_at` VARCHAR(64) NULL,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Showroom & System Settings (Logo, Letterhead JPG, Certificate JPG)
CREATE TABLE IF NOT EXISTS `app_settings` (
  `id` TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  `company_name` VARCHAR(255) NOT NULL,
  `company_tagline` VARCHAR(255) NULL,
  `address` TEXT NULL,
  `phone` VARCHAR(120) NULL,
  `email` VARCHAR(180) NULL,
  `website` VARCHAR(255) NULL,
  `tax_reg_no` VARCHAR(120) NULL,
  `currency_symbol` VARCHAR(20) NOT NULL DEFAULT 'Rs.',
  `gold_rate_24k` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `gold_rate_22k` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `gold_rate_18k` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `logo_jpg_url` LONGTEXT NULL,
  `invoice_bg_jpg_url` LONGTEXT NULL,
  `certificate_bg_jpg_url` LONGTEXT NULL,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Product Categories
CREATE TABLE IF NOT EXISTS `product_categories` (
  `name` VARCHAR(150) NOT NULL PRIMARY KEY,
  `sort_order` INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Gemstone Measurement Units
CREATE TABLE IF NOT EXISTS `gem_measurement_units` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `name` VARCHAR(120) NOT NULL,
  `symbol` VARCHAR(40) NOT NULL,
  `conversion_factor_to_carats` DECIMAL(12,4) NOT NULL DEFAULT 1.0000,
  `description` TEXT NULL,
  `is_default` TINYINT(1) NOT NULL DEFAULT 0,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Jewelry & Gemstone Stock Inventory (Products)
CREATE TABLE IF NOT EXISTS `products` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `item_code` VARCHAR(100) NOT NULL,
  `barcode` VARCHAR(120) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `category` VARCHAR(150) NOT NULL,
  `gold_purity` VARCHAR(80) NULL,
  `gross_weight_grams` DECIMAL(12,3) NOT NULL DEFAULT 0,
  `net_gold_weight_grams` DECIMAL(12,3) NOT NULL DEFAULT 0,
  `gemstone_type` VARCHAR(120) NULL,
  `gem_weight_carats` DECIMAL(12,3) NOT NULL DEFAULT 0,
  `cost_price_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `selling_price_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `stock_quantity` INT NOT NULL DEFAULT 0,
  `status` VARCHAR(40) NOT NULL DEFAULT 'active',
  `image_url` LONGTEXT NULL,
  `raw_json` LONGTEXT NOT NULL,
  INDEX `idx_products_code` (`item_code`),
  INDEX `idx_products_barcode` (`barcode`),
  INDEX `idx_products_category` (`category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. VIP Customers & CRM
CREATE TABLE IF NOT EXISTS `customers` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `name` VARCHAR(200) NOT NULL,
  `phone` VARCHAR(60) NULL,
  `whatsapp` VARCHAR(60) NULL,
  `email` VARCHAR(180) NULL,
  `nic` VARCHAR(60) NULL,
  `address` TEXT NULL,
  `is_vip` TINYINT(1) NOT NULL DEFAULT 0,
  `total_spent_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `notes` TEXT NULL,
  `raw_json` LONGTEXT NOT NULL,
  INDEX `idx_customers_phone` (`phone`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Sales Invoices & Returns
CREATE TABLE IF NOT EXISTS `invoices` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `invoice_number` VARCHAR(100) NOT NULL,
  `date` VARCHAR(40) NOT NULL,
  `customer_id` VARCHAR(100) NULL,
  `customer_name` VARCHAR(200) NOT NULL,
  `customer_phone` VARCHAR(60) NULL,
  `subtotal_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `discount_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `grand_total_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `paid_amount_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `balance_due_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(80) NULL,
  `status` VARCHAR(40) NOT NULL DEFAULT 'paid',
  `is_return` TINYINT(1) NOT NULL DEFAULT 0,
  `raw_json` LONGTEXT NOT NULL,
  INDEX `idx_invoices_number` (`invoice_number`),
  INDEX `idx_invoices_date` (`date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Sales Invoice Line Items
CREATE TABLE IF NOT EXISTS `invoice_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `invoice_id` VARCHAR(100) NOT NULL,
  `product_id` VARCHAR(100) NULL,
  `item_code` VARCHAR(100) NULL,
  `name` VARCHAR(255) NOT NULL,
  `quantity` INT NOT NULL DEFAULT 1,
  `weight_grams` DECIMAL(12,3) NOT NULL DEFAULT 0,
  `unit_price_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `total_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  INDEX `idx_invoice_items_invoice` (`invoice_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Gemological Authenticity Certificates
CREATE TABLE IF NOT EXISTS `certificates` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `certificate_number` VARCHAR(100) NOT NULL,
  `invoice_number` VARCHAR(100) NULL,
  `invoice_id` VARCHAR(100) NULL,
  `date` VARCHAR(40) NOT NULL,
  `customer_name` VARCHAR(200) NOT NULL,
  `item_code` VARCHAR(100) NULL,
  `barcode` VARCHAR(120) NULL,
  `jewelry_name` VARCHAR(255) NOT NULL,
  `gemstone_type` VARCHAR(120) NULL,
  `gemstone_carat_weight` DECIMAL(12,3) NOT NULL DEFAULT 0,
  `gemstone_cut` VARCHAR(120) NULL,
  `gemstone_color` VARCHAR(120) NULL,
  `gemstone_clarity` VARCHAR(120) NULL,
  `gemstone_origin` VARCHAR(120) NOT NULL DEFAULT 'Sri Lanka',
  `gold_purity` VARCHAR(120) NULL,
  `gross_weight_grams` DECIMAL(12,3) NOT NULL DEFAULT 0,
  `appraised_value_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `product_image_url` LONGTEXT NULL,
  `raw_json` LONGTEXT NOT NULL,
  INDEX `idx_cert_number` (`certificate_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Workshops Directory
CREATE TABLE IF NOT EXISTS `workshops` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `name` VARCHAR(200) NOT NULL,
  `owner_name` VARCHAR(200) NULL,
  `phone` VARCHAR(60) NULL,
  `address` TEXT NULL,
  `specialty` VARCHAR(200) NULL,
  `balance_due_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Workshop Artisans / Employees
CREATE TABLE IF NOT EXISTS `workshop_employees` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `workshop_id` VARCHAR(100) NULL,
  `name` VARCHAR(200) NOT NULL,
  `phone` VARCHAR(60) NULL,
  `specialty` VARCHAR(200) NULL,
  `daily_rate_lkr` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. Custom Jewelry Workshop Orders
CREATE TABLE IF NOT EXISTS `workshop_orders` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `order_number` VARCHAR(100) NOT NULL,
  `workshop_id` VARCHAR(100) NULL,
  `customer_id` VARCHAR(100) NULL,
  `customer_name` VARCHAR(200) NULL,
  `title` VARCHAR(255) NOT NULL,
  `category` VARCHAR(150) NULL,
  `status` VARCHAR(60) NOT NULL,
  `order_date` VARCHAR(40) NULL,
  `due_date` VARCHAR(40) NULL,
  `estimated_cost_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `advance_paid_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. Workshop Advance Payments
CREATE TABLE IF NOT EXISTS `workshop_advances` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `workshop_id` VARCHAR(100) NULL,
  `date` VARCHAR(40) NULL,
  `amount_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(80) NULL,
  `notes` TEXT NULL,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. Employee / Workman Payments
CREATE TABLE IF NOT EXISTS `employee_payments` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `employee_id` VARCHAR(100) NULL,
  `workshop_id` VARCHAR(100) NULL,
  `date` VARCHAR(40) NULL,
  `amount_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `notes` TEXT NULL,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 16. Purchase Orders (Buying Inward)
CREATE TABLE IF NOT EXISTS `purchase_orders` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `po_number` VARCHAR(100) NOT NULL,
  `supplier_name` VARCHAR(200) NOT NULL,
  `date` VARCHAR(40) NULL,
  `total_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `paid_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `status` VARCHAR(60) NULL,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 17. Purchase Returns
CREATE TABLE IF NOT EXISTS `purchase_returns` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `return_number` VARCHAR(100) NOT NULL,
  `supplier_name` VARCHAR(200) NULL,
  `date` VARCHAR(40) NULL,
  `total_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `reason` TEXT NULL,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 18. Showroom & Gem Testing Expenses
CREATE TABLE IF NOT EXISTS `expenses` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `title` VARCHAR(255) NOT NULL,
  `category` VARCHAR(120) NULL,
  `date` VARCHAR(40) NULL,
  `amount_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(80) NULL,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 19. Dealer & Cash Payouts
CREATE TABLE IF NOT EXISTS `payouts` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `recipient` VARCHAR(200) NOT NULL,
  `date` VARCHAR(40) NULL,
  `amount_lkr` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `purpose` TEXT NULL,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 20. Customer Festive Greetings
CREATE TABLE IF NOT EXISTS `customer_greetings` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `customer_id` VARCHAR(100) NULL,
  `occasion` VARCHAR(150) NULL,
  `date` VARCHAR(40) NULL,
  `message` TEXT NULL,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 21. Marketing Promotions
CREATE TABLE IF NOT EXISTS `promotions` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `title` VARCHAR(255) NOT NULL,
  `channel` VARCHAR(80) NULL,
  `created_at` VARCHAR(64) NULL,
  `raw_json` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 22. Backup Audit Logs
CREATE TABLE IF NOT EXISTS `backup_logs` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `date` VARCHAR(80) NOT NULL,
  `size_bytes` BIGINT NOT NULL DEFAULT 0,
  `record_count` INT NOT NULL DEFAULT 0,
  `performed_by` VARCHAR(150) NULL,
  `filename` VARCHAR(255) NULL,
  `type` VARCHAR(40) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
