# Prebuilt image for the merged Motobas service (site + API in one container).
#
# Why this file exists: Render's free plan meters *builds* (500 pipeline minutes a month) but not
# pulling an image. Building here in GitHub Actions and letting Render pull the result keeps the
# app's shape identical - the same start command, the same migrations, the same two processes - and
# removes the build from Render's meter entirely.
#
# The build steps mirror render.yaml's buildCommand exactly, so the image is what Render would have
# produced from the same commit: npm ci, prisma generate, the API build, then the site build with
# API_INTERNAL_URL pointing at the loopback API the start script brings up.
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1

WORKDIR /app

# The whole repository in one layer: npm workspaces resolve from the root lockfile, and the site's
# build reads apps/web, packages/contracts and prisma/schema.prisma. .dockerignore keeps
# node_modules, .next, dist, apps/mobile and local env files out of the context.
COPY . .

# prisma generate reads the schema, not a database; the placeholder keeps a config that insists on
# the variable from failing the build. Runtime values come from Render's environment, not the image.
RUN DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build" \
      npm ci --include=dev \
 && DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build" npm run db:generate \
 && npm run build:api \
 && API_INTERNAL_URL=http://127.0.0.1:4000 npm run build:web

# The same start command as the Render service: migrations first (a failing migration exits non-zero
# and the deploy fails, leaving the previous instance serving), then the API on loopback and the site
# on $PORT.
CMD ["sh", "-c", "node scripts/migrate-deploy.mjs && sh scripts/start-merged.sh"]
