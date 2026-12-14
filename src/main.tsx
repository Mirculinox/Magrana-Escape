import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { MagranaI18nProvider, normalizeLocale, useMagranaI18n, type MagranaLocale } from '@magrana/ui';
import App from './App';
import './index.css';

function EscapeLocaleSync() {
  const { setLocale } = useMagranaI18n();
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'MAGRANA_LOCALE_CHANGE' || event.data?.type === 'MAGRANA_SSO_INIT') {
        const next = normalizeLocale(event.data?.locale);
        if (next) setLocale(next);
      }
    };
    window.addEventListener('message', onMessage);
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'MAGRANA_REQUEST_LOCALE' }, '*');
      }
    } catch {
      // ignore
    }
    return () => window.removeEventListener('message', onMessage);
  }, [setLocale]);
  return null;
}

const notifyParentLocale = (locale: MagranaLocale) => {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'MAGRANA_LOCALE_CHANGE', locale }, '*');
    }
  } catch {
    // ignore
  }
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MagranaI18nProvider onLocaleChange={notifyParentLocale}>
      <EscapeLocaleSync />
      <App />
    </MagranaI18nProvider>
  </React.StrictMode>
);
