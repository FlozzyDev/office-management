# Google Calendar

Every route needs `manage_settings`. The credentials are Worker secrets (`GOOGLE_SA_KEY`, `GOOGLE_BOT_USER`, optional `GOOGLE_ADMIN_USER` for listing rooms), set with `wrangler secret put`; no route reads or writes them.

| Route | Permission |
|---|---|
| GET /api/admin/google-calendar-sync/status | manage_settings |
| GET /api/admin/google-calendar-sync/resource-calendars | manage_settings |
| PUT /api/admin/google-calendar-sync/spaces/:spaceId/calendar | manage_settings |
| DELETE /api/admin/google-calendar-sync/spaces/:spaceId/calendar | manage_settings |
| POST /api/admin/google-calendar-sync/spaces/:spaceId/calendar/sync | manage_settings |
| POST /api/admin/google-calendar-sync/sync | manage_settings |
| GET /api/admin/google-calendar-sync/spaces/:spaceId/calendar/status | manage_settings |

`test/calendar-routes.test.ts` calls every route above as a plain member and expects 403.
