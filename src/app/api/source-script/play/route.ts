import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import {
  isSourceScriptsDisabled,
  parseScriptPlayUrlValue,
  resolveSavedScriptPlayUrl,
  verifyScriptPlaySignature,
} from '@/lib/source-script';

export const runtime = 'nodejs';

/**
 * GET /api/source-script/play?key=xxx&sourceId=xxx&episodeIndex=0&playUrl=base64url&sig=xxx&format=json
 * format=json: 返回 JSON 格式（用于 play 页面）
 * 默认: 返回重定向（用于播放器或外部调用）
 */
export async function GET(request: NextRequest) {
  try {
    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: '未授权' }, { status: 401 });
    }

    if (isSourceScriptsDisabled()) {
      return NextResponse.json({ error: '动态视频源脚本功能已禁用' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const key = searchParams.get('key');
    const sourceId = searchParams.get('sourceId');
    const episodeIndexRaw = searchParams.get('episodeIndex');
    const playUrlEncoded = searchParams.get('playUrl');
    const sig = searchParams.get('sig');
    const format = searchParams.get('format');

    if (!key || !sourceId || !episodeIndexRaw || !playUrlEncoded || !sig) {
      return NextResponse.json({ error: '缺少参数' }, { status: 400 });
    }

    const episodeIndex = Number.parseInt(episodeIndexRaw, 10);
    if (!Number.isInteger(episodeIndex) || episodeIndex < 0) {
      return NextResponse.json({ error: '无效的 episodeIndex' }, { status: 400 });
    }

    const playUrl = parseScriptPlayUrlValue(playUrlEncoded);
    if (!playUrl) {
      return NextResponse.json({ error: '无效的播放地址' }, { status: 400 });
    }

    if (
      !verifyScriptPlaySignature({
        key,
        sourceId,
        episodeIndex,
        playUrl,
        sig,
      })
    ) {
      return NextResponse.json({ error: '播放链接签名无效' }, { status: 403 });
    }

    const result = await resolveSavedScriptPlayUrl({
      key,
      sourceId,
      episodeIndex,
      playUrl,
    });

    if (!result.url || result.url.trim() === '') {
      throw new Error('获取到的播放链接为空');
    }

    if (format === 'json') {
      return NextResponse.json(result);
    }

    let parsedRedirectUrl: URL;
    try {
      parsedRedirectUrl = new URL(result.url.trim());
    } catch {
      return NextResponse.json({ error: '无效的播放目标地址' }, { status: 400 });
    }

    if (
      (parsedRedirectUrl.protocol !== 'http:' &&
        parsedRedirectUrl.protocol !== 'https:') ||
      parsedRedirectUrl.username ||
      parsedRedirectUrl.password
    ) {
      return NextResponse.json({ error: '不允许的播放目标地址' }, { status: 400 });
    }

    return NextResponse.redirect(parsedRedirectUrl.toString());
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
