-- Smart POS schema v0.1 (draft) - MySQL 8
CREATE DATABASE IF NOT EXISTS smart_pos CHARACTER SET utf8mb4;
USE smart_pos;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','manager','cashier','storekeeper','purchasing','finance') NOT NULL,
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_name VARCHAR(150) NOT NULL,
  contact_person VARCHAR(100),
  email VARCHAR(150),
  phone VARCHAR(30),
  address TEXT,
  credit_limit DECIMAL(12,2) DEFAULT 0,
  credit_days INT DEFAULT 0,
  marketing_consent BOOLEAN DEFAULT FALSE,
  consent_date DATETIME NULL,
  unsubscribed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE suppliers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(150),
  phone VARCHAR(30),
  lead_time_days INT DEFAULT 7
);

CREATE TABLE products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sku VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  category VARCHAR(80),
  unit VARCHAR(20) DEFAULT 'pcs',
  cost_price DECIMAL(12,2) NOT NULL,
  sell_price DECIMAL(12,2) NOT NULL,
  reorder_level INT DEFAULT 0,
  standard_cert VARCHAR(100),          -- e.g. EN 397, EN 361
  tracks_expiry BOOLEAN DEFAULT FALSE,
  tracks_serial BOOLEAN DEFAULT FALSE,
  supplier_id INT,
  active BOOLEAN DEFAULT TRUE,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
);

CREATE TABLE purchase_orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  supplier_id INT NOT NULL,
  status ENUM('draft','sent','received','cancelled') DEFAULT 'draft',
  notes VARCHAR(255) NULL,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE purchase_order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  purchase_order_id INT NOT NULL,
  product_id INT NOT NULL,
  quantity INT NOT NULL,
  unit_cost DECIMAL(12,2) NOT NULL,
  FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id),
  FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE grn (
  id INT AUTO_INCREMENT PRIMARY KEY,
  purchase_order_id INT,
  received_by INT,
  received_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id),
  FOREIGN KEY (received_by) REFERENCES users(id)
);

CREATE TABLE stock_batches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  grn_id INT,
  batch_no VARCHAR(60) NOT NULL,
  serial_no VARCHAR(80) NULL,
  quantity_received INT NOT NULL,
  quantity_remaining INT NOT NULL,
  expiry_date DATE NULL,
  inspection_due_date DATE NULL,
  received_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (grn_id) REFERENCES grn(id),
  INDEX idx_fifo (product_id, received_at)
);

CREATE TABLE sales (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_no VARCHAR(30) NOT NULL UNIQUE,
  customer_id INT NULL,
  type ENUM('quotation','invoice') DEFAULT 'invoice',
  payment_method ENUM('cash','credit') DEFAULT 'cash',
  payment_status ENUM('unpaid','partial','paid') DEFAULT 'paid',
  subtotal DECIMAL(12,2) NOT NULL,
  discount DECIMAL(12,2) DEFAULT 0,
  discount_reason VARCHAR(200),
  notes VARCHAR(255) NULL,
  total DECIMAL(12,2) NOT NULL,
  paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  due_date DATE NULL,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE invoice_templates (
  id TINYINT PRIMARY KEY,
  template JSON NOT NULL,
  updated_by INT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE TABLE sale_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sale_id INT NOT NULL,
  product_id INT NOT NULL,
  batch_id INT NULL,                    -- batch chosen by FIFO
  quantity INT NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  FOREIGN KEY (sale_id) REFERENCES sales(id),
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (batch_id) REFERENCES stock_batches(id)
);

CREATE TABLE stock_movements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  batch_id INT NULL,
  type ENUM('grn','sale','adjustment','return','write_off') NOT NULL,
  quantity INT NOT NULL,                -- +in / -out
  reason VARCHAR(200),
  user_id INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (batch_id) REFERENCES stock_batches(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Email & promotions
CREATE TABLE email_templates (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  type ENUM('transactional','promotional') NOT NULL,
  subject VARCHAR(200) NOT NULL,
  body_html MEDIUMTEXT NOT NULL
);

CREATE TABLE promotion_rules (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  trigger_type ENUM('near_expiry','slow_moving','repeat_reminder','new_product','manual') NOT NULL,
  params JSON,                          -- e.g. {"days_to_expiry":60,"discount_pct":15}
  template_id INT,
  requires_approval BOOLEAN DEFAULT TRUE,
  active BOOLEAN DEFAULT TRUE,
  FOREIGN KEY (template_id) REFERENCES email_templates(id)
);

CREATE TABLE email_campaigns (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rule_id INT NULL,
  subject VARCHAR(200),
  body_html MEDIUMTEXT,
  status ENUM('draft','pending_approval','approved','sent','cancelled') DEFAULT 'draft',
  drafted_by_ai BOOLEAN DEFAULT FALSE,
  approved_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (rule_id) REFERENCES promotion_rules(id),
  FOREIGN KEY (approved_by) REFERENCES users(id)
);

CREATE TABLE email_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT,
  campaign_id INT NULL,
  sale_id INT NULL,
  type ENUM('transactional','promotional') NOT NULL,
  to_email VARCHAR(150) NOT NULL,
  subject VARCHAR(200),
  status ENUM('queued','sent','failed') DEFAULT 'queued',
  error TEXT,
  sent_at TIMESTAMP NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (campaign_id) REFERENCES email_campaigns(id),
  FOREIGN KEY (sale_id) REFERENCES sales(id)
);

CREATE TABLE alerts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type ENUM('low_stock','expiry_risk','slow_moving','review','inspection_due') NOT NULL,
  product_id INT NULL,
  batch_id INT NULL,
  message VARCHAR(255) NOT NULL,
  status ENUM('open','acknowledged','resolved') DEFAULT 'open',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (batch_id) REFERENCES stock_batches(id)
);

CREATE TABLE payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sale_id INT NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  method ENUM('cash','credit') NOT NULL,
  reference VARCHAR(100) NULL,
  payment_date DATE NULL,
  received_by INT NULL,
  paid_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (sale_id) REFERENCES sales(id),
  FOREIGN KEY (received_by) REFERENCES users(id)
);

CREATE TABLE price_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  old_cost_price DECIMAL(12,2) NOT NULL,
  new_cost_price DECIMAL(12,2) NOT NULL,
  old_sell_price DECIMAL(12,2) NOT NULL,
  new_sell_price DECIMAL(12,2) NOT NULL,
  changed_by INT NULL,
  reason VARCHAR(200) NULL,
  changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (changed_by) REFERENCES users(id)
);

CREATE TABLE password_resets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash VARCHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_reset_user (user_id, expires_at)
);
