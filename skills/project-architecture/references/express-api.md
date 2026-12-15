# Express + TypeScript API

Two layouts the user uses. Keep whichever a project already has; for a new project with more
than ~3 resources prefer the **layered** layout; for a small API the **feature-module** layout is fine.
Never mix the two in one project.

## Layered (mini-barbershop-app backend)
```
backend/
  src/
    index.ts / server.ts              ← start the server (listen)
    app.ts                            ← build the express app: middleware, routes, error handler last
    config/
      env.ts                          ← read + validate env once (zod); everything imports from here
      database.ts                     ← db pool / prisma client
      session.ts
    api/
      routes/
        index.ts                      ← mounts every <feature>-routes.ts under /api
        appointment-routes.ts
      controllers/
        appointment-controller.ts     ← RequestHandler per action, no try/catch
    services/
      appointment-service.ts          ← domain rules; exports `appointmentService` object
    db/
      repositories/
        appointment-repository.ts     ← SQL / Prisma queries only
    middlewares/
      authenticate.ts, error-handler.ts, not-found.ts
    types/
      appointment.ts, api.ts, express-session.d.ts
    utils/
      api-error.ts, api-response.ts, parse-id.ts, validation.ts
    scripts/
      seed-admin.ts
  database/   (raw SQL: schema.sql, seed.sql)  or  prisma/ (schema.prisma, migrations/)
  tests/
    <area>.test.ts
  package.json, tsconfig.json, eslint.config.js, .env.example
```

## Feature modules (tidb-prisma-blog backend)
```
backend/
  src/
    server.ts, app.ts
    config/        env.ts
    lib/           prisma.ts, auth.ts          ← infra clients live INSIDE src
    modules/
      blog/
        blog.route.ts, blog.controller.ts, blog.service.ts, blog.schema.ts
      comment/ …   tag/ …                        ← every module has the same set of files
    middleware/    auth.middleware.ts, error.middleware.ts
    utils/         app-error.ts, api-response.ts, parse-id.ts
    types/         express.d.ts
  prisma/          schema.prisma, migrations/
  generated/prisma/                              ← single Prisma output, git-ignored
  prisma.config.ts
```

## Rules
- Request flow: route → controller → service → repository/prisma. Controllers never query the DB.
- Responses always `{ success, message, data? }` via one helper; errors via one `AppError`/`ApiError`
  class and one central error middleware, registered last.
- Validation (zod) in the controller or a validation middleware, with schemas in the module's
  `*.schema.ts` (or `utils/validation.ts` + `types/<feature>.ts` in the layered layout).
- Env vars are read in one place (`config/env.ts`) and validated at startup.
- Keep `lib/`, `config/` etc. inside `src/` so `tsconfig` `rootDir` and builds are simple.
- Tests in `tests/` (or `*.test.ts` beside the module), named after what they cover.
