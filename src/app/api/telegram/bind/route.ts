import { NextRequest, NextResponse } from 'next/server';

import {
  createTelegramBindSession,
  getTelegramBinding,
  getTelegramConfig,
  getTelegramConfigProblems,
  getTelegramDeepLink,
} from '@/lib/telegram';
import { requireActiveApiUser } from '@/lib/user-api-auth';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const activeUser = await requireActiveApiUser(request, { bypassCache: true });
  if (activeUser instanceof NextResponse) return activeUser;

  const config = await getTelegramConfig();
  const binding = await getTelegramBinding(activeUser.username);
  const problems = getTelegramConfigProblems(config, 'binding');
  return NextResponse.json({
    enabled: problems.length === 0,
    problems,
    botUsername: config.botUsername.replace(/^@/, ''),
    binding,
  });
}

export async function POST(request: NextRequest) {
  const activeUser = await requireActiveApiUser(request, { bypassCache: true });
  if (activeUser instanceof NextResponse) return activeUser;

  const config = await getTelegramConfig();
  const problems = getTelegramConfigProblems(config, 'binding');
  if (problems.length > 0) {
    return NextResponse.json({
      error: `Telegram 绑定不可用：${problems.join('、')}`,
      config: {
        enabled: config.enabled,
        bindingEnabled: config.bindingEnabled,
        hasBotToken: Boolean(config.botToken),
        hasBotUsername: Boolean(config.botUsername),
        botUsername: config.botUsername || '',
      },
    }, { status: 400 });
  }

  const session = await createTelegramBindSession(activeUser.username);
  const botUsername = config.botUsername.replace(/^@/, '');
  return NextResponse.json({
    code: session.code,
    expiresAt: session.expiresAt,
    botUsername,
    deepLink: getTelegramDeepLink(botUsername, `bind_${session.code}`),
  });
}
