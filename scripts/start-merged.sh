#!/bin/sh
# The merged service: the API and the site in one Render container, started in a fixed order.
#
# Why one container at all: Render's free plan gives the workspace 750 instance hours a month, and two always-on
# services need about 1488. One service costs half, which is what buys the site a longer awake window.
# docs/SINGLE-SERVICE.md has the arithmetic and the measurements.
#
# The shape, and why it is this shape:
#
#   :$PORT  next start   the site, and the only port Render exposes
#   :4000   the API      loopback only; the site reaches it through its existing /api/v1 rewrite, and server-side
#                        rendering calls it directly through API_INTERNAL_URL
#
# So the browser still talks to one origin, the session cookie stays first-party, the middleware still signs the
# visitor's address and the API still verifies it. Nothing about the trust chain between the two apps changes; they
# are simply in the same container instead of two.
#
# The API starts first and the site waits for it, because the peaks have to be kept apart: measured on this code the
# API reaches ~310 MB while it boots and settles at ~225 MB, the site is 135-160 MB, and the free container has 512 MB.
# Started at the same time, the two peaks add up to ~470 MB; started in order, the worst moment is ~385 MB.
#
# There is deliberately no supervisor process between them: a Node process that only waits and watches costs about
# 57 MB of the same 512, which is the difference between a comfortable fit and a coin toss. Liveness is covered without
# one. If the site dies the container's main process is gone and Render restarts the service; if the API dies the site
# keeps answering but /healthz (the health check path) returns 503, which is what Render restarts an instance for.
set -eu

api_port="${API_PORT:-4000}"
: "${PORT:?PORT must be set: it is the one port Render exposes}"
public_port="$PORT"

# PORT must not reach the API: it reads PORT before API_PORT and would try to bind the public port as well.
unset PORT
API_PORT="$api_port" API_HOST=127.0.0.1 node --max-old-space-size="${API_HEAP_MB:-160}" --max-semi-space-size=8 --optimize-for-size apps/api/dist/main.js &

node scripts/wait-for-url.mjs "http://127.0.0.1:${api_port}/api/v1/health" "${API_READY_TIMEOUT_MS:-240000}"

API_INTERNAL_URL="http://127.0.0.1:${api_port}" exec node --max-old-space-size="${WEB_HEAP_MB:-160}" --max-semi-space-size=4 node_modules/next/dist/bin/next start apps/web -p "$public_port" -H 0.0.0.0
