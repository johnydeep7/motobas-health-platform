import { apiBase } from '../_lib/api-base';

// The merged service's readiness probe (docs/SINGLE-SERVICE.md): Render's health check points here, so the instance is
// only taken into rotation once the site answers *and* the API behind it can reach the database. A probe on
// /api/v1/health alone would pass while the site process was still booting, and Render would send visitors to a port
// with nothing behind it.
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const response = await fetch(`${apiBase}/health`, { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return Response.json({ status: 'api-unhealthy', api: response.status }, { status: 503 });
    return Response.json({ status: 'ok' });
  } catch {
    return Response.json({ status: 'api-unreachable' }, { status: 503 });
  }
}
