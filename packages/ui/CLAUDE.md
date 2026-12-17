# @app/ui

Shared low-level UI primitives (Shadcn/Radix style). Only the smallest cross-app components live here — feature components belong in their consuming app.

## Files

| File | Purpose |
|------|---------|
| `index.ts` | Barrel exports |
| `lib/index.ts` | `cn()` (clsx + tailwind-merge) |
| `components/button.tsx` | `Button`, `buttonVariants`, `ButtonProps` (cva variants) |
| `components/input.tsx` | `Input`, `InputProps` |
| `components/card.tsx` | `Card`, `CardHeader`, `CardFooter`, `CardTitle`, `CardDescription`, `CardContent` |
| `components/select.tsx` | Radix-based `Select` and all sub-parts |

## Exports

- `cn` (className helper)
- `Button`, `buttonVariants`, `ButtonProps`
- `Input`, `InputProps`
- `Card`, `CardHeader`, `CardFooter`, `CardTitle`, `CardDescription`, `CardContent`
- `Select`, `SelectGroup`, `SelectValue`, `SelectTrigger`, `SelectContent`, `SelectLabel`, `SelectItem`, `SelectSeparator`, `SelectScrollUpButton`, `SelectScrollDownButton`

## Dependencies

- `@radix-ui/react-select`, `@radix-ui/react-slot`
- `class-variance-authority`, `clsx`, `tailwind-merge`
- React 19 (peer)

## Notes

- **Keep this package tiny.** Feature components stay in `apps/web`; app-specific design components live in `apps/web/src/components/`.
- Use `cn()` for conditional class merging — don't import `clsx` directly in consumers.
- Tailwind v4 config is shared via `@app/tailwind-config` (in `tooling/`).
- **Design language:** warm and friendly, soft colours and rounded shapes, in keeping with the map art.

## Tests

None.

## Sub-docs

None.
