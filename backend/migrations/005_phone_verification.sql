USE jobtrail;

ALTER TABLE user_profiles
  ADD COLUMN phone_verified_at DATETIME NULL AFTER phone;
