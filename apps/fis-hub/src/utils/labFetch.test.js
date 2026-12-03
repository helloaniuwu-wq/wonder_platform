import { describe, expect, it, vi } from 'vitest';
import { resolveRuntimeApiBase } from './apiBase.js';
import { fetchLabAnalyze } from './labFetch.js';

describe('resolveRuntimeApiBase', () => {
  it('uses same-origin /api/* on wonderwisdom.online and fis.wonderwisdom.online', () => {
    expect(resolveRuntimeApiBase('fis.wonderwisdom.online', 'https://wonder-api-worker.helloaniuwu.workers.dev')).toBe('');
    expect(resolveRuntimeApiBase('wonderwisdom.online', 'https://wonder-api-worker.helloaniuwu.workers.dev')).toBe('');
    expect(resolveRuntimeApiBase('www.wonderwisdom.online', 'https://wonder-api-worker.helloaniuwu.workers.dev')).toBe('');
  });

  it('keeps configured API base for pages.dev previews and localhost dev', () => {
    expect(resolveRuntimeApiBase('wonder-fis-hub.pages.dev', 'https://wonder-api-worker.helloaniuwu.workers.dev/')).toBe(
      'https://wonder-api-worker.helloaniuwu.workers.dev'
    );
    expect(resolveRuntimeApiBase('localhost', 'http://localhost:8000/')).toBe('http://localhost:8000');
  });
});

describe('fetchLabAnalyze', () => {
  const sleepZero = vi.fn(async () => {});

  it('retries on TypeError("Failed to fetch") and HTTP 503 HTML response, then resolves on 200 JSON', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('<html>503 Service Unavailable</html>', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ valid_assets: ['SPY'], max_sharpe: { allocations: { SPY: 1 } } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const data = await fetchLabAnalyze({ isins: ['SPY'] }, {}, { fetchImpl: fetchMock, sleep: sleepZero });
    expect(data.valid_assets).toEqual(['SPY']);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not retry on client errors (HTTP 400 / 401)', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: '請選擇至少一項資產進行分析' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await expect(
      fetchLabAnalyze({ isins: [] }, {}, { fetchImpl: fetchMock, sleep: sleepZero })
    ).rejects.toThrow('請選擇至少一項資產進行分析');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('surfaces a friendly Chinese message when transient network failures exhaust retries', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(
      fetchLabAnalyze({ isins: ['SPY'] }, {}, { fetchImpl: fetchMock, maxRetries: 2, sleep: sleepZero })
    ).rejects.toThrow(/连接策略引擎超时或网络波动/);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
