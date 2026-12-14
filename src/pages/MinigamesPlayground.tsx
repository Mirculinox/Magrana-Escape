import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { ArrowLeft, Moon, Sun, Trophy } from 'lucide-react';
import { LanguageSelector, useMagranaI18n } from '@magrana/ui';
import { useAuth } from '../context/AuthContext';
import { MINIGAME_CATALOG } from '../components/minigames/types';
import MinigameRunner from '../components/minigames/MinigameRunner';
import type { MinigameKind } from '../types/escape';

export default function MinigamesPlayground() {
  const { theme, toggleTheme } = useAuth();
  const { t } = useMagranaI18n();
  const [selectedKind, setSelectedKind] = useState<MinigameKind>('dino_jump');
  const [difficulty, setDifficulty] = useState<'easy' | 'normal' | 'hard'>('normal');
  const [fails, setFails] = useState(0);
  const [wonBanner, setWonBanner] = useState<string | null>(null);
  const [runKey, setRunKey] = useState(0);

  const activeMeta = MINIGAME_CATALOG.find((m) => m.kind === selectedKind) || MINIGAME_CATALOG[0];

  return (
    <div className="min-h-screen mosaic-geometric-bg text-slate-900 dark:text-slate-100 pb-14">
      <header className="sticky top-0 z-30 border-b border-[#D9CEC3] dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="p-2 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 dark:text-white">
                {t('playground.title')}
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('playground.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSelector compact />
            <div className="inline-flex rounded-xl bg-[#EBE3DA] dark:bg-slate-800 p-0.5 text-xs font-bold border border-[#D9CEC3] dark:border-slate-700">
              {(['easy', 'normal', 'hard'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setDifficulty(d);
                    setWonBanner(null);
                    setFails(0);
                    setRunKey((k) => k + 1);
                  }}
                  className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                    difficulty === d
                      ? 'bg-[#78350F] text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {d === 'easy' ? t('playground.diffEasy') : d === 'hard' ? t('playground.diffHard') : t('playground.diffNormal')}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? t('playground.themeLight') : t('playground.themeDark')}
              className="p-2 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-2.5">
          {MINIGAME_CATALOG.map((mg) => {
            const active = mg.kind === selectedKind;
            return (
              <button
                key={mg.kind}
                type="button"
                onClick={() => {
                  setSelectedKind(mg.kind);
                  setWonBanner(null);
                  setFails(0);
                  setRunKey((k) => k + 1);
                }}
                className={`w-full p-4 rounded-2xl border text-left flex items-start gap-3 transition cursor-pointer ${
                  active
                    ? 'bg-[#78350F]/10 dark:bg-amber-500/15 border-[#78350F] dark:border-amber-400 text-slate-900 dark:text-white shadow-sm'
                    : 'magrana-card text-slate-700 dark:text-slate-200 hover:border-[#78350F]/40'
                }`}
              >
                <span className="text-2xl shrink-0">{mg.icon}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {t(`playground.mg.${mg.kind}.title`, undefined, mg.title)}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EBE3DA] dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {mg.durationHint}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {t(`playground.mg.${mg.kind}.desc`, undefined, mg.shortDesc)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-7 magrana-card rounded-3xl p-6 space-y-4 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-3xl">{activeMeta.icon}</span>
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {t(`playground.mg.${activeMeta.kind}.title`, undefined, activeMeta.title)}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {t(`playground.mg.${activeMeta.kind}.desc`, undefined, activeMeta.shortDesc)}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
              {t('playground.fails', { count: fails })}
            </span>
          </div>

          {wonBanner && (
            <div className="p-3.5 rounded-2xl bg-[#15803D]/10 dark:bg-emerald-500/20 border border-[#15803D]/30 dark:border-emerald-400/40 text-[#15803D] dark:text-emerald-200 text-xs font-extrabold flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <Trophy className="w-4 h-4" />
                {wonBanner}
              </span>
              <button
                type="button"
                onClick={() => {
                  setWonBanner(null);
                  setRunKey((k) => k + 1);
                }}
                className="px-3 py-1 rounded-lg bg-[#15803D] text-white font-bold cursor-pointer"
              >
                {t('playground.playAgain')}
              </button>
            </div>
          )}

          <MinigameRunner
            key={`${selectedKind}-${difficulty}-${runKey}`}
            kind={selectedKind}
            difficulty={difficulty}
            skin="cyber"
            failsCount={fails}
            onWin={(res) => {
              confetti({ particleCount: 70, spread: 70, origin: { y: 0.65 } });
              setWonBanner(t('playground.wonBanner', { seconds: (res.elapsed_ms / 1000).toFixed(1) }));
            }}
            onFail={() => setFails((f) => f + 1)}
          />
        </div>
      </main>
    </div>
  );
}
