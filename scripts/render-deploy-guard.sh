#!/usr/bin/env bash
# Decides whether this build's image should ship, and ships it.
#
# The authoritative statement of what is running is the service itself: /api/v1/health reports the commit baked into
# the image it is serving. So a build ships when the live commit is an ancestor of this one - the site is running
# older code, this is newer - and is skipped when this commit is an ancestor of the live one, because the site
# already serves newer code and this build must not overwrite it. The tip of main decides nothing on its own: a
# commit that a docs commit overtook still holds the newest built code, and a commit the tip ran past must not roll
# the site back.
#
# A second signal covers the gap between a deploy firing and the new instance reporting in: if a build of newer code
# has already finished successfully, that build is the newest code there is.
#
# Failures are loud on purpose. A guard that cannot read the live commit must not quietly skip, because a silent skip
# is how code goes missing.
#
# Called by .github/workflows/image-build.yml with GITHUB_SHA, GITHUB_REPOSITORY, GITHUB_TOKEN and HOOK set.
set -euo pipefail

: "${GITHUB_SHA:?}" "${GITHUB_REPOSITORY:?}" "${GITHUB_TOKEN:?}"
HOOK="${HOOK:-}"
API="https://api.github.com/repos/${GITHUB_REPOSITORY}"
IMAGE="ghcr.io/johnydeep7/motobas-health-platform"
HEALTH="https://motobas-web.onrender.com/api/v1/health"

auth=(-H "Authorization: Bearer ${GITHUB_TOKEN}" -H "Accept: application/vnd.github+json")

# status <base> <head> prints ahead, behind, diverged or identical, the way the compare API sees the two commits.
status() {
  curl -fsS "${auth[@]}" "${API}/compare/$1...$2" | python3 -c 'import sys, json; print(json.load(sys.stdin)["status"])'
}

# The commit the site is actually serving. A free instance spins down when idle, so the first request can take a
# minute: retry, then fail the run rather than deploy blind.
live_commit() {
  for attempt in 1 2 3 4 5; do
    body=$(curl -fsS --max-time 25 "${HEALTH}" || true)
    sha=$(printf '%s' "${body}" \
      | python3 -c 'import json,sys; r=json.load(sys.stdin).get("release",""); print(r.split("@",1)[1] if "@" in r else "")' 2>/dev/null || true)
    if [ -n "${sha}" ]; then printf '%s' "${sha}"; return 0; fi
    echo "attempt ${attempt}: the live service has not reported a commit yet" >&2
    sleep 20
  done
  return 1
}

LIVE=$(live_commit) || { echo "::error::could not read the live commit from ${HEALTH}; not deploying blind"; exit 1; }
echo "live commit: ${LIVE}"

if [ "${LIVE}" = "${GITHUB_SHA}" ]; then
  echo "the site already serves ${GITHUB_SHA}; nothing to ship"
  exit 0
fi

how=$(status "${GITHUB_SHA}" "${LIVE}")
# compare/<this commit>.../<live commit>: "behind" means the live commit is behind this one, so this build is newer.
case "${how}" in
  behind) echo "the site serves ${LIVE}, older than ${GITHUB_SHA}: shipping" ;;
  ahead)  echo "the site serves ${LIVE}, newer than ${GITHUB_SHA}: leaving :main and the site alone"; exit 0 ;;
  *)      echo "the site serves ${LIVE}, which neither contains nor is contained by ${GITHUB_SHA} (${how}): leaving :main and the site alone"; exit 0 ;;
esac

# Second signal: a build of newer code that already finished is the newest code there is.
newer=$(curl -fsS "${auth[@]}" "${API}/actions/workflows/image-build.yml/runs?branch=main&status=success&per_page=10" \
  | python3 -c "import sys, json; print(' '.join(r['head_sha'] for r in json.load(sys.stdin)['workflow_runs'] if r['head_sha'] != '${GITHUB_SHA}'))")
for sha in ${newer}; do
  if [ "$(status "${GITHUB_SHA}" "${sha}")" = "ahead" ]; then
    echo "${sha} is newer than ${GITHUB_SHA} and its build already succeeded. Leaving :main and the site alone."
    exit 0
  fi
done

# :main is the moving tag render.yaml names, so a sync deploys whatever it points at. The build pushes only the
# immutable :<sha> tag, and :main moves here, after the checks, so it can only ever move forwards.
docker buildx imagetools create -t "${IMAGE}:main" "${IMAGE}:${GITHUB_SHA}"
echo "moved :main to ${GITHUB_SHA}"

if [ -z "${HOOK}" ]; then
  echo "RENDER_DEPLOY_HOOK_URL is not set; :main names this build and it can be deployed by hand"
  exit 0
fi
echo "deploying ${GITHUB_SHA}"
curl -fsS -X POST "${HOOK}&imgURL=${IMAGE}:${GITHUB_SHA}"
