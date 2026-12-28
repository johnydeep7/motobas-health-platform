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

# status prints ahead, behind, diverged or identical, the way the compare API sees the two commits.
status() {
 curl -fsS "${auth[@]}" "${API}/compare/$1...$2" | python3 -c 'import sys, json; print(json.load(sys.stdin)["status"])'
}

# The commit the site is actually serving.
#
# The site sleeps outside the 10:00-20:00 Cairo keep-awake window, so a deploy at night always finds the free instance
# down. A request to a sleeping instance starts it, and until it is up Render answers 503: that is the site coming back,
# not the site failing. Five minutes (15 x 20s) covers a cold start; only past that is "no answer" a reason to refuse.
live_commit() {
 for attempt in $(seq 1 15); do
 raw=$(curl -sS --max-time 25 -w '\n%{http_code}' "${HEALTH}" 2>/dev/null || true)
 code=$(printf '%s' "${raw}" | tail -n 1)
 body=$(printf '%s' "${raw}" | sed '$d')
 sha=$(printf '%s' "${body}" \
 | python3 -c 'import json,sys; r=json.load(sys.stdin).get("release",""); print(r.split("@",1)[1] if "@" in r else "")' 2>/dev/null || true)
 if [ -n "${sha}" ]; then printf '%s' "${sha}"; return 0; fi
 # One line every fourth attempt: the wait shows in the log without a page of retries.
 if [ $((attempt % 4)) -eq 0 ]; then
 echo "attempt ${attempt}/15 at $(date -u +%H:%M:%SZ): no commit yet (http ${code:-none})" >&2
 fi
 sleep 20
 done
 return 1
}

LIVE=$(live_commit) || { echo "::error::could not read the live commit from ${HEALTH}; not deploying blind"; exit 1; }
echo "live commit: ${LIVE}"

# Every comparison goes through the compare API, never through string equality: /api/v1/health reports the commit the
# way the image was built, as a short sha ("motobas-api@2aa3882"), and comparing that to the 40-character GITHUB_SHA
# silently never matches - which is how run #294 failed after a deploy that had landed.
how=$(status "${GITHUB_SHA}" "${LIVE}")
# compare/.../: "behind" means the live commit is behind this one, so this build is newer.
case "${how}" in
 identical) echo "the site already serves ${GITHUB_SHA}; nothing to ship"; exit 0 ;;
 behind) echo "the site serves ${LIVE}, older than ${GITHUB_SHA}: shipping" ;;
 ahead) echo "the site serves ${LIVE}, newer than ${GITHUB_SHA}: leaving :main and the site alone"; exit 0 ;;
 *) echo "the site serves ${LIVE}, which neither contains nor is contained by ${GITHUB_SHA} (${how}): leaving :main and the site alone"; exit 0 ;;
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

