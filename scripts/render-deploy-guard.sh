#!/usr/bin/env bash
# Decides whether this build's image should ship, and ships it.
#
# The deploy used to run only for the exact tip of main, which loses code silently: a build of an application commit
# that a docs commit, a render.yaml edit or a workflow comment overtakes never deploys, and nothing retries it.
#
# So a build ships when main is this commit, or is built on top of it - unless a build of newer code has already
# finished successfully. That newer build is the newest code there is, and this one must not overwrite it.
#
# Called by .github/workflows/image-build.yml with GITHUB_SHA, GITHUB_REPOSITORY, GITHUB_TOKEN and HOOK set.
set -euo pipefail

: "${GITHUB_SHA:?}" "${GITHUB_REPOSITORY:?}" "${GITHUB_TOKEN:?}"
HOOK="${HOOK:-}"
API="https://api.github.com/repos/${GITHUB_REPOSITORY}"
IMAGE="ghcr.io/johnydeep7/motobas-health-platform"

auth=(-H "Authorization: Bearer ${GITHUB_TOKEN}" -H "Accept: application/vnd.github+json")

# status <base> <head> prints ahead, behind, diverged or identical, the way the compare API sees the two commits.
status() {
  curl -fsS "${auth[@]}" "${API}/compare/$1...$2" | python3 -c 'import sys, json; print(json.load(sys.stdin)["status"])'
}

TIP=$(git ls-remote "https://github.com/${GITHUB_REPOSITORY}.git" refs/heads/main | cut -f1)

if [ "${TIP}" != "${GITHUB_SHA}" ]; then
  how=$(status "${GITHUB_SHA}" "${TIP}")
  if [ "${how}" != "ahead" ] && [ "${how}" != "identical" ]; then
    echo "main is at ${TIP}, which does not contain ${GITHUB_SHA} (${how}). Leaving :main and the site alone."
    exit 0
  fi

  # Newer commits on top of this one. If one of them already built successfully, that build is the newest code.
  newer=$(curl -fsS "${auth[@]}" "${API}/actions/workflows/image-build.yml/runs?branch=main&status=success&per_page=10" \
    | python3 -c "import sys, json; print(' '.join(r['head_sha'] for r in json.load(sys.stdin)['workflow_runs'] if r['head_sha'] != '${GITHUB_SHA}'))")
  for sha in ${newer}; do
    if [ "$(status "${GITHUB_SHA}" "${sha}")" = "ahead" ]; then
      echo "${sha} is newer than ${GITHUB_SHA} and its build already succeeded. Leaving :main and the site alone."
      exit 0
    fi
  done
fi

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
