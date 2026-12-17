# @app/core-domain

Zod schemas and the TypeScript types inferred from them, shared by the Worker and the web app. No business logic, no database access, no I/O: only schemas, types and a few pure helpers.

## Files

| Path | Contents |
|------|----------|
| `index.ts` | Re-exports everything below |
| `entities/` | One file per entity (users and roles, places and spaces, maps, reservations, notifications) |
| `interfaces/` | Repository interfaces (`user-repository`, `place-repository`) |
| `constants/` | Object themes and the allowed space group colours |
| `qr-token.ts` | QR check-in token schemas and helpers |
| `booking-capacity.ts` | Pure slot counting: `peakConcurrency(intervals, window)` (most intervals in force at once inside a window; half-open, so touching ones do not overlap) and `openSlots(slots, used)` (never negative). Used by the Worker's capacity check and by `@app/map-core` availability |

## Key exports

- **Permissions (`entities/permission.ts`):** `PERMISSIONS` (the source of truth), `Permission`, `PERMISSION_META`, `PERMISSION_CATEGORIES`, `DEFAULT_ROLE_PERMISSIONS` for the system roles (Owner, Organization Admin, Site Manager, Member, Visitor, Attendee Only), `ROLE_HIERARCHY`, `canAssignRole(assigner, target)`.
- **Booking policies (`entities/booking-policy.ts`):** `BookingPolicyFieldsSchema`, `BOOKING_POLICY_DEFAULTS`, `mergeBookingPolicies(...policies)` (later overrides earlier). Per-person daily limits are not policy: they live on the user (`booking_allowances`, space type id to a daily maximum; absent means unlimited, 0 means not allowed).
- **Working hours (`entities/working-hours.ts`):** `DEFAULT_WEEKLY_SCHEDULE`, `isOpenOnDate()`, `getHoursForDate()`, `getEffectiveSchedule()`, `getEffectiveTimezone()`, `getEffectiveExceptions()` and date-string helpers.
- **Space types (`entities/space-type.ts`):** six fixed types; `category` is the identity used for tabs, colours and rules. Areas (`aoi`) are never bookable.

## Schema pattern

```typescript
export const EntitySchema = z.object({ ... });
export type Entity = z.infer<typeof EntitySchema>;
export const CreateEntityInputSchema = EntitySchema.omit({ _id: true, createdAt: true, ... });
export const UpdateEntityInputSchema = CreateEntityInputSchema.partial();
```

## Rules

- `zod` is the only dependency.
- Helpers stay pure: no async, no database, no environment reads.
- Adding an entity: schema here, export it from `entities/index.ts`, then the table in `apps/worker/src/db/schema.ts`, a repo, and a route.

## Tests

`pnpm --filter @app/core-domain test` runs `__tests__/`.
