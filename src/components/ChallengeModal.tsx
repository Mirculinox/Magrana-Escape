import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock,
  HelpCircle,
  KeyRound,
  Lightbulb,
  RotateCcw,
  X,
} from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import type {
  EscapeHotspot,
  InventoryItem,
  ThemeSkin,
  UnlockedHint,
} from '../types/escape';
import { getSkin } from '../utils/skins';
import { MORSE_TABLE, normalizeClozeAnswer } from '../utils/cipher';
import MinigameRunner from './minigames/MinigameRunner';

interface ChallengeModalProps {
  hotspot: EscapeHotspot;
  skin: ThemeSkin;
  inventory: InventoryItem[];
  initialItemId?: string | null;
  unlockedHints: UnlockedHint[];
  cooldownUntilIso?: string | null;
  wrongAttemptsCount?: number;
  minigameFails?: number;
  submitting?: boolean;
  feedback?: { kind: 'error' | 'info' | 'success'; text: string } | null;
  onClose: () => void;
  onSubmit: (answer: Record<string, any>, usedItemId?: string | null) => void;
  onMinigameFail?: () => void;
  onRequestHint?: () => void;
}

const DIRECTION_TOKENS = [
  { id: 'U', label: '↑', icon: ArrowUp },
  { id: 'D', label: '↓', icon: ArrowDown },
  { id: 'L', label: '←', icon: ArrowLeft },
  { id: 'R', label: '→', icon: ArrowRight },
];

