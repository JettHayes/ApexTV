import { NextRequest, NextResponse } from 'next/server';

import { CURRENT_VERSION } from '@/lib/version';

export const dynamic = 'force-dynamic';

const DEFAULT_STORAGE_CHECK_TTL_SECONDS = 300;
let lastStorageOkAt = 0;
let pendingStorageCheck: Promise<boolean> | null = null;

function getStorageCheckTtlMs(): number {
  const raw = process.env.HEALTH_STORAGE_CHECK_TTL_SECONDS;
  if (raw !== undefined && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed * 1000;
    }
  }
  return DEFAULT_STORAGE_CHECK_TTL_SECONDS * 1000;
}

async function checkStorageHealth(): Promise<{ ok: boolean; cached: boolean }> {
  const ttlMs = getStorageCheckTtlMs();
  const now = Date.now();
  if (ttlMs > 0 && lastStorageOkAt > 0 && now - lastStorageOkAt < ttlMs) {
    return { ok: true, cached: true };
  }

  if (!pendingStorageCheck) {
    pendingStorageCheck = import('@/lib/db')
      .then(({ db }) => db.pingStorage())
      .then((ok) => {
        if (ok) {
          lastStorageOkAt = Date.now();
        }
        return ok;
      })
      .finally(() => {
        pendingStorageCheck = null;
      });
  }

  const ok = await pendingStorageCheck;
  return { ok, cached: false };
}

function shouldCheckStorage(request: NextRequest): boolean {
  const check = (request.nextUrl.searchParams.get('check') || '').trim().toLowerCase();
  return check === 'redis' || check === 'storage' || check === 'db';
}

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

export async function GET(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  const checkStorage = shouldCheckStorage(request);

  if (!checkStorage) {
    return NextResponse.json(
      {
        ok: true,
        version: CURRENT_VERSION,
        storageType,
        timestamp: Date.now(),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const storageResult = await checkStorageHealth();
    if (!storageResult.ok) {
      return NextResponse.json(
        {
          ok: false,
          version: CURRENT_VERSION,
          storageType,
          storage: 'unavailable',
          timestamp: Date.now(),
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        version: CURRENT_VERSION,
        storageType,
        storage: 'ok',
        storageCheckCached: storageResult.cached,
        timestamp: Date.now(),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        version: CURRENT_VERSION,
        storageType,
        storage: 'error',
        timestamp: Date.now(),
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}

export async function HEAD(request: NextRequest) {
  const response = await GET(request);
  return new NextResponse(null, {
    status: response.status,
    headers: NO_STORE_HEADERS,
  });
}
