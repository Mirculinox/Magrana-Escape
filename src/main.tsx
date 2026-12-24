import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import * as Sentry from '@sentry/react';
import { MagranaI18nProvider, normalizeLocale, useMagranaI18n, type MagranaLocale } from '@magrana/ui';
import App from './App';
import { ESCAPE_MESSAGES } from './i18n/escapeMessages';
import './index.css';

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function redactPii(text: string): string {
  return String(text || '')
    .replace(EMAIL_REGEX, '[email]')
    .replace(/(access_token|refresh_token|token)=([^&\s]+)/gi, '$1=[redacted]');
}

function resolveEscapeContext() {
  let isIframe = false;
  try {
    isIframe = window.self !== window.top;
  } catch {
    isIframe = true;
  }
  const pathname = window.location.pathname || '/';
  const screenPattern = pathname.replace(UUID_REGEX, ':id').replace(/\/\d{4,8}$/, '/:pin');
  let anonId = 'anon';
  let rawRole = '';
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        const parsed = JSON.parse(localStorage.getItem(k) || '{}');
        const u = parsed?.user || parsed?.currentSession?.user;
        if (u?.id) {
          anonId = `u_${String(u.id).slice(0, 8)}`;
          rawRole = String(u?.user_metadata?.role || '');
          break;
        }
      }
    }
  } catch {
    // ignore
  }
  let roleLabel = 'Usuario';
  if (rawRole === 'teacher' || rawRole === 'admin' || pathname.startsWith('/teacher')) {
    roleLabel = 'Docente';
  } else if (rawRole === 'student' || pathname.startsWith('/play')) {
    roleLabel = 'Alumno';
  } else if (anonId === 'anon') {
    roleLabel = 'Invitado';
  }
  return { anonId, roleLabel, screenLabel: pathname, screenPattern, isIframe };
}

Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN || "https://3fc0655421acc41d7882b1fba68ef7dc@o4511791171502080.ingest.de.sentry.io/4511791179235408",
  sendDefaultPii: false,
  integrations: [Sentry.captureConsoleIntegration({ levels: ['error'] })],
  ignoreErrors: [
    'AuthSessionMissingError',
    /Auth session missing/i,
    /^Load failed$/i,
    /Load failed \(/i,
    /Failed to fetch/i,
    /NetworkError when attempting to fetch resource/i,
    /Importing a module script failed/i,
    /'text\/html' is not a valid JavaScript MIME type/i,
    /ResizeObserver loop/i,
  ],
  denyUrls: [/extensions\//i, /^chrome:\/\//i, /^chrome-extension:\/\//i, /^moz-extension:\/\//i, /^safari-extension:\/\//i],
  tracesSampleRate: 0,
  initialScope: { tags: { app: 'magrana-escape' } },
  beforeSend(event) {
    const ctx = resolveEscapeContext();
    const prefix = `[ESCAPE · ${ctx.roleLabel} · ${ctx.screenLabel}]`;
    event.user = { id: ctx.anonId };
    event.tags = {
      ...event.tags,
      app: 'magrana-escape',
      user_role: ctx.roleLabel,
      screen: ctx.screenPattern,
      display_mode: ctx.isIframe ? 'iframe' : 'standalone',
    };
    let baseMsg = '';
    if (event.exception?.values?.[0]) {
      const ex = event.exception.values[0];
      const cleanVal = redactPii(ex.value || ex.type || 'Error');
      baseMsg = cleanVal;
      if (!cleanVal.startsWith('[')) ex.value = `${prefix} ${cleanVal}`;
    }
    if (event.message) {
      const cleanMsg = redactPii(event.message);
      if (!baseMsg) baseMsg = cleanMsg;
      if (!cleanMsg.startsWith('[')) event.message = `${prefix} ${cleanMsg}`;
    }
    event.fingerprint = ['magrana-escape', ctx.screenPattern, baseMsg.slice(0, 120)];
    return event;
  },
});

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    const key = 'magrana_chunk_reload_at';
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last > 15000) {
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  });
}

let suppressParentLocaleNotify = false;

function EscapeLocaleSync() {
  const { locale, setLocale } = useMagranaI18n();
  const localeRef = React.useRef(locale);
  localeRef.current = locale;

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === window) return;
      if (event.data?.type === 'MAGRANA_LOCALE_CHANGE' || event.data?.type === 'MAGRANA_SSO_INIT') {
        const next = normalizeLocale(event.data?.locale);
        if (next && next !== localeRef.current) {
          suppressParentLocaleNotify = true;
          try {
            setLocale(next);
          } finally {
            suppressParentLocaleNotify = false;
          }
        }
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
  if (suppressParentLocaleNotify) return;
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
    <MagranaI18nProvider appMessages={ESCAPE_MESSAGES} onLocaleChange={notifyParentLocale}>
      <EscapeLocaleSync />
      <App />
    </MagranaI18nProvider>
  </React.StrictMode>
);
