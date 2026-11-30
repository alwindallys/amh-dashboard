-- Local only: turns the dashboard on in amh's registry, for DBeaver. Run connected to amh's database as its owner (amh_owner).
-- amh's .env.local swaps the https origin below for http://127.0.0.1:3100 (AMH_MICROFRONTEND_ORIGINS), so the host stays a placeholder.
-- Production values are set by an administrator in amh, not with this file.
update applications set
  destination = 'https://dashboard.amh.test/',
  callback_url = 'https://dashboard.amh.test/callback',
  oidc_client_id = coalesce(oidc_client_id, 'amh-dev-dashboard'),
  availability = 'available',
  workspace_enabled = true,
  remote_entry = 'https://dashboard.amh.test/remoteEntry.js',
  remote_module = './Application',
  federation_name = 'dashboard',
  version = version + 1
where id = 'dashboard';
