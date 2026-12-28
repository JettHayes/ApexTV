const DOUBAN_MIRROR_HOSTS: Record<string, string[]> = {
  'movie.douban.com': ['movie.douban.cmliussss.com', 'movie.douban.cmliussss.net'],
  'm.douban.com': ['m.douban.cmliussss.com', 'm.douban.cmliussss.net'],
};

function buildDoubanCandidateUrls(url: string): string[] {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [url];
  }

  const mirrors = DOUBAN_MIRROR_HOSTS[parsed.hostname];
  if (!mirrors) {
    return [url];
  }

  const mirrorUrls = mirrors.map((host) => {
    const next = new URL(url);
    next.hostname = host;
    return next.toString();
  });

  // Vercel 等海外云函数 IP（尤其是亚太 AWS 东京/新加坡）直连豆瓣官网极易触发 403/418 或挂起超时，
  // 优先走可用镜像，再回退官方直连与备用镜像，兼顾成功率与首屏延迟。
  if (process.env.VERCEL) {
    return [mirrorUrls[0], url, ...mirrorUrls.slice(1)];
  }

  return [url, ...mirrorUrls];
}

async function fetchDoubanJsonOnce<T>(url: string, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(new Error(`请求超时 (${Math.round(timeoutMs / 1000)}s)`)),
    timeoutMs
  );

  const isMobileApi = url.includes('m.douban.') || url.includes('/rexxar/');
  const referer = isMobileApi ? 'https://m.douban.com/' : 'https://movie.douban.com/';
  const origin = isMobileApi ? 'https://m.douban.com' : 'https://movie.douban.com';

  const fetchOptions = {
    signal: controller.signal,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      Referer: referer,
      Accept: 'application/json, text/plain, */*',
      Origin: origin,
    },
  };

  try {
    const response = await fetch(url, fetchOptions);
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

/**
 * 通用的豆瓣数据获取函数（内置官方/镜像多渠道自动容灾）
 * @param url 请求的URL
 * @returns Promise<T> 返回指定类型的数据
 */
export async function fetchDoubanData<T>(url: string): Promise<T> {
  const candidates = buildDoubanCandidateUrls(url);
  const timeoutMs = candidates.length > 1 ? 6000 : 10000;
  let lastError: unknown = null;

  for (const target of candidates) {
    try {
      return await fetchDoubanJsonOnce<T>(target, timeoutMs);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('豆瓣所有可用渠道均请求失败');
}
