// The merged service's readiness probe (docs/SINGLE-SERVICE.md): Render's health check points here.
//
// It answers 200 as soon as the site process is serving, and touches nothing else: no API call, no database query.
// Render health-checks a running instance every few seconds, so a probe that reached the database would hold the Neon
// compute awake around the clock and spend the whole monthly allowance on health checks alone. The database check
// lives at /api/v1/health, which we call after every deploy and which the post-cutover watch calls hourly.
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ status: 'ok' });
}
