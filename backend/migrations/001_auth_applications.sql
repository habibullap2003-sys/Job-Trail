USE jobtrail;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email)
);

CREATE TABLE IF NOT EXISTS applications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  company VARCHAR(100) NOT NULL,
  role VARCHAR(100) NOT NULL,
  status ENUM(
    'Interested',
    'Saved',
    'Applied',
    'Assessment',
    'Interview',
    'Shortlisted',
    'Offer',
    'Rejected',
    'Withdrawn'
  ) NOT NULL DEFAULT 'Applied',
  applied_at DATE NULL,
  source VARCHAR(100) NULL,
  notes TEXT NULL,
  salary DECIMAL(12, 2) NULL,
  location VARCHAR(200) NULL,
  description TEXT NULL,
  company_website VARCHAR(2048) NULL,
  application_url VARCHAR(2048) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_applications_user
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  INDEX idx_applications_user_created (user_id, created_at, id),
  INDEX idx_applications_user_status (user_id, status)
);

CREATE TABLE IF NOT EXISTS application_status_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  application_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  previous_status ENUM(
    'Interested',
    'Saved',
    'Applied',
    'Assessment',
    'Interview',
    'Shortlisted',
    'Offer',
    'Rejected',
    'Withdrawn'
  ) NULL,
  new_status ENUM(
    'Interested',
    'Saved',
    'Applied',
    'Assessment',
    'Interview',
    'Shortlisted',
    'Offer',
    'Rejected',
    'Withdrawn'
  ) NOT NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_status_history_application
    FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
  CONSTRAINT fk_status_history_user
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  INDEX idx_status_history_owner (user_id, application_id, changed_at)
);
