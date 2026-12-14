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
import { LanguageSelector, useMagranaI18n, type MagranaLocale } from '@magrana/ui';
import { useAuth } from '../context/AuthContext';

interface EscapeHomeCopy {
  themeLight: string;
  themeDark: string;
  teacherPanel: string;
  teacherAccess: string;
  badge: string;
  title: string;
  subtitle: string;
  pinPlaceholder: string;
  enterBtn: string;
  demoBtn: string;
  minigamesBtn: string;
  features: Array<{ title: string; desc: string }>;
}

const ESCAPE_HOME_COPY: Record<MagranaLocale, EscapeHomeCopy> = {
  es: {
    themeLight: 'Cambiar a modo claro',
    themeDark: 'Cambiar a modo oscuro',
    teacherPanel: 'Panel Docente',
    teacherAccess: 'Acceso Docentes',
    badge: 'Ecosistema Magrana EDU · Escape Rooms Educativos',
    title: 'Escape Rooms temáticos para pensar y repasar en clase',
    subtitle: 'Habitaciones conectadas, sub-vistas, salas a oscuras con linterna interactiva, candados de palabra y código, tests de temario, minijuegos arcade y modo colaborativo.',
    pinPlaceholder: 'Introduce PIN de sesión (ej. ESC42A)',
    enterBtn: 'Entrar',
    demoBtn: 'Probar Demo («Apagón en el Laboratorio»)',
    minigamesBtn: '🕹️ Probar los 8 Minijuegos Arcade',
    features: [
      { title: 'Salas a oscuras + Linterna', desc: 'Haz de luz interactivo en ratón o táctil que revela textos ocultos sin Photoshop.' },
      { title: '6 tipos de candados', desc: 'Numéricos, palabra sin tildes, test de temario, objeto, direccional y ordenar/emparejar.' },
      { title: 'Blindado frente a F12', desc: 'Soluciones y pistas guardadas en tabla secreta y validadas por RPC en Supabase.' },
      { title: 'Individual, parejas y colaborativo', desc: 'Soporte para 1 PC compartido en pareja y ramas sincronizadas entre toda la clase.' },
    ],
  },
  ca: {
    themeLight: 'Canviar a mode clar',
    themeDark: 'Canviar a mode fosc',
    teacherPanel: 'Tauler Docent',
    teacherAccess: 'Accés Docents',
    badge: 'Ecosistema Magrana EDU · Escape Rooms Educatius',
    title: 'Escape Rooms temàtics per pensar i repassar a classe',
    subtitle: 'Habitacions connectades, sub-vistes, sales a les fosques amb llanterna interactiva, cadenats de paraula i codi, tests de temari, minijocs arcade i mode col·laboratiu.',
    pinPlaceholder: 'Introdueix PIN de sessió (ex. ESC42A)',
    enterBtn: 'Entrar',
    demoBtn: 'Provar Demo («Apagada al Laboratori»)',
    minigamesBtn: '🕹️ Provar els 8 Minijocs Arcade',
    features: [
      { title: 'Sales a les fosques + Llanterna', desc: 'Feix de llum interactiu amb ratolí o tàctil que revela textos ocults sense Photoshop.' },
      { title: '6 tipus de cadenats', desc: 'Numèrics, paraula sense accents, test de temari, objecte, direccional i ordenar/emparellar.' },
      { title: 'Blindat davant de F12', desc: 'Solucions i pistes desades en taula secreta i validades per RPC a Supabase.' },
      { title: 'Individual, parelles i col·laboratiu', desc: 'Suport per a 1 PC compartit en parella i branques sincronitzades entre tota la classe.' },
    ],
  },
  va: {
    themeLight: 'Canviar a mode clar',
    themeDark: 'Canviar a mode fosc',
    teacherPanel: 'Tauler Docent',
    teacherAccess: 'Accés Docents',
    badge: 'Ecosistema Magrana EDU · Escape Rooms Educatius',
    title: 'Escape Rooms temàtics per a pensar i repassar en classe',
    subtitle: 'Habitacions connectades, sub-vistes, sales a les fosques amb llanterna interactiva, cadenats de paraula i codi, tests de temari, minijocs arcade i mode col·laboratiu.',
    pinPlaceholder: 'Introdueix PIN de sessió (ex. ESC42A)',
    enterBtn: 'Entrar',
    demoBtn: 'Provar Demo («Apagada en el Laboratori»)',
    minigamesBtn: '🕹️ Provar els 8 Minijocs Arcade',
    features: [
      { title: 'Sales a les fosques + Llanterna', desc: 'Feix de llum interactiu amb ratolí o tàctil que revela textos ocults sense Photoshop.' },
      { title: '6 tipus de cadenats', desc: 'Numèrics, paraula sense accents, test de temari, objecte, direccional i ordenar/emparellar.' },
      { title: 'Blindat enfront de F12', desc: 'Solucions i pistes guardades en taula secreta i validades per RPC en Supabase.' },
      { title: 'Individual, parelles i col·laboratiu', desc: 'Suport per a 1 PC compartit en parella i branques sincronitzades entre tota la classe.' },
    ],
  },
  gl: {
    themeLight: 'Cambiar a modo claro',
    themeDark: 'Cambiar a modo escuro',
    teacherPanel: 'Panel Docente',
    teacherAccess: 'Acceso Docentes',
    badge: 'Ecosistema Magrana EDU · Escape Rooms Educativos',
    title: 'Escape Rooms temáticos para pensar e repasar na clase',
    subtitle: 'Cuartos conectados, sub-vistas, salas ás escuras con lanterna interactiva, cadeados de palabra e código, tests de temario, minixogos arcade e modo colaborativo.',
    pinPlaceholder: 'Introduce PIN de sesión (ex. ESC42A)',
    enterBtn: 'Entrar',
    demoBtn: 'Probar Demo («Apagón no Laboratorio»)',
    minigamesBtn: '🕹️ Probar os 8 Minixogos Arcade',
    features: [
      { title: 'Salas ás escuras + Lanterna', desc: 'Feixe de luz interactivo con rato ou táctil que revela textos ocultos sen Photoshop.' },
      { title: '6 tipos de cadeados', desc: 'Numéricos, palabra sen tiles, test de temario, obxecto, direccional e ordenar/emparellar.' },
      { title: 'Blindado fronte a F12', desc: 'Solucións e pistas gardadas en táboa secreta e validadas por RPC en Supabase.' },
      { title: 'Individual, parellas e colaborativo', desc: 'Soporte para 1 PC compartido en parella e ramas sincronizadas entre toda a clase.' },
    ],
  },
  eu: {
    themeLight: 'Modu argira aldatu',
    themeDark: 'Modu ilunera aldatu',
    teacherPanel: 'Irakasle Panela',
    teacherAccess: 'Irakasleen Sarbidea',
    badge: 'Magrana EDU Ekosistema · Hezkuntza Escape Room-ak',
    title: 'Gelan pentsatzeko eta errepasatzeko Escape Room tematikoak',
    subtitle: 'Konektatutako gelak, gela ilunak linterna interaktiboarekin, hitz eta kode giltzarrapoak, gai-testak, arcade minijokoak eta modu kolaboratiboa.',
    pinPlaceholder: 'Sartu saioaren PINa (adib. ESC42A)',
    enterBtn: 'Sartu',
    demoBtn: 'Probatu Demoa («Itzalaldia Laborategian»)',
    minigamesBtn: '🕹️ Probatu 8 Arcade Minijokoak',
    features: [
      { title: 'Gela ilunak + Linterna', desc: 'Saguarekin edo ukipenarekin ezkutuko testuak agerian uzten dituen argi-sorta.' },
      { title: '6 giltzarrapo mota', desc: 'Zenbakizkoa, hitza, gai-testa, objektua, norabidezkoa eta ordenatu/parekatu.' },
      { title: 'F12-tik babestuta', desc: 'Soluzioak eta pistak taula sekretuan gordeta eta Supabasen RPC bidez balioztatuta.' },
      { title: 'Bakarka, binaka eta taldean', desc: 'Ordenagailu 1 binaka partekatzeko eta gela osoan sinkronizatutako adarretarako.' },
    ],
  },
};

