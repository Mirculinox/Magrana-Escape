import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { ArrowLeft, Trophy } from 'lucide-react';
import { MINIGAME_CATALOG } from '../components/minigames/types';
import MinigameRunner from '../components/minigames/MinigameRunner';
import type { MinigameKind } from '../types/escape';

export default function MinigamesPlayground() {
  const [selectedKind, setSelectedKind] = useState<MinigameKind>('dino_jump');
  const [difficulty, setDifficulty] = useState<'easy' | 'normal' | 'hard'>('normal');
  const [fails, setFails] = useState(0);
  const [wonBanner, setWonBanner] = useState<string | null>(null);
  const [runKey, setRunKey] = useState(0);

  const activeMeta = MINIGAME_CATALOG.find((m) => m.kind === selectedKind) || MINIGAME_CATALOG[0];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-14">
      <header className="border-b border-white/10 bg-slate-900/80 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/" className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white">
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-base font-black text-white">Catálogo de Minijuegos Arcade</h1>
              <p className="text-[11px] text-slate-400">
                6 pruebas breves (20–45 s) listas para intercalar dentro de cualquier Escape Room
              </p>
            </div>
          </div>
          <div className="inline-flex rounded-xl bg-slate-800 p-0.5 text-xs font-bold">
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
                className={`px-3 py-1 rounded-lg cursor-pointer ${
                  difficulty === d ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                {d === 'easy' ? 'Fácil' : d === 'hard' ? 'Difícil' : 'Normal'}
              </button>
            ))}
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
                    ? 'bg-amber-500/15 border-amber-400 text-white'
                    : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <span className="text-2xl shrink-0">{mg.icon}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black text-white">{mg.title}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-slate-300">
                      {mg.durationHint}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{mg.shortDesc}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-7 rounded-3xl bg-slate-900 border border-white/15 p-6 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-3xl">{activeMeta.icon}</span>
              <div>
                <h2 className="text-lg font-black text-white">{activeMeta.title}</h2>
                <p className="text-xs text-slate-400">{activeMeta.shortDesc}</p>
              </div>
            </div>
            <span className="text-xs font-mono text-slate-400">Fallos: {fails}</span>
          </div>

          {wonBanner && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-black flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <Trophy className="w-4 h-4 text-emerald-300" />
                {wonBanner}
              </span>
              <button
                type="button"
                onClick={() => {
                  setWonBanner(null);
                  setRunKey((k) => k + 1);
                }}
                className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-black cursor-pointer"
              >
                Jugar otra vez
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
              setWonBanner(`¡Superado en ${(res.elapsed_ms / 1000).toFixed(1)} s!`);
            }}
            onFail={() => setFails((f) => f + 1)}
          />
        </div>
      </main>
    </div>
  );
}
