import React, { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import { escapeSound } from '../../utils/sound';
import { isAdaptiveAssistActive, type MinigameProps } from './types';

export default function DinoJumpGame({ difficulty, failsCount, onWin, onFail }: MinigameProps) {
  const { t } = useMagranaI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);
  onWinRef.current = onWin;
  onFailRef.current = onFail;
  const assist = isAdaptiveAssistActive(failsCount);

  const baseDurationSec = difficulty === 'easy' ? 16 : difficulty === 'hard' ? 26 : 20;
  const targetSec = assist ? Math.max(12, Math.round(baseDurationSec * 0.8)) : baseDurationSec;
  const baseSpeed = difficulty === 'easy' ? 250 : difficulty === 'hard' ? 350 : 300;
  const runSpeed = assist ? Math.round(baseSpeed * 0.82) : baseSpeed;

  const [phase, setPhase] = useState<'ready' | 'playing' | 'lost' | 'won'>('ready');
  const [progressPct, setProgressPct] = useState(0);

  const stateRef = useRef({
    y: 0,
    vy: 0,
    obstacles: [] as Array<{ x: number; w: number; h: number }>,
    nextSpawn: 0.9,
    elapsed: 0,
    groundOffset: 0,
    running: false,
    startedAt: 0,
  });

  const jump = () => {
    const s = stateRef.current;
    if (!s.running) return;
    if (s.y <= 1) {
      s.vy = 520;
      escapeSound.playClick();
    }
  };

  const startGame = () => {
    stateRef.current = {
      y: 0,
      vy: 0,
      obstacles: [],
      nextSpawn: 0.85,
      elapsed: 0,
      groundOffset: 0,
      running: true,
      startedAt: Date.now(),
    };
    setProgressPct(0);
    setPhase('playing');
  };

  useEffect(() => {
    if (phase !== 'playing') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        jump();
      }
    };
    window.addEventListener('keydown', onKey);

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
      const groundY = H - 34;

      // Physics
      s.elapsed += dt;
      s.vy -= 1420 * dt;
      s.y = Math.max(0, s.y + s.vy * dt);
      if (s.y === 0 && s.vy < 0) s.vy = 0;

      const speedNow = runSpeed + s.elapsed * 5;
      s.groundOffset = (s.groundOffset + speedNow * dt) % 28;

      // Spawn obstacles
      s.nextSpawn -= dt;
      if (s.nextSpawn <= 0) {
        const tall = Math.random() > 0.55;
        s.obstacles.push({
          x: W + 20,
          w: tall ? 20 : 28,
          h: tall ? 38 : 26,
        });
        const minGap = assist ? 1.15 : difficulty === 'hard' ? 0.78 : 0.95;
        s.nextSpawn = minGap + Math.random() * 0.65;
      }

      // Move & collide
      const playerX = 56;
      const playerW = 28;
      const playerH = 34;
      const playerTop = groundY - playerH - s.y;

      for (const ob of s.obstacles) {
        ob.x -= speedNow * dt;
        const obTop = groundY - ob.h;
        // Hitbox con pequeño margen generoso (4px) para que sea justo
        const hit =
          playerX + 4 < ob.x + ob.w - 3 &&
          playerX + playerW - 4 > ob.x + 3 &&
          playerTop + 4 < groundY &&
          playerTop + playerH - 3 > obTop + 3;
        if (hit) {
          s.running = false;
          setPhase('lost');
          escapeSound.playError();
          onFailRef.current();
          return;
        }
      }
      s.obstacles = s.obstacles.filter((ob) => ob.x + ob.w > -20);

      // Draw
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, W, H);

      // Grid lines
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1;
      for (let gx = -s.groundOffset; gx < W; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, groundY);
        ctx.lineTo(gx - 10, H);
        ctx.stroke();
      }

      // Ground
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(W, groundY);
      ctx.stroke();

      // Player (Dino / Bot)
      ctx.fillStyle = '#34d399';
      ctx.fillRect(playerX, playerTop, playerW, playerH);
      ctx.fillStyle = '#090d16';
      ctx.fillRect(playerX + 18, playerTop + 6, 5, 5);
      // Legs animation
      const legLift = s.y > 0 ? 0 : Math.floor(s.elapsed * 14) % 2 === 0 ? 3 : 0;
      ctx.fillStyle = '#10b981';
      ctx.fillRect(playerX + 4, groundY - 4 - s.y - legLift, 7, 4);
      ctx.fillRect(playerX + 17, groundY - 4 - s.y - (3 - legLift), 7, 4);

      // Obstacles
      for (const ob of s.obstacles) {
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(ob.x, groundY - ob.h, ob.w, ob.h);
        ctx.fillStyle = '#fda4af';
        ctx.fillRect(ob.x + 4, groundY - ob.h + 4, ob.w - 8, 4);
      }

      const pct = Math.min(100, Math.round((s.elapsed / targetSec) * 100));
      setProgressPct(pct);

      if (s.elapsed >= targetSec) {
        s.running = false;
        setPhase('won');
        escapeSound.playUnlock();
        onWinRef.current({ elapsed_ms: Math.max(5200, Date.now() - s.startedAt), score: Math.round(s.elapsed * 15) });
        return;
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKey);
    };
  }, [phase, runSpeed, targetSec, assist, difficulty]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
        <span>{t('minigame.dino.controls')}</span>
        <span className="font-mono text-emerald-400">{t('minigame.dino.progress', { pct: progressPct })}</span>
      </div>

      <div className="h-2 rounded-full bg-black/50 overflow-hidden border border-white/10">
        <div
          className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-150"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div
        onPointerDown={() => {
          if (phase === 'playing') jump();
        }}
        className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#090d16] cursor-pointer touch-none"
      >
        <canvas ref={canvasRef} width={460} height={190} className="w-full h-auto block" />

        {phase === 'ready' && (
          <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="text-3xl">🦖</div>
            <p className="text-xs text-slate-200 max-w-xs">
              {t('minigame.dino.intro', { seconds: targetSec })}
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                startGame();
              }}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>{t('minigame.dino.start')}</span>
            </button>
          </div>
        )}

        {phase === 'lost' && (
          <div className="absolute inset-0 bg-rose-950/85 flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="text-2xl font-black text-rose-200">{t('minigame.dino.crashed', { pct: progressPct })}</div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                startGame();
              }}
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
