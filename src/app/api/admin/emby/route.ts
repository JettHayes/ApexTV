import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { restoreEmbySecrets } from '@/lib/admin-config-mask';
import { getConfig } from '@/lib/config';
import { EmbyClient } from '@/lib/emby.client';
import { clearEmbyCache } from '@/lib/emby-cache';
import { normalizeApiBaseUrl } from '@/lib/url';

export const runtime = 'nodejs';

/**
 * POST /api/admin/emby
 * Emby 配置管理接口
 * - test: 测试 Emby 连接
 * - clearCache: 清除 Emby 缓存
 */
export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;

  try {
    const body = await request.json();
    const {
      action,
      key,
      ServerURL,
      ApiKey,
      Username,
      Password,
      AuthToken,
      embyAuthorizationHeader,
    } = body;

    if (action === 'test') {
      // 测试连接
      if (!ServerURL) {
        return NextResponse.json({ error: '请填写 Emby 服务器地址' }, { status: 400 });
      }

      const latestEmby = (await getConfig({ bypassCache: true })).EmbyConfig;
      const normalizedTargetUrl = normalizeApiBaseUrl(ServerURL);
      const matchedSource =
        (typeof key === 'string' && key.trim()
          ? latestEmby?.Sources?.find((item) => item.key === key.trim())
          : undefined) ??
        latestEmby?.Sources?.find(
          (item) =>
            normalizeApiBaseUrl(item.ServerURL) === normalizedTargetUrl &&
            (!Username || item.Username === Username)
        ) ??
        latestEmby?.Sources?.find(
          (item) => normalizeApiBaseUrl(item.ServerURL) === normalizedTargetUrl
        );

      let resolvedApiKey = ApiKey;
      let resolvedPassword = Password;
      let resolvedAuthToken = AuthToken;
      let resolvedAuthHeader = embyAuthorizationHeader;

      if (matchedSource) {
        const restored = restoreEmbySecrets(
          {
            Sources: [
              {
                key: matchedSource.key,
                name: matchedSource.name,
                enabled: matchedSource.enabled,
                ServerURL,
                ApiKey,
                Username,
                Password,
                AuthToken,
                embyAuthorizationHeader,
              },
            ],
          },
          latestEmby
        );
        const restoredSource = restored?.Sources?.[0];
        resolvedApiKey = restoredSource?.ApiKey;
        resolvedPassword = restoredSource?.Password;
        resolvedAuthToken = restoredSource?.AuthToken;
        resolvedAuthHeader = restoredSource?.embyAuthorizationHeader;
      } else {
        const legacyMatched =
          latestEmby &&
          (!latestEmby.ServerURL ||
            normalizeApiBaseUrl(latestEmby.ServerURL) === normalizedTargetUrl)
            ? latestEmby
            : undefined;
        const restored = restoreEmbySecrets(
          {
            ServerURL,
            ApiKey,
            Username,
            Password,
            AuthToken,
            embyAuthorizationHeader,
          },
          legacyMatched
        );
        resolvedApiKey = restored?.ApiKey;
        resolvedPassword = restored?.Password;
        resolvedAuthToken = restored?.AuthToken;
        resolvedAuthHeader = restored?.embyAuthorizationHeader;
      }

      if (!resolvedApiKey && !Username) {
        return NextResponse.json(
          { error: '请填写 API Key 或用户名' },
          { status: 400 }
        );
      }

      const testConfig = {
        ServerURL,
        ApiKey: resolvedApiKey,
        Username,
        Password: resolvedPassword,
        AuthToken: resolvedAuthToken,
        embyAuthorizationHeader: resolvedAuthHeader,
      };

      const client = new EmbyClient(testConfig);

      // 如果使用用户名密码，先认证
      if (!resolvedApiKey && Username) {
        try {
          await client.authenticate(Username, resolvedPassword || '');
        } catch (error) {
          return NextResponse.json(
            { success: false, message: 'Emby 认证失败: ' + (error as Error).message },
            { status: 200 }
          );
        }
      }

      // 测试连接
      const isConnected = await client.checkConnectivity();
      if (!isConnected) {
        return NextResponse.json(
          { success: false, message: 'Emby 连接失败，请检查服务器地址和认证信息' },
          { status: 200 }
        );
      }

      return NextResponse.json({
        success: true,
        message: 'Emby 连接测试成功',
      });
    }

    if (action === 'clearCache') {
      // 清除缓存
      const result = clearEmbyCache();
      return NextResponse.json({
        success: true,
        message: `已清除 ${result.cleared} 条 Emby 缓存`,
        cleared: result.cleared,
      });
    }

    return NextResponse.json({ error: '不支持的操作' }, { status: 400 });
  } catch (error) {
    reportAppError(error, "Emby 配置保存失败");
    return NextResponse.json(
      {...{ error: 'Emby 配置保存失败: ' + (error as Error).message }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
