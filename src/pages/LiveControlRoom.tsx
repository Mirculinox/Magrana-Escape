import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  Clock,
  Coins,
  Copy,
  Lightbulb,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  Send,
  StopCircle,
  Trophy,
  Unlock,
  Users,
} from 'lucide-react';
import { LanguageSelector, useMagranaI18n } from '@magrana/ui';
import { supabase } from '../utils/supabase';
import EscapeTutorialButton from '../components/EscapeTutorialButton';
import { getSkin } from '../utils/skins';
import { copyTextSafe } from '../utils/clipboard';
import type { EscapeHotspot, EscapeRoom, EscapeRun, EscapeScene, EscapeSession } from '../types/escape';

interface AttemptLogRow {
  id: string;
  run_id: string;
  hotspot_id: string;
  challenge_type: string;
  is_correct: boolean;
  suspect_shortcut: boolean;
}

function formatStopwatch(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (hh > 0) {
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export default function LiveControlRoom() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { t, locale } = useMagranaI18n();
  const intlLocale = locale === 'ca' || locale === 'va' ? 'ca-ES' : locale === 'gl' ? 'gl-ES' : locale === 'eu' ? 'eu-ES' : 'es-ES';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number>(Date.now());
  const [session, setSession] = useState<EscapeSession | null>(null);
  const [room, setRoom] = useState<EscapeRoom | null>(null);
  const [scenes, setScenes] = useState<EscapeScene[]>([]);
  const [hotspots, setHotspots] = useState<EscapeHotspot[]>([]);
  const [runs, setRuns] = useState<EscapeRun[]>([]);
  const [logs, setLogs] = useState<AttemptLogRow[]>([]);

  const [projectorMode, setProjectorMode] = useState(false);
  const [globalHintDraft, setGlobalHintDraft] = useState('');
  const [copiedPin, setCopiedPin] = useState(false);
  const [overrideFragKey, setOverrideFragKey] = useState('');
  const [overrideFragVal, setOverrideFragVal] = useState('');
  const [overrideGateKey, setOverrideGateKey] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [expandedRunIds, setExpandedRunIds] = useState<Record<string, boolean>>({});

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? null : p)), 2600);
  };

  const loadAll = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    try {
      const { data: sess } = await supabase
        .from('escape_sessions')
        .select('*')
        .eq('id', sessionId)
        .single();
      if (!sess) return;
      setSession(sess as EscapeSession);
      setGlobalHintDraft(sess.global_hint || '');

      const [{ data: rm }, { data: scs }, { data: hss }, { data: rns }, { data: lgs }] = await Promise.all([
        supabase.from('escape_rooms').select('*').eq('id', sess.room_id).single(),
        supabase.from('escape_scenes').select('*').eq('room_id', sess.room_id).order('order_index', { ascending: true }),
        supabase.from('escape_hotspots').select('*').eq('room_id', sess.room_id).order('order_index', { ascending: true }),
        supabase.from('escape_runs').select('*').eq('session_id', sessionId).order('updated_at', { ascending: false }),
        supabase.from('escape_attempt_logs').select('id, run_id, hotspot_id, challenge_type, is_correct, suspect_shortcut').eq('session_id', sessionId),
      ]);
      setRoom(rm as EscapeRoom);
      setScenes((scs || []) as EscapeScene[]);
      setHotspots((hss || []) as EscapeHotspot[]);
      setRuns((rns || []) as EscapeRun[]);
      setLogs((lgs || []) as AttemptLogRow[]);
      setLastSyncAt(Date.now());
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  // Refresco silencioso en vivo (evita tener que recargar la página/iframe)
  const refreshLiveState = useCallback(
    async (showSpinner = false) => {
      if (!sessionId) return;
      if (showSpinner) setRefreshing(true);
      try {
        const [{ data: sess }, { data: rns }, { data: lgs }] = await Promise.all([
          supabase.from('escape_sessions').select('*').eq('id', sessionId).single(),
          supabase.from('escape_runs').select('*').eq('session_id', sessionId).order('updated_at', { ascending: false }),
          supabase
            .from('escape_attempt_logs')
            .select('id, run_id, hotspot_id, challenge_type, is_correct, suspect_shortcut')
            .eq('session_id', sessionId),
        ]);
        if (sess) setSession(sess as EscapeSession);
        if (rns) setRuns(rns as EscapeRun[]);
        if (lgs) setLogs(lgs as AttemptLogRow[]);
        setLastSyncAt(Date.now());
      } finally {
        if (showSpinner) setRefreshing(false);
      }
    },
    [sessionId]
  );

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Auto-refresco silencioso cada 5 segundos como respaldo al Realtime
  useEffect(() => {
    if (!sessionId || session?.status === 'finished') return;
    const poll = setInterval(() => {
      void refreshLiveState(false);
    }, 5000);
    return () => clearInterval(poll);
  }, [sessionId, session?.status, refreshLiveState]);

  // Realtime sync on escape_runs and escape_sessions (se apaga automáticamente cuando la sala está finalizada)
  useEffect(() => {
    if (!sessionId || !session || session.status === 'finished') return;
    const ch = supabase
      .channel(`control-room-${sessionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'escape_runs', filter: `session_id=eq.${sessionId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setRuns((prev) => [payload.new as EscapeRun, ...prev.filter((r) => r.id !== (payload.new as any).id)]);
          } else if (payload.eventType === 'UPDATE') {
            setRuns((prev) => prev.map((r) => (r.id === (payload.new as any).id ? (payload.new as EscapeRun) : r)));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'escape_sessions', filter: `id=eq.${sessionId}` },
        (payload) => {
          setSession(payload.new as EscapeSession);
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'escape_attempt_logs', filter: `session_id=eq.${sessionId}` },
        (payload) => {
          setLogs((prev) => [payload.new as AttemptLogRow, ...prev.slice(0, 299)]);
        }
      )
      .subscribe();

    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearInterval(tick);
      supabase.removeChannel(ch);
    };
  }, [sessionId, session?.status]);

  const sessionElapsedSeconds = useMemo(() => {
    if (!session?.started_at || session.status === 'waiting') return 0;
    const startMs = new Date(session.started_at).getTime();
    if (Number.isNaN(startMs)) return 0;
    const endIso = (session as any).ended_at || (session as any).finished_at || null;
    const endMs =
      session.status === 'finished' && endIso
        ? new Date(endIso).getTime()
        : nowMs;
    return Math.max(0, Math.floor((endMs - startMs) / 1000));
  }, [session, nowMs]);

  const challengeIdSet = useMemo(
    () => new Set(hotspots.filter((h) => h.action_type === 'challenge' || h.action_type === 'exit').map((h) => h.id)),
    [hotspots]
  );

  const totalChallenges = Math.max(1, challengeIdSet.size);

  const sceneById = useMemo(() => {
    const m = new Map<string, EscapeScene>();
    scenes.forEach((s) => m.set(s.id, s));
    return m;
  }, [scenes]);

  const hotspotById = useMemo(() => {
    const m = new Map<string, EscapeHotspot>();
    hotspots.forEach((h) => m.set(h.id, h));
    return m;
  }, [hotspots]);

  // Analítica pedagógica: preguntas/candados con más fallos
  const challengeStats = useMemo(() => {
    const map = new Map<string, { hotspot: EscapeHotspot; attempts: number; fails: number; shortcuts: number }>();
    for (const lg of logs) {
      const hs = hotspotById.get(lg.hotspot_id);
      if (!hs) continue;
      const cur = map.get(hs.id) || { hotspot: hs, attempts: 0, fails: 0, shortcuts: 0 };
      cur.attempts += 1;
      if (!lg.is_correct) cur.fails += 1;
      if (lg.suspect_shortcut) cur.shortcuts += 1;
      map.set(hs.id, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.fails - a.fails);
  }, [logs, hotspotById]);

  const suspectRunIds = useMemo(() => {
    return new Set(logs.filter((l) => l.suspect_shortcut).map((l) => l.run_id));
  }, [logs]);

  const updateSession = async (patch: Partial<EscapeSession>, msg: string) => {
    if (!session) return;
    setSession({ ...session, ...patch });
    await supabase.from('escape_sessions').update(patch).eq('id', session.id);
    showToast(msg);
  };

  const handleCollabOverride = async (action: 'unlock_gate' | 'reveal_fragment') => {
    if (!session) return;
    if (action === 'unlock_gate') {
      if (!overrideGateKey.trim()) return;
      const { error } = await supabase.rpc('escape_teacher_override_collab', {
        p_session_id: session.id,
        p_action: 'unlock_gate',
        p_key: overrideGateKey.trim(),
      });
      if (error) return alert(error.message);
      setOverrideGateKey('');
      showToast(t('live.toastGateUnlocked'));
    } else {
      if (!overrideFragKey.trim() || !overrideFragVal.trim()) return;
      const { error } = await supabase.rpc('escape_teacher_override_collab', {
        p_session_id: session.id,
        p_action: 'reveal_fragment',
        p_key: overrideFragKey.trim(),
        p_value: overrideFragVal.trim(),
        p_label: overrideFragKey.trim(),
      });
      if (error) return alert(error.message);
      setOverrideFragKey('');
      setOverrideFragVal('');
      showToast(t('live.toastFragmentRevealed'));
    }
  };

  const handleAwardEdukardCoins = async (runItem: EscapeRun) => {
    if (!session?.edukard_room_id) return;
    const baseCoins = Math.max(5, Number(room?.grading_config?.edukard_coins_reward ?? 25));
    const coins = runItem.status === 'escaped' ? baseCoins : Math.max(5, Math.round(baseCoins * 0.6));
    let hadError = false;
    for (const m of runItem.members || []) {
      const { error } = await supabase.rpc('edukard_award_coins', {
        p_room_id: session.edukard_room_id,
        p_student_key: m.student_key,
        p_student_name: m.name,
        p_amount: coins,
        p_source: 'colab',
        p_source_ref_id: `escape:${session.id}:${m.student_key}`,
        p_note: `Magrana Escape: ${room?.title || 'Escape Room'}`,
        p_magrana_student_id: m.magrana_student_id || null,
      });
      if (error) {
        hadError = true;
        console.error('[Escape Edukard] award error:', error);
      }
    }
    if (hadError) {
      showToast(t('live.toastEdukardError'));
      return;
    }
    await supabase.from('escape_runs').update({ edukard_rewarded: true }).eq('id', runItem.id);
    setRuns((prev) => prev.map((r) => (r.id === runItem.id ? { ...r, edukard_rewarded: true } : r)));
    showToast(t('live.toastCoinsSentTeam', { coins, team: runItem.team_name }));
  };

  const handleAwardAllEdukardCoins = async () => {
    if (!session?.edukard_room_id) return;
    const pending = runs.filter((r) => !r.edukard_rewarded);
    if (pending.length === 0) return showToast(t('live.toastAllCoinsAlreadySent'));
    for (const r of pending) {
      await handleAwardEdukardCoins(r);
    }
    showToast(t('live.toastCoinsSentAll', { count: pending.length }));
  };

  const handleManualScoreChange = async (runItem: EscapeRun, rawVal: string) => {
    const val = rawVal.trim() === '' ? null : Math.max(0, Math.min(room?.grading_config?.max_score || 10, Number(rawVal)));
    setRuns((prev) => prev.map((r) => (r.id === runItem.id ? { ...r, score: val } : r)));
    await supabase.from('escape_runs').update({ score: val }).eq('id', runItem.id);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
        {t('live.loading')}
      </div>
    );
  }

  if (!session || !room) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 text-slate-300">
        {t('live.notFound')}
      </div>
    );
  }

  const skinMeta = getSkin(room.theme_skin);
  const escapedCount = runs.filter((r) => r.status === 'escaped').length;
  const fragments = session.collab_state?.fragments || {};
  const isAsyncSession = session?.collab_state?.session_mode === 'async';

  const unlockedGates = session.collab_state?.unlocked_gates || [];

  // VISTA PROYECTOR (limpia, sin spoilers ni alertas sensibles)
  if (projectorMode) {
    return (
      <div className={`min-h-screen p-6 sm:p-10 space-y-8 ${skinMeta.pageBg} ${skinMeta.fontClass}`}>
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="text-5xl">{skinMeta.icon}</span>
            <div>
              <h1 className="text-3xl sm:text-4xl font-black text-white">{room.title}</h1>
              <p className="text-sm opacity-75">
                {t('live.projectorEscaped', { escaped: escapedCount, total: runs.length })}
                {session.status === 'paused' ? t('live.projectorPausedSuffix') : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="px-5 py-3 rounded-2xl bg-black/50 border-2 border-sky-400/50 text-center">
              <div className="text-[10px] font-black uppercase tracking-widest text-sky-300">
                {session.status === 'waiting'
                  ? t('live.projectorWaiting')
                  : session.status === 'finished'
                  ? t('live.projectorDuration')
                  : t('live.projectorOpenTime')}
              </div>
              <div className="font-mono text-3xl sm:text-4xl font-black text-white tracking-wider">
                {formatStopwatch(sessionElapsedSeconds)}
              </div>
            </div>
            <div className="px-6 py-3 rounded-2xl bg-black/50 border-2 border-amber-400/60 text-center">
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">{t('live.projectorPinLabel')}</div>
              <div className="font-mono text-3xl sm:text-4xl font-black text-white tracking-widest">
                {session.pin_code}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setProjectorMode(false)}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
            >
              {t('live.exitProjectorBtn')}
            </button>
          </div>
        </div>

        {Object.keys(fragments).length > 0 && (
          <div className="max-w-6xl mx-auto p-6 rounded-3xl bg-black/40 border border-amber-400/40 space-y-3">
            <div className="text-xs font-black uppercase tracking-wider text-amber-300">
              {t('live.projectorCollabTitle')}
            </div>
            <div className="flex flex-wrap gap-3">
              {Object.entries(fragments).map(([key, frag]) => (
                <div key={key} className="px-5 py-3 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-center">
                  <div className="text-[11px] font-bold text-emerald-300">{frag.label || key}</div>
                  <div className="font-mono text-2xl font-black text-white">{frag.value}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {runs.map((r) => {
            const solvedChallenges = r.solved_hotspot_ids.filter((id) => challengeIdSet.has(id)).length;
            const pct = Math.min(100, Math.round((solvedChallenges / totalChallenges) * 100));
            return (
              <div key={r.id} className={`p-5 rounded-2xl border space-y-2.5 ${skinMeta.panelBg} ${skinMeta.panelBorder}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-black text-white truncate">{r.team_name}</span>
                  {r.status === 'escaped' ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300 text-xs font-black">
                      {t('live.projectorEscapedBadge')}
                    </span>
                  ) : (
                    <span className="font-mono text-xs font-black text-amber-300">{pct}%</span>
                  )}
                </div>
                <div className="h-3 rounded-full bg-black/50 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${
                      r.status === 'escaped' ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${r.status === 'escaped' ? 100 : pct}%` }}
                  />
                </div>
                <div className="text-xs opacity-70 truncate">
                  📍 {sceneById.get(r.current_scene_id || '')?.title || t('live.inGameFallback')}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen mosaic-geometric-bg text-slate-100 pb-14">
      <header className="sticky top-0 z-30 border-b border-[#D9CEC3] dark:border-slate-800 bg-white/90 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/teacher"
              className="p-2 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-700 dark:text-white transition"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  {t('live.headerTitle', { title: room.title })}
                </h1>
                <button
                  type="button"
                  onClick={async () => {
                    const url = `${window.location.origin}/play/${session.pin_code}`;
                    const ok = await copyTextSafe(url);
                    if (ok) {
                      setCopiedPin(true);
                      setTimeout(() => setCopiedPin(false), 2000);
                    }
                  }}
                  className="px-2.5 py-0.5 rounded-lg bg-[#78350F]/10 dark:bg-amber-500/20 border border-[#78350F]/30 dark:border-amber-400/40 text-[#78350F] dark:text-amber-300 font-mono text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  title={t('live.copyStudentLinkTitle')}
                >
                  <span>PIN: {session.pin_code}</span>
                  {copiedPin ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
                {isAsyncSession ? (
                  <span
                    title="Sala abierta sin límite global: el tiempo de cada alumno comienza individualmente cuando pulsa Comenzar."
                    className="px-2.5 py-0.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1 border bg-sky-100 border-sky-300 text-sky-900 dark:bg-sky-500/20 dark:border-sky-400/40 dark:text-sky-200"
                  >
                    <Clock className="w-3 h-3" />
                    <span>Asíncrono · Tiempo individual</span>
                  </span>
                ) : (
                  <span
                    title={
                      session.status === 'waiting'
                        ? t('live.timerWaitingTitle')
                        : session.status === 'finished'
                        ? t('live.timerFinishedTitle')
                        : t('live.timerOpenTitle')
                    }
                    className={`px-2.5 py-0.5 rounded-lg font-mono text-xs font-extrabold inline-flex items-center gap-1 border ${
                      session.status === 'waiting'
                        ? 'bg-indigo-100 border-indigo-300 text-indigo-900 dark:bg-indigo-500/20 dark:border-indigo-400/40 dark:text-indigo-200'
                        : session.status === 'finished'
                        ? 'bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                        : session.status === 'paused'
                        ? 'bg-amber-100 border-amber-300 text-amber-900 dark:bg-amber-500/20 dark:border-amber-400/40 dark:text-amber-200'
                        : 'bg-emerald-100 border-emerald-300 text-emerald-900 dark:bg-emerald-500/20 dark:border-emerald-400/40 dark:text-emerald-200'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    <span>{session.status === 'waiting' ? t('live.timerWaitingLabel') : formatStopwatch(sessionElapsedSeconds)}</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('live.headerStats', {
                  teams: runs.length,
                  escaped: escapedCount,
                  extraMin: Math.round((session.extra_seconds || 0) / 60),
                })}
                <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-semibold">
                  {t('live.autoRefreshActive', {
                    time: new Date(lastSyncAt).toLocaleTimeString(intlLocale, {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    }),
                  })}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <EscapeTutorialButton section="sessions" />
            <LanguageSelector compact />
            <button
              type="button"
              onClick={() => void refreshLiveState(true)}
              disabled={refreshing}
              title={t('live.refreshTitle')}
              className="px-2.5 py-1.5 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{t('live.refreshBtn')}</span>
            </button>
            {session.status === 'finished' ? (
              <button
                type="button"
                onClick={() =>
                  updateSession(
                    { status: 'active' },
                    'Sala reactivada: los alumnos ya pueden entrar y el tiempo real está activo.'
                  )
                }
                className="px-4 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Reactivar sala</span>
              </button>
            ) : !isAsyncSession && session.status === 'waiting' ? (
              <button
                type="button"
                onClick={() =>
                  updateSession(
                    { status: 'active', started_at: new Date().toISOString() },
                    t('live.toastStarted')
                  )
                }
                className="px-4 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Comenzar</span>
              </button>
            ) : !isAsyncSession ? (
              <button
                type="button"
                onClick={() =>
                  updateSession(
                    { status: session.status === 'paused' ? 'active' : 'paused' },
                    session.status === 'paused' ? t('live.toastResumed') : t('live.toastPaused')
                  )
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm ${
                  session.status === 'paused'
                    ? 'bg-[#15803D] hover:bg-[#166534] text-white'
                    : 'bg-amber-600 hover:bg-amber-700 text-white'
                }`}
              >
                {session.status === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{session.status === 'paused' ? t('live.resumeBtn') : t('live.pauseBtn')}</span>
              </button>
            ) : null}

            {session.status !== 'finished' && (
              <button
                type="button"
                onClick={() =>
                  updateSession(
                    { extra_seconds: (session.extra_seconds || 0) + 300 },
                    t('live.toastExtra5Min')
                  )
                }
                className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-400 text-amber-950 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 dark:border-amber-400/40 dark:text-amber-100 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-xs"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>+5 min</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setProjectorMode(true)}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>{t('live.projectorViewBtn')}</span>
            </button>

            {session.status !== 'finished' && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(t('live.finishConfirm'))) {
                    updateSession({ status: 'finished' }, t('live.toastFinished'));
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-sm"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>{t('live.finishBtn')}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 pt-5 space-y-5">
        {/* Barra de pista global a toda la clase */}
        <div className="rounded-2xl bg-slate-900 border border-white/10 p-4 flex flex-wrap items-center gap-2.5">
          <Lightbulb className="w-4 h-4 text-amber-400 shrink-0" />
          <input
            type="text"
            value={globalHintDraft}
            onChange={(e) => setGlobalHintDraft(e.target.value)}
            placeholder={t('live.globalHintPlaceholder')}
            className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => updateSession({ global_hint: globalHintDraft.trim() || null }, t('live.toastGlobalHintUpdated'))}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{t('live.sendHintBtn')}</span>
          </button>
        </div>

        {/* Panel de Emergencia Colaborativa */}
        {room.collab_mode !== 'none' && (
          <div className="rounded-2xl bg-slate-900 border border-fuchsia-500/35 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-black uppercase tracking-wider text-fuchsia-300 flex items-center gap-1.5">
                <Unlock className="w-4 h-4" />
                <span>{t('live.collabControlTitle')}</span>
              </h2>
              <span className="text-[11px] text-slate-400">
                {t('live.collabControlStats', { gates: unlockedGates.length, fragments: Object.keys(fragments).length })}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={overrideGateKey}
                  onChange={(e) => setOverrideGateKey(e.target.value)}
                  placeholder={t('live.gateKeyPlaceholder')}
                  className="flex-1 px-3 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-white"
                />
                <button
                  type="button"
                  onClick={() => handleCollabOverride('unlock_gate')}
                  className="px-3 py-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-extrabold cursor-pointer shrink-0"
                >
                  {t('live.openGateBtn')}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={overrideFragKey}
                  onChange={(e) => setOverrideFragKey(e.target.value)}
                  placeholder={t('live.branchPlaceholder')}
                  className="w-32 px-3 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-white"
                />
                <input
                  type="text"
                  value={overrideFragVal}
                  onChange={(e) => setOverrideFragVal(e.target.value)}
                  placeholder={t('live.fragmentPlaceholder')}
                  className="flex-1 px-3 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-white font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleCollabOverride('reveal_fragment')}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold cursor-pointer shrink-0"
                >
                  {t('live.revealBtn')}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Progreso en vivo de equipos */}
          <section className="lg:col-span-8 rounded-2xl bg-slate-900 border border-white/10 p-5 space-y-3">
            <h2 className="text-sm font-black text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-400" />
              <span>{t('live.teamsHeading', { count: runs.length })}</span>
            </h2>

            {runs.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {t('live.waitingForStudentsBefore')}
                <strong className="font-mono text-amber-300">{session.pin_code}</strong>...
              </div>
            ) : (
              <div className="space-y-2.5">
                {runs.map((r) => {
                  const solvedChallenges = r.solved_hotspot_ids.filter((id) => challengeIdSet.has(id)).length;
                  const pct = Math.min(100, Math.round((solvedChallenges / totalChallenges) * 100));
                  const minutesIdle = Math.floor((nowMs - new Date(r.started_at).getTime()) / 60000);
                  const isStuck = r.status === 'in_progress' && minutesIdle >= 6 && solvedChallenges === 0;
                  const isSuspect = suspectRunIds.has(r.id);

                  return (
                    <div key={r.id} className="p-3.5 rounded-xl bg-slate-950/70 border border-white/10 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-white">{r.team_name}</span>
                          {r.assigned_role_key && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-fuchsia-500/20 text-fuchsia-300">
                              🤝 {r.assigned_role_key}
                            </span>
                          )}
                          {r.status === 'escaped' && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 inline-flex items-center gap-1">
                              <Trophy className="w-3 h-3" /> {t('live.escapedBadge')}
                            </span>
                          )}
                          {isStuck && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" /> {t('live.stuckBadge')}
                            </span>
                          )}
                          {isSuspect && (
                            <span
                              title={t('live.suspectTitle')}
                              className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300"
                            >
                              {t('live.suspectBadge')}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-sky-300 font-mono font-bold inline-flex items-center gap-1" title={t('live.timeSpentTitle')}>
                            <Clock className="w-3 h-3" />
                            {formatStopwatch(
                              r.elapsed_seconds > 0
                                ? r.elapsed_seconds
                                : r.finished_at
                                ? Math.max(0, Math.floor((new Date(r.finished_at).getTime() - new Date(r.started_at).getTime()) / 1000))
                                : Math.max(0, Math.floor((nowMs - new Date(r.started_at).getTime()) / 1000))
                            )}
                          </span>
                          <span className="text-slate-400">
                            💡 {r.hints_used_count} · ✕ {r.wrong_attempts_count}
                          </span>
                          {room.grading_mode === 'graded' && r.score !== null && (
                            <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 font-black">
                              {r.score}/{room.grading_config.max_score}
                            </span>
                          )}
                          {(room.grading_config?.evaluation_style || (room.grading_mode === 'graded' ? 'graded' : 'manual')) === 'manual' && (
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={room.grading_config?.max_score || 10}
                              value={r.score ?? ''}
                              onChange={(e) => handleManualScoreChange(r, e.target.value)}
                              placeholder={t('live.scorePlaceholder')}
                              title={t('live.manualScoreTitle')}
                              className="w-16 px-2 py-0.5 rounded-lg bg-slate-950 border border-white/15 text-center text-xs font-bold text-white"
                            />
                          )}
                          {session.edukard_room_id && !r.edukard_rewarded && (
                            <button
                              type="button"
                              onClick={() => handleAwardEdukardCoins(r)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Coins className="w-3 h-3" />
                              {t('live.giveCoinsBtn')}
                            </button>
                          )}
                          {r.edukard_rewarded && (
                            <span className="text-[10px] font-bold text-amber-400">✓ 🪙</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-slate-400">
                        <span className="truncate">📍 {sceneById.get(r.current_scene_id || '')?.title || t('live.startSceneFallback')}</span>
                        <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full ${r.status === 'escaped' ? 'bg-emerald-400' : 'bg-amber-400'}`}
                            style={{ width: `${r.status === 'escaped' ? 100 : pct}%` }}
                          />
                        </div>
                        <span className="font-mono font-bold text-white">{r.status === 'escaped' ? 100 : pct}%</span>
                      </div>
                      {(() => {
                        const runLogs = logs.filter((l) => l.run_id === r.id);
                        if (runLogs.length === 0) return null;
                        const byHs = new Map<string, { title: string; fails: number; solved: boolean }>();
                        for (const lg of runLogs) {
                          const hs = hotspotById.get(lg.hotspot_id);
                          const cur = byHs.get(lg.hotspot_id) || {
                            title: hs?.title || t('live.challengeFallback'),
                            fails: 0,
                            solved: r.solved_hotspot_ids.includes(lg.hotspot_id),
                          };
                          if (!lg.is_correct) cur.fails += 1;
                          if (lg.is_correct) cur.solved = true;
                          byHs.set(lg.hotspot_id, cur);
                        }
                        const sortedHs = Array.from(byHs.values()).sort((a, b) => b.fails - a.fails);
                        const isExp = Boolean(expandedRunIds[r.id]);
                        return (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setExpandedRunIds((prev) => ({ ...prev, [r.id]: !prev[r.id] }))}
                              className="text-[11px] font-bold text-amber-300/90 hover:text-amber-200 cursor-pointer"
                            >
                              {isExp ? t('live.hideChallengeDetail') : t('live.showChallengeDetail', { count: sortedHs.length })}
                            </button>
                            {isExp && (
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {sortedHs.map((item, idx) => (
                                  <span
                                    key={idx}
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${
                                      item.fails > 0
                                        ? 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                                        : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                                    }`}
                                  >
                                    {item.solved ? '✓ ' : '• '}
                                    {item.title}: {item.fails} {item.fails === 1 ? t('live.failSingular') : t('live.failPlural')}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Analítica pedagógica */}
          <aside className="lg:col-span-4 rounded-2xl bg-slate-900 border border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-black text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sky-400" />
                <span>{t('live.analyticsTitle')}</span>
              </h2>
              {session.edukard_room_id && runs.some((r) => !r.edukard_rewarded) && (
                <button
                  type="button"
                  onClick={handleAwardAllEdukardCoins}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>{t('live.giveCoinsAllBtn')}</span>
                </button>
              )}
            </div>
            {(room.grading_config?.evaluation_style || 'manual') === 'formative' && (
              <div className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-200 text-[11px] font-bold">
                {t('live.formativeBanner')}
              </div>
            )}

            {challengeStats.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">
                {t('live.analyticsEmpty')}
              </p>
            ) : (
              <div className="space-y-2">
                {challengeStats.map((st) => {
                  const failRate = st.attempts > 0 ? Math.round((st.fails / st.attempts) * 100) : 0;
                  return (
                    <div key={st.hotspot.id} className="p-3 rounded-xl bg-slate-950/70 border border-white/10 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">{st.hotspot.title}</span>
                        <span className={`font-mono font-black ${failRate >= 50 ? 'text-rose-400' : 'text-emerald-400'}`}>
                          {t('live.failRatePct', { pct: failRate })}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {t('live.attemptsFails', { attempts: st.attempts, fails: st.fails })}
                        {st.shortcuts > 0 ? t('live.shortcutSuffix', { count: st.shortcuts }) : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      </main>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black shadow-xl animate-fade-in">
          ✓ {toast}
        </div>
      )}
    </div>
  );
}
