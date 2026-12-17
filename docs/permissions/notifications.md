# Notifications

| Route | Permission or rule |
|---|---|
| GET /api/notifications | any signed-in user; only the caller's own in-app notifications, with `unreadCount` |
| GET /api/notifications/unread-count | any signed-in user; own notifications only |
| POST /api/notifications/read-all | any signed-in user; marks only the caller's own |
| POST /api/notifications/:id/read | owner of the notification; 404 for anyone else's |
| POST /api/notifications/:id/dismiss | owner of the notification; 404 for anyone else's |
| GET /api/me/notification-preferences | any signed-in user; own preferences |
| PUT /api/me/notification-preferences | any signed-in user; own preferences |
| PATCH /api/me/notification-preferences/events/:eventType | any signed-in user; own preferences |
| PATCH /api/me/notification-preferences/opt-out | any signed-in user; own preferences |
| GET /api/settings/notification-config | manage_settings |
| PATCH /api/settings/notification-config | manage_settings |

Ownership is enforced in SQL: every statement on "my notifications" filters by the caller's user id, so there is no way to name another user's row. Email and Slack rows are never listed, marked or dismissed.
