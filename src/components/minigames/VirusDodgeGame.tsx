import React, { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import { escapeSound } from '../../utils/sound';
import { isAdaptiveAssistActive, type MinigameProps } from './types';

export default function VirusDodgeGame({ difficulty, failsCount, onWin, onFail }: MinigameProps) {
  const { t } = useMagranaI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);
  onWinRef.current = onWin;
  onFailRef.current = onFail;
  const assist = isAdaptiveAssistActive(failsCount);

  const baseDuration = difficulty === 'easy' ? 16 : difficulty === 'hard' ? 24 : 20;
  const targetSec = assist ? Math.max(12, Math.round(baseDuration * 0.8)) : baseDuration;
  const spawnRate = assist ? 0.55 : difficulty === 'hard' ? 0.34 : 0.44;
  const fallSpeed = assist ? 145 : difficulty === 'hard' ? 225 : 185;

  const [phase, setPhase] = useState<'ready' | 'playing' | 'lost' | 'won'>('ready');
  const [pct, setPct] = useState(0);

  const stateRef = useRef({
    playerX: 210,
    keys: { left: false, right: false },
    hazards: [] as Array<{ x: number; y: number; r: number }>,
    spawnTimer: 0.4,
    elapsed: 0,
    running: false,
    startedAt: 0,
  });

  const startGame = () => {
    stateRef.current = {
      playerX: 210,
      keys: { left: false, right: false },
      hazards: [],
      spawnTimer: 0.4,
      elapsed: 0,
      running: true,
      startedAt: Date.now(),
    };
    setPct(0);
    setPhase('playing');
  };

  useEffect(() => {
    if (phase !== 'playing') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') stateRef.current.keys.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') stateRef.current.keys.right = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') stateRef.current.keys.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') stateRef.current.keys.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let rafId = 0;
    let lastTs = performance.now();

    const loop = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      const s = stateRef.current;
      if (!s.running) return;

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;

      const W = canvas.width;
      const H = canvas.height;
      const playerY = H - 28;
      const playerR = 13;

      s.elapsed += dt;
      if (s.keys.left) s.playerX -= 270 * dt;
      if (s.keys.right) s.playerX += 270 * dt;
      s.playerX = Math.max(playerR + 4, Math.min(W - playerR - 4, s.playerX));

      s.spawnTimer -= dt;
      if (s.spawnTimer <= 0) {
        s.hazards.push({
          x: 16 + Math.random() * (W - 32),
          y: -14,
          r: 10 + Math.random() * 5,
        });
        s.spawnTimer = spawnRate * (0.75 + Math.random() * 0.5);
      }

      for (const h of s.hazards) {
        h.y += (fallSpeed + s.elapsed * 3) * dt;
        const dist = Math.hypot(h.x - s.playerX, h.y - playerY);
        if (dist < h.r + playerR - 3) {
          s.running = false;
          setPhase('lost');
          escapeSound.playError();
          onFailRef.current();
          return;
        }
      }
      s.hazards = s.hazards.filter((h) => h.y < H + 25);

      // Draw
      ctx.fillStyle = '#070a14';
      ctx.fillRect(0, 0, W, H);

      // Player shield
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(s.playerX, playerY, playerR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Viruses
      for (const h of s.hazards) {
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fecdd3';
        ctx.beginPath();
        ctx.arc(h.x - 3, h.y - 3, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      const nextPct = Math.min(100, Math.round((s.elapsed / targetSec) * 100));
      setPct(nextPct);

      if (s.elapsed >= targetSec) {
        s.running = false;
        setPhase('won');
        escapeSound.playUnlock();
        onWinRef.current({ elapsed_ms: Math.max(5200, Date.now() - s.startedAt) });
        return;
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [phase, targetSec, spawnRate, fallSpeed]);

  const moveToPointer = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !stateRef.current.running) return;
    const rect = canvas.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * canvas.width;
    stateRef.current.playerX = Math.max(18, Math.min(canvas.width - 18, relX));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
        <span>{t('minigame.virus.controls')}</span>
        <span className="font-mono text-sky-400">{t('minigame.virus.progress', { pct })}</span>
      </div>

      <div className="h-2 rounded-full bg-black/50 overflow-hidden border border-white/10">
        <div
          className="h-full bg-gradient-to-r from-sky-500 to-fuchsia-500 transition-all duration-150"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div
        onPointerMove={(e) => moveToPointer(e.clientX)}
        onPointerDown={(e) => moveToPointer(e.clientX)}
        className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#070a14] touch-none"
      >
        <canvas ref={canvasRef} width={440} height={220} className="w-full h-auto block" />

        {phase === 'ready' && (
          <div className="absolute inset-0 bg-slate-950/85 flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="text-3xl">👾</div>
            <p className="text-xs text-slate-200 max-w-xs">
              {t('minigame.virus.intro', { seconds: targetSec })}
            </p>
            <button
              type="button"
              onClick={startGame}
              className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>{t('minigame.virus.start')}</span>
            </button>
          </div>
        )}

        {phase === 'lost' && (
          <div className="absolute inset-0 bg-rose-950/90 flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="text-lg font-black text-rose-200">{t('minigame.virus.hit', { pct })}</div>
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
