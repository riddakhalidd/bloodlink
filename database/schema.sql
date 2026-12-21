-- BloodLink tables. The app creates these by itself the first time it starts.

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  role ENUM('person', 'hospital', 'admin') NOT NULL,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(20) NOT NULL UNIQUE,
  cnic VARCHAR(15) UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  city VARCHAR(50) NOT NULL,
  address VARCHAR(255),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  reset_requested BOOLEAN NOT NULL DEFAULT FALSE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- A person becomes a donor by adding this profile. They can still request blood.
CREATE TABLE donor_profiles (
  user_id INT PRIMARY KEY,
  blood_group ENUM('A+','A-','B+','B-','AB+','AB-','O+','O-','unknown') NOT NULL,
  dob DATE NOT NULL,
  gender ENUM('male', 'female', 'other') NOT NULL,
  available BOOLEAN NOT NULL DEFAULT TRUE,
  last_donation DATE,
  INDEX (blood_group),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  patient_name VARCHAR(100) NOT NULL,
  patient_age INT NOT NULL,
  patient_gender ENUM('male', 'female', 'other') NOT NULL,
  blood_group ENUM('A+','A-','B+','B-','AB+','AB-','O+','O-') NOT NULL,
  units INT NOT NULL,
  hospital_name VARCHAR(120) NOT NULL,
  city VARCHAR(50) NOT NULL,
  contact_phone VARCHAR(20) NOT NULL,
  needed_by DATE NOT NULL,
  note VARCHAR(500),
  status ENUM('open', 'fulfilled', 'cancelled') NOT NULL DEFAULT 'open',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (units BETWEEN 1 AND 10),
  INDEX (status, city, blood_group),
  FOREIGN KEY (user_id) REFERENCES users (id)
);

-- One donor's link to one request. One donor gives one unit.
-- invited -> offered -> donated, or declined / withdrawn / released along the way.
CREATE TABLE matches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  donor_id INT NOT NULL,
  status ENUM('invited', 'offered', 'donated', 'declined', 'withdrawn', 'released') NOT NULL,
  donated_on DATE,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (request_id, donor_id),
  INDEX (donor_id, status),
  FOREIGN KEY (request_id) REFERENCES requests (id),
  FOREIGN KEY (donor_id) REFERENCES users (id)
);

CREATE TABLE notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  message VARCHAR(255) NOT NULL,
  link VARCHAR(120) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id, is_read),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE sessions (
  sid VARCHAR(128) PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at DATETIME NOT NULL
);

-- Every request with its progress. "expired" means the date passed before it was filled.
CREATE VIEW request_overview AS
SELECT r.*, u.name AS owner_name, u.role AS owner_role, u.verified AS owner_verified,
       (SELECT COUNT(*) FROM matches m WHERE m.request_id = r.id AND m.status = 'donated') AS donated,
       (SELECT COUNT(*) FROM matches m WHERE m.request_id = r.id AND m.status = 'offered') AS offered,
       CASE WHEN r.status = 'open' AND r.needed_by < CURDATE() THEN 'expired' ELSE r.status END AS state
FROM requests r JOIN users u ON u.id = r.user_id;
