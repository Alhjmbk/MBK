CREATE TABLE admin_members (
  id SERIAL PRIMARY KEY,
  email_key TEXT NOT NULL UNIQUE,
  email TEXT,
  label TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'admin'))
);

CREATE UNIQUE INDEX one_super_admin ON admin_members (role) WHERE role = 'super_admin';

INSERT INTO admin_members (email_key, label, role) VALUES
  ('fd75a99d6517453019d00a831b003fb39c742d9927bbc0020d38e11c695238f4', 'Super Admin', 'super_admin'),
  ('348cde0114f8b90d7d6dc5b1e6aba63e96f3d76497af0f848b4d0f66f57d4230', 'Admin 1', 'admin'),
  ('3699fba995b0e870947ec0f4b77ebacc308e92cefa0f1a1bbcf85ee1bd476dd8', 'Admin 2', 'admin');

ALTER TABLE IF EXISTS residents ADD COLUMN IF NOT EXISTS approval_email_key UUID;
