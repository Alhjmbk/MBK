INSERT INTO admin_members (email_key, label, role) VALUES
  ('fd75a99d6517453019d00a831b003fb39c742d9927bbc0020d38e11c695238f4', 'Super Admin', 'super_admin'),
  ('348cde0114f8b90d7d6dc5b1e6aba63e96f3d76497af0f848b4d0f66f57d4230', 'Admin 1', 'admin'),
  ('3699fba995b0e870947ec0f4b77ebacc308e92cefa0f1a1bbcf85ee1bd476dd8', 'Admin 2', 'admin')
ON CONFLICT (email_key) DO UPDATE SET label = EXCLUDED.label, role = EXCLUDED.role
WHERE (admin_members.label, admin_members.role) IS DISTINCT FROM (EXCLUDED.label, EXCLUDED.role);
