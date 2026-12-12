# The retired Docker deployment

These files are the deployment this project does **not** use: a VPS with Docker Compose, Caddy for TLS, and two
hand-built images.

- `Dockerfile.api`, `Dockerfile.web`
- `docker-compose.prod.yml`
- `caddy/Caddyfile`

Nothing references them: no GitHub workflow builds them, no Render service uses them, and the deployment that runs is
`render.yaml`. They were written and syntax-checked but never built or run against a real server (there was no Docker
in the environment they were written in).

They are kept here because the work is real and might be useful if the project ever moves off Render onto its own
server. If that day comes, read them as a starting point and not as instructions: the API now starts through
`scripts/migrate-deploy.mjs`, the web app reads its API base from a different variable name, and `render.yaml` is the
file that describes how the two services actually run today.

For the live deployment see `docs/DEPLOYMENT.md`. `infra/docker-compose.yml` (one level up) is still in use: it is the
local PostgreSQL that `README.md` and `docs/OPERATIONS.md` start for development and for the test suite.
