const TRANSIENT_HTTP_STATUSES = new Set([429, 502, 503, 504, 520, 522, 524]);

/**
 * 判断一次请求失败是否属于网络瞬断、超时或边缘节点临时过载。
 * @param {unknown} err
 * @param {number} [status]
 * @returns {boolean}
 */
export function isTransientFetchError(err, status) {
  if (typeof status === 'number' && TRANSIENT_HTTP_STATUSES.has(status)) {
    return true;
  }
  if (!err || typeof err !== 'object') {
    return false;
  }
  const name = String(err.name || '');
  const msg = String(err.message || '');
  if (name === 'AbortError') {
    return true;
  }
  return (
    name === 'TypeError' ||
    /failed to fetch|load failed|networkerror|network request failed|fetch/i.test(msg)
  );
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 策略实验室 `/api/lab/analyze` 健壮请求封装：
 * 1. 单次请求带 AbortController 超时控制，避免无限挂起；
 * 2. 安全解析响应文本（防止 Cloudflare HTML 错误页触发 res.json() SyntaxError）；
 * 3. 对网络波动（Failed to fetch）、超时或 5xx/52x 边缘过载执行退避重试，并输出清晰中文提示。
 */
export async function fetchLabAnalyze(payload, headers = {}, options = {}) {
  const {
    fetchImpl = globalThis.fetch,
    maxRetries = 2,
    timeoutMs = 45000,
    backoffMs = [700, 1600],
    url = '/api/lab/analyze',
    sleep = defaultSleep,
  } = options;

  const bodyStr = JSON.stringify(payload);

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers,
        body: bodyStr,
        ...(controller ? { signal: controller.signal } : {}),
      });

      const rawText = await res.text();
      let parsed = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }

      if (res.ok && parsed) {
        return parsed;
      }

      if (!res.ok) {
        if (attempt < maxRetries && isTransientFetchError(null, res.status)) {
          const wait = backoffMs[attempt] ?? backoffMs[backoffMs.length - 1] ?? 1000;
          await sleep(wait);
          continue;
        }
        throw new Error(parsed?.detail || `策略优化服务暂时繁忙 (HTTP ${res.status})，请稍后重试`);
      }

      // res.ok 但响应体非合法 JSON（如代理返回异常页面）
      if (attempt < maxRetries) {
        const wait = backoffMs[attempt] ?? backoffMs[backoffMs.length - 1] ?? 1000;
        await sleep(wait);
        continue;
      }
      throw new Error('策略优化返回数据格式异常，请稍后重试');
    } catch (err) {
      if (attempt < maxRetries && isTransientFetchError(err)) {
        const wait = backoffMs[attempt] ?? backoffMs[backoffMs.length - 1] ?? 1000;
        await sleep(wait);
        continue;
      }
      if (isTransientFetchError(err)) {
        const reason = err?.name === 'AbortError' ? '请求超时' : err?.message || 'network error';
        throw new Error(`连接策略引擎超时或网络波动，已自动重试仍未成功，请稍后再试 (${reason})`);
      }
      throw err;
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
    }
  }
}