export default function HomePage() {
  const { user, theme, toggleTheme } = useAuth();
  const { locale } = useMagranaI18n();
  const copy = ESCAPE_HOME_COPY[locale] || ESCAPE_HOME_COPY.es;
  const navigate = useNavigate();
  const [pinInput, setPinInput] = useState('');

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim().toUpperCase();
    if (!clean) return;
    navigate(`/play/${clean}`);
  };

  const featureMeta = [
    { icon: Flashlight, badgeBg: 'bg-[#B45309]/10 text-[#B45309] dark:bg-amber-500/15 dark:text-amber-300' },
    { icon: KeyRound, badgeBg: 'bg-[#15803D]/10 text-[#15803D] dark:bg-emerald-500/15 dark:text-emerald-300' },
    { icon: ShieldCheck, badgeBg: 'bg-[#78350F]/10 text-[#78350F] dark:bg-amber-500/15 dark:text-amber-300' },
    { icon: Users, badgeBg: 'bg-[#78350F]/10 text-[#78350F] dark:bg-amber-500/15 dark:text-amber-300' },
  ];

  return (
    <div className="min-h-screen mosaic-geometric-bg text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[#D9CEC3] dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/logo_new.jpg"
              alt="Magrana Logo"
              className="w-10 h-10 rounded-xl object-contain shadow-sm border border-[#D9CEC3] dark:border-slate-700"
            />
            <div>
              <span className="font-extrabold text-lg text-slate-900 dark:text-white leading-none block">
                Magrana
              </span>
              <span className="text-[10px] font-extrabold tracking-widest uppercase text-[#78350F] dark:text-amber-400">
                ESCAPE
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSelector compact />
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? copy.themeLight : copy.themeDark}
              className="p-2 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 transition cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              to="/teacher"
              className="px-4 py-2 rounded-xl bg-[#78350F] hover:bg-[#5C280B] text-white text-xs font-bold shadow-sm transition"
            >
              {user ? `${copy.teacherPanel} (${user.name})` : copy.teacherAccess}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-10 space-y-8">
        <section className="magrana-card rounded-3xl overflow-hidden shadow-lg">
          {/* Franja vitral Magrana */}
          <div className="h-1.5 w-full bg-gradient-to-r from-[#78350F] via-[#C2410C] via-[#B45309] via-[#15803D] to-[#78350F]" />

          <div className="p-7 sm:p-10 text-center space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#78350F]/10 dark:bg-amber-500/15 border border-[#78350F]/25 dark:border-amber-400/30 text-[#78350F] dark:text-amber-300 text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              {copy.badge}
            </div>

            <div className="space-y-2.5 max-w-2xl mx-auto">
              <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                {copy.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {copy.subtitle}
              </p>
            </div>

            {/* Entrada rápida por PIN */}
            <form onSubmit={handleJoin} className="max-w-md mx-auto flex gap-2">
              <input
                type="text"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.toUpperCase())}
                placeholder={copy.pinPlaceholder}
                className="magrana-input flex-1 px-4 py-3 rounded-2xl font-mono text-sm font-bold uppercase"
              />
              <button
                type="submit"
                className="px-5 py-3 rounded-2xl bg-[#78350F] hover:bg-[#5C280B] text-white font-bold text-sm inline-flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0 transition"
              >
                <span>{copy.enterBtn}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/demo"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#78350F] hover:bg-[#0D9488] text-white font-bold text-sm shadow-sm transition"
              >
                <Gamepad2 className="w-4 h-4" />
                <span>{copy.demoBtn}</span>
              </Link>
              <Link
                to="/minigames"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl border border-[#D9CEC3] dark:border-slate-700 bg-[#EBE3DA]/60 dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-sm transition"
              >
                <span>{copy.minigamesBtn}</span>
              </Link>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {copy.features.map((f, idx) => {
            const Icon = featureMeta[idx].icon;
            return (
              <div key={f.title} className="magrana-card rounded-2xl p-5 space-y-2.5">
                <div className={`w-10 h-10 rounded-xl inline-flex items-center justify-center ${featureMeta[idx].badgeBg}`}>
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
