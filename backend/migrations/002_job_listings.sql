USE jobtrail;

CREATE TABLE IF NOT EXISTS job_listings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  source VARCHAR(100) NOT NULL,
  external_id VARCHAR(191) NOT NULL,
  company VARCHAR(150) NOT NULL,
  role VARCHAR(150) NOT NULL,
  status ENUM('active', 'closed') NOT NULL DEFAULT 'active',
  location VARCHAR(200) NULL,
  salary VARCHAR(100) NULL,
  description TEXT NULL,
  category VARCHAR(100) NULL,
  job_type VARCHAR(100) NULL,
  tags JSON NULL,
  application_url VARCHAR(2048) NOT NULL,
  published_at DATETIME NULL,
  source_updated_at DATETIME NOT NULL,
  synced_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_job_listings_source_external (source, external_id),
  INDEX idx_job_listings_active_updated (status, source_updated_at)
);
