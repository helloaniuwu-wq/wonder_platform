import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { LangProvider } from './i18n/LangContext.jsx'
import { ThemeProvider } from './theme/ThemeContext.jsx'

import { resolveRuntimeApiBase } from './utils/apiBase.js'

// 生产构建由 vite.config.js 保证 VITE_API_BASE_URL 已设置；本地开发默认连本机 `wrangler dev`。
// 若当前位于已绑定同源 /api/* Worker Route 的域名（如 fis.wonderwisdom.online），优先走同源相对路径，
// 避免中国大陆网络对 *.workers.dev 的连接阻断与跨域预检失败。
const CONFIGURED_API_BASE = (import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:8000' : '')).replace(/\/$/, '');
const API_BASE = resolveRuntimeApiBase(
  typeof window !== 'undefined' ? window.location.hostname : '',
  CONFIGURED_API_BASE
);
if (API_BASE) {
  const originalFetch = window.fetch;
  window.fetch = (url, options) => {
    if (typeof url === 'string' && url.startsWith('/api/')) {
      url = `${API_BASE}${url}`;
    }
    return originalFetch(url, options);
  };
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <LangProvider>
        <App />
      </LangProvider>
    </ThemeProvider>
  </StrictMode>,
)
