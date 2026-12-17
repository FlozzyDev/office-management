# Places

| Route | Permission |
|---|---|
| GET /api/places, /:id, /:id/children, /:id/hierarchy, /:id/working-hours | view_maps |
| POST /api/places | manage_places |
| PATCH /api/places/:id | manage_places |
| POST, DELETE /api/places/:id/image | manage_places |
| PUT /api/places/:id/working-hours | manage_places |
| POST /api/places/:id/exceptions, DELETE /api/places/:id/exceptions/:date | manage_places |
| PATCH /api/places/:id/reposition | manage_places |
| DELETE /api/places/:id | manage_places |
| GET /api/files/* | any signed-in user |
| GET /api/me | any signed-in user |