export default function ChallengeModal({
  hotspot,
  skin,
  inventory,
  initialItemId,
  unlockedHints,
  cooldownUntilIso,
  wrongAttemptsCount = 0,
  minigameFails = 0,
  submitting = false,
  feedback,
  onClose,
  onSubmit,
  onMinigameFail,
  onRequestHint,
}: ChallengeModalProps) {
  const { t } = useMagranaI18n();
  const skinMeta = getSkin(skin);
  const cfg = hotspot.public_config || {};
  const cType = hotspot.challenge_type || 'word';

  // Cooldown timer
  const [cooldownLeft, setCooldownLeft] = useState(0);
  useEffect(() => {
    const update = () => {
      if (!cooldownUntilIso) {
        setCooldownLeft(0);
        return;
      }
      const sec = Math.ceil((new Date(cooldownUntilIso).getTime() - Date.now()) / 1000);
      setCooldownLeft(Math.max(0, sec));
    };
    update();
    const id = setInterval(update, 500);
    return () => clearInterval(id);
  }, [cooldownUntilIso]);

  // 1. Numeric state (soporta hasta 10 dígitos y teclado directo)
  const digitCount = Math.max(2, Math.min(10, Number(cfg.digits) || 4));
  const [digits, setDigits] = useState<number[]>(() => Array(digitCount).fill(0));
  const [activeDigitIdx, setActiveDigitIdx] = useState(0);

  useEffect(() => {
    if (cType !== 'numeric') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        const val = Number(e.key);
        setDigits((prev) => prev.map((d, i) => (i === activeDigitIdx ? val : d)));
        setActiveDigitIdx((idx) => Math.min(digitCount - 1, idx + 1));
      } else if (e.key === 'Backspace') {
        setDigits((prev) => prev.map((d, i) => (i === activeDigitIdx ? 0 : d)));
        setActiveDigitIdx((idx) => Math.max(0, idx - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cType, activeDigitIdx, digitCount]);

  // 2. Word / Cipher state
  const [wordInput, setWordInput] = useState('');
  const [caesarShift, setCaesarShift] = useState(0);
  const [showMorseChart, setShowMorseChart] = useState(false);

  // 3. Quiz state (barajar orden de opciones manteniendo índice original)
  const shuffledQuiz = useMemo(() => {
    const qs = cfg.questions || [];
    return qs.map((q) => {
      const indexed = (q.options || []).map((text, origIdx) => ({ text, origIdx }));
      // Fisher-Yates determinista ligero por render
      for (let i = indexed.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
      }
      return { ...q, shuffledOptions: indexed };
    });
  }, [hotspot.id]);
  const [quizSelected, setQuizSelected] = useState<Record<number, number>>({});

  // 4. Item state (preselecciona el objeto activo del inventario si lo hay)
  const [pickedItemId, setPickedItemId] = useState<string>(() => initialItemId || '');

  // 5. Sequence / Switches state
  const switchesList = Array.isArray(cfg.switches) ? cfg.switches : [];
  const isSwitchesChallenge = cType === 'sequence' && switchesList.length > 0;
  const [switchStates, setSwitchStates] = useState<boolean[]>(() =>
    Array(switchesList.length).fill(false)
  );
  useEffect(() => {
    setSwitchStates(Array(switchesList.length).fill(false));
  }, [hotspot.id, switchesList.length]);

  const seqLength = Math.max(2, Math.min(8, Number(cfg.sequence_length) || 4));
  const [seqTokens, setSeqTokens] = useState<string[]>([]);

  // 6C. Cloze state (texto con huecos)
  const clozeCfg = cfg.cloze;
  const clozeParts = useMemo(() => {
    if (!clozeCfg?.text_template) return [];
    return clozeCfg.text_template.split(/(\{\{\d+\}\})/g);
  }, [clozeCfg?.text_template]);
  const clozeBlankCount = useMemo(() => {
    if (!clozeCfg) return 0;
    const matches: string[] = (clozeCfg.text_template || '').match(/\{\{(\d+)\}\}/g) || [];
    const maxFromTemplate = matches.reduce<number>((acc, m) => {
      const idx = Number(m.replace(/\D/g, ''));
      return Math.max(acc, idx + 1);
    }, 0);
    return Math.max(clozeCfg.blanks?.length || 0, maxFromTemplate);
  }, [clozeCfg]);
  const shuffledClozeOptions = useMemo(() => {
    const map: Record<number, string[]> = {};
    (clozeCfg?.blanks || []).forEach((b, idx) => {
      if (Array.isArray(b.options) && b.options.length > 0) {
        const copy = [...b.options];
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        map[idx] = copy;
      }
    });
    return map;
  }, [hotspot.id]);
  const [clozeValues, setClozeValues] = useState<Record<number, string>>({});

  // 6D. Buckets state (clasificador en cubos)
  const bucketsCfg = cfg.buckets;
  const shuffledBucketCards = useMemo(() => {
    const base = [...(bucketsCfg?.cards || [])];
    for (let i = base.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [base[i], base[j]] = [base[j], base[i]];
    }
    return base;
  }, [hotspot.id]);
  const [bucketAssignments, setBucketAssignments] = useState<Record<string, string>>({});
  const [activeBucketCardId, setActiveBucketCardId] = useState<string | null>(null);

  // 6. Order / Match state (barajado siempre para evitar que salga en orden)
  const omCfg = cfg.order_match;
  const [orderList, setOrderList] = useState<Array<{ id: string; label: string }>>(() => {
    const base = [...(omCfg?.items || [])];
    for (let i = base.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [base[i], base[j]] = [base[j], base[i]];
    }
    if (base.length > 1 && base.every((it, idx) => it.id === (omCfg?.items || [])[idx]?.id)) {
      base.push(base.shift()!);
    }
    return base;
  });
  const shuffledMatchLeft = useMemo(() => {
    const base = [...(omCfg?.items || [])];
    for (let i = base.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [base[i], base[j]] = [base[j], base[i]];
    }
    return base;
  }, [hotspot.id]);
  const shuffledMatchRight = useMemo(() => {
    const base = [...(omCfg?.right_items || [])];
    for (let i = base.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [base[i], base[j]] = [base[j], base[i]];
    }
    return base;
  }, [hotspot.id]);
  const [matchPairs, setMatchPairs] = useState<Record<string, string>>({});
  const [activeLeftId, setActiveLeftId] = useState<string | null>(null);
  const [lastTapPct, setLastTapPct] = useState<{ x: number; y: number } | null>(null);

  const hintsRemaining = Math.max(0, (hotspot.hint_count || 0) - unlockedHints.length);
  const isDisabled = submitting || cooldownLeft > 0;

  const handleConfirm = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isDisabled) return;

    if (cType === 'numeric') {
      onSubmit({ code: digits.join('') });
    } else if (cType === 'word') {
      if (!wordInput.trim()) return;
      onSubmit({ word: wordInput.trim() });
    } else if (cType === 'quiz') {
      const answers = shuffledQuiz.map((_, idx) =>
        quizSelected[idx] !== undefined ? quizSelected[idx] : -1
      );
      if (answers.some((a) => a < 0)) return;
      onSubmit({ answers });
    } else if (cType === 'item') {
      if (!pickedItemId) return;
      onSubmit({ item_id: pickedItemId }, pickedItemId);
    } else if (cType === 'sequence') {
      if (isSwitchesChallenge) {
        onSubmit({ sequence: switchStates.map((v) => (v ? '1' : '0')) });
      } else {
        if (seqTokens.length < seqLength) return;
        onSubmit({ sequence: seqTokens });
      }
    } else if (cType === 'order_match') {
      if (clozeCfg) {
        if (clozeBlankCount === 0) return;
        const normalizedValues: string[] = [];
        for (let i = 0; i < clozeBlankCount; i++) {
          const raw = (clozeValues[i] || '').trim();
          if (!raw) return;
          normalizedValues.push(normalizeClozeAnswer(raw));
        }
        onSubmit({ expected: normalizedValues });
      } else if (bucketsCfg) {
        if (Object.keys(bucketAssignments).length < shuffledBucketCards.length) return;
        onSubmit({ expected: bucketAssignments });
      } else if (omCfg?.mode === 'match') {
        if (Object.keys(matchPairs).length < shuffledMatchLeft.length) return;
        onSubmit({ expected: matchPairs });
      } else {
        onSubmit({ expected: orderList.map((it) => it.id) });
      }
    }
  };

  const moveOrderItem = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= orderList.length) return;
    const copy = [...orderList];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    setOrderList(copy);
  };

  return (
    <div
      onClick={() => !submitting && onClose()}
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`max-w-lg w-full max-h-[90vh] overflow-y-auto rounded-3xl border p-6 space-y-4 shadow-2xl animate-fade-in ${skinMeta.panelBg} ${skinMeta.panelBorder} ${skinMeta.fontClass}`}
      >
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${skinMeta.accentBadge}`}>
              {hotspot.action_type === 'exit'
                ? t('challenge.badgeExit')
                : cType === 'minigame'
                ? t('challenge.badgeMinigame')
                : t('challenge.badgeLock')}
            </span>
            <h3 className="text-lg font-black text-white pt-1">{hotspot.title}</h3>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {cfg.prompt && (
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed bg-black/30 border border-white/10 rounded-2xl p-3.5">
            {cfg.prompt}
          </p>
        )}

        {/* Cooldown activo */}
        {cooldownLeft > 0 && (
          <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-2">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              {wrongAttemptsCount > 0
                ? t('challenge.cooldownProgressive', { count: wrongAttemptsCount, seconds: cooldownLeft })
                : t('challenge.cooldownGeneric', { seconds: cooldownLeft })}
            </span>
          </div>
        )}

        {/* Feedback */}
        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-bold ${
              feedback.kind === 'error'
                ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                : feedback.kind === 'success'
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* CUERPO DEL RETO */}
        {cType === 'minigame' ? (
          <MinigameRunner
            kind={cfg.minigame_kind || 'dino_jump'}
            difficulty={cfg.minigame_difficulty || 'normal'}
            skin={skin}
            failsCount={minigameFails}
            onWin={(res) => onSubmit({ won: true, elapsed_ms: res.elapsed_ms, score: res.score })}
            onFail={() => onMinigameFail?.()}
          />
        ) : (
        <form onSubmit={handleConfirm} className="space-y-4">
          {/* 1. CANDADO NUMÉRICO */}
          {cType === 'numeric' && (
            <div className="flex items-center justify-center gap-2 sm:gap-3 py-2">
              {digits.map((val, idx) => (
                <div key={idx} className="flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={() =>
                      setDigits((prev) => prev.map((d, i) => (i === idx ? (d + 1) % 10 : d)))
                    }
                    className="w-11 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-black cursor-pointer"
                  >
                    ▲
                  </button>
                  <div className="w-12 h-14 rounded-xl bg-black/70 border-2 border-white/25 flex items-center justify-center font-mono text-2xl font-black text-amber-300 shadow-inner">
                    {val}
                  </div>
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={() =>
                      setDigits((prev) => prev.map((d, i) => (i === idx ? (d + 9) % 10 : d)))
                    }
                    className="w-11 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-black cursor-pointer"
                  >
                    ▼
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 2. CANDADO DE PALABRA / CONTRASEÑA (y DECODIFICADOR CÉSAR / MORSE) */}
          {cType === 'word' && (
            <div className="space-y-3">
              {cfg.cipher && (
                <div className="p-3.5 rounded-2xl bg-black/45 border border-amber-400/30 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                      {cfg.cipher.mode === 'morse' ? t('challenge.cipherMorseTitle') : t('challenge.cipherCaesarTitle')}
                    </span>
                    {cfg.cipher.hint_shift && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200">
                        {cfg.cipher.hint_shift}
                      </span>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-950 border border-white/15 font-mono text-sm sm:text-base font-black tracking-widest text-amber-300 text-center break-all select-all">
                    {cfg.cipher.encoded_text}
                  </div>

                  {cfg.cipher.mode === 'caesar' ? (
                    <div className="space-y-2.5 pt-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-300">
                        <span>{t('challenge.caesarWheelLabel')}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCaesarShift((s) => (s + 25) % 26)}
                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white font-black cursor-pointer"
                          >
                            ◀
                          </button>
                          <span className="font-mono text-cyan-300 min-w-[78px] text-center">
                            A = {String.fromCharCode(65 + caesarShift)} (+{caesarShift})
                          </span>
                          <button
                            type="button"
                            onClick={() => setCaesarShift((s) => (s + 1) % 26)}
                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white font-black cursor-pointer"
                          >
                            ▶
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={25}
                        value={caesarShift}
                        onChange={(e) => setCaesarShift(Number(e.target.value))}
                        className="w-full accent-cyan-400 cursor-pointer"
                      />

                      {/* Tabla de equivalencias letra a letra (sin revelar la palabra automáticamente) */}
                      <div className="p-2.5 rounded-xl bg-slate-950/90 border border-cyan-400/25 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                          <span>
                            {t('challenge.caesarTableInstructionBefore')}
                            <strong className="text-amber-300">{t('challenge.caesarTableCipherWord')}</strong>
                            {t('challenge.caesarTableInstructionMiddle')}
                            <strong className="text-cyan-300">{t('challenge.caesarTableRealWord')}</strong>:
                          </span>
                        </div>
                        <div className="grid grid-cols-7 sm:grid-cols-9 gap-1 font-mono text-[11px]">
                          {'QAZWSXEDCRFVTGBYHNUJMIKOLP'.split('').map((cipherChar) => {
                            const cipherCode = cipherChar.charCodeAt(0) - 65;
                            const realChar = String.fromCharCode(65 + ((cipherCode - caesarShift + 26) % 26));
                            return (
                              <div
                                key={cipherChar}
                                className="px-1 py-1 rounded bg-white/5 border border-white/10 text-center leading-tight"
                              >
                                <span className="text-amber-300 font-black">{cipherChar}</span>
                                <span className="text-slate-500 mx-0.5">→</span>
                                <span className="text-cyan-300 font-black">{realChar}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowMorseChart((v) => !v)}
                        className="w-full py-1.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-cyan-200 cursor-pointer transition"
                      >
                        {showMorseChart ? t('challenge.morseHideTable') : t('challenge.morseShowTable')}
                      </button>
                      {showMorseChart && (
                        <div className="grid grid-cols-4 sm:grid-cols-6 gap-1 p-2 rounded-xl bg-slate-950/90 border border-white/10 max-h-44 overflow-y-auto">
                          {MORSE_TABLE.map((entry) => (
                            <div
                              key={entry.char}
                              className="px-1.5 py-1 rounded-lg bg-white/5 flex items-center justify-between text-[10px] font-mono"
                            >
                              <span className="font-black text-amber-300">{entry.char}</span>
                              <span className="text-slate-200">{entry.code}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <input
                  type="text"
                  autoFocus
                  disabled={isDisabled}
                  value={wordInput}
                  onChange={(e) => setWordInput(e.target.value)}
                  placeholder={
                    cfg.placeholder ||
                    (cfg.cipher ? t('challenge.wordCipherPlaceholder') : t('challenge.wordPlaceholder'))
                  }
                  className="w-full px-4 py-3 rounded-2xl bg-black/50 border border-white/20 text-white font-bold text-sm focus:outline-none focus:border-amber-400"
                />
                <p className="text-[11px] text-slate-400">
                  {cfg.case_hint || t('challenge.caseInsensitiveHint')}
                </p>
              </div>
            </div>
          )}

          {/* 3. PREGUNTAS TIPO TEST DE TEMARIO */}
          {cType === 'quiz' && (
            <div className="space-y-4">
              {shuffledQuiz.map((q, qIdx) => (
                <div key={q.id || qIdx} className="space-y-2 p-3.5 rounded-2xl bg-black/30 border border-white/10">
                  <p className="text-xs sm:text-sm font-extrabold text-white">
                    {qIdx + 1}. {q.question || (q as any).text || (q as any).enunciado || (q as any).pregunta || (q as any).prompt || (q as any).title || ''}
                  </p>
                  <div className="space-y-1.5">
                    {q.shuffledOptions.map((opt) => {
                      const picked = quizSelected[qIdx] === opt.origIdx;
                      return (
                        <button
                          key={opt.origIdx}
                          type="button"
                          disabled={isDisabled}
                          onClick={() =>
                            setQuizSelected((prev) => ({ ...prev, [qIdx]: opt.origIdx }))
                          }
                          className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                            picked
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-black/40 border-white/10 text-slate-200 hover:border-white/30'
                          }`}
                        >
                          {opt.text}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 4. COMBINACIÓN CON OBJETO DEL INVENTARIO */}
          {cType === 'item' && (
            <div className="space-y-2">
              {inventory.length === 0 ? (
                <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl p-3">
                  {t('challenge.emptyInventory')}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {inventory.map((it) => {
                    const active = pickedItemId === it.id;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => setPickedItemId(it.id)}
                        className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition cursor-pointer ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-white'
                            : 'bg-black/35 border-white/10 text-slate-200 hover:border-white/30'
                        }`}
                      >
                        <span className="text-2xl">{it.icon}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-black truncate">{it.name}</div>
                          <div className="text-[10px] text-slate-400 line-clamp-2">{it.description}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 5B. PANEL DE INTERRUPTORES V/F */}
          {isSwitchesChallenge && (
            <div className="space-y-2.5">
              <p className="text-[11px] text-slate-300 font-bold">
                {t('challenge.switchesInstructionBefore')}
                <span className="text-emerald-300">{t('challenge.switchesOnLabel')}</span>
                {t('challenge.switchesInstructionMiddle')}
                <span className="text-slate-400">{t('challenge.switchesOffLabel')}</span>
                {t('challenge.switchesInstructionAfter')}
              </p>
              <div className="space-y-2">
                {switchesList.map((sw, idx) => {
                  const isOn = Boolean(switchStates[idx]);
                  return (
                    <button
                      key={sw.id || idx}
                      type="button"
                      disabled={isDisabled}
                      onClick={() =>
                        setSwitchStates((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                      }
                      className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                        isOn
                          ? 'bg-emerald-500/15 border-emerald-400/50 text-white'
                          : 'bg-black/40 border-white/15 text-slate-200 hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-3 h-3 rounded-full shrink-0 transition ${
                            isOn
                              ? 'bg-emerald-400 shadow-[0_0_10px_#34d399]'
                              : 'bg-slate-600'
                          }`}
                        />
                        <span className="text-xs sm:text-sm font-bold leading-snug">{sw.label}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-md ${
                            isOn ? 'bg-emerald-500/25 text-emerald-300' : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {isOn ? t('challenge.switchBadgeOn') : t('challenge.switchBadgeOff')}
                        </span>
                        <div
                          className={`w-11 h-6 rounded-full p-0.5 transition flex items-center ${
                            isOn ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
                          }`}
                        >
                          <div className="w-5 h-5 rounded-full bg-white shadow" />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. CANDADO DIRECCIONAL / SECUENCIA DE SÍMBOLOS */}
          {cType === 'sequence' && !isSwitchesChallenge && (
            <div className="space-y-3">
              {/* Casillas introducidas */}
              <div className="flex items-center justify-center gap-2">
                {Array.from({ length: seqLength }).map((_, idx) => {
                  const tok = seqTokens[idx];
                  const sym = (cfg.symbols || []).find((s) => s.id === tok);
                  const dir = DIRECTION_TOKENS.find((d) => d.id === tok);
                  return (
                    <div
                      key={idx}
                      className="w-12 h-12 rounded-xl bg-black/60 border-2 border-white/25 flex items-center justify-center text-xl font-black text-amber-300"
                    >
                      {sym ? sym.label : dir ? dir.label : '·'}
                    </div>
                  );
                })}
                {seqTokens.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSeqTokens([])}
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 cursor-pointer"
                    title={t('challenge.clearSequence')}
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Botonera direccional o símbolos */}
              {cfg.sequence_mode === 'symbols' && (cfg.symbols || []).length > 0 ? (
                <div className="flex flex-wrap justify-center gap-2">
                  {(cfg.symbols || []).map((sym) => (
                    <button
                      key={sym.id}
                      type="button"
                      disabled={isDisabled || seqTokens.length >= seqLength}
                      onClick={() => setSeqTokens((prev) => [...prev, sym.id])}
                      className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 text-lg font-black cursor-pointer border border-white/15"
                    >
                      {sym.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-2 max-w-xs mx-auto">
                  {DIRECTION_TOKENS.map((d) => {
                    const Icon = d.icon;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        disabled={isDisabled || seqTokens.length >= seqLength}
                        onClick={() => setSeqTokens((prev) => [...prev, d.id])}
                        className="py-3 rounded-xl bg-white/10 hover:bg-amber-500/25 disabled:opacity-40 text-white flex items-center justify-center border border-white/15 cursor-pointer"
                      >
                        <Icon className="w-5 h-5" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 6B. TOCAR ZONA EN IMAGEN (MAPA DE CALOR / PUNTO EXACTO) */}
          {cType === 'order_match' && cfg.image_target && (
            <div className="space-y-2.5">
              <p className="text-[11px] text-amber-300 font-bold">
                {t('challenge.imageTargetPrompt')}
              </p>
              <div
                onClick={(e) => {
                  if (isDisabled) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const xPct = ((e.clientX - rect.left) / rect.width) * 100;
                  const yPct = ((e.clientY - rect.top) / rect.height) * 100;
                  setLastTapPct({ x: xPct, y: yPct });
                  const hit = (cfg.image_target?.zones || []).find(
                    (z) => xPct >= z.x && xPct <= z.x + z.w && yPct >= z.y && yPct <= z.y + z.h
                  );
                  onSubmit({ expected: hit ? hit.id : '__miss__' });
                }}
                className="relative w-full aspect-video rounded-2xl overflow-hidden border-2 border-white/20 bg-black cursor-crosshair select-none"
              >
                {cfg.image_target.image_url ? (
                  <img
                    src={cfg.image_target.image_url}
                    alt={hotspot.title}
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                    {t('challenge.imageTargetMissing')}
                  </div>
                )}

                {cfg.image_target.show_zones &&
                  (cfg.image_target.zones || []).map((z) => (
                    <div
                      key={z.id}
                      style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, height: `${z.h}%` }}
                      className="absolute rounded-lg border-2 border-dashed border-amber-400/60 bg-amber-400/10 pointer-events-none"
                    />
                  ))}

                {lastTapPct && (
                  <div
                    style={{ left: `${lastTapPct.x}%`, top: `${lastTapPct.y}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 border-amber-400 bg-amber-400/25 pointer-events-none animate-ping"
                  />
                )}
              </div>
            </div>
          )}

          {/* 6C. TEXTO CON HUECOS (CLOZE) */}
          {cType === 'order_match' && clozeCfg && (
            <div className="space-y-3">
              <p className="text-[11px] text-amber-300 font-bold">
                {t('challenge.clozePrompt')}
              </p>
              <div className="p-4 rounded-2xl bg-black/40 border border-white/15 text-xs sm:text-sm text-slate-100 leading-8">
                {clozeParts.map((part, idx) => {
                  const match = part.match(/^\{\{(\d+)\}\}$/);
                  if (!match) {
                    return <span key={idx}>{part}</span>;
                  }
                  const blankIdx = Number(match[1]);
                  const opts = shuffledClozeOptions[blankIdx];
                  if (opts && opts.length > 0) {
                    return (
                      <select
                        key={idx}
                        disabled={isDisabled}
                        value={clozeValues[blankIdx] || ''}
                        onChange={(e) =>
                          setClozeValues((prev) => ({ ...prev, [blankIdx]: e.target.value }))
                        }
                        className="inline-block mx-1 my-0.5 px-2.5 py-1 rounded-lg bg-slate-900 border-2 border-amber-400/50 focus:border-amber-400 text-amber-200 font-bold text-xs sm:text-sm outline-none cursor-pointer"
                      >
                        <option value="">{t('challenge.clozeSelectPlaceholder')}</option>
                        {opts.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    );
                  }
                  return (
                    <input
                      key={idx}
                      type="text"
                      disabled={isDisabled}
                      value={clozeValues[blankIdx] || ''}
                      onChange={(e) =>
                        setClozeValues((prev) => ({ ...prev, [blankIdx]: e.target.value }))
                      }
                      placeholder={t('challenge.clozeBlankPlaceholder', { index: blankIdx + 1 })}
                      className="inline-block mx-1 my-0.5 w-32 sm:w-36 px-2.5 py-0.5 rounded-lg bg-slate-950 border-2 border-amber-400/50 focus:border-amber-400 text-amber-200 font-bold text-xs sm:text-sm outline-none"
                    />
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400">
                {t('challenge.caseInsensitiveHint')}
              </p>
            </div>
          )}

          {/* 6D. CLASIFICADOR EN CUBOS (BUCKETS) */}
          {cType === 'order_match' && !clozeCfg && bucketsCfg && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-amber-300 font-bold">
                  {t('challenge.bucketsPrompt')}
                </span>
                <span className="font-mono font-bold text-slate-300">
                  {Object.keys(bucketAssignments).length}/{shuffledBucketCards.length}
                </span>
              </div>

              {/* Cubos / Categorías (también clicables si hay tarjeta seleccionada) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(bucketsCfg.categories || []).map((cat) => {
                  const assignedCount = Object.values(bucketAssignments).filter((cId) => cId === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      disabled={isDisabled || !activeBucketCardId}
                      onClick={() => {
                        if (!activeBucketCardId) return;
                        setBucketAssignments((prev) => ({ ...prev, [activeBucketCardId]: cat.id }));
                        setActiveBucketCardId(null);
                      }}
                      className={`p-2.5 rounded-xl border text-center transition ${
                        activeBucketCardId
                          ? 'bg-amber-500/15 border-amber-400/60 hover:bg-amber-500/25 cursor-pointer'
                          : 'bg-black/35 border-white/15'
                      }`}
                    >
                      <div className="text-xs font-black text-white truncate">{cat.label}</div>
                      <div className="text-[10px] font-bold text-amber-300 mt-0.5">
                        {assignedCount} {assignedCount === 1 ? t('challenge.bucketCardSingular') : t('challenge.bucketCardPlural')}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Tarjetas barajadas con píldoras rápidas de categoría */}
              <div className="space-y-2">
                {shuffledBucketCards.map((card) => {
                  const assignedCatId = bucketAssignments[card.id];
                  const isSelected = activeBucketCardId === card.id;
                  return (
                    <div
                      key={card.id}
                      onClick={() => !isDisabled && setActiveBucketCardId(isSelected ? null : card.id)}
                      className={`p-3 rounded-xl border space-y-2 transition cursor-pointer ${
                        isSelected
                          ? 'bg-amber-500/20 border-amber-400'
                          : assignedCatId
                          ? 'bg-emerald-500/10 border-emerald-400/35'
                          : 'bg-black/40 border-white/15 hover:border-white/30'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">{card.label}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {(bucketsCfg.categories || []).map((cat) => {
                          const picked = assignedCatId === cat.id;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              disabled={isDisabled}
                              onClick={(e) => {
                                e.stopPropagation();
                                setBucketAssignments((prev) => ({ ...prev, [card.id]: cat.id }));
                                if (activeBucketCardId === card.id) setActiveBucketCardId(null);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                picked
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-sm'
                                  : 'bg-white/5 hover:bg-white/15 border-white/15 text-slate-300'
                              }`}
                            >
                              {picked ? `✓ ${cat.label}` : cat.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 6. ORDENAR SECUENCIA O EMPAREJAR CONCEPTOS */}
          {cType === 'order_match' && !cfg.image_target && !clozeCfg && !bucketsCfg && omCfg && (
            omCfg.mode === 'match' ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-black uppercase text-slate-400">{t('challenge.matchConcepts')}</div>
                  {shuffledMatchLeft.map((left) => {
                    const pairedRight = shuffledMatchRight.find(
                      (r) => r.id === matchPairs[left.id]
                    );
                    return (
                      <button
                        key={left.id}
                        type="button"
                        onClick={() => setActiveLeftId(left.id)}
                        className={`w-full p-2.5 rounded-xl border text-left text-xs font-bold cursor-pointer ${
                          activeLeftId === left.id
                            ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                            : pairedRight
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                            : 'bg-black/35 border-white/15 text-slate-200'
                        }`}
                      >
                        <div>{left.label}</div>
                        {pairedRight && (
                          <div className="text-[10px] text-emerald-300 mt-0.5">→ {pairedRight.label}</div>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] font-black uppercase text-slate-400">{t('challenge.matchPairs')}</div>
                  {shuffledMatchRight.map((right) => (
                    <button
                      key={right.id}
                      type="button"
                      disabled={!activeLeftId}
                      onClick={() => {
                        if (!activeLeftId) return;
                        setMatchPairs((prev) => ({ ...prev, [activeLeftId]: right.id }));
                        setActiveLeftId(null);
                      }}
                      className="w-full p-2.5 rounded-xl border bg-black/35 border-white/15 hover:border-amber-400 disabled:opacity-50 text-left text-xs text-slate-200 cursor-pointer"
                    >
                      {right.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-400">{t('challenge.orderInstruction')}</p>
                {orderList.map((it, idx) => (
                  <div
                    key={it.id}
                    className="p-2.5 rounded-xl bg-black/35 border border-white/15 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-white/10 text-amber-300 font-black flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="font-bold text-white">{it.label}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveOrderItem(idx, -1)}
                        className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === orderList.length - 1}
                        onClick={() => moveOrderItem(idx, 1)}
                        className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {/* Botón enviar (oculto en tocar zona en imagen porque envía al pulsar) */}
          {!(cType === 'order_match' && cfg.image_target) && (
            <button
              type="submit"
              disabled={isDisabled}
              className={`w-full py-3 rounded-2xl font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 transition ${skinMeta.buttonPrimary}`}
            >
              {cType === 'item' ? <KeyRound className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>
                {submitting
                  ? t('challenge.checking')
                  : cooldownLeft > 0
                  ? t('challenge.waitSeconds', { seconds: cooldownLeft })
                  : t('challenge.submitSolution')}
              </span>
            </button>
          )}
        </form>
        )}

        {/* Pistas progresivas */}
        {(unlockedHints.length > 0 || (hintsRemaining > 0 && onRequestHint)) && (
          <div className="pt-3 border-t border-white/10 space-y-2">
            {unlockedHints.map((h, i) => (
              <div
                key={i}
                className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-start gap-2"
              >
                <Lightbulb className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-black">{t('player.hintNumber', { level: h.level || i + 1 })}</span>
                  <span>{h.text}</span>
                </div>
              </div>
            ))}
            {hintsRemaining > 0 && onRequestHint && (
              <button
                type="button"
                onClick={onRequestHint}
                className="text-xs font-bold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>{t('challenge.requestHint', { count: hintsRemaining })}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
