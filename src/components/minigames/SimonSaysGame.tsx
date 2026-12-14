import React, { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import { escapeSound } from '../../utils/sound';
import { isAdaptiveAssistActive, type MinigameProps } from './types';

const PADS = [
  { id: 0, labelKey: 'minigame.color.red', base: 'bg-rose-600/40 border-rose-500/60', lit: 'bg-rose-400 border-white shadow-[0_0_25px_#fb7185]' },
  { id: 1, labelKey: 'minigame.color.blue', base: 'bg-sky-600/40 border-sky-500/60', lit: 'bg-sky-400 border-white shadow-[0_0_25px_#38bdf8]' },
  { id: 2, labelKey: 'minigame.color.green', base: 'bg-emerald-600/40 border-emerald-500/60', lit: 'bg-emerald-400 border-white shadow-[0_0_25px_#34d399]' },
  { id: 3, labelKey: 'minigame.color.amber', base: 'bg-amber-600/40 border-amber-500/60', lit: 'bg-amber-400 border-white shadow-[0_0_25px_#fbbf24]' },
];

export default function SimonSaysGame({ difficulty, failsCount, onWin, onFail }: MinigameProps) {
  const { t } = useMagranaI18n();
  const assist = isAdaptiveAssistActive(failsCount);
  const baseRounds = difficulty === 'easy' ? 4 : difficulty === 'hard' ? 6 : 5;
  const totalRounds = assist ? Math.max(3, baseRounds - 1) : baseRounds;
  const stepMs = assist ? 650 : difficulty === 'hard' ? 430 : 540;

  const [phase, setPhase] = useState<'ready' | 'showing' | 'input' | 'lost' | 'won'>('ready');
  const [sequence, setSequence] = useState<number[]>([]);
  const [inputIdx, setInputIdx] = useState(0);
  const [litPad, setLitPad] = useState<number | null>(null);
  const startedAtRef = useRef(Date.now());
  const timeoutsRef = useRef<number[]>([]);

  const clearAllTimeouts = () => {
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
  };

  const playSequence = (seq: number[]) => {
    clearAllTimeouts();
    setPhase('showing');
    setInputIdx(0);
    seq.forEach((padId, idx) => {
      timeoutsRef.current.push(
        window.setTimeout(() => {
          setLitPad(padId);
          escapeSound.playClick();
        }, idx * stepMs + 250)
      );
      timeoutsRef.current.push(
        window.setTimeout(() => {
          setLitPad(null);
        }, idx * stepMs + 250 + Math.round(stepMs * 0.62))
      );
    });
    timeoutsRef.current.push(
      window.setTimeout(() => {
        setPhase('input');
      }, seq.length * stepMs + 320)
    );
  };

  const startGame = () => {
    clearAllTimeouts();
    startedAtRef.current = Date.now();
    const first = [Math.floor(Math.random() * 4)];
    setSequence(first);
    playSequence(first);
  };

  useEffect(() => {
    return () => {
      clearAllTimeouts();
      setLitPad(null);
    };
  }, []);

  const handlePadClick = (padId: number) => {
    if (phase !== 'input') return;
    setLitPad(padId);
    setTimeout(() => setLitPad(null), 180);

    if (sequence[inputIdx] !== padId) {
      escapeSound.playError();
      setPhase('lost');
      onFail();
      return;
    }

    escapeSound.playPickup();
    const nextIdx = inputIdx + 1;
    if (nextIdx >= sequence.length) {
      if (sequence.length >= totalRounds) {
        setPhase('won');
        escapeSound.playUnlock();
        onWin({ elapsed_ms: Math.max(5200, Date.now() - startedAtRef.current) });
      } else {
        const nextSeq = [...sequence, Math.floor(Math.random() * 4)];
        setSequence(nextSeq);
        setTimeout(() => playSequence(nextSeq), 420);
      }
    } else {
      setInputIdx(nextIdx);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
        <span>
          🧠 {phase === 'showing' ? t('minigame.simon.showing') : phase === 'input' ? t('minigame.simon.input') : t('minigame.simon.ready')}
        </span>
        <span className="font-mono text-amber-300">
          {t('minigame.simon.round', { current: Math.min(sequence.length, totalRounds), total: totalRounds })}
        </span>
      </div>

      <div className="relative rounded-2xl bg-slate-950 border border-white/15 p-5">
        <div className="grid grid-cols-2 gap-3 max-w-[260px] mx-auto">
          {PADS.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={phase !== 'input'}
              onClick={() => handlePadClick(p.id)}
              className={`h-24 rounded-2xl border-2 font-black text-xs text-white transition cursor-pointer ${
                litPad === p.id ? p.lit : p.base
              }`}
            >
              {t(p.labelKey)}
            </button>
          ))}
        </div>

        {phase === 'ready' && (
          <div className="absolute inset-0 bg-slate-950/85 rounded-2xl flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="text-3xl">🧠</div>
            <p className="text-xs text-slate-200 max-w-xs">
              {t('minigame.simon.intro', { rounds: totalRounds })}
            </p>
            <button
              type="button"
              onClick={startGame}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>{t('minigame.simon.start')}</span>
            </button>
          </div>
        )}

        {phase === 'lost' && (
          <div className="absolute inset-0 bg-rose-950/90 rounded-2xl flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="text-lg font-black text-rose-200">{t('minigame.simon.wrong')}</div>
            <button
              type="button"
              onClick={startGame}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t('minigame.retry')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
