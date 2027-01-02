/**
 * 检测是否在 Cloudflare 运行时环境中执行（Cloudflare Pages / Workers）。
 */
export function isCloudflareEnvironment(): boolean {
  return (
    process.env.CF_PAGES === '1' || process.env.BUILD_TARGET === 'cloudflare'
  );
}

/**
 * 检测是否在边缘运行时环境中执行（Cloudflare Pages / Workers 或 EdgeOne Pages）。
 */
export function isEdgeRuntimeEnvironment(): boolean {
  return (
    isCloudflareEnvironment() ||
    process.env.EDGEONE_PAGES === '1' ||
    process.env.BUILD_TARGET === 'edgeone'
  );
}
