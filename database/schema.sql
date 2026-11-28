-- Esquema inicial para una base vacía de Bodega Sofía (TiDB/MySQL compatible).
-- CREATE TABLE IF NOT EXISTS no actualiza tablas existentes: no usar como migración.
CREATE DATABASE IF NOT EXISTS bodega_sofia
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE bodega_sofia;

CREATE TABLE IF NOT EXISTS branch (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(80) NOT NULL,
  area VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_branch_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS category (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(60) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_category_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS supplier (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  contact_name VARCHAR(120) NULL,
  ruc VARCHAR(11) NULL,
  phone VARCHAR(30) NULL,
  email VARCHAR(160) NULL,
  address VARCHAR(240) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_supplier_name (name),
  UNIQUE KEY uq_supplier_ruc (ruc),
  KEY idx_supplier_active_name (is_active, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id INT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  sku VARCHAR(40) NOT NULL,
  brand VARCHAR(80) NULL,
  supplier_id INT UNSIGNED NULL,
  description VARCHAR(255) NULL,
  unit VARCHAR(40) NOT NULL,
  purchase_cost DECIMAL(10,2) UNSIGNED NOT NULL DEFAULT 0,
  price DECIMAL(10,2) UNSIGNED NOT NULL,
  image_url MEDIUMTEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_product_category_active (category_id, is_active),
  KEY idx_product_active_name (is_active, name),
  UNIQUE KEY uq_product_sku (sku),
  KEY idx_product_brand (brand),
  KEY idx_product_supplier (supplier_id),
  CONSTRAINT fk_product_category FOREIGN KEY (category_id) REFERENCES category(id),
  CONSTRAINT fk_product_supplier FOREIGN KEY (supplier_id) REFERENCES supplier(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventory (
  branch_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  stock DECIMAL(10,3) UNSIGNED NOT NULL DEFAULT 0,
  minimum_stock DECIMAL(10,3) UNSIGNED NOT NULL DEFAULT 3,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (branch_id, product_id),
  KEY idx_inventory_product (product_id),
  KEY idx_inventory_low_stock (branch_id, stock, minimum_stock),
  CONSTRAINT fk_inventory_branch FOREIGN KEY (branch_id) REFERENCES branch(id),
  CONSTRAINT fk_inventory_product FOREIGN KEY (product_id) REFERENCES product(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventory_lot (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  branch_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  purchase_cost DECIMAL(10,2) UNSIGNED NOT NULL DEFAULT 0,
  received_quantity DECIMAL(10,3) UNSIGNED NOT NULL,
  remaining_quantity DECIMAL(10,3) UNSIGNED NOT NULL,
  expires_on DATE NULL,
  received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_inventory_lot_fefo (branch_id, product_id, expires_on, received_at),
  CONSTRAINT fk_inventory_lot_branch FOREIGN KEY (branch_id) REFERENCES branch(id),
  CONSTRAINT fk_inventory_lot_product FOREIGN KEY (product_id) REFERENCES product(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS customer (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  first_name VARCHAR(60) NOT NULL,
  last_name VARCHAR(60) NOT NULL,
  phone VARCHAR(20) NULL,
  dni VARCHAR(8) NULL,
  email VARCHAR(120) NULL,
  address VARCHAR(240) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_customer_name (name),
  KEY idx_customer_active_name (is_active, name),
  KEY idx_customer_phone (phone),
  UNIQUE KEY uq_customer_dni (dni)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sale (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  branch_id INT UNSIGNED NOT NULL,
  customer_id INT UNSIGNED NULL,
  payment_method ENUM('CASH','DIGITAL','OTHER') NOT NULL,
  status ENUM('COMPLETED','VOIDED') NOT NULL DEFAULT 'COMPLETED',
  subtotal DECIMAL(10,2) UNSIGNED NOT NULL,
  discount_amount DECIMAL(10,2) UNSIGNED NOT NULL DEFAULT 0,
  taxable_base DECIMAL(10,2) UNSIGNED NOT NULL DEFAULT 0,
  igv_amount DECIMAL(10,2) UNSIGNED NOT NULL DEFAULT 0,
  total DECIMAL(10,2) UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_sale_branch_created (branch_id, created_at),
  KEY idx_sale_customer_created (customer_id, created_at),
  KEY idx_sale_status_created (status, created_at),
  CONSTRAINT fk_sale_branch FOREIGN KEY (branch_id) REFERENCES branch(id),
  CONSTRAINT fk_sale_customer FOREIGN KEY (customer_id) REFERENCES customer(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sale_item (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sale_id BIGINT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  quantity DECIMAL(10,3) UNSIGNED NOT NULL,
  unit_price DECIMAL(10,2) UNSIGNED NOT NULL,
  line_total DECIMAL(10,2) UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sale_product (sale_id, product_id),
  KEY idx_sale_item_product (product_id),
  CONSTRAINT fk_sale_item_sale FOREIGN KEY (sale_id) REFERENCES sale(id),
  CONSTRAINT fk_sale_item_product FOREIGN KEY (product_id) REFERENCES product(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventory_movement (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  branch_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  sale_id BIGINT UNSIGNED NULL,
  movement_type ENUM('PURCHASE','SALE','ADJUSTMENT') NOT NULL,
  quantity DECIMAL(10,3) NOT NULL,
  note VARCHAR(180) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_movement_branch_created (branch_id, created_at),
  KEY idx_movement_product_created (product_id, created_at),
  CONSTRAINT fk_movement_branch FOREIGN KEY (branch_id) REFERENCES branch(id),
  CONSTRAINT fk_movement_product FOREIGN KEY (product_id) REFERENCES product(id),
  CONSTRAINT fk_movement_sale FOREIGN KEY (sale_id) REFERENCES sale(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admin_login_attempt (
  attempt_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  window_started_at DATETIME(3) NOT NULL,
  locked_until DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (attempt_key),
  KEY idx_admin_login_attempt_updated (updated_at)
) ENGINE=InnoDB;
