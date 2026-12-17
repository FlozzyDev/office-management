# API endpoints used by the web app

Every request `apps/web` makes to the Worker. All calls go through `fetchApi` / `apiFetch` in `apps/web/src/lib/api/client.ts` (same origin, `credentials: "same-origin"`), except where the table says otherwise. Paths are relative to the app origin. `:id`-style segments are ids; `?…` lists the query parameters the client can send.

Client file paths are under `apps/web/src/lib/api/` unless they start with `features/`, `hooks/` or `components/` (then under `apps/web/src/`).

## Session and setup

| Method | Path | Client function (file) | Called from | Note |
|---|---|---|---|---|
| GET | `/api/me` | `meApi.get` (me.ts) | App.tsx, features/profile/MyProfilePage.tsx | Loads the signed-in user, role and permissions. 503 `setup_required` shows the setup page; 403 `account_suspended` shows the suspended page. |
| GET | `/api/me` | `checkSession` (client.ts) | any failed request | Probe after a network error or opaque redirect, sent with `redirect: "manual"`. An opaque redirect or 401 reloads the page (at most once a minute) so Access can sign the user in again. |
| GET | `/api/setup/status` | `meApi.getSetupStatus` (me.ts) | hooks/useSetupStatus.ts | Must answer before login is configured. Read by the setup page, Slack and Google Calendar settings, notification settings and preferences, and the space editor. |
| PATCH | `/api/me` | `profileApi.update` (users.ts) | features/profile/components/* | Name, week start day, default site and building. |
| POST | `/api/me/avatar` | `profileApi.uploadAvatar` (users.ts) | features/users/components/shared/AvatarPickerModal.tsx | Multipart `file`, resized in the browser to 256 px. |
| DELETE | `/api/me/avatar` | `profileApi.deleteAvatar` (users.ts) | same | |
| POST | `/api/me/avatar/preset` | `profileApi.setAvatarPreset` (users.ts) | same | |
| GET | `/api/me/notification-preferences` | `profileApi.getNotificationPreferences` (users.ts) | features/profile/NotificationPreferencesSection.tsx | |
| PUT | `/api/me/notification-preferences` | `profileApi.updateNotificationPreferences` (users.ts) | same | Reminder minutes. |
| PATCH | `/api/me/notification-preferences/events/:eventType` | `profileApi.updateEventPreference` (users.ts) | same | `{ enabled?, channels? }` |
| PATCH | `/api/me/notification-preferences/opt-out` | `profileApi.toggleGlobalOptOut` (users.ts) | same | |

Not API calls: the logout link goes to `/cdn-cgi/access/logout` (Cloudflare Access). Image URLs returned by the API (avatars, logos, floor plans, space and place pictures) are loaded as plain `<img>` / texture requests.

## Settings

| Method | Path | Client function (file) | Called from | Note |
|---|---|---|---|---|
| GET | `/api/settings` | `settingsApi.get` (settings.ts) | hooks/useSettings.ts | Name, logo, colours, timezone; open to every signed-in user. |
| PATCH | `/api/settings` | `settingsApi.update` (settings.ts) | features/settings/components/organization/*, features/setup/FirstRunPage.tsx | Includes `setupCompleted` from the first-run page. |
| POST | `/api/settings/logo` | `settingsApi.uploadLogo` (settings.ts) | features/settings/components/organization/OrganizationLogoCard.tsx | Multipart, resized in the browser. |
| DELETE | `/api/settings/logo` | `settingsApi.deleteLogo` (settings.ts) | same | |
| GET | `/api/settings/owner` | `settingsApi.getOwner` (settings.ts) | features/settings/components/organization/OrganizationOwnerCard.tsx | |
| GET | `/api/organization/stats` | `settingsApi.getStats` (settings.ts) | features/settings/components/organization/OrganizationSnapshotSection.tsx | |
| GET | `/api/settings/notification-config` | `settingsApi.getNotificationConfig` (settings.ts) | features/settings/NotificationSettingsPage.tsx, features/profile/NotificationPreferencesSection.tsx | |
| PATCH | `/api/settings/notification-config` | `settingsApi.updateNotificationConfig` (settings.ts) | features/settings/NotificationSettingsPage.tsx | |

## Google Calendar (meeting rooms)

| Method | Path | Client function (file) | Called from | Note |
|---|---|---|---|---|
| GET | `/api/admin/google-calendar-sync/resource-calendars` | `googleCalendarSyncApi.getResourceCalendars` (settings.ts) | features/settings/GoogleCalendarSyncSettingsPage.tsx, features/maps/components/detail/SpaceGoogleCalendarIntegration.tsx | Room calendars to link. |
| PUT | `/api/admin/google-calendar-sync/spaces/:spaceId/calendar` | `googleCalendarSyncApi.linkCalendar` (settings.ts) | features/maps/components/detail/SpaceGoogleCalendarIntegration.tsx | |
| DELETE | `/api/admin/google-calendar-sync/spaces/:spaceId/calendar` | `googleCalendarSyncApi.unlinkCalendar` (settings.ts) | same | |
| POST | `/api/admin/google-calendar-sync/spaces/:spaceId/calendar/sync` | `googleCalendarSyncApi.syncNow` (settings.ts) | same | |
| GET | `/api/admin/google-calendar-sync/spaces/:spaceId/calendar/status` | `googleCalendarSyncApi.getCalendarStatus` (settings.ts) | same | |

## Places, spaces, amenities

| Method | Path | Client function (file) | Called from | Note |
|---|---|---|---|---|
| GET | `/api/places` | `placesApi.list` (places.ts) | hooks/usePlaces.ts, features/profile/components/* | |
| GET | `/api/places?type=` | `placesApi.listByType` (places.ts) | features/setup/FirstRunPage.tsx | |
| GET | `/api/places/:id` | `placesApi.getById` (places.ts) | features/maps/hooks/useMapViewerData.ts | |
| GET | `/api/places/:id/children` | `placesApi.getChildren` (places.ts) | features/maps/components/toolbar/FloorSwitcherDropdown.tsx | |
| GET | `/api/places/:id/hierarchy` | `placesApi.getHierarchy` (places.ts) | features/maps/hooks/useMapViewerData.ts | |
| POST | `/api/places` | `placesApi.create` (places.ts) | features/places/components/modals/CreatePlaceModal.tsx, features/setup/FirstRunPage.tsx | |
| PATCH | `/api/places/:id` | `placesApi.update` (places.ts) | features/places/components/detail/PlaceDetailPanel.tsx, maps settings tabs | Includes booking policy fields. |
| DELETE | `/api/places/:id` | `placesApi.delete` (places.ts) | features/maps/components/detail/MapsDetailPanel.tsx | |
| PATCH | `/api/places/:id/reposition` | `placesApi.reposition` (places.ts) | components/place-hierarchy/PlaceHierarchyTree.tsx | `{ newPosition }` |
| POST | `/api/places/:id/image` | `placesApi.uploadImage` (places.ts) | features/maps/components/detail/settings-tabs/GeneralTab.tsx | Multipart, resized in the browser. |
| DELETE | `/api/places/:id/image` | `placesApi.deleteImage` (places.ts) | same | |
| GET | `/api/places/:id/working-hours` | `placesApi.getWorkingHours` (places.ts) | hooks/useWorkingHours.ts, features/maps/hooks/useMapViewerData.ts | |
| PUT | `/api/places/:id/working-hours` | `placesApi.updateWorkingHours` (places.ts) | features/maps/components/detail/settings-tabs/WorkingHoursTab.tsx | Date exceptions are part of this body. |
| GET | `/api/spaces` | `spacesApi.list` (places.ts) | features/dashboard/UserDashboardPage.tsx, amenity panels | |
| GET | `/api/spaces/by-place/:placeId` | `spacesApi.listByPlace` (places.ts) | features/maps/hooks/useMapViewerData.ts, features/places/* | |
| GET | `/api/spaces/by-place/:placeId/viewer-access?date=` | `spacesApi.getViewerAccess` (places.ts) | features/maps/hooks/useMapViewerData.ts | |
| GET | `/api/spaces/:id` | `spacesApi.getById` (places.ts) | components/reservations/CheckInBanner.tsx, features/checkin/components/SpaceDetailView.tsx, features/places/components/detail/SpaceDetailPanel.tsx | |
| POST | `/api/spaces` | `spacesApi.create` (places.ts) | features/places/components/modals/CreateSpaceModal.tsx | |
| PATCH | `/api/spaces/:id` | `spacesApi.update` (places.ts) | features/maps/components/panels/EditSpacePanel.tsx, features/places/*, features/shared/components/SpaceOwnershipContent.tsx | |
| GET | `/api/spaces/:id/deletion-impact` | `spacesApi.getDeletionImpact` (places.ts) | features/places/components/detail/SpaceDetailsContent.tsx | |
| POST | `/api/spaces/:id/image` | `spacesApi.uploadImage` (places.ts) | EditSpacePanel.tsx, SpaceDetailsContent.tsx | Multipart, resized to 800 px. |
| DELETE | `/api/spaces/:id/image` | `spacesApi.deleteImage` (places.ts) | SpaceDetailsContent.tsx | |
| GET | `/api/space-types` | `spaceTypesApi.list` (places.ts) | hooks/useSpaceTypes.ts, CreateSpaceModal.tsx | |
| GET | `/api/amenities` | `amenitiesApi.list` (places.ts) | hooks/useAmenities.ts and others | |
| GET | `/api/amenities/:id` | `amenitiesApi.getById` (places.ts) | features/places/components/detail/AmenityDetailPanel.tsx | |
| POST | `/api/amenities` | `amenitiesApi.create` (places.ts) | AmenityDetailPanel.tsx, maps AmenitiesTab.tsx | |
| PATCH | `/api/amenities/:id` | `amenitiesApi.update` (places.ts) | same | |
| DELETE | `/api/amenities/:id` | `amenitiesApi.delete` (places.ts) | same | |
| GET | `/api/space-groups?place_id=` | `spaceGroupsApi.listByPlace` (places.ts) | maps EditSpacePanel.tsx, SpaceGroupsContent.tsx, MultiSelectDetailPanel.tsx | |
| POST | `/api/space-groups` | `spaceGroupsApi.create` (places.ts) | SpaceGroupsContent.tsx, maps MultiSelectDetailPanel.tsx | |
| PATCH | `/api/space-groups/:id` | `spaceGroupsApi.update` (places.ts) | SpaceGroupsContent.tsx | |
| DELETE | `/api/space-groups/:id` | `spaceGroupsApi.delete` (places.ts) | SpaceGroupsContent.tsx | |
| POST | `/api/space-groups/:id/members` | `spaceGroupsApi.addMembers` (places.ts) | maps MultiSelectDetailPanel.tsx | `{ spaceIds }` |
| GET | `/api/qr-codes/space/:spaceId` | `qrCodesApi.getForSpace` (qr-codes.ts) | features/maps/components/detail/SpaceQRCodeTab.tsx | SVG markup in the JSON. |
| POST | `/api/qr-codes/space/:spaceId/regenerate` | `qrCodesApi.regenerate` (qr-codes.ts) | same | |

## Maps (viewer and Map Builder)

| Method | Path | Client function (file) | Called from | Note |
|---|---|---|---|---|
| GET | `/api/maps/:floorId` | `mapsApi.get` (maps.ts) | features/maps/hooks/admin-mode/useAdminModeToggle.ts | Whole floor for the builder. |
| PUT | `/api/maps/:floorId` | `mapsApi.save` (maps.ts) | same | The only map write; body is `MapCommitInput`. |
| POST | `/api/maps/:floorId/deletion-impact` | `mapsApi.deletionImpact` (maps.ts) | same | `{ space_ids }` before a save that deletes spaces. |
| POST | `/api/maps/:floorId/import` | `mapsApi.importFile` (maps.ts) | features/maps/components/detail/settings-tabs/MapFileTab.tsx | Body is the parsed map.json. Replaces the whole floor; a 400 has the reasons in `details` (list of strings). Floor settings, Map tab. |
| GET | `/api/traces/by-place/:placeId` | `tracesApi.getByPlaceId` (places.ts) | features/maps/hooks/useMapViewerData.ts, MapsDetailPanel.tsx | |
| POST | `/api/traces/by-place/:placeId/floorplan` | `tracesApi.uploadFloorplan` (places.ts) | features/maps/hooks/useFloorplanUpload.ts | Multipart, resized to 4000 px. |
| DELETE | `/api/traces/by-place/:placeId/floorplan` | `tracesApi.deleteFloorplan` (places.ts) | features/maps/components/panels/function-content/FloorUploadContent.tsx | |
| GET | `/api/layouts/by-floor/:floorId/default` | `layoutsApi.getDefaultForFloor` (maps.ts) | features/maps/hooks/useMapViewerData.ts | |
| GET | `/api/floor-icons/by-floor/:floorId` | `floorIconsApi.listByFloor` (maps.ts) | same | |
| GET | `/api/floor-objects/by-floor/:floorId` | `floorObjectsApi.listByFloor` (maps.ts) | same | |
| GET | `/api/floor-labels/by-floor/:floorId` | `floorLabelsApi.listByFloor` (maps.ts) | same | |
| GET | `/api/space-visual-objects` | `spaceVisualObjectsApi.list` (maps.ts) | same | Map art, read-only. |
| GET | `/api/object-templates` | `objectTemplatesApi.list` (maps.ts) | same | Map art, read-only. |
| GET | `/api/icon-templates` | `iconTemplatesApi.list` (maps.ts) | same | Map art, read-only. |

The viewer refetches the floor's reservations (`GET /api/reservations/by-place/:placeId`) every 30 s in live view; TanStack Query skips the interval while the tab is hidden.

## Reservations and check-in

| Method | Path | Client function (file) | Called from | Note |
|---|---|---|---|---|
| GET | `/api/reservations/by-space/:spaceId?date=&timezone=` | `reservationsApi.getBySpace` (reservations.ts) | features/checkin/components/SpaceDetailView.tsx | |
| GET | `/api/reservations/by-place/:placeId?date=&timezone=` | `reservationsApi.getByPlace` (reservations.ts) | features/maps/hooks/useMapViewerData.ts | Polled, see above. |
| GET | `/api/reservations/my?…` | `reservationsApi.getMy` (reservations.ts) | features/dashboard/UserDashboardPage.tsx, hooks/useCheckInDue.ts | Date range filters. |
| POST | `/api/reservations` | `reservationsApi.create` (reservations.ts) | SingleBookingTab.tsx, features/checkin/components/MobileReservationView.tsx | Single booking. |
| POST | `/api/reservations/multi-day` | `reservationsApi.createMultiDay` (reservations.ts) | MultiDayBookingTab.tsx | |
| PUT | `/api/reservations/:id` | `reservationsApi.update` (reservations.ts) | features/maps/hooks/useReservationEdit.ts | Title, date, times, attendees. |
| DELETE | `/api/reservations/:id` | `reservationsApi.cancel`, `adminReservationsApi.cancel` (reservations.ts) | UserDashboardPage.tsx, useReservationActions.ts, features/reservations/hooks/useReservationDetail.ts | Cancel. |
| POST | `/api/reservations/:id/check-in` | `reservationsApi.checkIn` (reservations.ts) | dashboard, map, admin detail | |
| POST | `/api/reservations/:id/check-out` | `reservationsApi.checkOut` (reservations.ts) | dashboard, map, admin detail | |
| GET | `/api/admin/reservations?…` | `adminReservationsApi.list` (reservations.ts) | features/reservations/ReservationsPage.tsx | Admin table. |
| GET | `/api/admin/reservations/filter-options` | `adminReservationsApi.getFilterOptions` (reservations.ts) | features/reservations/hooks/useReservationDetail.ts | User list for reassign. |
| POST | `/api/admin/reservations/bulk-cancel` | `adminReservationsApi.bulkCancel` (reservations.ts) | features/reservations/components/detail/MultiSelectDetailPanel.tsx | `{ ids }` |
| POST | `/api/admin/reservations/:id/reassign-user` | `adminReservationsApi.reassignUser` (reservations.ts) | useReservationDetail.ts | 409 with `warnings` asks for an override. |
| POST | `/api/qr-checkin/verify` | hooks in features/checkin/hooks/useQRCheckIn.ts | features/checkin/CheckInScanPage.tsx | Calls `fetchApi` directly, not through lib/api. |
| POST | `/api/qr-checkin/verify-select` | same | same | |
| POST | `/api/qr-checkin/info` | same | same | |
| POST | `/api/qr-checkin/short-code` | same | features/checkin/CheckInManualPage.tsx | `{ shortCode }` |

## Daily status, favourites, Who's In

| Method | Path | Client function (file) | Called from | Note |
|---|---|---|---|---|
| GET | `/api/users/me/status/range?start=&end=` | `userStatusApi.getStatusRange` (reservations.ts) | UserDashboardPage.tsx | |
| PUT | `/api/users/me/status/:date` | `userStatusApi.setStatus` (reservations.ts) | same | |
| DELETE | `/api/users/me/status/:date` | `userStatusApi.clearStatus` (reservations.ts) | same | |
| GET | `/api/users/me/status/defaults` | `userStatusApi.getDefaults` (reservations.ts) | UserDashboardPage.tsx, ProfileStatusDefaultsSection.tsx | |
| PUT | `/api/users/me/status/defaults` | `userStatusApi.updateDefaults` (reservations.ts) | ProfileStatusDefaultsSection.tsx | |
| GET | `/api/users/me/favorites` | `userFavoritesApi.get` (users.ts) | features/dashboard/hooks/useUserFavorites.ts | |
| PUT | `/api/users/me/favorites` | `userFavoritesApi.update` (users.ts) | same | |
| GET | `/api/users/whos-in?…` | `whosInApi.get` (users.ts) | features/dashboard/whos-in/hooks/useWhosIn.ts | |
| GET | `/api/users/me/following` | `followingApi.get` (users.ts) | features/dashboard/whos-in/hooks/useFollowing.ts | |
| PUT | `/api/users/me/following/:userId` | `followingApi.follow` (users.ts) | same | |
| DELETE | `/api/users/me/following/:userId` | `followingApi.unfollow` (users.ts) | same | |

## People

| Method | Path | Client function (file) | Called from | Note |
|---|---|---|---|---|
| GET | `/api/users` | `usersApi.list` (users.ts) | user pickers, groups, departments | Unpaginated. |
| GET | `/api/users?…` | `usersApi.listPaginated` (users.ts) | features/users/UsersPage.tsx | page, limit, search, filters. |
| GET | `/api/users?search=` | `usersApi.search` (users.ts) | components/ui/UserSearchCombobox.tsx | |
| GET | `/api/users/:id` | `usersApi.getById` (users.ts) | user detail, map people sections | |
| POST | `/api/users/batch` | `usersApi.getByIds` (users.ts) | map assignments and people sections | `{ ids }` |
| POST | `/api/users` | `usersApi.create` (users.ts) | features/users/components/modals/CreateUserForm.tsx | Pre-creates a person before their first login. |
| PATCH | `/api/users/:id` | `usersApi.update` (users.ts) | UsersPage.tsx, user detail panels | Also used one by one for bulk role and status changes. |
| DELETE | `/api/users/:id` | `usersApi.delete` (users.ts) | user detail, bulk toolbar | |
| POST | `/api/users/:id/avatar` | `usersApi.uploadAvatar` (users.ts) | AvatarPickerModal.tsx | Multipart, 256 px. |
| DELETE | `/api/users/:id/avatar` | `usersApi.deleteAvatar` (users.ts) | same | |
| POST | `/api/users/:id/avatar/preset` | `usersApi.setAvatarPreset` (users.ts) | same | |
| GET | `/api/avatar-presets` | `avatarPresetsApi.list` (users.ts) | features/users/components/shared/DefaultAvatarGallery.tsx | |
| GET | `/api/users/import/template` | `USER_IMPORT_TEMPLATE_URL` (users.ts) | features/users/ImportUsersPage.tsx | Plain download link, not `fetch`. |
| POST | `/api/users/import/preview` | `userImportApi.preview` (users.ts) | features/users/ImportUsersPage.tsx | `{ csv, options: { reactivate, groups_mode, create_departments, create_groups } }`; answers with each row's result and errors before anything is written. |
| POST | `/api/users/import/:id/apply` | `userImportApi.apply` (users.ts) | same | `{ valid_rows_only }`. The page maps `import_has_errors`, `import_stale`, `import_expired` to messages. Errors CSV is built in the browser. |
| GET | `/api/roles` | `rolesApi.list` (users.ts) | hooks/useRoles.ts | |
| GET | `/api/roles/:id` | `rolesApi.getById` (users.ts) | features/users/components/detail/RoleDetailPanel.tsx | |
| POST | `/api/roles` | `rolesApi.create` (users.ts) | RoleFormModal.tsx, RoleDetailPanel.tsx | |
| PATCH | `/api/roles/:id` | `rolesApi.update` (users.ts) | same | |
| DELETE | `/api/roles/:id` | `rolesApi.delete` (users.ts) | RolesPage.tsx, RoleDetailPanel.tsx | |
| GET | `/api/user-groups` | `userGroupsApi.list` (users.ts) | groups views, map assignments | |
| GET | `/api/user-groups/:id` | `userGroupsApi.getById` (users.ts) | GroupDetailPanel.tsx | |
| POST | `/api/user-groups` | `userGroupsApi.create` (users.ts) | GroupFormModal.tsx, GroupDetailPanel.tsx | |
| PATCH | `/api/user-groups/:id` | `userGroupsApi.update` (users.ts) | same | |
| DELETE | `/api/user-groups/:id` | `userGroupsApi.delete` (users.ts) | GroupDetailPanel.tsx | |
| POST | `/api/user-groups/:id/members` | `userGroupsApi.addMembers` (users.ts) | MembersModal.tsx, UsersPage.tsx, users MultiSelectDetailPanel.tsx | `{ userIds }` |
| DELETE | `/api/user-groups/:id/members/:userId` | `userGroupsApi.removeMember` (users.ts) | MembersModal.tsx, GroupDetailPanel.tsx, useUserDetail.ts | |
| GET | `/api/user-departments` | `userDepartmentsApi.list` (users.ts) | departments view, map assignments | |
| GET | `/api/user-departments/:id` | `userDepartmentsApi.getById` (users.ts) | DepartmentDetailPanel.tsx | |
| POST | `/api/user-departments` | `userDepartmentsApi.create` (users.ts) | CreateDepartmentPanel.tsx | |
| PATCH | `/api/user-departments/:id` | `userDepartmentsApi.update` (users.ts) | DepartmentDetailPanel.tsx | |
| DELETE | `/api/user-departments/:id` | `userDepartmentsApi.delete` (users.ts) | DepartmentDetailPanel.tsx | |

## Notifications

| Method | Path | Client function (file) | Called from | Note |
|---|---|---|---|---|
| GET | `/api/notifications?limit=&cursor=&unreadOnly=` | `notificationsApi.getNotifications` (notifications.ts) | features/notifications/NotificationProvider.tsx, NotificationList.tsx | The bell polls every 60 s while the tab is visible and on `visibilitychange`; reads `unreadCount` from the response. |
| POST | `/api/notifications/:id/read` | `notificationsApi.markAsRead` (notifications.ts) | NotificationCenter.tsx | |
| POST | `/api/notifications/read-all` | `notificationsApi.markAllAsRead` (notifications.ts) | same | |
| POST | `/api/notifications/:id/dismiss` | `notificationsApi.dismiss` (notifications.ts) | same | |

## Worker routes the web app does not call

These exist in `apps/worker/src/routes` but nothing in the web app calls them.

- `POST /api/setup/sync-library`, `POST /api/setup/demo`.
- `GET /api/users/import/:id/errors` (the page builds the errors CSV itself).
- `GET /api/audit-logs` (no audit log page in the web app).
- `GET /api/notifications/unread-count` (the list response carries `unreadCount`).
- `POST /api/users/bulk/{suspend,delete,role,group/add,group/remove}` (the users page loops over `PATCH`/`DELETE /api/users/:id` and the group member routes).
- `GET /api/admin/reservations/stats`, `GET /api/admin/reservations/users/search`, `POST /api/admin/reservations/:id/validate-reassign-user`, `DELETE /api/admin/reservations/bulk`, `PATCH /api/admin/reservations/bulk/reassign-space`.
- `GET /api/reservations/:id`, `GET /api/users/me/status`, `GET /api/users/email/:email`, `PATCH /api/me/theme`, `PATCH /api/me/week-start-day`, `POST /api/me/complete-onboarding`.
- `POST /api/places/:id/exceptions`, `DELETE /api/places/:id/exceptions/:date` (exceptions are saved through `PUT …/working-hours`).
- `DELETE /api/spaces/:id`, `POST /api/spaces/bulk`, `PATCH /api/spaces/:id/reposition`, `GET /api/spaces/search`, `GET /api/space-types/:id`, `GET /api/space-groups/:id`, `GET|PUT /api/space-groups/:id/members`, `DELETE /api/space-groups/:id/members/:spaceId`, `GET /api/amenities/search`, `POST /api/amenities/by-ids`, `POST /api/qr-codes/bulk`.
- `GET /api/roles/summaries`, `GET /api/roles/permissions`, `GET /api/user-groups/summaries`, `GET|PUT /api/user-groups/:id/members`, `POST|DELETE /api/settings/logomark`.
