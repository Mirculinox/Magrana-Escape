import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Coins,
  Download,
  ExternalLink,
  GraduationCap,
  Lightbulb,
  Search,
  Trophy,
  Users,
} from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import { supabase } from '../utils/supabase';
import type { EscapeHotspot, EscapeRoom, EscapeRun, EscapeSession } from '../types/escape';

interface EvaluationViewProps {
  teacherId: string;
  rooms: EscapeRoom[];
  controlClasses: Array<{ id: string; name: string }>;
  initialRoomId?: string;
}

interface AttemptLogSummary {
  id: string;
  session_id: string;
  run_id: string;
  hotspot_id: string;
  is_correct: boolean;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}m ${String(ss).padStart(2, '0')}s`;
}

interface EnrichedRun {
  run: EscapeRun;
  session: EscapeSession;
  room: EscapeRoom | null;
  className: string | null;
  dayKey: string;
  dayLabel: string;
}

function formatDayKey(
  iso: string | null | undefined,
  intlLocale: string,
  noDateLabel: string,
  todayFormatter: (date: string) => string
): { key: string; label: string } {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return { key: '0000-00-00', label: noDateLabel };
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const key = `${yyyy}-${mm}-${dd}`;

  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const formatted = d.toLocaleDateString(intlLocale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return {
    key,
    label: key === todayKey ? todayFormatter(formatted) : formatted,
  };
}

export default function EvaluationView({
  teacherId,
  rooms,
  controlClasses,
  initialRoomId = 'all',
}: EvaluationViewProps) {
  const { t, locale } = useMagranaI18n();
  const intlLocale = locale === 'ca' || locale === 'va' ? 'ca-ES' : locale === 'gl' ? 'gl-ES' : locale === 'eu' ? 'eu-ES' : 'es-ES';
  const formatDay = useCallback(
    (iso?: string | null) =>
      formatDayKey(iso, intlLocale, t('eval.noDate'), (date) => t('eval.todayPrefix', { date })),
    [intlLocale, t]
  );
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<EscapeSession[]>([]);
  const [runs, setRuns] = useState<EscapeRun[]>([]);
  const [attemptLogs, setAttemptLogs] = useState<AttemptLogSummary[]>([]);
  const [hotspots, setHotspots] = useState<EscapeHotspot[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>(initialRoomId || 'all');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('all');
  const [showAnalytics, setShowAnalytics] = useState<boolean>(false);
  const [expandedRunDetails, setExpandedRunDetails] = useState<Record<string, boolean>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (initialRoomId) {
      setSelectedRoomId(initialRoomId);
      setSelectedSessionId('all');
    }
  }, [initialRoomId]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2400);
  };

  const loadEvaluationData = useCallback(async () => {
    if (!teacherId) return;
    setLoading(true);
    try {
      const { data: sessData } = await supabase
        .from('escape_sessions')
        .select('*')
        .eq('teacher_id', teacherId)
        .order('created_at', { ascending: false })
        .limit(120);

      const sessList = (sessData || []) as EscapeSession[];
      setSessions(sessList);

      if (sessList.length === 0) {
        setRuns([]);
        return;
      }

      const sessIds = sessList.map((s) => s.id);
      const roomIds = Array.from(new Set(sessList.map((s) => s.room_id).filter(Boolean)));
      const [{ data: runsData }, { data: logsData }, { data: hsData }] = await Promise.all([
        supabase
          .from('escape_runs')
          .select('*')
          .in('session_id', sessIds)
          .order('started_at', { ascending: false })
          .limit(500),
        supabase
          .from('escape_attempt_logs')
          .select('id, session_id, run_id, hotspot_id, is_correct')
          .in('session_id', sessIds)
          .limit(2000),
        roomIds.length > 0
          ? supabase
              .from('escape_hotspots')
              .select('id, room_id, title, action_type, challenge_type')
              .in('room_id', roomIds)
          : Promise.resolve({ data: [] }),
      ]);

      setRuns((runsData || []) as EscapeRun[]);
      setAttemptLogs((logsData || []) as AttemptLogSummary[]);
      setHotspots((hsData || []) as EscapeHotspot[]);
    } finally {
      setLoading(false);
    }
  }, [teacherId]);

  useEffect(() => {
    loadEvaluationData();
  }, [loadEvaluationData]);

  const roomById = useMemo(() => {
    const m = new Map<string, EscapeRoom>();
    rooms.forEach((r) => m.set(r.id, r));
    return m;
  }, [rooms]);

  const sessionById = useMemo(() => {
    const m = new Map<string, EscapeSession>();
    sessions.forEach((s) => m.set(s.id, s));
    return m;
  }, [sessions]);

  const classById = useMemo(() => {
    const m = new Map<string, string>();
    controlClasses.forEach((c) => m.set(c.id, c.name));
    return m;
  }, [controlClasses]);

  const hotspotById = useMemo(() => {
    const m = new Map<string, EscapeHotspot>();
    hotspots.forEach((h) => m.set(h.id, h));
    return m;
  }, [hotspots]);

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (selectedRoomId !== 'all' && s.room_id !== selectedRoomId) return false;
      if (selectedClassFilter === 'free' && s.magrana_class_id) return false;
      if (selectedClassFilter !== 'all' && selectedClassFilter !== 'free' && s.magrana_class_id !== selectedClassFilter) return false;
      return true;
    });
  }, [sessions, selectedRoomId, selectedClassFilter]);

  const enriched = useMemo<EnrichedRun[]>(() => {
    const q = searchTerm.trim().toLowerCase();
    return runs
      .map((run) => {
        const session = sessionById.get(run.session_id);
        if (!session) return null;
        if (selectedRoomId !== 'all' && run.room_id !== selectedRoomId) return null;
        if (selectedClassFilter === 'free' && session.magrana_class_id) return null;
        if (selectedClassFilter !== 'all' && selectedClassFilter !== 'free' && session.magrana_class_id !== selectedClassFilter) return null;
        if (selectedSessionId !== 'all' && run.session_id !== selectedSessionId) return null;
        const room = roomById.get(run.room_id) || null;
        const className = session.magrana_class_id
          ? classById.get(session.magrana_class_id) || t('eval.controlClassFallback')
          : null;
        const { key: dayKey, label: dayLabel } = formatDay(run.started_at || session.started_at);

        if (q) {
          const membersText = (run.members || []).map((m) => m.name).join(' ').toLowerCase();
          const haystack = `${run.team_name} ${membersText} ${room?.title || ''} ${className || ''}`.toLowerCase();
          if (!haystack.includes(q)) return null;
        }
        return { run, session, room, className, dayKey, dayLabel };
      })
      .filter((x): x is EnrichedRun => Boolean(x));
  }, [runs, sessionById, roomById, classById, selectedRoomId, selectedClassFilter, selectedSessionId, searchTerm, formatDay, t]);

  // Resumen global y analíticas globales del filtro actual (Escape Room / Grupo de Control / Sesión)
  const globalSummary = useMemo(() => {
    const totalRuns = enriched.length;
    const escapedRuns = enriched.filter((e) => e.run.status === 'escaped');
    const escapeRate = totalRuns > 0 ? Math.round((escapedRuns.length / totalRuns) * 100) : 0;

    const scored = enriched.filter((e) => e.run.score !== null && e.run.score !== undefined);
    const avgScore =
      scored.length > 0
        ? scored.reduce((acc, e) => acc + Number(e.run.score || 0), 0) / scored.length
        : null;

    const timedRuns = enriched.filter((e) => Number(e.run.elapsed_seconds || 0) > 0);
    const avgElapsed =
      timedRuns.length > 0
        ? timedRuns.reduce((acc, e) => acc + Number(e.run.elapsed_seconds || 0), 0) / timedRuns.length
        : null;

    const avgErrors =
      totalRuns > 0
        ? enriched.reduce((acc, e) => acc + Number(e.run.wrong_attempts_count || 0), 0) / totalRuns
        : 0;
    const avgHints =
      totalRuns > 0
        ? enriched.reduce((acc, e) => acc + Number(e.run.hints_used_count || 0), 0) / totalRuns
        : 0;

    // Distribución de notas (normalizada sobre 10)
    const dist = { sobresaliente: 0, notable: 0, aprobado: 0, suspenso: 0 };
    for (const e of scored) {
      const maxS = e.room?.grading_config?.max_score || 10;
      const norm10 = (Number(e.run.score || 0) / Math.max(1, maxS)) * 10;
      if (norm10 >= 9) dist.sobresaliente += 1;
      else if (norm10 >= 7) dist.notable += 1;
      else if (norm10 >= 5) dist.aprobado += 1;
      else dist.suspenso += 1;
    }

    // Dificultad por prueba (cuellos de botella) a partir de escape_attempt_logs
    const activeRunIds = new Set(enriched.map((e) => e.run.id));
    const hsStatsMap = new Map<string, { hotspotId: string; title: string; attempts: number; fails: number; ok: number }>();
    for (const lg of attemptLogs) {
      if (!activeRunIds.has(lg.run_id)) continue;
      const hs = hotspotById.get(lg.hotspot_id);
      const cur = hsStatsMap.get(lg.hotspot_id) || {
        hotspotId: lg.hotspot_id,
        title: hs?.title || t('eval.untitledChallenge'),
        attempts: 0,
        fails: 0,
        ok: 0,
      };
      cur.attempts += 1;
      if (lg.is_correct) cur.ok += 1;
      else cur.fails += 1;
      hsStatsMap.set(lg.hotspot_id, cur);
    }
    const challengeDifficulty = Array.from(hsStatsMap.values()).sort((a, b) => b.fails - a.fails);

    // Historial por sesión lanzada
    const activeSessIds = new Set(enriched.map((e) => e.session.id));
    const sessionHistory = filteredSessions
      .filter((s) => selectedSessionId === 'all' || s.id === selectedSessionId)
      .filter((s) => activeSessIds.has(s.id) || selectedRoomId !== 'all')
      .map((s) => {
        const sRuns = enriched.filter((e) => e.session.id === s.id);
        const sEscaped = sRuns.filter((e) => e.run.status === 'escaped').length;
        const sScored = sRuns.filter((e) => e.run.score !== null && e.run.score !== undefined);
        const sAvg =
          sScored.length > 0
            ? (sScored.reduce((acc, e) => acc + Number(e.run.score || 0), 0) / sScored.length).toFixed(1)
            : null;
        return {
          session: s,
          roomTitle: roomById.get(s.room_id)?.title || s.title,
          className: s.magrana_class_id ? classById.get(s.magrana_class_id) || t('eval.controlClassShort') : t('eval.freePinAccess'),
          dayLabel: formatDay(s.started_at).label,
          participants: sRuns.length,
          escaped: sEscaped,
          avgScore: sAvg,
        };
      });

    return {
      totalRuns,
      escapedCount: escapedRuns.length,
      escapeRate,
      avgScore,
      scoredCount: scored.length,
      avgElapsed,
      avgErrors,
      avgHints,
      dist,
      challengeDifficulty,
      sessionHistory,
    };
  }, [enriched, attemptLogs, hotspotById, filteredSessions, selectedSessionId, selectedRoomId, roomById, classById, formatDay, t]);

  // Agrupación 1: por Clase de Magrana Control
  const classGroups = useMemo(() => {
    const map = new Map<string, { id: string; title: string; items: EnrichedRun[] }>();
    enriched
      .filter((e) => Boolean(e.session.magrana_class_id))
      .forEach((item) => {
        const cid = item.session.magrana_class_id!;
        const entry = map.get(cid) || {
          id: `class:${cid}`,
          title: item.className || t('eval.unnamedClass'),
          items: [],
        };
        entry.items.push(item);
        map.set(cid, entry);
      });
    return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title));
  }, [enriched, t]);

  // Agrupación 2: Acceso libre por Día
  const dayGroups = useMemo(() => {
    const map = new Map<string, { id: string; dayKey: string; title: string; items: EnrichedRun[] }>();
    enriched
      .filter((e) => !e.session.magrana_class_id)
      .forEach((item) => {
        const entry = map.get(item.dayKey) || {
          id: `day:${item.dayKey}`,
          dayKey: item.dayKey,
          title: item.dayLabel,
          items: [],
        };
        entry.items.push(item);
        map.set(item.dayKey, entry);
      });
    return Array.from(map.values()).sort((a, b) => b.dayKey.localeCompare(a.dayKey));
  }, [enriched]);

  // Abrir el primer grupo automáticamente si ninguno está abierto aún
  useEffect(() => {
    if (Object.keys(openGroups).length > 0) return;
    const firstId = classGroups[0]?.id || dayGroups[0]?.id;
    if (firstId) setOpenGroups({ [firstId]: true });
  }, [classGroups, dayGroups, openGroups]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleScoreSave = async (runItem: EscapeRun, maxScore: number, raw: string) => {
    const parsed = raw.trim() === '' ? null : Math.max(0, Math.min(maxScore, Number(raw)));
    setRuns((prev) => prev.map((r) => (r.id === runItem.id ? { ...r, score: parsed } : r)));
    setSavingId(runItem.id);
    try {
      await supabase.from('escape_runs').update({ score: parsed }).eq('id', runItem.id);
      showToast(t('eval.toastScoreSaved', { team: runItem.team_name }));
    } finally {
      setSavingId(null);
    }
  };

  const handleAwardCoins = async (item: EnrichedRun) => {
    const { run, session, room } = item;
    if (!session.edukard_room_id) return;
    const baseCoins = Math.max(5, Number(room?.grading_config?.edukard_coins_reward ?? 25));
    const coins = run.status === 'escaped' ? baseCoins : Math.max(5, Math.round(baseCoins * 0.6));
    let hadError = false;
    for (const m of run.members || []) {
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
        console.error('[Escape Eval Edukard] award error:', error);
      }
    }
    if (hadError) {
      showToast(t('eval.toastCoinsError'));
      return;
    }
    await supabase.from('escape_runs').update({ edukard_rewarded: true }).eq('id', run.id);
    setRuns((prev) => prev.map((r) => (r.id === run.id ? { ...r, edukard_rewarded: true } : r)));
    showToast(t('live.toastCoinsSentTeam', { coins, team: run.team_name }));
  };

  const exportGroupCsv = (groupTitle: string, items: EnrichedRun[]) => {
    const header = [
      t('eval.csvTeam'),
      t('eval.csvMembers'),
      t('eval.csvEscapeRoom'),
      t('eval.csvStatus'),
      t('eval.csvMilestones'),
      t('eval.csvHints'),
      t('eval.csvMistakes'),
      t('eval.csvScore'),
      t('eval.csvDate'),
    ];
    const rows = items.map(({ run, room, dayKey }) => [
      run.team_name,
      (run.members || []).map((m) => m.name).join(' / '),
      room?.title || '',
      run.status === 'escaped' ? t('live.escapedBadge') : run.status,
      String(run.solved_hotspot_ids?.length || 0),
      String(run.hints_used_count || 0),
      String(run.wrong_attempts_count || 0),
      run.score !== null && run.score !== undefined ? String(run.score) : '',
      dayKey,
    ]);
    const csv = [header, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `evaluacion_escape_${groupTitle.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getRunElapsedSeconds = (run: EscapeRun): number | null => {
    if (Number(run.elapsed_seconds || 0) > 0) return Number(run.elapsed_seconds);
    if (run.started_at && run.finished_at) {
      const diff = Math.floor((new Date(run.finished_at).getTime() - new Date(run.started_at).getTime()) / 1000);
      if (diff > 0) return diff;
    }
    return null;
  };

  const getStudentChallengeBreakdown = (run: EscapeRun) => {
    const runLogs = attemptLogs.filter((l) => l.run_id === run.id);
    const map = new Map<string, { hotspotId: string; title: string; attempts: number; fails: number; solved: boolean }>();
    for (const lg of runLogs) {
      const hs = hotspotById.get(lg.hotspot_id);
      const cur = map.get(lg.hotspot_id) || {
        hotspotId: lg.hotspot_id,
        title: hs?.title || t('live.challengeFallback'),
        attempts: 0,
        fails: 0,
        solved: (run.solved_hotspot_ids || []).includes(lg.hotspot_id),
      };
      cur.attempts += 1;
      if (!lg.is_correct) cur.fails += 1;
      if (lg.is_correct) cur.solved = true;
      map.set(lg.hotspot_id, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.fails - a.fails || b.attempts - a.attempts);
  };

  const renderGroupCard = (
    groupId: string,
    title: string,
    icon: React.ReactNode,
    items: EnrichedRun[],
    badgeLabel: string
  ) => {
    const isOpen = Boolean(openGroups[groupId]);
    const escapedCount = items.filter((i) => i.run.status === 'escaped').length;
    const scoredItems = items.filter((i) => i.run.score !== null && i.run.score !== undefined);
    const avgScore =
      scoredItems.length > 0
        ? (scoredItems.reduce((acc, i) => acc + Number(i.run.score || 0), 0) / scoredItems.length).toFixed(1)
        : null;

    return (
      <div key={groupId} className="magrana-card rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-2 bg-[#EBE3DA]/50 dark:bg-slate-800/60 border-b border-[#D9CEC3] dark:border-slate-700/70">
          <button
            type="button"
            onClick={() => toggleGroup(groupId)}
            className="flex items-center gap-2.5 text-left cursor-pointer min-w-0 flex-1"
          >
            {isOpen ? (
              <ChevronDown className="w-4 h-4 text-[#78350F] dark:text-amber-400 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            )}
            <span className="text-[#78350F] dark:text-amber-400 shrink-0">{icon}</span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">{title}</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#78350F]/10 dark:bg-amber-500/15 text-[#78350F] dark:text-amber-300">
                  {badgeLabel}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('eval.groupMeta', { total: items.length, escaped: escapedCount })}
                {avgScore ? t('eval.groupAvgSuffix', { avg: avgScore }) : ''}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => exportGroupCsv(title, items)}
            className="px-2.5 py-1.5 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>

        {isOpen && (
          <div className="divide-y divide-[#D9CEC3]/60 dark:divide-slate-700/60">
            {items.map((item) => {
              const { run, session, room } = item;
              const maxScore = room?.grading_config?.max_score || 10;
              const evalStyle = room?.grading_config?.evaluation_style || (room?.grading_mode === 'graded' ? 'graded' : 'manual');
              const memberNames = (run.members || []).map((m) => m.name).filter(Boolean);
              const elapsedSec = getRunElapsedSeconds(run);
              const breakdown = getStudentChallengeBreakdown(run);
              const topFail = breakdown.find((b) => b.fails > 0);
              const isDetailOpen = Boolean(expandedRunDetails[run.id]);

              return (
                <div
                  key={run.id}
                  className="px-4 py-3 space-y-2 hover:bg-[#EBE3DA]/25 dark:hover:bg-slate-800/40 transition"
                >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white">{run.team_name}</span>
                      {run.status === 'escaped' ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#15803D]/15 text-[#15803D] dark:text-emerald-300 inline-flex items-center gap-1">
                          <Trophy className="w-3 h-3" />
                          {t('live.escapedBadge')}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                          {t('eval.inProgressBadge')}
                        </span>
                      )}
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {evalStyle === 'graded'
                          ? t('editor.evalGradedShort')
                          : evalStyle === 'formative'
                          ? t('editor.evalFormativeShort')
                          : t('editor.evalManualShort')}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {room?.title || session.title}
                      </span>
                      <span className="font-mono text-[10px] text-[#78350F] dark:text-amber-400">PIN {session.pin_code}</span>
                      {memberNames.length > 1 && <span>👥 {memberNames.join(' · ')}</span>}
                      {elapsedSec !== null && <span className="font-semibold text-sky-700 dark:text-sky-300">⏱️ {formatDuration(elapsedSec)}</span>}
                      <span>{t('eval.milestonesCount', { count: run.solved_hotspot_ids?.length || 0 })}</span>
                      <span>{t('eval.hintsCount', { count: run.hints_used_count || 0 })}</span>
                      <span>{t('eval.failsCount', { count: run.wrong_attempts_count || 0 })}</span>
                      {topFail && (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          {t('eval.mostFailsIn', { title: topFail.title, count: topFail.fails })}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {breakdown.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedRunDetails((prev) => ({ ...prev, [run.id]: !prev[run.id] }))}
                        className="px-2 py-1 rounded-lg border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {isDetailOpen ? t('eval.hideDetailBtn') : t('eval.showDetailBtn')}
                      </button>
                    )}
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{t('eval.scoreLabel')}</span>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={maxScore}
                        defaultValue={run.score ?? ''}
                        key={`${run.id}-${run.score ?? 'empty'}`}
                        onBlur={(e) => handleScoreSave(item.run, maxScore, e.target.value)}
                        placeholder="—"
                        disabled={savingId === run.id}
                        className="magrana-input w-16 px-2 py-1 rounded-lg text-center text-xs font-extrabold"
                      />
                      <span className="text-[11px] text-slate-400">/{maxScore}</span>
                    </div>

                    {session.edukard_room_id && !run.edukard_rewarded && (
                      <button
                        type="button"
                        onClick={() => handleAwardCoins(item)}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        title={t('eval.sendCoinsTitle')}
                      >
                        <Coins className="w-3.5 h-3.5" />
                        <span>{t('live.giveCoinsBtn')}</span>
                      </button>
                    )}
                    {run.edukard_rewarded && (
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400" title={t('eval.coinsDeliveredTitle')}>
                        ✓ 🪙
                      </span>
                    )}

                    <Link
                      to={`/session/${session.id}`}
                      title={t('eval.openControlRoomTitle')}
                      className="p-1.5 rounded-lg border border-[#D9CEC3] dark:border-slate-700 text-slate-500 hover:text-[#78350F] dark:hover:text-amber-300"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                {/* Detalle individual desplegable: tiempo y fallos por prueba */}
                {isDetailOpen && breakdown.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#F5EFEA]/80 dark:bg-slate-900/70 border border-[#D9CEC3]/80 dark:border-slate-700/80 space-y-2 animate-fade-in">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {t('eval.individualBreakdownTitle')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                      {breakdown.map((b) => (
                        <div
                          key={b.hotspotId}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                            b.fails > 0
                              ? 'bg-rose-500/10 border-rose-400/30 text-rose-800 dark:text-rose-200'
                              : 'bg-emerald-500/10 border-emerald-400/30 text-emerald-800 dark:text-emerald-200'
                          }`}
                        >
                          <span className="font-bold truncate">
                            {b.solved ? '✓ ' : '• '}
                            {b.title}
                          </span>
                          <span className="shrink-0 font-extrabold">
                            {b.fails} {b.fails === 1 ? t('live.failSingular') : t('live.failPlural')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Filtros superiores */}
      <div className="magrana-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
            {t('eval.filterRoomLabel')}
          </label>
          <select
            value={selectedRoomId}
            onChange={(e) => {
              setSelectedRoomId(e.target.value);
              setSelectedSessionId('all');
            }}
            className="magrana-input w-full px-3 py-2 rounded-xl text-xs font-bold"
          >
            <option value="all">{t('eval.filterAllRooms', { count: rooms.length })}</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
            {t('eval.filterClassLabel')}
          </label>
          <select
            value={selectedClassFilter}
            onChange={(e) => {
              setSelectedClassFilter(e.target.value);
              setSelectedSessionId('all');
            }}
            className="magrana-input w-full px-3 py-2 rounded-xl text-xs font-bold"
          >
            <option value="all">{t('eval.filterAllClasses')}</option>
            <option value="free">{t('eval.filterFreeOnly')}</option>
            {controlClasses.map((c) => (
              <option key={c.id} value={c.id}>
                🎓 {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
            {t('eval.filterSessionLabel')}
          </label>
          <select
            value={selectedSessionId}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="magrana-input w-full px-3 py-2 rounded-xl text-xs font-bold"
          >
            <option value="all">{t('eval.filterAllSessions', { count: filteredSessions.length })}</option>
            {filteredSessions.map((s) => (
              <option key={s.id} value={s.id}>
                PIN {s.pin_code} · {formatDay(s.started_at).label} ({s.status === 'finished' ? t('eval.statusFinished') : t('eval.statusLive')})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
            {t('eval.filterSearchLabel')}
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('eval.filterSearchPh')}
              className="magrana-input w-full pl-8 pr-3 py-2 rounded-xl text-xs"
            />
          </div>
        </div>
      </div>

      {/* Selector visual de sesiones lanzadas (entra a cualquier sesión para ver sus analíticas globales e individuales) */}
      {!loading && filteredSessions.length > 0 && (
        <div className="magrana-card rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#78350F] dark:text-amber-400 flex items-center gap-1.5">
              <Calendar className="w-4 h-4" />
              <span>{t('eval.launchedSessionsHeading', { count: filteredSessions.length })}</span>
            </h2>
            {selectedSessionId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedSessionId('all')}
                className="text-xs font-bold text-[#78350F] dark:text-amber-300 hover:underline cursor-pointer"
              >
                {t('eval.viewAllSessionsBtn')}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {filteredSessions.slice(0, 12).map((s) => {
              const isSelected = selectedSessionId === s.id;
              const sRunsCount = runs.filter((r) => r.session_id === s.id).length;
              const clsName = s.magrana_class_id ? classById.get(s.magrana_class_id) : null;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedSessionId(isSelected ? 'all' : s.id);
                    if (!isSelected) setShowAnalytics(true);
                  }}
                  className={`px-3 py-2 rounded-xl border text-left text-xs transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#78350F] text-white border-[#78350F] shadow-sm'
                      : 'bg-white dark:bg-slate-800/80 border-[#D9CEC3] dark:border-slate-700 hover:border-[#78350F]/60 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <span className="font-mono">{s.pin_code}</span>
                    <span className="truncate max-w-[160px]">{roomById.get(s.room_id)?.title || s.title}</span>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : s.status === 'finished'
                          ? 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {s.status === 'finished' ? t('eval.statusFinished') : s.status === 'paused' ? t('eval.statusPaused') : t('eval.statusLive')}
                    </span>
                  </div>
                  <div className={`text-[10px] mt-0.5 ${isSelected ? 'text-amber-100' : 'text-slate-500 dark:text-slate-400'}`}>
                    {formatDay(s.started_at).label} · {clsName || t('eval.freePinShort')} · {t('eval.partShort', { count: sRunsCount })}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Resumen Global + Analíticas globales desplegables */}
      {!loading && (enriched.length > 0 || globalSummary.sessionHistory.length > 0) && (
        <div className="magrana-card rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#78350F] dark:text-amber-400" />
                <span>
                  {selectedSessionId !== 'all' && sessionById.get(selectedSessionId)
                    ? t('eval.sessionSummaryTitle', { pin: sessionById.get(selectedSessionId)!.pin_code })
                    : t('eval.globalSummaryTitle')}
                  {selectedRoomId !== 'all' && roomById.get(selectedRoomId)
                    ? ` · ${roomById.get(selectedRoomId)!.title}`
                    : ''}
                  {selectedClassFilter !== 'all' && selectedClassFilter !== 'free' && classById.get(selectedClassFilter)
                    ? ` · ${classById.get(selectedClassFilter)}`
                    : ''}
                </span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('eval.sessionsAndRunsMeta', { sessions: globalSummary.sessionHistory.length, runs: globalSummary.totalRuns })}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAnalytics((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-[#78350F]/10 hover:bg-[#78350F]/20 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-[#78350F] dark:text-amber-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>{showAnalytics ? t('eval.hideGlobalAnalytics') : t('eval.showGlobalAnalytics')}</span>
              {showAnalytics ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* KPIs principales */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-xl bg-[#EBE3DA]/50 dark:bg-slate-800/70 border border-[#D9CEC3]/70 dark:border-slate-700/70">
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Users className="w-3 h-3" /> {t('eval.kpiParticipations')}
              </div>
              <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">{globalSummary.totalRuns}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('eval.kpiEscapedCount', { count: globalSummary.escapedCount })}</div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
              <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                <Trophy className="w-3 h-3" /> {t('eval.kpiSuccessRate')}
              </div>
              <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-0.5">{globalSummary.escapeRate}%</div>
              <div className="text-[10px] text-emerald-700/75 dark:text-emerald-300/75">{t('eval.kpiCompletedEscape')}</div>
            </div>

            <div className="p-3 rounded-xl bg-[#78350F]/10 dark:bg-amber-500/10 border border-[#78350F]/25 dark:border-amber-500/25">
              <div className="text-[10px] font-bold uppercase text-[#78350F] dark:text-amber-300 flex items-center gap-1">
                <GraduationCap className="w-3 h-3" /> {t('eval.kpiAvgScore')}
              </div>
              <div className="text-lg font-black text-[#78350F] dark:text-amber-300 mt-0.5">
                {globalSummary.avgScore !== null ? globalSummary.avgScore.toFixed(1) : '—'}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('eval.kpiEvaluatedCount', { count: globalSummary.scoredCount })}</div>
            </div>

            <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/25">
              <div className="text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300 flex items-center gap-1">
                <Clock className="w-3 h-3" /> {t('eval.kpiAvgTime')}
              </div>
              <div className="text-lg font-black text-sky-700 dark:text-sky-300 mt-0.5">
                {globalSummary.avgElapsed !== null ? formatDuration(globalSummary.avgElapsed) : '—'}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('eval.kpiPerRun')}</div>
            </div>

            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 col-span-2 sm:col-span-1">
              <div className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> {t('eval.kpiErrorsHints')}
              </div>
              <div className="text-lg font-black text-rose-700 dark:text-rose-300 mt-0.5">
                {globalSummary.avgErrors.toFixed(1)} <span className="text-xs font-bold opacity-70">/ {globalSummary.avgHints.toFixed(1)}</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Lightbulb className="w-2.5 h-2.5" /> {t('eval.kpiAvgPerTeam')}
              </div>
            </div>
          </div>

          {/* Panel desplegable de analíticas globales */}
          {showAnalytics && (
            <div className="pt-4 border-t border-[#D9CEC3] dark:border-slate-700/80 grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fade-in">
              {/* Distribución de notas */}
              <div className="p-4 rounded-2xl bg-[#F5EFEA]/70 dark:bg-slate-900/60 border border-[#D9CEC3]/70 dark:border-slate-700/70 space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  {t('eval.gradeDistTitle')}
                </h3>
                {globalSummary.scoredCount === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t('eval.noGradesInFilter')}</p>
                ) : (
                  <div className="space-y-2">
                    {[
                      { label: t('eval.gradeOutstanding'), count: globalSummary.dist.sobresaliente, color: 'bg-emerald-500' },
                      { label: t('eval.gradeNotable'), count: globalSummary.dist.notable, color: 'bg-sky-500' },
                      { label: t('eval.gradePass'), count: globalSummary.dist.aprobado, color: 'bg-amber-500' },
                      { label: t('eval.gradeFail'), count: globalSummary.dist.suspenso, color: 'bg-rose-500' },
                    ].map((row) => {
                      const pct = Math.round((row.count / Math.max(1, globalSummary.scoredCount)) * 100);
                      return (
                        <div key={row.label} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            <span>{row.label}</span>
                            <span>{row.count} ({pct}%)</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div className={`h-full rounded-full ${row.color}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Dificultad por prueba (cuellos de botella) */}
              <div className="p-4 rounded-2xl bg-[#F5EFEA]/70 dark:bg-slate-900/60 border border-[#D9CEC3]/70 dark:border-slate-700/70 space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  {t('eval.difficultyTitle')}
                </h3>
                {globalSummary.challengeDifficulty.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t('eval.noAttemptLogs')}</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {globalSummary.challengeDifficulty.slice(0, 8).map((st) => {
                      const okRate = Math.round((st.ok / Math.max(1, st.attempts)) * 100);
                      return (
                        <div key={st.hotspotId} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-slate-800 dark:text-slate-200 truncate">{st.title}</span>
                            <span className="shrink-0 font-bold text-slate-500 dark:text-slate-400">
                              <span className="text-rose-600 dark:text-rose-400">{t('eval.failsAndSuccessRate', { fails: st.fails, pct: okRate })}</span>
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-rose-500/25 overflow-hidden">
                            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${okRate}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Historial de sesiones lanzadas */}
              {globalSummary.sessionHistory.length > 0 && (
                <div className="lg:col-span-2 p-4 rounded-2xl bg-[#F5EFEA]/70 dark:bg-slate-900/60 border border-[#D9CEC3]/70 dark:border-slate-700/70 space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    {t('eval.sessionHistoryTitle', { count: globalSummary.sessionHistory.length })}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                    {globalSummary.sessionHistory.map((h) => (
                      <div
                        key={h.session.id}
                        className="px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800/90 border border-[#D9CEC3]/70 dark:border-slate-700/70 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-black text-[#78350F] dark:text-amber-300">{h.session.pin_code}</span>
                            <span className="font-bold text-slate-900 dark:text-white truncate">{h.roomTitle}</span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                h.session.status === 'finished'
                                  ? 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {h.session.status === 'finished' ? t('eval.statusFinished') : h.session.status === 'paused' ? t('eval.statusPaused') : t('eval.statusLive')}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {h.dayLabel} · {h.className} · {t('eval.partShort', { count: h.participants })} · {t('eval.kpiEscapedCount', { count: h.escaped })}
                            {h.avgScore ? t('eval.sessionHistoryAvg', { avg: h.avgScore }) : ''}
                          </div>
                        </div>
                        <Link
                          to={`/session/${h.session.id}`}
                          title={t('eval.openControlRoomShort')}
                          className="p-1.5 rounded-lg border border-[#D9CEC3] dark:border-slate-700 text-slate-500 hover:text-[#78350F] dark:hover:text-amber-300 shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="text-center py-14 text-xs text-slate-500 dark:text-slate-400">
          {t('eval.loadingResults')}
        </div>
      ) : enriched.length === 0 ? (
        <div className="magrana-card rounded-3xl border-dashed p-12 text-center space-y-2">
          <div className="text-4xl">📊</div>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
            {t('eval.emptyTitle')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t('eval.emptyDescBefore')}
            <strong>{t('eval.emptyDescControl')}</strong>
            {t('eval.emptyDescMiddle')}
            <strong>{t('eval.emptyDescDay')}</strong>
            {t('eval.emptyDescAfter')}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {classGroups.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#78350F] dark:text-amber-400 flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4" />
                <span>{t('eval.groupedByClassTitle', { count: classGroups.length })}</span>
              </h2>
              <div className="space-y-3">
                {classGroups.map((g) =>
                  renderGroupCard(g.id, g.title, <GraduationCap className="w-4 h-4" />, g.items, 'Magrana Control')
                )}
              </div>
            </section>
          )}

          {dayGroups.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Calendar className="w-4 h-4" />
                <span>{t('eval.groupedByDayTitle', { count: dayGroups.length })}</span>
              </h2>
              <div className="space-y-3">
                {dayGroups.map((g) =>
                  renderGroupCard(g.id, g.title, <Calendar className="w-4 h-4" />, g.items, t('eval.freeAccessBadge'))
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#78350F] text-white text-xs font-bold shadow-xl animate-fade-in">
          ✓ {toast}
        </div>
      )}
    </div>
  );
}
