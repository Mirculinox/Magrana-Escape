import React, { useEffect, useRef, useState } from 'react';
import { Target } from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import { escapeSound } from '../../utils/sound';
import { isAdaptiveAssistActive, type MinigameProps } from './types';

export default function LockpickGame({ difficulty, failsCount, onWin, onFail }: MinigameProps) {
  const { t } = useMagranaI18n();
  const assist = isAdaptiveAssistActive(failsCount);
  const totalPins = difficulty === 'easy' ? 3 : difficulty === 'hard' ? 5 : 4;
  const baseZoneWidth = (difficulty === 'easy' ? 24 : difficulty === 'hard' ? 15 : 19) + (assist ? 6 : 0);
  const baseSpeed = (difficulty === 'easy' ? 68 : difficulty === 'hard' ? 115 : 90) * (assist ? 0.8 : 1);

  const [pinsLocked, setPinsLocked] = useState(0);
  const [needlePos, setNeedlePos] = useState(50);
  const [zoneStart, setZoneStart] = useState(38);
  const [flashMsg, setFlashMsg] = useState<string | null>(null);
  const [won, setWon] = useState(false);

  const dirRef = useRef(1);
  const posRef = useRef(50);
  const startedAtRef = useRef(Date.now());

  const zoneWidth = Math.max(10, baseZoneWidth - pinsLocked * 1.4);

  useEffect(() => {
    if (won) return;
    let rafId = 0;
    let lastTs = performance.now();
    const speed = baseSpeed + pinsLocked * 14;

    const loop = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      posRef.current += dirRef.current * speed * dt;
      if (posRef.current >= 100) {
        posRef.current = 100;
        dirRef.current = -1;
      } else if (posRef.current <= 0) {
        posRef.current = 0;
        dirRef.current = 1;
      }
      setNeedlePos(posRef.current);
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [pinsLocked, baseSpeed, won]);

  const handleStrike = () => {
    if (won) return;
    const p = posRef.current;
    if (p >= zoneStart && p <= zoneStart + zoneWidth) {
      escapeSound.playPickup();
      const next = pinsLocked + 1;
      if (next >= totalPins) {
        setPinsLocked(next);
        setWon(true);
        setFlashMsg(t('minigame.lockpick.allAligned'));
        escapeSound.playUnlock();
        onWin({ elapsed_ms: Math.max(5200, Date.now() - startedAtRef.current) });
      } else {
        setPinsLocked(next);
        setZoneStart(12 + Math.floor(Math.random() * (76 - zoneWidth)));
        setFlashMsg(t('minigame.lockpick.pinLocked', { pin: next }));
      }
    } else {
      escapeSound.playError();
      setPinsLocked((prev) => Math.max(0, prev - 1));
      setFlashMsg(t('minigame.lockpick.miss'));
      onFail();
    }
  };

  const handleStrikeRef = useRef(handleStrike);
  handleStrikeRef.current = handleStrike;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        handleStrikeRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
        <span>{t('minigame.lockpick.controls')}</span>
        <span className="font-mono text-emerald-400">
          {t('minigame.lockpick.pins', { locked: pinsLocked, total: totalPins })}
        </span>
      </div>

      {/* Indicador visual de pistones */}
      <div className="flex items-center justify-center gap-2">
        {Array.from({ length: totalPins }).map((_, idx) => (
          <div
            key={idx}
            className={`w-10 h-10 rounded-xl border-2 flex items-center justify-center text-sm font-black transition ${
              idx < pinsLocked
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                : 'bg-black/40 border-white/15 text-slate-500'
            }`}
          >
            {idx < pinsLocked ? '✓' : idx + 1}
          </div>
        ))}
      </div>

      {/* Barra de precisión */}
      <div className="relative h-12 rounded-2xl bg-slate-950 border border-white/20 overflow-hidden">
        <div
          style={{ left: `${zoneStart}%`, width: `${zoneWidth}%` }}
          className="absolute inset-y-0 bg-emerald-500/35 border-x-2 border-emerald-400"
        />
        <div
          style={{ left: `calc(${needlePos}% - 3px)` }}
          className="absolute inset-y-1 w-1.5 rounded-full bg-amber-300 shadow-[0_0_12px_#fbbf24]"
        />
      </div>

      {flashMsg && (
        <div className="text-center text-xs font-extrabold text-amber-300">{flashMsg}</div>
      )}

      <button
        type="button"
        disabled={won}
        onClick={handleStrike}
        className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
      >
        <Target className="w-4 h-4" />
        <span>{t('minigame.lockpick.strikeBtn')}</span>
      </button>
    </div>
  );
}
