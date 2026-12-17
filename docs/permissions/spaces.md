# Spaces

Reads need `view_maps`, writes need `manage_spaces`. Nothing here is limited to the user's own records; `viewer-access` answers for the signed-in user.

## Spaces

| Route | Permission |
|---|---|
| GET /api/spaces, /search, /by-place/:placeId, /:id | view_maps |
| GET /api/spaces/by-place/:placeId/viewer-access | view_maps (verdicts are for the caller) |
| GET /api/spaces/:id/deletion-impact | manage_spaces |
| POST /api/spaces | manage_spaces |
| POST /api/spaces/bulk | manage_spaces |
| PATCH /api/spaces/:id | manage_spaces |
| PATCH /api/spaces/:id/reposition | manage_spaces |
| POST, DELETE /api/spaces/:id/image | manage_spaces |
| DELETE /api/spaces/:id | manage_spaces |

## Space types

| Route | Permission |
|---|---|
| GET /api/space-types, /:id | view_maps |

Space types are fixed base data. There are no write routes.

## Space groups

| Route | Permission |
|---|---|
| GET /api/space-groups, /:id, /:id/members | view_maps |
| POST /api/space-groups | manage_spaces |
| PATCH /api/space-groups/:id | manage_spaces |
| DELETE /api/space-groups/:id | manage_spaces |
| POST, PUT /api/space-groups/:id/members | manage_spaces |
| DELETE /api/space-groups/:id/members/:spaceId | manage_spaces |

## Amenities

| Route | Permission |
|---|---|
| GET /api/amenities, /search, /:id | view_maps |
| POST /api/amenities/by-ids | view_maps (a lookup; changes nothing) |
| POST /api/amenities | manage_spaces |
| PATCH /api/amenities/:id | manage_spaces |
| DELETE /api/amenities/:id | manage_spaces |

## QR codes

A code lets its holder check in at the space, so reading one is a management action too.

| Route | Permission |
|---|---|
| GET /api/qr-codes/space/:spaceId | manage_spaces |
| POST /api/qr-codes/bulk | manage_spaces |
| POST /api/qr-codes/space/:spaceId/regenerate | manage_spaces |

## Organization

| Route | Permission |
|---|---|
| GET /api/organization/stats | view_admin |

`test/spaces-permissions.test.ts` calls every route above that is not `view_maps` as a plain member and expects 403.
