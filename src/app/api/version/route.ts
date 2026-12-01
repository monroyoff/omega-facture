import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function normalizeEtag(val: string | null): string {
  if (!val) return '';
  return val.trim().replace(/^W\//i, '').replace(/^"+|"+$/g, '');
}

/**
 * GET /api/version
 * Endpoint de versionnement anti-fuite avec ETag déterministe :
 * - Si If-None-Match correspond à la version déployée -> HTTP 304 Not Modified (0 octet transféré)
 * - Aucun champ volatil (pas de Date.now() / serverTime)
 */
export async function GET(req: NextRequest) {
  let version =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.BUILD_ID ||
    '';

  let buildTime = Number(process.env.NEXT_PUBLIC_BUILD_TIME || 0);

  if (!version || !buildTime) {
    try {
      const vPath = path.join(process.cwd(), 'public', 'version.json');
      if (fs.existsSync(vPath)) {
        const raw = fs.readFileSync(vPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (!version && parsed.version) version = String(parsed.version);
        if (!buildTime && parsed.buildTime) buildTime = Number(parsed.buildTime);
      }
    } catch {
      if (!version) version = '1.0.9';
    }
  }

  const finalVersion = version || '1.0.9';
  const etagValue = `v-${finalVersion}-${buildTime}`;
  const etag = `"${etagValue}"`;

  const ifNoneMatch = normalizeEtag(req.headers.get('if-none-match'));
  if (ifNoneMatch && ifNoneMatch === etagValue) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': 'public, no-cache, must-revalidate',
        Vary: 'If-None-Match',
      },
    });
  }

  return NextResponse.json(
    {
      version: finalVersion,
      buildTime,
      etag,
    },
    {
      status: 200,
      headers: {
        ETag: etag,
        'Cache-Control': 'public, no-cache, must-revalidate',
        Vary: 'If-None-Match',
      },
    }
  );
}
