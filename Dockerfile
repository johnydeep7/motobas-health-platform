# Prebuilt image for the merged Motobas service (site + API in one container).
#
# Why this file exists: Render's free plan meters *builds* (500 pipeline minutes a month) but not pulling an
# image. GitHub Actions builds this file on every push to main and pushes the result to GHCR; Render then
# deploys that image by tag. The app's shape is unchanged - the same start command, the same migrations, the
# same two processes in one container.
#
# The build steps mirror what render.yaml used to run, so the image is what Render built from the same commit:
# npm ci, prisma generate, the API build, then the site build with API_INTERNAL_URL pointing at the loopback
# API the start script brings up.
# Deploy order: the workflow deploys this image only when its commit is still the tip of main, so an older
# build that finishes late cannot roll the site back.
# One build per push, queued behind the last one: see the concurrency group in .github/workflows/image-build.yml.
FROM node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e

# The commit this image was built from, baked in so the running deployment can name it: /api/v1/health reports
# it as the release (sentryRelease() reads GIT_COMMIT), which is how a deploy proves which code is serving.
ARG GIT_COMMIT=""
ENV GIT_COMMIT=${GIT_COMMIT} \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1

WORKDIR /app

# The whole repository in one layer: npm workspaces resolve from the root lockfile, and the site's build reads
# apps/web, packages/contracts and prisma/schema.prisma. .dockerignore keeps node_modules, .next, dist,
# apps/mobile and local env files out of the context.
COPY . .

# prisma generate reads the schema, not a database; the placeholder keeps a config that insists on the
# variable from failing the build. Runtime values come from Render's environment, not the image.
RUN DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build" \
      npm ci --include=dev \
 && DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build" npm run db:generate \
 && npm run build:api \
 && API_INTERNAL_URL=http://127.0.0.1:4000 npm run build:web

# The same start command the Render service used: migrations first (a failing migration exits non-zero and the
# deploy fails, leaving the previous instance serving), then the API on loopback and the site on $PORT.
CMD ["sh", "-c", "node scripts/migrate-deploy.mjs && sh scripts/start-merged.sh"]

# stale-run guard proof: comment-only change, 2026-12-15T01:31:55Z

# newer-app-commit proof: 2026-12-15T01:49:08Z

# live-sha guard proof: 2026-12-15T02:03:35Z
