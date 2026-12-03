/**
 * 同源 /api/* 路由白名单：这些域名已挂载 Cloudflare Worker Route (/api/*)，
 * 浏览器端直接走相对路径，避免中国大陆网络对 *.workers.dev 的连接重置与 CORS 预检失败。
 */
export const SAME_ORIGIN_API_HOSTS = new Set([
  'wonderwisdom.online',
  'www.wonderwisdom.online',
  'fis.wonderwisdom.online',
]);

/**
 * 解析当前页面应使用的 API Base URL。
 * @param {string} hostname
 * @param {string} configuredBase
 * @returns {string}
 */
export function resolveRuntimeApiBase(hostname, configuredBase) {
  const host = String(hostname || '').trim().toLowerCase();
  if (SAME_ORIGIN_API_HOSTS.has(host)) {
    return '';
  }
  return String(configuredBase || '').replace(/\/$/, '');
}
