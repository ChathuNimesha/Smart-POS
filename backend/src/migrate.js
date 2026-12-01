const pool = require('./db');

async function columnExists(table, column) {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS c FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
    [table, column]
  );
  return row.c > 0;
}

/**
 * Idempotently upgrades an existing database to the latest schema additions
 * (payments, price_history, paid_amount, inspection_due alerts, PO/sale notes).
 */
async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      sale_id INT NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      method ENUM('cash','card','bank_transfer') NOT NULL,
      reference VARCHAR(100) NULL,
      received_by INT NULL,
      paid_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sale_id) REFERENCES sales(id),
      FOREIGN KEY (received_by) REFERENCES users(id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS price_history (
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
    )
  `);

  if (!(await columnExists('sales', 'paid_amount'))) {
    await pool.query(`ALTER TABLE sales ADD COLUMN paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER total`);
    await pool.query(`UPDATE sales SET paid_amount = total WHERE type = 'invoice' AND payment_status = 'paid'`);
  }

  if (!(await columnExists('sales', 'notes'))) {
    await pool.query(`ALTER TABLE sales ADD COLUMN notes VARCHAR(255) NULL AFTER discount_reason`);
  }

  if (!(await columnExists('purchase_orders', 'notes'))) {
    await pool.query(`ALTER TABLE purchase_orders ADD COLUMN notes VARCHAR(255) NULL AFTER status`);
  }

  // Ensure inspection_due is present in alerts.type ENUM
  const [[col]] = await pool.query(
    `SELECT COLUMN_TYPE AS t FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 'alerts' AND column_name = 'type'`
  );
  if (col && !String(col.t).includes("'inspection_due'")) {
    await pool.query(
      `ALTER TABLE alerts MODIFY COLUMN type ENUM('low_stock','expiry_risk','slow_moving','review','inspection_due') NOT NULL`
    );
  }
}

module.exports = { ensureSchema };

