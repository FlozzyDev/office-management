# Settings

| Route | Permission |
|---|---|
| GET /api/settings | any signed-in user |
| GET /api/settings/owner | view_admin |
| PATCH /api/settings | manage_settings |
| POST, DELETE /api/settings/logo, /api/settings/logomark | manage_settings |
| GET /api/setup/status, GET /api/health | open (no login) |
