import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../utils/supabase';

interface AuthUser {
  id: string;
  email?: string;
  name: string;
  role: 'teacher' | 'student' | 'admin';
}

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  signInWithEmail: (email: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isLoading: true,
  theme: 'light',
  toggleTheme: () => {},
  signInWithEmail: async () => null,
  logout: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const urlTheme = new URLSearchParams(window.location.search).get('theme');
    if (urlTheme === 'dark' || urlTheme === 'light') return urlTheme;
    const saved = localStorage.getItem('magrana_escape_theme') || localStorage.getItem('magrana_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('magrana_escape_theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  useEffect(() => {
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'MAGRANA_READY' }, '*');
    }

    const TRUSTED_SSO_ORIGINS = new Set([
      'https://magranaedu.com',
      'https://www.magranaedu.com',
      ...(import.meta.env.DEV ? ['http://localhost:3000', 'http://127.0.0.1:3000'] : []),
    ]);

    const handleMessage = async (event: MessageEvent) => {
      if (!TRUSTED_SSO_ORIGINS.has(event.origin)) return;
      if (event.data?.type === 'MAGRANA_THEME' || event.data?.type === 'MAGRANA_THEME_CHANGE') {
        const nextTheme = event.data?.theme === 'dark' ? 'dark' : 'light';
        setTheme(nextTheme);
      }
      if (event.data?.type === 'MAGRANA_SSO_INIT' && event.data.session) {
        const { access_token, refresh_token, user: ssoUser } = event.data.session;
        try {
          if (access_token && refresh_token) {
            await supabase.auth.setSession({ access_token, refresh_token });
          }
        } catch (err) {
          console.warn('[Escape SSO] setSession error:', err);
        }
        if (ssoUser) {
          setUser({
            id: ssoUser.id,
            email: ssoUser.email,
            name: ssoUser.full_name || ssoUser.name || ssoUser.email?.split('@')[0] || 'Docente',
            role: ssoUser.role || 'teacher',
          });
        }
      }
    };

    window.addEventListener('message', handleMessage);

    const init = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const u = session.user;
          setUser({
            id: u.id,
            email: u.email,
            name: (u.user_metadata?.full_name || u.user_metadata?.name || u.email?.split('@')[0] || 'Docente') as string,
            role: (u.user_metadata?.role as 'teacher' | 'student' | 'admin') || 'teacher',
          });
        }
      } catch (err) {
        console.warn('[Escape Auth] init error:', err);
      } finally {
        setIsLoading(false);
      }
    };

    init();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const u = session.user;
        setUser({
          id: u.id,
          email: u.email,
          name: (u.user_metadata?.full_name || u.user_metadata?.name || u.email?.split('@')[0] || 'Docente') as string,
          role: (u.user_metadata?.role as 'teacher' | 'student' | 'admin') || 'teacher',
        });
      } else {
        setUser(null);
      }
    });

    return () => {
      window.removeEventListener('message', handleMessage);
      sub.subscription.unsubscribe();
    };
  }, []);

  const signInWithEmail = async (email: string, password: string): Promise<string | null> => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return error ? error.message : null;
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, theme, toggleTheme, signInWithEmail, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
