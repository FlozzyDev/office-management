# People

| Route | Permission or rule |
|---|---|
| GET /api/me | any signed-in user; own record, role, permissions, timezone and today |
| PATCH /api/me | any signed-in user; own name only |
| PATCH /api/me/theme, /api/me/week-start-day | any signed-in user; own record |
| POST /api/me/complete-onboarding | any signed-in user; own record |
| POST /api/me/avatar, POST /api/me/avatar/preset, DELETE /api/me/avatar | any signed-in user; own avatar |
| GET /api/avatar-presets | any signed-in user |
| GET, PUT /api/users/me/favorites | any signed-in user; own favorites |
| GET /api/users/me/following | any signed-in user; own follows |
| PUT /api/users/me/following/:userId | view_users; adds to the caller's own follows |
| DELETE /api/users/me/following/:userId | any signed-in user; removes from the caller's own follows |
| GET /api/users/me/status, /status/range, /status/defaults | any signed-in user; own status |
| PUT /api/users/me/status/defaults, PUT, DELETE /api/users/me/status/:date | any signed-in user; own status |
| GET /api/users/whos-in | view_users; active users only |
| GET /api/users | view_users |
| POST /api/users/batch | any signed-in user; without view_users only id, email, name, avatar and status |
| GET /api/users/email/:email | view_users |
| GET /api/users/:id | view_users, or the caller's own id |
| POST /api/users | manage_users; the role must be one the caller may assign; groups need manage_user_groups |
| PATCH /api/users/:id | manage_users; see the rules below; changing groups needs manage_user_groups |
| DELETE /api/users/:id | manage_users; not yourself, not someone at or above your level, not the last Owner |
| POST /api/users/bulk/suspend, /bulk/delete, /bulk/role | manage_users; yourself and anyone at or above your level are refused per user |
| POST /api/users/bulk/group/add, /bulk/group/remove | manage_user_groups |
| POST /api/users/:id/avatar, POST /:id/avatar/preset, DELETE /:id/avatar | the caller's own id, or manage_users (an Owner's avatar only by an Owner) |
| GET /api/users/import/template | manage_users |
| POST /api/users/import/preview | manage_users; a non-empty `groups` column needs manage_user_groups |
| GET /api/users/import/:id/errors | manage_users; only the preview's creator (404 for anyone else) |
| POST /api/users/import/:id/apply | manage_users; only the preview's creator (404 for anyone else) |
| GET /api/roles, /summaries, /permissions, /:id | manage_users or manage_roles |
| POST /api/roles | manage_roles; only permissions the caller holds |
| PATCH /api/roles/:id | manage_roles; old and new permissions must be within the caller's; system roles keep their name and permissions |
| DELETE /api/roles/:id | manage_roles; not a system role, the default role or a role in use |
| GET /api/user-groups, /summaries, /:id | any signed-in user (booking and map screens show group names) |
| GET /api/user-groups/:id/members | view_users |
| POST, PATCH, DELETE /api/user-groups(/:id) | manage_user_groups |
| POST, PUT /api/user-groups/:id/members, DELETE /:id/members/:userId | manage_user_groups |
| GET /api/user-departments, /:id | view_users |
| POST, PATCH, DELETE /api/user-departments(/:id) | manage_users |
| GET /api/audit-logs | manage_settings |

Rules for changing a user, on every route and in the CSV import:
- Nobody changes their own role, suspends or deletes themselves.
- The last active Owner cannot be demoted, suspended or deleted.
- A role can be given only if it ranks below the caller's (the Owner may give any) and grants nothing the caller lacks. The role a user already holds must also be one the caller could give.
- Only an Owner edits an Owner. The CSV import never changes an Owner and never gives the Owner role.
- A deleted user who still passes Access gets 403 until an admin re-creates the account.

Self-service routes take no user id: the handler always uses the signed-in user, so a member cannot touch anyone else's profile, avatar, status or follows.
