import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Flashlight, Gamepad2, KeyRound, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [pinInput, setPinInput] = useState('');

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim().toUpperCase();
    if (!clean) return;
    navigate(`/play/${clean}`);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-white/10 bg-slate-900/70 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/logo_new.jpg"
              alt="Magrana Logo"
              className="w-10 h-10 rounded-xl object-contain shadow-md"
            />
            <div>
              <span className="font-black text-lg text-white leading-none block">Magrana</span>
              <span className="text-[10px] font-black tracking-widest uppercase text-amber-400">
                ESCAPE
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {user ? (
              <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-bold">
                ✓ {user.name}
              </span>
            ) : (
              <span className="text-xs text-slate-400 font-semibold">Acceso alumnos y docentes</span>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-10 space-y-8">
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950/50 to-slate-900 border border-white/10 p-7 sm:p-10 text-center space-y-6 shadow-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 text-[11px] font-extrabold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            Fase 1 · Motor Jugable + Oscuridad con Linterna + Anti-F12
          </div>
          <div className="space-y-2 max-w-2xl mx-auto">
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
              Escape Rooms temáticos para pensar y repasar en clase
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Habitaciones conectadas, sub-vistas, salas a oscuras con linterna interactiva, candados de palabra y código, tests de temario y modo colaborativo.
            </p>
          </div>

          {/* Entrada rápida por PIN */}
          <form onSubmit={handleJoin} className="max-w-md mx-auto flex gap-2">
            <input
              type="text"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.toUpperCase())}
              placeholder="Introduce PIN de sesión (ej. ESC42A)"
              className="flex-1 px-4 py-3 rounded-2xl bg-slate-950 border border-white/15 font-mono text-sm font-bold uppercase text-white focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>Entrar</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/demo"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm shadow-lg transition"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Probar Demo Interactiva («Apagón en el Laboratorio»)</span>
            </Link>
            <Link
              to="/minigames"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-extrabold text-sm transition"
            >
              <span>🕹️ Probar los 6 Minijuegos Arcade</span>
            </Link>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: Flashlight,
              title: 'Salas a oscuras + Linterna',
              desc: 'Haz de luz interactivo en ratón o táctil que revela textos ocultos sin Photoshop.',
              color: 'text-amber-400',
            },
            {
              icon: KeyRound,
              title: '6 tipos de candados',
              desc: 'Numéricos, palabra sin tildes, test de temario, objeto, direccional y ordenar/emparejar.',
              color: 'text-emerald-400',
            },
            {
              icon: ShieldCheck,
              title: 'Blindado frente a F12',
              desc: 'Soluciones y pistas guardadas en tabla secreta y validadas por RPC en Supabase.',
              color: 'text-sky-400',
            },
            {
              icon: Users,
              title: 'Individual, parejas y colaborativo',
              desc: 'Soporte para 1 PC compartido en pareja y ramas sincronizadas entre toda la clase.',
              color: 'text-fuchsia-400',
            },
          ].map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-2">
                <Icon className={`w-6 h-6 ${f.color}`} />
                <h3 className="text-sm font-black text-white">{f.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
