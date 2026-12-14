import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, RotateCcw } from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import { escapeSound } from '../../utils/sound';
import { isAdaptiveAssistActive, type MinigameProps } from './types';

const WIRE_PALETTE = [
  { id: 'red', labelKey: 'minigame.color.red', hex: '#ef4444' },
  { id: 'blue', labelKey: 'minigame.color.blue', hex: '#3b82f6' },
  { id: 'yellow', labelKey: 'minigame.color.yellow', hex: '#eab308' },
  { id: 'green', labelKey: 'minigame.color.green', hex: '#22c55e' },
  { id: 'purple', labelKey: 'minigame.color.purple', hex: '#a855f7' },
  { id: 'cyan', labelKey: 'minigame.color.cyan', hex: '#06b6d4' },
];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function WireConnectGame({ difficulty, failsCount, onWin, onFail }: MinigameProps) {
  const { t } = useMagranaI18n();
  const assist = isAdaptiveAssistActive(failsCount);
  const wireCount = difficulty === 'easy' ? 4 : difficulty === 'hard' ? 6 : 5;
  const timeLimitSec = (difficulty === 'easy' ? 32 : difficulty === 'hard' ? 22 : 28) + (assist ? 8 : 0);

  const [seed, setSeed] = useState(0);
  const leftWires = useMemo(() => shuffle(WIRE_PALETTE).slice(0, wireCount), [wireCount, seed]);
  const rightWires = useMemo(() => {
    let arr = shuffle(leftWires);
    if (arr.length > 1 && arr.every((w, i) => w.id === leftWires[i].id)) {
      arr = [...arr.slice(1), arr[0]];
    }
    return arr;
  }, [leftWires]);

  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [connected, setConnected] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(timeLimitSec);
  const [status, setStatus] = useState<'playing' | 'lost' | 'won'>('playing');
  const startedAtRef = useRef(Date.now());
  const onFailRef = useRef(onFail);
  onFailRef.current = onFail;

  useEffect(() => {
    if (status !== 'playing') return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          setStatus('lost');
          escapeSound.playError();
          onFailRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [status]);

  const reset = () => {
    setSeed((s) => s + 1);
    setSelectedLeft(null);
    setConnected({});
    setSecondsLeft(timeLimitSec);
    setStatus('playing');
    startedAtRef.current = Date.now();
  };

  const handleRightClick = (rightId: string) => {
    if (status !== 'playing' || !selectedLeft) return;
    if (selectedLeft === rightId) {
      escapeSound.playPickup();
      const next = { ...connected, [rightId]: true };
      setConnected(next);
      setSelectedLeft(null);
      if (Object.keys(next).length === wireCount) {
        setStatus('won');
        escapeSound.playUnlock();
        onWin({ elapsed_ms: Math.max(5200, Date.now() - startedAtRef.current) });
      }
    } else {
      escapeSound.playError();
      setSelectedLeft(null);
      setSecondsLeft((prev) => Math.max(1, prev - 2));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
        <span>{t('minigame.wire.controls')}</span>
        <span className={`font-mono font-black inline-flex items-center gap-1 ${secondsLeft <= 7 ? 'text-rose-400' : 'text-amber-300'}`}>
          <Clock className="w-3.5 h-3.5" />
          {secondsLeft}s
        </span>
      </div>

      <div className="relative rounded-2xl bg-slate-950 border border-white/15 p-4">
        {/* SVG de cables conectados */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 400 240" preserveAspectRatio="none">
          {leftWires.map((lw, lIdx) => {
            if (!connected[lw.id]) return null;
            const rIdx = rightWires.findIndex((rw) => rw.id === lw.id);
            const y1 = ((lIdx + 0.5) / wireCount) * 240;
            const y2 = ((rIdx + 0.5) / wireCount) * 240;
            return (
              <path
                key={lw.id}
                d={`M 95 ${y1} C 200 ${y1}, 200 ${y2}, 305 ${y2}`}
                stroke={lw.hex}
                strokeWidth="7"
                fill="none"
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="space-y-2.5 w-28">
            {leftWires.map((w) => {
              const isDone = Boolean(connected[w.id]);
              const isPicked = selectedLeft === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  disabled={isDone || status !== 'playing'}
                  onClick={() => {
                    escapeSound.playClick();
                    setSelectedLeft(w.id);
                  }}
                  style={{ borderColor: w.hex }}
                  className={`w-full py-2 px-2.5 rounded-xl border-2 text-xs font-black text-white flex items-center justify-between cursor-pointer transition ${
                    isDone
                      ? 'opacity-60 bg-black/50'
                      : isPicked
                      ? 'scale-105 shadow-lg bg-white/15'
                      : 'bg-black/60 hover:bg-white/10'
                  }`}
                >
                  <span>{t(w.labelKey)}</span>
                  <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: w.hex }} />
                </button>
              );
            })}
          </div>

          <div className="space-y-2.5 w-28">
            {rightWires.map((w) => {
              const isDone = Boolean(connected[w.id]);
              return (
                <button
                  key={w.id}
                  type="button"
                  disabled={isDone || status !== 'playing' || !selectedLeft}
                  onClick={() => handleRightClick(w.id)}
                  style={{ borderColor: w.hex }}
                  className={`w-full py-2 px-2.5 rounded-xl border-2 text-xs font-black text-white flex items-center justify-between cursor-pointer transition ${
                    isDone
                      ? 'opacity-60 bg-black/50'
                      : selectedLeft
                      ? 'bg-black/60 hover:scale-105 hover:bg-white/15'
                      : 'bg-black/60 opacity-75'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: w.hex }} />
                  <span>{t(w.labelKey)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {status === 'lost' && (
          <div className="absolute inset-0 z-20 bg-rose-950/90 rounded-2xl flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="text-lg font-black text-rose-200">⚡ {t('minigame.timeUp')}</div>
            <button
              type="button"
              onClick={reset}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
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
