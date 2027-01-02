import { appErrorPayload, reportAppError } from '@/lib/app-error';
import { NextRequest, NextResponse } from 'next/server';

import type { AdminConfig } from '@/lib/admin.types';
import { requireSiteOwner } from '@/app/api/admin/_owner';
import {
  maskSecretValue,
  restoreEmailSecrets,
} from '@/lib/admin-config-mask';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { EmailService } from '@/lib/email.service';

export const runtime = 'nodejs';

/**
 * GET - 获取邮件配置
 */
export async function GET(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;

  try {
    const adminConfig = await getConfig({ bypassCache: true });
    const emailConfig = adminConfig?.EmailConfig || {
      enabled: false,
      provider: 'smtp' as const,
    };

    // 不返回敏感信息（密码、API Key）
    const safeConfig = {
      enabled: emailConfig.enabled,
      provider: emailConfig.provider,
      smtp: emailConfig.smtp
        ? {
            host: emailConfig.smtp.host,
            port: emailConfig.smtp.port,
            secure: emailConfig.smtp.secure,
            user: emailConfig.smtp.user,
            from: emailConfig.smtp.from,
            password: maskSecretValue(emailConfig.smtp.password || ''),
          }
        : undefined,
      resend: emailConfig.resend
        ? {
            from: emailConfig.resend.from,
            apiKey: maskSecretValue(emailConfig.resend.apiKey || ''),
          }
        : undefined,
    };

    return NextResponse.json(safeConfig);
  } catch (error) {
    reportAppError(error, "获取邮件配置失败");
    return NextResponse.json(
      {...{ error: (error as Error).message }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}

/**
 * POST - 保存邮件配置或发送测试邮件
 */
export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;

  try {
    const body = await request.json();
    const { action, config, testEmail } = body;

    // 发送测试邮件
    if (action === 'test') {
      if (!testEmail) {
        return NextResponse.json(
          { error: '请提供测试邮箱地址' },
          { status: 400 }
        );
      }

      const emailConfig = config as AdminConfig['EmailConfig'];
      if (!emailConfig || !emailConfig.enabled) {
        return NextResponse.json(
          { error: '邮件配置未启用' },
          { status: 400 }
        );
      }

      try {
        const adminConfig = await getConfig({ bypassCache: true });
        const resolvedEmailConfig = restoreEmailSecrets(
          emailConfig,
          adminConfig?.EmailConfig
        )!;
        const siteName = adminConfig?.SiteConfig?.SiteName || 'Apex TV';
        await EmailService.sendTestEmail(
          resolvedEmailConfig,
          testEmail,
          siteName
        );
        return NextResponse.json({ success: true, message: '测试邮件发送成功' });
      } catch (error) {
        reportAppError(error, "发送测试邮件失败");
        return NextResponse.json(
          {...{ error: `发送失败: ${(error as Error).message}` }, ...appErrorPayload(error, "后台配置服务", 500)},
          { status: 500 }
        );
      }
    }

    // 保存邮件配置
    if (action === 'save') {
      const emailConfig = config as AdminConfig['EmailConfig'];
      if (!emailConfig) {
        return NextResponse.json(
          { error: '邮件配置不能为空' },
          { status: 400 }
        );
      }

      // 获取现有配置并先还原未修改的脱敏密钥
      const adminConfig = await getConfig({ bypassCache: true });
      if (!adminConfig) {
        return NextResponse.json(
          { error: '管理员配置不存在' },
          { status: 500 }
        );
      }

      const resolvedEmailConfig = restoreEmailSecrets(
        emailConfig,
        adminConfig.EmailConfig
      )!;

      // 验证配置
      if (resolvedEmailConfig.enabled) {
        if (resolvedEmailConfig.provider === 'smtp') {
          if (
            !resolvedEmailConfig.smtp?.host ||
            !resolvedEmailConfig.smtp?.port ||
            !resolvedEmailConfig.smtp?.user ||
            !resolvedEmailConfig.smtp?.from
          ) {
            return NextResponse.json(
              { error: 'SMTP配置不完整' },
              { status: 400 }
            );
          }
        } else if (resolvedEmailConfig.provider === 'resend') {
          if (
            !resolvedEmailConfig.resend?.apiKey ||
            !resolvedEmailConfig.resend?.from
          ) {
            return NextResponse.json(
              { error: 'Resend配置不完整' },
              { status: 400 }
            );
          }
        }
      }

      // 更新配置
      adminConfig.EmailConfig = resolvedEmailConfig;
      await db.saveAdminConfig(adminConfig);

      return NextResponse.json({ success: true, message: '邮件配置保存成功' });
    }

    return NextResponse.json(
      { error: '无效的操作' },
      { status: 400 }
    );
  } catch (error) {
    reportAppError(error, "处理邮件配置失败");
    return NextResponse.json(
      {...{ error: (error as Error).message }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
