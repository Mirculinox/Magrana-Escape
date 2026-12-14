import React, { useEffect, useRef, useState } from 'react';
import { Clock, Radio, RotateCcw } from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import { escapeSound } from '../../utils/sound';
import { isAdaptiveAssistActive, type MinigameProps } from './types';

function createTargetWave() {
  const freq = Math.round((1.6 + Math.random() * 3.8) * 20) / 20; // 1.60 .. 5.40
  const amp = Math.round((0.32 + Math.random() * 0.56) * 100) / 100; // 0.32 .. 0.88
  // Initial player values guaranteed to be far enough from target
  const startFreq = freq > 3.5 ? 1.5 : 5.2;
  const startAmp = amp > 0.6 ? 0.25 : 0.85;
  return { freq, amp, startFreq, startAmp };
}

export default function WaveTunerGame({ difficulty, failsCount, onWin, onFail }: MinigameProps) {
  const { t } = useMagranaI18n();
  const assist = isAdaptiveAssistActive(failsCount);
  const timeLimitSec = (difficulty === 'easy' ? 38 : difficulty === 'hard' ? 28 : 32) + (assist ? 8 : 0);
  const freqTol = (difficulty === 'easy' ? 0.38 : difficulty === 'hard' ? 0.18 : 0.26) + (assist ? 0.14 : 0);
  const ampTol = (difficulty === 'easy' ? 0.14 : difficulty === 'hard' ? 0.07 : 0.1) + (assist ? 0.05 : 0);

  const [target, setTarget] = useState(() => createTargetWave());
  const [playerFreq, setPlayerFreq] = useState(() => target.startFreq);
  const [playerAmp, setPlayerAmp] = useState(() => target.startAmp);
  const [lockPct, setLockPct] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(timeLimitSec);
  const [status, setStatus] = useState<'playing' | 'lost' | 'won'>('playing');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const startedAtRef = useRef(Date.now());
  const playerFreqRef = useRef(playerFreq);
  const playerAmpRef = useRef(playerAmp);
  const targetRef = useRef(target);
  const lockRef = useRef(0);
  const statusRef = useRef(status);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);

  playerFreqRef.current = playerFreq;
  playerAmpRef.current = playerAmp;
  targetRef.current = target;
  statusRef.current = status;
  onWinRef.current = onWin;
  onFailRef.current = onFail;

  // Countdown timer (uses onFailRef so parent re-renders never reset it)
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

  // Oscilloscope animation & lock-on loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let phase = 0;
    let lastReportedPct = -1;

    const draw = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      phase += dt * 3.4;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const midY = h / 2;
          const maxAmpPx = h * 0.4;

          const curFreq = playerFreqRef.current;
          const curAmp = playerAmpRef.current;
          const tgt = targetRef.current;
          const inTolerance =
            Math.abs(curFreq - tgt.freq) <= freqTol && Math.abs(curAmp - tgt.amp) <= ampTol;

          if (statusRef.current === 'playing') {
            if (inTolerance) {
              lockRef.current = Math.min(1, lockRef.current + dt / 1.2);
            } else {
              lockRef.current = Math.max(0, lockRef.current - dt / 0.85);
            }
            const pct = Math.round(lockRef.current * 100);
            if (pct !== lastReportedPct) {
              lastReportedPct = pct;
              setLockPct(pct);
            }
            if (lockRef.current >= 1) {
              statusRef.current = 'won';
              setStatus('won');
              setLockPct(100);
              escapeSound.playUnlock();
              onWinRef.current({ elapsed_ms: Math.max(5200, Date.now() - startedAtRef.current) });
            }
          }

          // Background
          ctx.fillStyle = '#020617';
          ctx.fillRect(0, 0, w, h);

          // Grid
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.10)';
          ctx.lineWidth = 1;
          for (let gx = 0; gx <= w; gx += 40) {
            ctx.beginPath();
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx, h);
            ctx.stroke();
          }
          for (let gy = 0; gy <= h; gy += 36) {
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(w, gy);
            ctx.stroke();
          }

          // Center axis
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
          ctx.beginPath();
          ctx.moveTo(0, midY);
          ctx.lineTo(w, midY);
          ctx.stroke();

          // Ghost target wave (pulsing dashed amber)
          const pulseAlpha = 0.45 + 0.3 * Math.sin(ts * 0.005);
          ctx.save();
          ctx.setLineDash([8, 6]);
          ctx.strokeStyle = `rgba(251, 191, 36, ${pulseAlpha.toFixed(2)})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (let x = 0; x <= w; x += 2) {
            const normX = (x / w) * Math.PI * 2;
            const y = midY - Math.sin(normX * tgt.freq + phase) * (tgt.amp * maxAmpPx);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();

          // Player live neon wave
          const locked = inTolerance || statusRef.current === 'won';
          ctx.save();
          ctx.strokeStyle = locked ? '#34d399' : '#22d3ee';
          ctx.shadowColor = locked ? '#10b981' : '#06b6d4';
          ctx.shadowBlur = locked ? 16 : 10;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          for (let x = 0; x <= w; x += 2) {
            const normX = (x / w) * Math.PI * 2;
            const y = midY - Math.sin(normX * curFreq + phase) * (curAmp * maxAmpPx);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [freqTol, ampTol]);

  const reset = () => {
    const next = createTargetWave();
    setTarget(next);
    setPlayerFreq(next.startFreq);
    setPlayerAmp(next.startAmp);
    lockRef.current = 0;
    setLockPct(0);
    setSecondsLeft(timeLimitSec);
    setStatus('playing');
    startedAtRef.current = Date.now();
  };

  const isAligned =
    Math.abs(playerFreq - target.freq) <= freqTol && Math.abs(playerAmp - target.amp) <= ampTol;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <Radio className="w-3.5 h-3.5 text-cyan-400" />
          <span>{t('minigame.wave.controls')}</span>
        </span>
        <span
          className={`font-mono font-black inline-flex items-center gap-1 ${
            secondsLeft <= 7 ? 'text-rose-400' : 'text-amber-300'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          {secondsLeft}s
        </span>
      </div>

      {/* Osciloscopio Canvas */}
      <div className="relative rounded-2xl overflow-hidden border border-cyan-500/30 bg-slate-950 shadow-inner">
        <canvas
          ref={canvasRef}
          width={560}
          height={210}
          className="w-full h-44 sm:h-48 block"
        />

        <div className="absolute top-2.5 left-3 flex items-center gap-2 text-[10px] font-mono font-bold pointer-events-none">
          <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300">
            {t('minigame.wave.targetBadge')}
          </span>
          <span
            className={`px-2 py-0.5 rounded border ${
              isAligned
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                : 'bg-cyan-500/20 border-cyan-400/40 text-cyan-300'
            }`}
          >
            {t('minigame.wave.playerBadge')} {isAligned ? t('minigame.wave.tunedTag') : ''}
          </span>
        </div>

        {status === 'lost' && (
          <div className="absolute inset-0 z-20 bg-rose-950/90 flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="text-lg font-black text-rose-200">{t('minigame.wave.lost')}</div>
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

      {/* Barra de fijación de señal (1.2s) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] font-bold">
          <span className={isAligned ? 'text-emerald-300' : 'text-slate-400'}>
            {status === 'won'
              ? t('minigame.wave.locked')
              : isAligned
              ? t('minigame.wave.hold')
              : t('minigame.wave.adjust')}
          </span>
          <span className="font-mono text-emerald-300">{lockPct}%</span>
        </div>
        <div className="h-2.5 rounded-full bg-slate-900 border border-white/10 overflow-hidden">
          <div
            style={{ width: `${lockPct}%` }}
            className={`h-full transition-all duration-75 ${
              lockPct >= 100
                ? 'bg-emerald-400'
                : isAligned
                ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                : 'bg-amber-400/70'
            }`}
          />
        </div>
      </div>

      {/* Controles deslizantes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-black/40 border border-white/10">
        <label className="space-y-1.5 block">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-cyan-300">{t('minigame.wave.frequency')}</span>
            <span className="font-mono text-white">{playerFreq.toFixed(2)} Hz</span>
          </div>
          <input
            type="range"
            min={1.0}
            max={6.0}
            step={0.05}
            disabled={status !== 'playing'}
            value={playerFreq}
            onChange={(e) => setPlayerFreq(Number(e.target.value))}
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </label>

        <label className="space-y-1.5 block">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-emerald-300">{t('minigame.wave.amplitude')}</span>
            <span className="font-mono text-white">{Math.round(playerAmp * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.15}
            max={1.0}
            step={0.01}
            disabled={status !== 'playing'}
            value={playerAmp}
            onChange={(e) => setPlayerAmp(Number(e.target.value))}
            className="w-full accent-emerald-400 cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
}
