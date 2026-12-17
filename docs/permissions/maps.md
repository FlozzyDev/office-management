# Maps

| Route | Permission |
|---|---|
| GET /api/maps/:floorId | view_maps |
| PUT /api/maps/:floorId | manage_places |
| POST /api/maps/:floorId/deletion-impact | manage_places |
| POST /api/maps/:floorId/import | manage_places |
| GET /api/traces/by-place/:placeId | view_maps |
| POST, DELETE /api/traces/by-place/:placeId/floorplan | manage_places |
| GET /api/layouts/by-floor/:floorId/default | view_maps |
| GET /api/floor-objects/by-floor/:floorId | view_maps |
| GET /api/floor-icons/by-floor/:floorId | view_maps |
| GET /api/floor-labels/by-floor/:floorId | view_maps |
| GET /api/space-visual-objects, /:id | view_maps |
| GET /api/object-templates, /:id | view_maps |
| GET /api/icon-templates, /:id | view_maps |
| POST /api/setup/sync-library | manage_organization |
| POST /api/setup/demo | manage_organization |

Library art has no write routes: it is loaded from `library/` by `syncLibrary`. A floor's objects, icons, labels, trace and positions are written only through `PUT /api/maps/:floorId` and the import.
