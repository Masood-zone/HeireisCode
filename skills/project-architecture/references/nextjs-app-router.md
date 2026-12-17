# Next.js App Router (full-stack)

Modelled on the user's welfare-management-system. Use `src/` only if the project already does;
otherwise these folders sit at the root.

```
app/
  layout.tsx, page.tsx, globals.css, not-found.tsx, error.tsx
  (auth)/login/page.tsx              ← route groups for areas that share a layout but not a URL prefix
  (auth)/forgot-password/page.tsx
  member/                             ← one folder per role or area
    layout.tsx, error.tsx, not-found.tsx
    dashboard/page.tsx
    programs/[programId]/page.tsx
  organizer/...
  api/
    member/programs/route.ts          ← API mirrors the page areas
    member/programs/[programId]/enroll/route.ts
    auth/[...all]/route.ts
    cron/<job-name>/route.ts
  generated/prisma/                   ← Prisma output, never edited by hand
components/
  ui/                                 ← shadcn/ui primitives (button.tsx, card.tsx…)
  common/                             ← shared app pieces (status-page.tsx, theme-toggle.tsx)
  providers/                          ← providers.tsx, theme-provider.tsx, query-provider.tsx
  dashboard/                          ← shells/nav shared by dashboards
  auth/                               ← login-form.tsx, reset-password-form.tsx
  member/                             ← member-dashboard-content.tsx, member-shell.tsx
  organizer/programs/                 ← sub-folder when an area grows
  home/                               ← landing sections: hero-section.tsx, faq-section.tsx, index.tsx
lib/
  prisma.ts, auth.ts, auth-client.ts, axios.ts, utils.ts
  <area>-api.ts                       ← route-handler helpers per area (requireOrganizer, …)
  paystack/paystack.ts                ← one sub-folder per external provider
  cloudinary/cloudinary-service.ts
services/
  <area>/<topic>.ts                   ← domain logic: services/organizer/programs.ts
  email/<template-name>-email.tsx     ← email templates + email-service.ts
  notifications/<event>-notifications.ts
types/
  index.ts, <area>.ts                 ← types/member.ts, types/super-admin-dashboard.ts
hooks/   stores/                      ← client hooks, client state (zustand)
prisma/
  schema.prisma, migrations/, seed-*.ts
public/                               ← static files, brand/ for logos
AGENTS.md or HIERIES.md               ← structure + commands for agents
.env.example, README.md
```

## Rules
- `page.tsx` stays tiny: it imports and renders `<AreaFeatureContent />` from `components/<area>/`.
  Example: `app/organizer/programs/page.tsx` → `components/organizer/programs/organizer-programs-content.tsx`.
- `route.ts` handlers: auth guard from `lib/<area>-api.ts`, validate with zod, call
  `services/<area>/<topic>.ts`, return `Response.json({ success, message, data })`. Prisma queries
  and business rules go in the service, not the handler.
- Server-only code (prisma, secrets, services) is never imported from a `"use client"` component.
- Component file names carry their area prefix when it helps search: `member-programs-content.tsx`.
- Each area that has pages usually has: `app/<area>/`, `app/api/<area>/`, `components/<area>/`,
  `services/<area>/`, `types/<area>.ts`. Keep the same area name in all of them.
