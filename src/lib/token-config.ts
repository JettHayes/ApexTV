// Token 配置常量
// 这个文件不依赖任何服务端模块，可以在客户端安全使用

export const TOKEN_CONFIG = {
  ACCESS_TOKEN_AGE: 30 * 60 * 1000,               // 30 分钟
  REFRESH_TOKEN_AGE: 60 * 24 * 60 * 60 * 1000,    // 60 天
  RENEWAL_THRESHOLD: 5 * 60 * 1000,               // 剩余 5 分钟时自动续期
};
