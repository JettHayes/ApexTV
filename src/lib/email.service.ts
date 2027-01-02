import nodemailer from 'nodemailer';

import type { AdminConfig } from './admin.types';
import { renderEmailShell } from './email.templates';

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
}

export class EmailService {
  /**
   * 通过SMTP发送邮件
   */
  static async sendViaSMTP(
    config: NonNullable<AdminConfig['EmailConfig']>['smtp'],
    options: EmailOptions
  ): Promise<void> {
    if (!config) {
      throw new Error('SMTP配置不存在');
    }

    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: config.user,
        pass: config.password,
      },
    });

    await transporter.sendMail({
      from: config.from,
      to: options.to,
      subject: options.subject,
      html: options.html,
    });
  }

  /**
   * 通过Resend API发送邮件
   */
  static async sendViaResend(
    config: NonNullable<AdminConfig['EmailConfig']>['resend'],
    options: EmailOptions
  ): Promise<void> {
    if (!config) {
      throw new Error('Resend配置不存在');
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.from,
        to: options.to,
        subject: options.subject,
        html: options.html,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Resend API错误: ${response.statusText} - ${errorText}`);
    }
  }

  /**
   * 统一发送接口
   */
  static async send(
    emailConfig: AdminConfig['EmailConfig'],
    options: EmailOptions
  ): Promise<void> {
    if (!emailConfig || !emailConfig.enabled) {
      console.log('邮件通知未启用，跳过发送');
      return;
    }

    try {
      if (emailConfig.provider === 'smtp' && emailConfig.smtp) {
        await this.sendViaSMTP(emailConfig.smtp, options);
        console.log(`邮件已通过SMTP发送至: ${options.to}`);
      } else if (emailConfig.provider === 'resend' && emailConfig.resend) {
        await this.sendViaResend(emailConfig.resend, options);
        console.log(`邮件已通过Resend发送至: ${options.to}`);
      } else {
        throw new Error('邮件配置不完整');
      }
    } catch (error) {
      console.error('邮件发送失败:', error);
      throw error;
    }
  }

  /**
   * 发送测试邮件
   */
  static async sendTestEmail(
    emailConfig: AdminConfig['EmailConfig'],
    toEmail: string,
    siteName?: string
  ): Promise<void> {
    const displayName = siteName || 'Apex TV';
    await this.send(emailConfig, {
      to: toEmail,
      subject: `测试邮件 - ${displayName}`,
      html: renderEmailShell({
        title: '📧 测试邮件',
        extraStyles: `.content p {
          color: #333;
          margin: 10px 0;
        }`,
        contentHtml: `<p>这是一封来自 ${displayName} 的测试邮件。</p>
          <p>如果您收到这封邮件，说明邮件配置正确！</p>
          <p style="color: #666;">发送时间: ${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}</p>`,
        footerHtml: `<p>此邮件由 ${displayName} 自动发送</p>`,
      }),
    });
  }
}
