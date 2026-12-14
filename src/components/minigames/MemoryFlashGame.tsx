import React, { useEffect, useRef, useState } from 'react';
import { Clock, RotateCcw } from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import { escapeSound } from '../../utils/sound';
import { isAdaptiveAssistActive, type MinigameProps } from './types';

const SYMBOLS = ['🧬', '⚡', '🔐', '🛰️', '🧪', '💾', '🔑', '🧭'];

interface MemCard {
  uid: number;
  symbol: string;
  matched: boolean;
}

function buildDeck(pairCount: number): MemCard[] {
  const chosen = SYMBOLS.slice(0, pairCount);
  const doubled = [...chosen, ...chosen];
  for (let i = doubled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [doubled[i], doubled[j]] = [doubled[j], doubled[i]];
  }
  return doubled.map((symbol, idx) => ({ uid: idx, symbol, matched: false }));
}

export default function MemoryFlashGame({ difficulty, failsCount, onWin, onFail }: MinigameProps) {
  const { t } = useMagranaI18n();
  const assist = isAdaptiveAssistActive(failsCount);
  const pairCount = difficulty === 'easy' ? 4 : difficulty === 'hard' ? 6 : 6;
  const timeLimitSec = (difficulty === 'easy' ? 35 : difficulty === 'hard' ? 32 : 42) + (assist ? 12 : 0);

  const [cards, setCards] = useState<MemCard[]>(() => buildDeck(pairCount));
  const [flipped, setFlipped] = useState<number[]>([]);
  const [locked, setLocked] = useState(false);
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
    setCards(buildDeck(pairCount));
    setFlipped([]);
    setLocked(false);
    setSecondsLeft(timeLimitSec);
    setStatus('playing');
    startedAtRef.current = Date.now();
  };

  const handleFlip = (idx: number) => {
    if (status !== 'playing' || locked) return;
    if (cards[idx].matched || flipped.includes(idx)) return;

    escapeSound.playClick();
    const nextFlipped = [...flipped, idx];
    setFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      const [a, b] = nextFlipped;
      if (cards[a].symbol === cards[b].symbol) {
        escapeSound.playPickup();
        const nextCards = cards.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c));
        setCards(nextCards);
        setFlipped([]);
        if (nextCards.every((c) => c.matched)) {
          setStatus('won');
          escapeSound.playUnlock();
          onWin({ elapsed_ms: Math.max(5200, Date.now() - startedAtRef.current) });
        }
      } else {
        setLocked(true);
        setTimeout(() => {
          setFlipped([]);
          setLocked(false);
        }, 550);
      }
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
        <span>{t('minigame.memory.controls', { pairs: pairCount })}</span>
        <span className={`font-mono font-black inline-flex items-center gap-1 ${secondsLeft <= 8 ? 'text-rose-400' : 'text-amber-300'}`}>
          <Clock className="w-3.5 h-3.5" />
          {secondsLeft}s
        </span>
      </div>

      <div className="relative rounded-2xl bg-slate-950 border border-white/15 p-4">
        <div className={`grid gap-2.5 ${pairCount === 4 ? 'grid-cols-4' : 'grid-cols-4'}`}>
          {cards.map((card, idx) => {
            const isOpen = card.matched || flipped.includes(idx);
            return (
              <button
                key={card.uid}
                type="button"
                onClick={() => handleFlip(idx)}
                className={`h-16 rounded-xl border-2 text-2xl flex items-center justify-center transition cursor-pointer ${
                  card.matched
                    ? 'bg-emerald-500/20 border-emerald-400/60'
                    : isOpen
                    ? 'bg-amber-500/20 border-amber-400'
                    : 'bg-slate-800/90 border-white/15 hover:border-white/35'
                }`}
              >
                {isOpen ? card.symbol : '❓'}
              </button>
            );
          })}
        </div>

        {status === 'lost' && (
          <div className="absolute inset-0 bg-rose-950/90 rounded-2xl flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="text-lg font-black text-rose-200">⏱️ {t('minigame.timeUp')}</div>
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
