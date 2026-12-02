USE jobtrail;

ALTER TABLE users
  ADD COLUMN role ENUM('user', 'admin') NOT NULL DEFAULT 'user' AFTER email;

CREATE TABLE IF NOT EXISTS job_alerts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  search_term VARCHAR(100) NULL,
  industry_id VARCHAR(100) NULL,
  subcategory_id VARCHAR(100) NULL,
  employment_type VARCHAR(100) NULL,
  location VARCHAR(200) NULL,
  frequency ENUM('daily', 'weekly') NOT NULL DEFAULT 'daily',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_checked_at DATETIME NULL,
  last_sent_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_job_alerts_user
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  INDEX idx_job_alerts_due (is_active, frequency, last_checked_at)
);

CREATE TABLE IF NOT EXISTS job_alert_deliveries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  alert_id BIGINT UNSIGNED NOT NULL,
  job_catalog_id BIGINT UNSIGNED NOT NULL,
  delivered_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_job_alert_deliveries_alert
    FOREIGN KEY (alert_id) REFERENCES job_alerts (id) ON DELETE CASCADE,
  CONSTRAINT fk_job_alert_deliveries_job
    FOREIGN KEY (job_catalog_id) REFERENCES job_catalog (id) ON DELETE CASCADE,
  UNIQUE KEY uq_job_alert_deliveries_alert_job (alert_id, job_catalog_id),
  INDEX idx_job_alert_deliveries_job (job_catalog_id)
);

CREATE TABLE IF NOT EXISTS admin_job_review_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_user_id BIGINT UNSIGNED NULL,
  job_catalog_id BIGINT UNSIGNED NOT NULL,
  action VARCHAR(40) NOT NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_admin_job_review_admin
    FOREIGN KEY (admin_user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_admin_job_review_job
    FOREIGN KEY (job_catalog_id) REFERENCES job_catalog (id) ON DELETE CASCADE,
  INDEX idx_admin_job_review_job_created (job_catalog_id, created_at)
);
