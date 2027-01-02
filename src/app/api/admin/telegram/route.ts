import { appErrorPayload, reportAppError } from '@/lib/app-error';
import { NextRequest, NextResponse } from 'next/server';

import type { AdminConfig } from '@/lib/admin.types';
import { requireSiteOwner } from '@/app/api/admin/_owner';
import {
  maskSecretValue,
  restoreTelegramSecrets,
} from '@/lib/admin-config-mask';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { getTelegramConfig, sendTelegramMessage, setTelegramBotCommands, setTelegramWebhook, TelegramApiError } from '@/lib/telegram';

export const runtime = 'nodejs';

function maskTelegramConfig(config: AdminConfig['TelegramConfig']) {
  return {
    enabled: config?.enabled || false,
    botToken: maskSecretValue(config?.botToken || ''),
    botUsername: config?.botUsername || '',
    webhookSecret: maskSecretValue(config?.webhookSecret || ''),
    apiProxy: config?.apiProxy || '',
    apiBaseUrl: config?.apiBaseUrl || '',
    loginEnabled: config?.loginEnabled !== false,
    bindingEnabled: config?.bindingEnabled !== false,
    registrationEnabled: config?.registrationEnabled === true,
    notificationsEnabled: config?.notificationsEnabled !== false,
    defaultNotifications: config?.defaultNotifications !== false,
  };
}

export async function GET(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;

  const adminConfig = await getConfig({ bypassCache: true });
  return NextResponse.json(maskTelegramConfig(adminConfig.TelegramConfig));
}

export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;

  const body = await request.json();
  const { action, config, testChatId, webhookUrl, origin } = body;

  if (action === 'set_webhook') {
    const overrideConfig = config as AdminConfig['TelegramConfig'] | undefined;
    const savedConfig = await getTelegramConfig();
    const restoredOverride = restoreTelegramSecrets(overrideConfig, savedConfig);
    const botToken = restoredOverride?.botToken || savedConfig.botToken;
    const secret = restoredOverride?.webhookSecret || savedConfig.webhookSecret;
    const baseOrigin = String(origin || '').trim().replace(/\/$/, '');
    const resolvedWebhookUrl = String(webhookUrl || '').trim() ||
      (baseOrigin && secret ? `${baseOrigin}/api/telegram/webhook/${secret}` : '');

    if (!botToken || !secret || !resolvedWebhookUrl) {
      return NextResponse.json({ error: '缺少 Bot Token、Webhook Secret 或站点地址' }, { status: 400 });
    }

    const apiProxy = restoredOverride?.apiProxy || savedConfig.apiProxy;
    const apiBaseUrl = restoredOverride?.apiBaseUrl || savedConfig.apiBaseUrl;

    try {
      const result = await setTelegramWebhook(botToken, resolvedWebhookUrl, secret, {
        apiProxy,
        apiBaseUrl,
      });
      await setTelegramBotCommands(botToken, { apiProxy, apiBaseUrl });
      return NextResponse.json({ success: true, message: 'Webhook 设置成功', result });
    } catch (error) {
      reportAppError(error, 'Telegram Webhook 设置失败');
      if (error instanceof TelegramApiError) {
        return NextResponse.json(
          {
            ...appErrorPayload(error, '后台配置服务', 502),
            telegram: {
              status: error.status,
              statusText: error.statusText,
              apiProxyEnabled: Boolean(apiProxy),
            },
          },
          { status: 502 }
        );
      }

      return NextResponse.json(
        appErrorPayload(error, '后台配置服务', 502),
        { status: 502 }
      );
    }
  }

  if (action === 'test') {
    if (!testChatId) {
      return NextResponse.json({ error: '请填写测试 Chat ID' }, { status: 400 });
    }

    const overrideConfig = config as AdminConfig['TelegramConfig'] | undefined;
    const savedConfig = await getTelegramConfig();
    const restoredOverride = restoreTelegramSecrets(overrideConfig, savedConfig);
    const botToken = restoredOverride?.botToken || savedConfig.botToken;

    const siteName = (await getConfig({ bypassCache: true })).SiteConfig.SiteName || 'Apex TV';
    await sendTelegramMessage(
      String(testChatId),
      `${siteName} Telegram Bot 测试消息发送成功。`,
      undefined,
      {
        enabled: true,
        botToken,
        botUsername: restoredOverride?.botUsername || savedConfig.botUsername,
        apiProxy: restoredOverride?.apiProxy || savedConfig.apiProxy,
        apiBaseUrl: restoredOverride?.apiBaseUrl || savedConfig.apiBaseUrl,
      }
    );
    return NextResponse.json({ success: true, message: '测试消息发送成功' });
  }

  if (action !== 'save') {
    return NextResponse.json({ error: '无效的操作' }, { status: 400 });
  }

  const telegramConfig = config as AdminConfig['TelegramConfig'];
  if (!telegramConfig) {
    return NextResponse.json({ error: 'Telegram 配置不能为空' }, { status: 400 });
  }

  const adminConfig = await getConfig({ bypassCache: true });
  const resolvedTelegramConfig = restoreTelegramSecrets(
    telegramConfig,
    adminConfig.TelegramConfig
  )!;

  if (
    resolvedTelegramConfig.enabled &&
    (!resolvedTelegramConfig.botToken || !resolvedTelegramConfig.botUsername)
  ) {
    return NextResponse.json({ error: '启用 Telegram 时必须填写 Bot Token 和 Bot 用户名' }, { status: 400 });
  }

  adminConfig.TelegramConfig = resolvedTelegramConfig;
  await db.saveAdminConfig(adminConfig);
  return NextResponse.json({ success: true, message: 'Telegram 配置保存成功' });
}
