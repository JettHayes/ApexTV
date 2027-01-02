import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { restoreOPDSSecrets } from '@/lib/admin-config-mask';
import type { AdminConfig } from '@/lib/admin.types';
import { BookSource, BookSourceCapabilities } from '@/lib/book.types';
import { getConfig } from '@/lib/config';
import { legadoClient } from '@/lib/legado.client';
import { opdsClient } from '@/lib/opds.client';

export const runtime = 'nodejs';

interface TestSourceInput {
  id?: string;
  name?: string;
  type?: 'opds' | 'legado';
  url?: string;
  enabled?: boolean;
  authMode?: 'none' | 'basic' | 'header';
  username?: string;
  password?: string;
  headerName?: string;
  headerValue?: string;
  searchTemplate?: string;
  preferFormat?: Array<'epub' | 'pdf'>;
  language?: string;
  legado?: BookSource['legado'];
}

async function detectCapabilitiesFromSource(source: BookSource): Promise<BookSourceCapabilities> {
  if (source.type === 'legado') return legadoClient.detectCapabilitiesFromSource(source);
  try {
    const result = await opdsClient.getCatalogFromSource(source);
    return {
      searchSupported: !!source.searchTemplate || result.searchHref !== undefined,
      catalogSupported: result.navigation.length > 0 || result.entries.length > 0,
      searchMode: result.searchHref ? 'opds' : source.searchTemplate ? 'template' : 'disabled',
      catalogMode: result.navigation.length > 0 ? 'navigation' : result.entries.length > 0 ? 'flat' : 'disabled',
      acquisitionTypes: Array.from(new Set(result.entries.flatMap((item) => item.acquisitionLinks.map((link) => link.type)))),
      lastCheckedAt: Date.now(),
    };
  } catch (error) {
    return {
      searchSupported: !!source.searchTemplate,
      catalogSupported: false,
      searchMode: source.searchTemplate ? 'template' : 'disabled',
      catalogMode: 'disabled',
      acquisitionTypes: [],
      lastCheckedAt: Date.now(),
      lastError: error instanceof Error ? error.message : '测试失败',
    };
  }
}

export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;

  try {
    const body = await request.json();
    const inputSources = (body?.Sources || []) as TestSourceInput[];
    if (!Array.isArray(inputSources) || inputSources.length === 0) {
      return NextResponse.json({ success: false, message: '请至少填写一个电子书源' }, { status: 400 });
    }

    const rawSources: BookSource[] = inputSources
      .filter((item) => item?.url?.trim())
      .map((item, index) => ({
        id: item.id?.trim() || `source_${index + 1}`,
        name: item.name?.trim() || `书源 ${index + 1}`,
        type: item.type || 'opds',
        url: (item.url || '').trim(),
        enabled: item.enabled !== false,
        authMode: item.authMode || 'none',
        username: item.username?.trim() || '',
        password: item.password || '',
        headerName: item.headerName?.trim() || '',
        headerValue: item.headerValue || '',
        searchTemplate: item.searchTemplate?.trim() || '',
        preferFormat: item.preferFormat || ['epub', 'pdf'],
        language: item.language?.trim() || '',
        legado: item.legado,
      }));

    if (rawSources.length === 0) {
      return NextResponse.json({ success: false, message: '没有可测试的有效书源地址' }, { status: 400 });
    }

    const latestConfig = await getConfig({ bypassCache: true });
    const restoredConfig = restoreOPDSSecrets(
      {
        Enabled: true,
        Sources: rawSources as unknown as NonNullable<AdminConfig['OPDSConfig']>['Sources'],
      },
      latestConfig.OPDSConfig
    );
    const sources: BookSource[] = (
      (restoredConfig?.Sources || []) as unknown as BookSource[]
    ).map((item) => ({
      ...item,
      password: item.password || '',
      headerValue: item.headerValue || '',
    }));

    const results = await Promise.all(
      sources.map(async (source) => ({
        id: source.id,
        name: source.name,
        url: source.url,
        capability: await detectCapabilitiesFromSource(source),
      }))
    );

    const successCount = results.filter((item) => item.capability.catalogSupported || item.capability.searchSupported).length;
    return NextResponse.json({
      success: successCount > 0,
      message: `测试完成，${successCount}/${results.length} 个书源可用`,
      results,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : '测试连接失败',
      },
      { status: 400 }
    );
  }
}
