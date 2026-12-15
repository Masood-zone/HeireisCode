# React clients (Vite SPA, or Next.js talking to a separate API)

Modelled on the user's mini-barbershop-app frontend. Data fetching uses axios + TanStack Query,
split into three files per feature.

## Vite SPA
```
frontend/
  src/
    main.tsx, App.tsx, index.css
    routes/router.tsx                       ← all routes in one place
    pages/
      auth/login-page.tsx
      admin/appointments/appointments-page.tsx
      admin/appointments/appointment-detail-page.tsx
      admin/appointments/appointment-form-page.tsx
      not-found/not-found-page.tsx
    components/
      ui/                                   ← shadcn primitives
      shared/                               ← page-header.tsx, status-badge.tsx, confirm-dialog.tsx
      layout/app-layout.tsx
    services/api/
      client.ts                             ← axios instance + unwrapResponse
      appointments/
        appointments.api.ts                 ← plain async functions calling the API
        appointments.keys.ts                ← query-key factory
        appointments.queries.ts             ← queryOptions + useQuery/useMutation hooks
    types/
      api.ts, appointment.ts                ← one file per feature
    hooks/   lib/ (query-client.ts, utils.ts)   utils/ (format.ts, api-error.ts)
```

## Next.js frontend for a separate API
Same idea, App Router folders:
```
frontend/src/
  app/                       ← routes only; page.tsx renders a component from components/<feature>/
    blogs/[slug]/page.tsx
  components/
    ui/  shared/  layout/ (navbar.tsx, footer.tsx)
    blogs/blog-card.tsx, blog-list.tsx, blog-detail-content.tsx
  providers/ or components/providers/   ← query-provider.tsx, theme-provider.tsx (pick one home)
  services/api/
    client.ts
    blogs/blogs.api.ts, blogs.keys.ts, blogs.queries.ts
    comments/…
  stores/                    ← zustand: auth-store.ts, ui-store.ts
  types/                     ← blog.ts, comment.ts, api.ts
  lib/                       ← auth-client.ts, utils.ts (infra only, no API calls, no types)
```

## Rules
- Components never call axios directly: they use hooks from `services/api/<feature>/<feature>.queries.ts`.
- Query keys come only from the `.keys.ts` factory; mutations invalidate through it.
- Pages compose; reusable pieces go to `components/shared` (cross-feature) or `components/<feature>`.
- No catch-all `lib/types.ts` or `lib/<feature>-api.ts`; split into `types/<feature>.ts` and
  `services/api/<feature>/`.
- Env for the browser: only `VITE_*` / `NEXT_PUBLIC_*`, read in one place (the API client).
