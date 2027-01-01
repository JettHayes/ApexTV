import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable no-console,@typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { adminConfigVersion } from '@/lib/admin-config-version';
import { readDocument, validRules } from '@/lib/subscription-merge';
import { configSelfCheck, refineConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { normalizeApiBaseUrl } from '@/lib/url';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return NextResponse.json(
      {
        error: '不支持本地存储进行管理员配置',
      },
      { status: 400 }
    );
  }

  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const username = authInfo.username;

  try {
    // 检查用户权限

    // 仅站长可以修改配置文件
    if (username !== process.env.USERNAME) {
      return NextResponse.json(
        { error: '权限不足，只有站长可以修改配置文件' },
        { status: 401 }
      );
    }

    // 获取请求体
    const body = await request.json();
    const { configFile, subscriptionUrl, autoUpdate, lastCheckTime, proxy } =
      body;

    if (!configFile || typeof configFile !== 'string') {
      return NextResponse.json(
        { error: '配置文件内容不能为空' },
        { status: 400 }
      );
    }

    if (proxy !== undefined && typeof proxy !== 'string') {
      return NextResponse.json(
        { error: '拉取配置代理地址格式错误' },
        { status: 400 }
      );
    }

    // 验证 JSON 格式
    try {
      readDocument(configFile);
    } catch (e) {
      return NextResponse.json(
        {
          error:
            e instanceof Error && !(e instanceof SyntaxError)
              ? e.message
              : '配置文件格式错误，请检查 JSON 语法',
        },
        { status: 400 }
      );
    }

    const revision = request.headers.get('if-match')?.replace(/^"|"$/g, '');
    if (body.localRules !== undefined && !revision) {
      return NextResponse.json(
        { error: '请刷新后再保存订阅规则' },
        { status: 428 }
      );
    }
    if (
      (body.localRules !== undefined && !validRules(body.localRules)) ||
      (subscriptionUrl !== undefined && typeof subscriptionUrl !== 'string') ||
      (autoUpdate !== undefined && typeof autoUpdate !== 'boolean') ||
      (lastCheckTime !== undefined && typeof lastCheckTime !== 'string')
    ) {
      return NextResponse.json({ error: '订阅参数无效' }, { status: 400 });
    }
    const saved = await db.updateAdminConfig((latest) => {
      if (
        revision &&
        adminConfigVersion(configSelfCheck(structuredClone(latest))) !==
          revision
      ) {
        throw new Error('CONFIG_VERSION_CONFLICT');
      }
      latest.ConfigFile = configFile;
      const subscription = (latest.ConfigSubscribtion ??= {
        URL: '',
        AutoUpdate: false,
        LastCheck: '',
      });
      if (subscriptionUrl !== undefined)
        subscription.URL = subscriptionUrl.trim();
      if (autoUpdate !== undefined) subscription.AutoUpdate = autoUpdate;
      if (proxy !== undefined) subscription.Proxy = normalizeApiBaseUrl(proxy);
      if (
        lastCheckTime !== undefined &&
        lastCheckTime !== subscription.LastCheck
      ) {
        subscription.LastCheck = lastCheckTime;
        delete subscription.LastFailure;
      }
      refineConfig(latest, body.localRules);
    });

    // 清除短剧视频源缓存（因为配置文件可能包含新的视频源）
    try {
      const { clearStoredDuanjuSources } = await import('@/lib/duanju');
      await clearStoredDuanjuSources();
      console.log('已清除短剧视频源缓存');
    } catch (error) {
      reportAppError(error, '清除短剧视频源缓存失败');
      // 不影响主流程，继续执行
    }

    return NextResponse.json(
      {
        success: true,
        message: '配置文件更新成功',
      },
      {
        headers: {
          'X-Apex-Revision': adminConfigVersion(
            configSelfCheck(structuredClone(saved))
          ),
        },
      }
    );
  } catch (error) {
    if (error instanceof Error && error.message === 'CONFIG_VERSION_CONFLICT') {
      return NextResponse.json(
        { error: '配置已变化，请刷新并重新核对差异' },
        { status: 409 }
      );
    }
    reportAppError(error, '更新配置文件失败');
    return NextResponse.json(
      {
        ...{
          error: '更新配置文件失败',
          details: (error as Error).message,
        },
        ...appErrorPayload(error, '后台配置服务', 500),
      },
      { status: 500 }
    );
  }
}
