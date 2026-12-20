import { demoSnapshot } from '../demo.js';

// The hosted endpoint has no file reader or parameter for switching data sources.
export function GET() {
  return Response.json(demoSnapshot(), { headers: { 'Cache-Control': 'no-store' } });
}

export function HEAD() {
  return new Response(null, { headers: { 'Content-Type': 'application/json' } });
}
