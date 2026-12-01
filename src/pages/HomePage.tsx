import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Flashlight,
  Gamepad2,
  KeyRound,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function HomePage() {
  const { user, theme, toggleTheme } = useAuth();
  const navigate = useNavigate();
  const [pinInput, setPinInput] = useState('');

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim().toUpperCase();
    if (!clean) return;
    navigate(`/play/${clean}`);
  };

  return (
    <div className="min-h-screen mosaic-geometric-bg text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[#D7CFE8] dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/logo_new.jpg"
              alt="Magrana Logo"
              className="w-10 h-10 rounded-xl object-contain shadow-sm border border-[#D7CFE8] dark:border-slate-700"
            />
            <div>
              <span className="font-extrabold text-lg text-slate-900 dark:text-white leading-none block">
                Magrana
              </span>
              <span className="text-[10px] font-extrabold tracking-widest uppercase text-[#6D28D9] dark:text-violet-400">
                ESCAPE
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="p-2 rounded-xl border border-[#D7CFE8] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-[#EAE4F5] dark:hover:bg-slate-700 transition cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              to="/teacher"
              className="px-4 py-2 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold shadow-sm transition"
            >
              {user ? `Panel Docente (${user.name})` : 'Acceso Docentes'}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-10 space-y-8">
        <section className="magrana-card rounded-3xl overflow-hidden shadow-lg">
          {/* Franja vitral Magrana */}
          <div className="h-1.5 w-full bg-gradient-to-r from-[#6D28D9] via-[#C2410C] via-[#B45309] via-[#15803D] to-[#6D28D9]" />

          <div className="p-7 sm:p-10 text-center space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#6D28D9]/10 dark:bg-violet-500/15 border border-[#6D28D9]/25 dark:border-violet-400/30 text-[#6D28D9] dark:text-violet-300 text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              Ecosistema Magrana EDU · Escape Rooms Educativos
            </div>

            <div className="space-y-2.5 max-w-2xl mx-auto">
              <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Escape Rooms temáticos para pensar y repasar en clase
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Habitaciones conectadas, sub-vistas, salas a oscuras con linterna interactiva, candados de palabra y código, tests de temario, minijuegos arcade y modo colaborativo.
              </p>
            </div>

            {/* Entrada rápida por PIN */}
            <form onSubmit={handleJoin} className="max-w-md mx-auto flex gap-2">
              <input
                type="text"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.toUpperCase())}
                placeholder="Introduce PIN de sesión (ej. ESC42A)"
                className="magrana-input flex-1 px-4 py-3 rounded-2xl font-mono text-sm font-bold uppercase"
              />
              <button
                type="submit"
                className="px-5 py-3 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white font-bold text-sm inline-flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0 transition"
              >
                <span>Entrar</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/demo"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#6D28D9] hover:bg-[#0D9488] text-white font-bold text-sm shadow-sm transition"
              >
                <Gamepad2 className="w-4 h-4" />
                <span>Probar Demo («Apagón en el Laboratorio»)</span>
              </Link>
              <Link
                to="/minigames"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl border border-[#D7CFE8] dark:border-slate-700 bg-[#EAE4F5]/60 dark:bg-slate-800 hover:bg-[#EAE4F5] dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-sm transition"
              >
                <span>🕹️ Probar los 6 Minijuegos Arcade</span>
              </Link>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: Flashlight,
              title: 'Salas a oscuras + Linterna',
              desc: 'Haz de luz interactivo en ratón o táctil que revela textos ocultos sin Photoshop.',
              badgeBg: 'bg-[#B45309]/10 text-[#B45309] dark:bg-amber-500/15 dark:text-amber-300',
            },
            {
              icon: KeyRound,
              title: '6 tipos de candados',
              desc: 'Numéricos, palabra sin tildes, test de temario, objeto, direccional y ordenar/emparejar.',
              badgeBg: 'bg-[#15803D]/10 text-[#15803D] dark:bg-emerald-500/15 dark:text-emerald-300',
            },
            {
              icon: ShieldCheck,
              title: 'Blindado frente a F12',
              desc: 'Soluciones y pistas guardadas en tabla secreta y validadas por RPC en Supabase.',
              badgeBg: 'bg-[#6D28D9]/10 text-[#6D28D9] dark:bg-violet-500/15 dark:text-violet-300',
            },
            {
              icon: Users,
              title: 'Individual, parejas y colaborativo',
              desc: 'Soporte para 1 PC compartido en pareja y ramas sincronizadas entre toda la clase.',
              badgeBg: 'bg-[#6D28D9]/10 text-[#6D28D9] dark:bg-violet-500/15 dark:text-violet-300',
            },
          ].map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="magrana-card rounded-2xl p-5 space-y-2.5">
                <div className={`w-10 h-10 rounded-xl inline-flex items-center justify-center ${f.badgeBg}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{f.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
