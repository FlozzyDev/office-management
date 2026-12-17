# Reservations

Reading bookings on the map needs `view_maps`. Booking needs `book_spaces`, and booking for someone else also needs `book_for_others`. A person may edit, cancel, check in to and check out of their own bookings: ones they organize or created. Attendees may also check in and out. Acting on anyone else's booking needs `manage_reservations`, as do all admin routes.

## Bookings

| Route | Permission | Own records |
|---|---|---|
| GET /api/reservations/by-space/:spaceId | view_maps | |
| GET /api/reservations/by-place/:placeId | view_maps | |
| GET /api/reservations/:id | view_maps | |
| GET /api/reservations/my | any signed-in user | the caller's bookings only |
| POST /api/reservations | book_spaces (+ book_for_others when `organizer_user_id` is someone else) | |
| POST /api/reservations/multi-day | book_spaces (+ book_for_others when `organizer_user_id` is someone else) | |
| PUT /api/reservations/:id | organizer or creator, else manage_reservations; changing space or time also needs book_spaces | checked in the service |
| DELETE /api/reservations/:id | organizer or creator, else manage_reservations | checked in the service |
| POST /api/reservations/:id/check-in | organizer, creator or attendee, else manage_reservations | checked in the service |
| POST /api/reservations/:id/check-out | organizer, creator or attendee, else manage_reservations | checked in the service |

Refusals in the service come back as 403 with `error.code` `EDIT_PERMISSION_DENIED`, `CANCEL_PERMISSION_DENIED`, `CHECK_IN_PERMISSION_DENIED`, `CHECK_OUT_PERMISSION_DENIED` or `DELEGATE_PERMISSION_DENIED`.

## QR check-in

| Route | Permission |
|---|---|
| POST /api/qr-checkin/verify | any signed-in user; checks in the caller's own booking of the scanned space |
| POST /api/qr-checkin/verify-select | any signed-in user; the chosen booking must be on the scanned space and the caller's to check in |
| POST /api/qr-checkin/info | any signed-in user |
| POST /api/qr-checkin/short-code | any signed-in user |

## Admin

| Route | Permission |
|---|---|
| GET /api/admin/reservations | manage_reservations |
| GET /api/admin/reservations/stats | manage_reservations |
| GET /api/admin/reservations/users/search | manage_reservations |
| GET /api/admin/reservations/filter-options | manage_reservations |
| POST /api/admin/reservations/bulk-cancel | manage_reservations |
| PATCH /api/admin/reservations/bulk/reassign-space | manage_reservations |
| DELETE /api/admin/reservations/bulk | manage_reservations |
| POST /api/admin/reservations/:id/validate-reassign-user | manage_reservations |
| POST /api/admin/reservations/:id/reassign-user | manage_reservations |

Tests: `apps/worker/test/reservations-permissions.test.ts` calls every admin route as a member and expects 403, and checks a member can act on their own booking but not on someone else's.
