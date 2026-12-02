import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Coins,
  Download,
  ExternalLink,
  GraduationCap,
  Search,
  Trophy,
} from 'lucide-react';
import { supabase } from '../utils/supabase';
import type { EscapeRoom, EscapeRun, EscapeSession } from '../types/escape';

interface EvaluationViewProps {
  teacherId: string;
  rooms: EscapeRoom[];
  controlClasses: Array<{ id: string; name: string }>;
}

interface EnrichedRun {
  run: EscapeRun;
  session: EscapeSession;
  room: EscapeRoom | null;
  className: string | null;
  dayKey: string;
  dayLabel: string;
}

function formatDayKey(iso?: string | null): { key: string; label: string } {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return { key: '0000-00-00', label: 'Sin fecha' };
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const key = `${yyyy}-${mm}-${dd}`;

  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const formatted = d.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return {
    key,
    label: key === todayKey ? `Hoy · ${formatted}` : formatted,
  };
}

export default function EvaluationView({ teacherId, rooms, controlClasses }: EvaluationViewProps) {
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<EscapeSession[]>([]);
  const [runs, setRuns] = useState<EscapeRun[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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
      const { data: runsData } = await supabase
        .from('escape_runs')
        .select('*')
        .in('session_id', sessIds)
        .order('started_at', { ascending: false })
        .limit(500);

      setRuns((runsData || []) as EscapeRun[]);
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

  const enriched = useMemo<EnrichedRun[]>(() => {
    const q = searchTerm.trim().toLowerCase();
    return runs
      .map((run) => {
        const session = sessionById.get(run.session_id);
        if (!session) return null;
        if (selectedRoomId !== 'all' && run.room_id !== selectedRoomId) return null;
        const room = roomById.get(run.room_id) || null;
        const className = session.magrana_class_id
          ? classById.get(session.magrana_class_id) || 'Clase de Magrana Control'
          : null;
        const { key: dayKey, label: dayLabel } = formatDayKey(run.started_at || session.started_at);

        if (q) {
          const membersText = (run.members || []).map((m) => m.name).join(' ').toLowerCase();
          const haystack = `${run.team_name} ${membersText} ${room?.title || ''} ${className || ''}`.toLowerCase();
          if (!haystack.includes(q)) return null;
        }
        return { run, session, room, className, dayKey, dayLabel };
      })
      .filter((x): x is EnrichedRun => Boolean(x));
  }, [runs, sessionById, roomById, classById, selectedRoomId, searchTerm]);

  // Agrupación 1: por Clase de Magrana Control
  const classGroups = useMemo(() => {
    const map = new Map<string, { id: string; title: string; items: EnrichedRun[] }>();
    enriched
      .filter((e) => Boolean(e.session.magrana_class_id))
      .forEach((item) => {
        const cid = item.session.magrana_class_id!;
        const entry = map.get(cid) || {
          id: `class:${cid}`,
          title: item.className || 'Clase sin nombre',
          items: [],
        };
        entry.items.push(item);
        map.set(cid, entry);
      });
    return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title));
  }, [enriched]);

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
      showToast(`Nota guardada para ${runItem.team_name}`);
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
      showToast('Error al enviar monedas a Edukard. Comprueba la sala vinculada.');
      return;
    }
    await supabase.from('escape_runs').update({ edukard_rewarded: true }).eq('id', run.id);
    setRuns((prev) => prev.map((r) => (r.id === run.id ? { ...r, edukard_rewarded: true } : r)));
    showToast(`+${coins} 🪙 enviados a ${run.team_name}`);
  };

  const exportGroupCsv = (groupTitle: string, items: EnrichedRun[]) => {
    const header = ['Alumno/Equipo', 'Integrantes', 'Escape Room', 'Estado', 'Hitos', 'Pistas', 'Fallos', 'Nota', 'Fecha'];
    const rows = items.map(({ run, room, dayKey }) => [
      run.team_name,
      (run.members || []).map((m) => m.name).join(' / '),
      room?.title || '',
      run.status === 'escaped' ? 'Escapado' : run.status,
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
                {items.length} participaciones · {escapedCount} escapados
                {avgScore ? ` · Media: ${avgScore}` : ''}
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

              return (
                <div
                  key={run.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#EBE3DA]/25 dark:hover:bg-slate-800/40 transition"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white">{run.team_name}</span>
                      {run.status === 'escaped' ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#15803D]/15 text-[#15803D] dark:text-emerald-300 inline-flex items-center gap-1">
                          <Trophy className="w-3 h-3" />
                          Escapado
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                          En curso
                        </span>
                      )}
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {evalStyle === 'graded' ? 'Evaluado' : evalStyle === 'formative' ? 'Formativo' : 'Manual'}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {room?.title || session.title}
                      </span>
                      {memberNames.length > 1 && <span>👥 {memberNames.join(' · ')}</span>}
                      <span>✓ {run.solved_hotspot_ids?.length || 0} hitos</span>
                      <span>💡 {run.hints_used_count || 0} pistas</span>
                      <span>✕ {run.wrong_attempts_count || 0} fallos</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Nota:</span>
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
                        title="Enviar monedas a Magrana Edukard"
                      >
                        <Coins className="w-3.5 h-3.5" />
                        <span>Dar 🪙</span>
                      </button>
                    )}
                    {run.edukard_rewarded && (
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400" title="Monedas entregadas">
                        ✓ 🪙
                      </span>
                    )}

                    <Link
                      to={`/session/${session.id}`}
                      title="Abrir Sala de Mando de esta sesión"
                      className="p-1.5 rounded-lg border border-[#D9CEC3] dark:border-slate-700 text-slate-500 hover:text-[#78350F] dark:hover:text-amber-300"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </div>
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
      <div className="magrana-card rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
            Filtrar por Escape Room
          </label>
          <select
            value={selectedRoomId}
            onChange={(e) => setSelectedRoomId(e.target.value)}
            className="magrana-input w-full px-3 py-2 rounded-xl text-xs font-bold"
          >
            <option value="all">Todos mis Escape Rooms ({rooms.length})</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 min-w-[200px]">
          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
            Buscar alumno, equipo o clase
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Ej. Laura, 1º SMR..."
              className="magrana-input w-full pl-8 pr-3 py-2 rounded-xl text-xs"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-14 text-xs text-slate-500 dark:text-slate-400">
          Cargando resultados y evaluaciones...
        </div>
      ) : enriched.length === 0 ? (
        <div className="magrana-card rounded-3xl border-dashed p-12 text-center space-y-2">
          <div className="text-4xl">📊</div>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
            Todavía no hay participaciones para evaluar
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Cuando lances un Escape Room y el alumnado participe, aquí verás sus entregas agrupadas por{' '}
            <strong>clase de Magrana Control</strong> o por <strong>día</strong> si entraron libres por PIN.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {classGroups.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#78350F] dark:text-amber-400 flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4" />
                <span>Agrupado por Clases de Magrana Control ({classGroups.length})</span>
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
                <span>Acceso libre por PIN · Agrupado por Día ({dayGroups.length})</span>
              </h2>
              <div className="space-y-3">
                {dayGroups.map((g) =>
                  renderGroupCard(g.id, g.title, <Calendar className="w-4 h-4" />, g.items, 'Acceso libre')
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