# A recent backup, and a copy that exists rather than a run that looked green.
#
# backup-db.yml exits early - successfully - when a backup for the current UTC day already exists: six of its steps
# report "skipped" and the run still concludes success. A gate that reads the run's conclusion therefore passes with no
# new copy at all, which is how a deploy on 2026-12-28 was cleared by a run that dumped nothing. So this reads the
# run's own steps and requires the dump to have actually run.
#
# The window is the last 24 hours rather than "today": a deploy at 00:30 UTC is exactly when a same-day rule refuses
# for no reason, and a copy taken yesterday evening is still the newest copy there is. Every run in the window is
# checked, not just the newest one, because a scheduled run that skipped concludes success too and would otherwise
# hide the copy that was really taken.
#
# The step is matched on "dump" anywhere in its name, case aside: a rename keeps working, and a run that never
# dumped simply has no such step ("missing"), which is also a refusal.
#
# A failure to read any of this refuses the deploy. A gate that cannot tell whether a copy exists must not wave the
# deploy through: failing closed costs a re-run, failing open costs the database.
recent_backup() {
 local since listing runs run dump jobs
 since=$(date -u -d '24 hours ago' +%Y-%m-%dT%H:%M:%SZ)
 local listing
 if ! listing=$(curl -fsS "${auth[@]}" "${API}/actions/workflows/backup-db.yml/runs?created=%3E%3D${since}&per_page=50"); then
 echo "::error::could not read the backup runs since ${since}; refusing to deploy blind"
 exit 1
 fi
 runs=$(printf '%s' "${listing}" | python3 -c 'import sys, json
print(" ".join(str(r["id"]) for r in json.load(sys.stdin).get("workflow_runs", []) if r.get("conclusion") == "success"))')
 if [ -z "${runs}" ]; then
 echo "::error::no successful backup run since ${since}; refusing to deploy without a copy of the database"
 exit 1
 fi
 for run in ${runs}; do
 if ! jobs=$(curl -fsS "${auth[@]}" "${API}/actions/runs/${run}/jobs"); then
 echo "::error::could not read the steps of backup run ${run}; refusing to deploy blind"
 exit 1
 fi
 dump=$(printf '%s' "${jobs}" | python3 -c 'import sys, json
steps = [s for j in json.load(sys.stdin).get("jobs", []) for s in j.get("steps", [])]
dump = [s for s in steps if "dump" in s.get("name", "").lower()]
print(dump[0].get("conclusion", "") if dump else "missing")')
 if [ "${dump}" = "success" ]; then
 echo "backup: run ${run} dumped the database within the last 24 hours"
 return 0
 fi
 echo "backup: run ${run} concluded success but its dump step is ${dump}" >&2
 done
 echo "::error::no backup run since ${since} actually dumped the database; refusing to deploy. Dispatch backup-db.yml with force=true, then deploy again."
 exit 1
}

recent_backup

# :main is the moving tag render.yaml names, so a sync deploys whatever it points at. The build pushes only the
# immutable : tag, and :main moves here, after the checks, so it can only ever move forwards.
docker buildx imagetools create -t "${IMAGE}:main" "${IMAGE}:${GITHUB_SHA}"
echo "moved :main to ${GITHUB_SHA}"

if [ -z "${HOOK}" ]; then
 echo "RENDER_DEPLOY_HOOK_URL is not set; :main names this build and it can be deployed by hand"
 exit 0
fi
echo "deploying ${GITHUB_SHA}"
curl -fsS -X POST "${HOOK}&imgURL=${IMAGE}:${GITHUB_SHA}"

# A deploy that fired is not a deploy that landed: the hook only starts one, and the instance still has to pull the
# image, start, pass Render's health check and report in. A deploy that fails after the hook used to leave this run
# green while the site kept serving yesterday's code (e49d362, 2026-12-25), so the run is not done until the site says
# it serves this commit. Six minutes, every 20 seconds: a good deploy here takes two to four.
EXPECTED="${GITHUB_SHA}"
attempts=0
last=""
while [ "${attempts}" -lt 18 ]; do
 sleep 20
 attempts=$((attempts + 1))
 raw=$(curl -sS --max-time 25 -w '\n%{http_code}' "${HEALTH}" 2>/dev/null || true)
 body=$(printf '%s' "${raw}" | sed '$d')
 last=$(printf '%s' "${body}" \
 | python3 -c 'import json,sys; r=json.load(sys.stdin).get("release",""); print(r.split("@",1)[1] if "@" in r else "")' 2>/dev/null || true)
 if [ -z "${last}" ]; then
 continue
 fi
 # Same rule here: compare through the API, because the release string carries a short sha.
 how=$(status "${EXPECTED}" "${last}" || echo unknown)
 if [ "${how}" = "identical" ]; then
 echo "live: the site serves ${EXPECTED} (check ${attempts})"
 exit 0
 fi
 # A newer deploy that already landed: the site serves code that contains this build, which is not this run's failure.
 if [ "${how}" = "ahead" ]; then
 echo "live: the site serves ${last}, newer than ${EXPECTED}; nothing to verify (check ${attempts})"
 exit 0
 fi
 # "behind" is the old instance still answering while the new one starts: keep waiting.
 if [ "${how}" = "behind" ]; then
 continue
 fi
 # Anything else (diverged, or a release the API cannot resolve) is only a failure when the release is not a commit in
 # main's history at all: waiting cannot fix a site that serves code which never came through main.
 how_main=$(status "main" "${last}" || echo unknown)
 case "${how_main}" in
 identical|behind) ;;
 *)
 echo "::error::deploy not verified: expected ${EXPECTED}, the site reports release ${last}, which is not in main's history (${how_main}), after ${attempts} checks"
 exit 1
 ;;
 esac
done
echo "::error::deploy not verified: expected ${EXPECTED}, the site still reports ${last:-nothing} after ${attempts} checks (6 minutes)"
exit 1
