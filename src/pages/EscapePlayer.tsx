import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  Backpack,
  Clock,
  Eye,
  Lightbulb,
  MapPin,
  RotateCcw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useBlockCopyPaste, useMagranaI18n } from '@magrana/ui';
import { supabase } from '../utils/supabase';
import { getSkin } from '../utils/skins';
import { escapeSound } from '../utils/sound';
import { DEMO_ESCAPE_BUNDLE } from '../utils/demoEscape';
import SceneViewport from '../components/SceneViewport';
import ChallengeModal from '../components/ChallengeModal';
import type {
  EscapeHotspot,
  EscapeRoom,
  EscapeRun,
  EscapeScene,
  EscapeSession,
  RewardPayload,
} from '../types/escape';

function deepEqualJson(a: any, b: any): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return String(a ?? '') === String(b ?? '');
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => deepEqualJson(item, b[idx]));
  }
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k, idx) => k === keysB[idx] && deepEqualJson(a[k], b[k]));
}

function normalizeSpanish(s: string): string {
  return String(s || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const MAGRANA_STUDENT_DASHBOARD_URL = 'https://magranaedu.com/dashboard';

function getEscalatedCooldownSeconds(errorCount: number): number {
  return Math.max(1, errorCount) * 30;
}

type TranslateFn = (key: string, params?: Record<string, string | number>, fallbackText?: string) => string;

function formatSolvedAnswerSummary(
  hs: EscapeHotspot,
  answer: Record<string, any> | undefined,
  inventory: { id: string; name: string; icon: string }[],
  t: TranslateFn
): string[] {
  if (!answer) return [];
  const cfg = hs.public_config || {};
  const cType = hs.challenge_type || 'word';

  if (cType === 'numeric' && answer.code !== undefined) {
    return [t('player.summaryCode', { code: String(answer.code) })];
  }
  if (cType === 'word' && answer.word !== undefined) {
    return [t('player.summaryWord', { word: String(answer.word) })];
  }
  if (cType === 'item' && answer.item_id) {
    const it = inventory.find((i) => i.id === answer.item_id);
    return [it ? t('player.summaryItem', { icon: it.icon, name: it.name }) : t('player.summaryItemGeneric')];
  }
  if (cType === 'minigame') {
    return [t('player.summaryMinigame')];
  }
  if (cType === 'quiz' && Array.isArray(answer.answers)) {
    const qs = cfg.questions || [];
    return qs.map((q, i) => {
      const qText = (q as any).question || (q as any).text || (q as any).pregunta || t('player.summaryQuestionFallback', { index: i + 1 });
      const chosenIdx = answer.answers[i];
      const chosenText = q.options?.[chosenIdx] ?? '—';
      return `${i + 1}. ${qText} → ${chosenText}`;
    });
  }
  if (cType === 'sequence' && Array.isArray(answer.sequence)) {
    if (Array.isArray(cfg.switches) && cfg.switches.length > 0) {
      return cfg.switches.map((sw, i) => `${sw.label}: ${answer.sequence[i] === '1' ? t('player.summarySwitchOn') : t('player.summarySwitchOff')}`);
    }
    const arrowMap: Record<string, string> = { U: '↑', D: '↓', L: '←', R: '→' };
    return [t('player.summarySequence', { seq: answer.sequence.map((tok: string) => arrowMap[tok] || tok).join(' ') })];
  }
  if (cType === 'order_match') {
    if (cfg.cloze && Array.isArray(answer.expected)) {
      const filled = (cfg.cloze.text_template || '').replace(/\{\{(\d+)\}\}/g, (_m, idxStr) => {
        const val = answer.expected[Number(idxStr)] || '___';
        return `[${val}]`;
      });
      return [filled || t('player.summaryClozeFallback', { values: answer.expected.join(', ') })];
    }
    if (cfg.buckets && answer.expected && typeof answer.expected === 'object') {
      const buckets = cfg.buckets.categories || [];
      const cards = cfg.buckets.cards || [];
      return buckets.map((b) => {
        const assigned = cards
          .filter((c) => answer.expected[c.id] === b.id)
          .map((c) => c.label);
        return `${b.label}: ${assigned.length > 0 ? assigned.join(', ') : '—'}`;
      });
    }
    if (cfg.image_target) {
      return [t('player.summaryImageTarget')];
    }
    const omCfg = cfg.order_match;
    if (omCfg?.mode === 'match' && answer.expected && typeof answer.expected === 'object') {
      return (omCfg.items || []).map((it) => `${it.label} → ${answer.expected[it.id] || '—'}`);
    }
    if (Array.isArray(answer.expected)) {
      const labelById = new Map((omCfg?.items || []).map((it) => [it.id, it.label]));
      return answer.expected.map((id: string, idx: number) => `${idx + 1}. ${labelById.get(id) || id}`);
    }
  }
  return [];
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export default function EscapePlayer({ isDemo = false }: { isDemo?: boolean }) {
  const { t } = useMagranaI18n();
  const { pin, roomId: previewRoomId } = useParams<{ pin?: string; roomId?: string }>();
  const [searchParams] = useSearchParams();
  const isTeacherPreview = Boolean(previewRoomId);
  const isLocalPlay = isDemo || isTeacherPreview;
  const cleanPin = (pin || '').trim().toUpperCase();

  const [loading, setLoading] = useState(!isDemo || isTeacherPreview);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localSecrets, setLocalSecrets] = useState<Record<string, any>>(
    isTeacherPreview ? {} : DEMO_ESCAPE_BUNDLE.secrets
  );

  // Join form (for real PIN sessions)
  const [authUser, setAuthUser] = useState<{ id: string; email?: string | null; name?: string | null } | null>(null);
  const [playMode, setPlayMode] = useState<'solo' | 'pair'>('solo');
  const [teamName, setTeamName] = useState(
    () => searchParams.get('guest_name')?.trim() || localStorage.getItem('magrana_escape_team') || ''
  );
  const [partnerName, setPartnerName] = useState('');
  const [partnerStudentId, setPartnerStudentId] = useState('');
  const [joined, setJoined] = useState(isLocalPlay);
  const [joining, setJoining] = useState(false);

  // Detectar si el alumno tiene cuenta Magrana activa (Supabase Auth)
  useEffect(() => {
    if (isLocalPlay) return;
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active || !data?.user) return;
      const u = data.user;
      const metaName = u.user_metadata?.full_name || u.user_metadata?.name || null;
      setAuthUser({
        id: u.id,
        email: u.email ? u.email.trim().toLowerCase() : null,
        name: metaName ? String(metaName).trim() : null,
      });
    });
    return () => {
      active = false;
    };
  }, [isLocalPlay]);

  // Core state
  const [room, setRoom] = useState<EscapeRoom | null>(isDemo ? DEMO_ESCAPE_BUNDLE.room : null);
  const [session, setSession] = useState<EscapeSession | null>(null);
  const [scenes, setScenes] = useState<EscapeScene[]>(isDemo ? DEMO_ESCAPE_BUNDLE.scenes : []);
  const [hotspots, setHotspots] = useState<EscapeHotspot[]>(isDemo ? DEMO_ESCAPE_BUNDLE.hotspots : []);
  const [run, setRun] = useState<EscapeRun | null>(() =>
    isDemo
      ? {
          id: 'demo-run',
          session_id: 'demo-session',
          room_id: DEMO_ESCAPE_BUNDLE.room.id,
          run_key: 'demo',
          team_name: t('player.demoTeamName'),
          assigned_role_key: null,
          members: [{ student_key: 'demo', name: t('player.demoMemberName') }],
          current_scene_id: DEMO_ESCAPE_BUNDLE.scenes[0].id,
          inventory: [],
          solved_hotspot_ids: [],
          inspected_hotspot_ids: [],
          unlocked_rewards: {},
          unlocked_hints: {},
          hints_used_count: 0,
          wrong_attempts_count: 0,
          minigame_fails: {},
          cooldown_until: {},
          penalty_seconds: 0,
          elapsed_seconds: 0,
          status: 'in_progress',
          score: null,
          edukard_rewarded: false,
          started_at: new Date().toISOString(),
          finished_at: null,
        }
      : null
  );

  // UI interaction state
  const [showIntro, setShowIntro] = useState(true);
  const copyPasteNotice = useBlockCopyPaste(joined && run?.status === 'in_progress');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [activeChallengeHs, setActiveChallengeHs] = useState<EscapeHotspot | null>(null);
  const [challengeFeedback, setChallengeFeedback] = useState<{ kind: 'error' | 'info' | 'success'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [rewardModal, setRewardModal] = useState<{
    title: string;
    reward: RewardPayload;
    solvedHotspot?: EscapeHotspot;
    solvedAnswer?: Record<string, any>;
    unlockedHints?: { level?: number; text: string }[];
  } | null>(null);
  const [solvedAnswers, setSolvedAnswers] = useState<Record<string, Record<string, any>>>({});
  const [wrongAttemptsByHotspot, setWrongAttemptsByHotspot] = useState<Record<string, number>>({});
  const [localCooldownUntil, setLocalCooldownUntil] = useState<Record<string, string>>({});
  const [visitedRoomIds, setVisitedRoomIds] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const [debugRevealAll, setDebugRevealAll] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  // Restaurar estado local del run (respuestas resueltas, errores/cooldown progresivo y salas visitadas)
  useEffect(() => {
    if (!run?.id) return;
    try {
      const raw = localStorage.getItem(`magrana_escape_playstate_${run.id}`);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.solvedAnswers && typeof parsed.solvedAnswers === 'object') {
        setSolvedAnswers(parsed.solvedAnswers);
      }
      if (parsed?.wrongAttemptsByHotspot && typeof parsed.wrongAttemptsByHotspot === 'object') {
        setWrongAttemptsByHotspot(parsed.wrongAttemptsByHotspot);
      }
      if (parsed?.localCooldownUntil && typeof parsed.localCooldownUntil === 'object') {
        setLocalCooldownUntil(parsed.localCooldownUntil);
      }
      if (Array.isArray(parsed?.visitedRoomIds)) {
        setVisitedRoomIds(parsed.visitedRoomIds);
      }
    } catch {
      // ignore storage errors
    }
  }, [run?.id]);

  // Persistir estado local del run
  useEffect(() => {
    if (!run?.id) return;
    try {
      localStorage.setItem(
        `magrana_escape_playstate_${run.id}`,
        JSON.stringify({
          solvedAnswers,
          wrongAttemptsByHotspot,
          localCooldownUntil,
          visitedRoomIds,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [run?.id, solvedAnswers, wrongAttemptsByHotspot, localCooldownUntil, visitedRoomIds]);

  // Registrar automáticamente las habitaciones principales que el alumno visita realmente
  useEffect(() => {
    if (!run?.current_scene_id || scenes.length === 0) return;
    const sc = scenes.find((s) => s.id === run.current_scene_id);
    const mainId = sc?.parent_scene_id || sc?.id;
    if (!mainId) return;
    setVisitedRoomIds((prev) => (prev.includes(mainId) ? prev : [...prev, mainId]));
  }, [run?.current_scene_id, scenes]);

  const registerWrongAttemptCooldown = useCallback((hotspotId: string) => {
    setWrongAttemptsByHotspot((prev) => {
      const nextCount = (prev[hotspotId] || 0) + 1;
      const waitSec = getEscalatedCooldownSeconds(nextCount);
      const untilIso = new Date(Date.now() + waitSec * 1000).toISOString();
      setLocalCooldownUntil((prevCd) => ({ ...prevCd, [hotspotId]: untilIso }));
      return { ...prev, [hotspotId]: nextCount };
    });
  }, []);

  // Load teacher's own room when in /preview/:roomId
  useEffect(() => {
    if (!previewRoomId) return;
    let active = true;
    const loadPreview = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [{ data: rm, error: rErr }, { data: scs }, { data: hss }, { data: secs }] = await Promise.all([
          supabase.from('escape_rooms').select('*').eq('id', previewRoomId).single(),
          supabase.from('escape_scenes').select('*').eq('room_id', previewRoomId).order('order_index', { ascending: true }),
          supabase.from('escape_hotspots').select('*').eq('room_id', previewRoomId).order('order_index', { ascending: true }),
          supabase.from('escape_hotspot_secrets').select('*').eq('room_id', previewRoomId),
        ]);
        if (!active) return;
        if (rErr || !rm) {
          setErrorMsg(t('player.previewLoadError'));
          return;
        }
        const scList = (scs || []) as EscapeScene[];
        const hsList = (hss || []) as EscapeHotspot[];
        const secMap: Record<string, any> = {};
        (secs || []).forEach((s: any) => {
          secMap[s.hotspot_id] = s;
        });
        setRoom(rm as EscapeRoom);
        setScenes(scList);
        setHotspots(hsList);
        setLocalSecrets(secMap);

        const defaultStartSc = scList.find((s) => s.is_start && !s.parent_scene_id) || scList[0];
        const requestedSceneId = searchParams.get('sceneId');
        const targetSc = (requestedSceneId && scList.find((s) => s.id === requestedSceneId)) || defaultStartSc;

        // Si el docente entra a probar desde una sala posterior (ej. Habitación 3),
        // precargamos como resueltos los hotspots de las salas anteriores junto con sus objetos e pistas.
        const initialInventory: Array<{ id: string; name: string; icon: string; description: string }> = [];
        const initialSolvedIds: string[] = [];
        const initialRewards: Record<string, RewardPayload> = {};

        if (targetSc && defaultStartSc && targetSc.id !== defaultStartSc.id) {
          const targetMain = targetSc.parent_scene_id
            ? scList.find((s) => s.id === targetSc.parent_scene_id) || targetSc
            : targetSc;
          const mainOrdered = scList.filter((s) => !s.parent_scene_id);
          const targetMainIdx = mainOrdered.findIndex((s) => s.id === targetMain.id);

          if (targetMainIdx > 0) {
            const priorMainIds = new Set(mainOrdered.slice(0, targetMainIdx).map((s) => s.id));
            const priorSceneIds = new Set(
              scList
                .filter((s) => priorMainIds.has(s.id) || (s.parent_scene_id && priorMainIds.has(s.parent_scene_id)))
                .map((s) => s.id)
            );
            const seenItemIds = new Set<string>();
            hsList.forEach((hs) => {
              if (!priorSceneIds.has(hs.scene_id)) return;
              initialSolvedIds.push(hs.id);
              const rw = secMap[hs.id]?.reward_payload as RewardPayload | undefined;
              if (rw) {
                if (rw.message || rw.clue_text || rw.grant_item) {
                  initialRewards[hs.id] = rw;
                }
                if (rw.grant_item && rw.grant_item.id && !seenItemIds.has(rw.grant_item.id)) {
                  seenItemIds.add(rw.grant_item.id);
                  initialInventory.push(rw.grant_item);
                }
              }
            });
          }
          setShowIntro(false);
        }

        setRun({
          id: 'preview-run',
          session_id: 'preview-session',
          room_id: rm.id,
          run_key: 'preview',
          team_name: t('player.previewTeamName'),
          assigned_role_key: null,
          members: [{ student_key: 'preview', name: t('player.previewMemberName') }],
          current_scene_id: targetSc?.id || null,
          inventory: initialInventory,
          solved_hotspot_ids: initialSolvedIds,
          inspected_hotspot_ids: initialSolvedIds,
          unlocked_rewards: initialRewards,
          unlocked_hints: {},
          hints_used_count: 0,
          wrong_attempts_count: 0,
          minigame_fails: {},
          cooldown_until: {},
          penalty_seconds: 0,
          elapsed_seconds: 0,
          status: 'in_progress',
          score: null,
          edukard_rewarded: false,
          started_at: new Date().toISOString(),
          finished_at: null,
        });
        setJoined(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadPreview();
    return () => {
      active = false;
    };
  }, [previewRoomId]);

  // Load session info when entering /play/:pin
  useEffect(() => {
    if (isLocalPlay || !cleanPin) return;
    let active = true;
    const loadSessionPreview = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const { data: sess, error: sErr } = await supabase
          .from('escape_sessions')
          .select('*')
          .eq('pin_code', cleanPin)
          .maybeSingle();

        if (sErr || !sess) {
          if (active) setErrorMsg(t('player.sessionNotFound', { pin: cleanPin }));
          return;
        }
        if (sess.status === 'finished') {
          if (active) {
            setErrorMsg(
              'Esta sala está finalizada y cerrada. Si necesitas realizar la actividad, pide a tu docente que la reactive.'
            );
          }
          return;
        }
        const [{ data: rm }, { data: scs }, { data: hss }] = await Promise.all([
          supabase.from('escape_rooms').select('*').eq('id', sess.room_id).single(),
          supabase.from('escape_scenes').select('*').eq('room_id', sess.room_id).order('order_index', { ascending: true }),
          supabase.from('escape_hotspots').select('*').eq('room_id', sess.room_id).order('order_index', { ascending: true }),
        ]);

        if (!active) return;
        setSession(sess as EscapeSession);
        setRoom(rm as EscapeRoom);
        setScenes((scs || []) as EscapeScene[]);
        setHotspots((hss || []) as EscapeHotspot[]);

        // Recuperar automáticamente la partida si el alumno ya había entrado a este PIN desde este navegador
        try {
          const savedRaw = localStorage.getItem(`magrana_escape_resume_${cleanPin}`);
          if (savedRaw) {
            const saved = JSON.parse(savedRaw);
            if (saved?.runKey && saved?.displayTeam) {
              const { data: resumed, error: resErr } = await supabase.rpc('escape_join_session', {
                p_pin_code: cleanPin,
                p_run_key: String(saved.runKey),
                p_team_name: String(saved.displayTeam),
                p_members: Array.isArray(saved.members) ? saved.members : [],
              });
              if (!resErr && resumed?.run && active) {
                if (resumed.session) setSession(resumed.session as EscapeSession);
                if (resumed.room) setRoom(resumed.room as EscapeRoom);
                setRun(resumed.run as EscapeRun);
                setShowIntro(false);
                setJoined(true);
                showToast(t('player.resumedToast'));
              }
            }
          }
        } catch {
          // Si falla la recuperación automática, se muestra el formulario normal de entrada
        }
      } catch (err: any) {
        if (active) setErrorMsg(err?.message || t('player.loadError'));
      } finally {
        if (active) setLoading(false);
      }
    };
    loadSessionPreview();
    return () => {
      active = false;
    };
  }, [isDemo, cleanPin]);

  // Realtime listener for live session updates (se desconecta automáticamente cuando la sala finaliza)
  useEffect(() => {
    if (isDemo || !session?.id || session.status === 'finished') return;
    const channel = supabase
      .channel(`escape-session-${session.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'escape_sessions', filter: `id=eq.${session.id}` },
        (payload) => {
          setSession(payload.new as EscapeSession);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [isDemo, session?.id, session?.status]);

  // Clock tick every second (se detiene si el docente pausa o finaliza la sesión)
  useEffect(() => {
    if (session?.status === 'paused' || session?.status === 'finished') return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [session?.status]);

  // Roster de la clase vinculada (guardado en collab_state.class_roster al crear la sala)
  const classRoster = useMemo<
    Array<{ id: string; name: string; user_auth_id?: string | null; email?: string | null }>
  >(() => {
    const raw = (session?.collab_state as any)?.class_roster;
    return Array.isArray(raw) ? raw : [];
  }, [session]);

  const urlMagranaStudentId = searchParams.get('magrana_student_id')?.trim() || null;
  const urlStudentEmail = searchParams.get('student_email')?.trim().toLowerCase() || null;
  const urlGuestName = searchParams.get('guest_name')?.trim() || null;

  // Identidad automática del alumno si tiene cuenta Magrana o entra desde el Portal de Alumno
  const resolvedSelf = useMemo(() => {
    const effectiveEmail = authUser?.email || urlStudentEmail || null;
    const effectiveAuthId = authUser?.id || searchParams.get('magrana_uid')?.trim() || null;
    const candidateName = authUser?.name || urlGuestName || null;

    if (classRoster.length > 0) {
      const byStudentId = urlMagranaStudentId ? classRoster.find((s) => s.id === urlMagranaStudentId) : undefined;
      if (byStudentId) {
        return { hasAccount: true, studentId: byStudentId.id, name: byStudentId.name };
      }
      const byAuth = effectiveAuthId ? classRoster.find((s) => s.user_auth_id === effectiveAuthId) : undefined;
      if (byAuth) {
        return { hasAccount: true, studentId: byAuth.id, name: byAuth.name };
      }
      const byEmail = effectiveEmail
        ? classRoster.find((s) => s.email && s.email.toLowerCase() === effectiveEmail)
        : undefined;
      if (byEmail) {
        return { hasAccount: true, studentId: byEmail.id, name: byEmail.name };
      }
      if (candidateName && (authUser || urlMagranaStudentId)) {
        const normCand = normalizeSpanish(candidateName);
        const byName = classRoster.find((s) => normalizeSpanish(s.name) === normCand);
        if (byName) {
          return { hasAccount: true, studentId: byName.id, name: byName.name };
        }
      }
    }

    if (authUser || urlMagranaStudentId) {
      const displayName = candidateName || (effectiveEmail ? effectiveEmail.split('@')[0] : '');
      if (displayName) {
        return { hasAccount: true, studentId: urlMagranaStudentId, name: displayName };
      }
    }
    return { hasAccount: false, studentId: null as string | null, name: '' };
  }, [authUser, classRoster, urlMagranaStudentId, urlStudentEmail, urlGuestName, searchParams]);

  // Rellenar automáticamente teamName si se identificó al alumno con cuenta
  useEffect(() => {
    if (resolvedSelf.hasAccount && resolvedSelf.name) {
      setTeamName(resolvedSelf.name);
    }
  }, [resolvedSelf.hasAccount, resolvedSelf.name]);

  const availablePartners = useMemo(() => {
    return classRoster.filter((s) => s.id !== resolvedSelf.studentId);
  }, [classRoster, resolvedSelf.studentId]);

  const handleJoinRealSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (session?.status === 'finished') {
      setErrorMsg(
        'Esta sala está finalizada y cerrada. Si necesitas realizar la actividad, pide a tu docente que la reactive.'
      );
      return;
    }
    const effectiveSelfName = (resolvedSelf.hasAccount && resolvedSelf.name ? resolvedSelf.name : teamName).trim();
    if (!cleanPin || !effectiveSelfName || joining) return;

    const isPair = room?.allow_pairs && playMode === 'pair';
    const selectedPartnerObj =
      isPair && partnerStudentId ? availablePartners.find((p) => p.id === partnerStudentId) : undefined;
    const effectivePartnerName = isPair
      ? (selectedPartnerObj ? selectedPartnerObj.name : partnerName.trim())
      : '';
    if (isPair && !effectivePartnerName) {
      alert(t('player.selectPartnerAlert'));
      return;
    }

    setJoining(true);
    try {
      localStorage.setItem('magrana_escape_team', effectiveSelfName);
      let deviceId = localStorage.getItem('magrana_escape_device_id');
      if (!deviceId) {
        deviceId = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random())).replace(/-/g, '').slice(0, 8);
        localStorage.setItem('magrana_escape_device_id', deviceId);
      }
      const normKey = normalizeSpanish(effectiveSelfName);
      const selfMember = {
        student_key: resolvedSelf.studentId
          ? `student:${resolvedSelf.studentId}`
          : authUser?.id
          ? `auth:${authUser.id}`
          : `guest:${normKey}:${deviceId}`,
        name: effectiveSelfName,
        magrana_student_id: resolvedSelf.studentId || null,
      };
      const members = [
        selfMember,
        ...(effectivePartnerName
          ? [
              {
                student_key: selectedPartnerObj
                  ? `student:${selectedPartnerObj.id}`
                  : `guest:${normalizeSpanish(effectivePartnerName)}:${deviceId}`,
                name: effectivePartnerName,
                magrana_student_id: selectedPartnerObj?.id || null,
              },
            ]
          : []),
      ];
      const displayTeam = effectivePartnerName
        ? `${effectiveSelfName} ${t('player.pairJoinConnector')} ${effectivePartnerName}`
        : effectiveSelfName;

      const runKey = resolvedSelf.studentId
        ? `student:${resolvedSelf.studentId}`
        : authUser?.id
        ? `auth:${authUser.id}`
        : `team:${normKey}:${deviceId}`;
      const { data, error } = await supabase.rpc('escape_join_session', {
        p_pin_code: cleanPin,
        p_run_key: runKey,
        p_team_name: displayTeam,
        p_members: members,
      });

      if (error) {
        alert(error.message);
        return;
      }
      try {
        localStorage.setItem(
          `magrana_escape_resume_${cleanPin}`,
          JSON.stringify({ runKey, displayTeam, members })
        );
      } catch {
        // ignore storage quota errors
      }
      const joinedRun = data.run as EscapeRun;
      setSession(data.session as EscapeSession);
      setRoom(data.room as EscapeRoom);
      setRun(joinedRun);
      if ((joinedRun.solved_hotspot_ids?.length || 0) > 0 || (joinedRun.inventory?.length || 0) > 0) {
        setShowIntro(false);
        showToast(t('player.resumedToast'));
      }
      setJoined(true);
    } finally {
      setJoining(false);
    }
  };

  const currentScene = useMemo(() => {
    if (!scenes.length) return null;
    return scenes.find((s) => s.id === run?.current_scene_id) || scenes.find((s) => s.is_start) || scenes[0];
  }, [scenes, run?.current_scene_id]);

  const parentScene = useMemo(() => {
    if (!currentScene?.parent_scene_id) return null;
    return scenes.find((s) => s.id === currentScene.parent_scene_id) || null;
  }, [scenes, currentScene]);

  const currentSceneHotspots = useMemo(() => {
    if (!currentScene) return [];
    return hotspots.filter((h) => h.scene_id === currentScene.id);
  }, [hotspots, currentScene]);

  const mainRooms = useMemo(() => scenes.filter((s) => !s.parent_scene_id), [scenes]);

  const skinMeta = getSkin(room?.theme_skin);

  const isAsyncSession = session?.collab_state?.session_mode === 'async';

  // Remaining time calculation
  const remainingSeconds = useMemo(() => {
    if (!room || !run || room.time_limit_minutes <= 0) return null;
    const totalSec = room.time_limit_minutes * 60 + (session?.extra_seconds || 0);
    if (!isAsyncSession && session?.status === 'waiting') return totalSec;
    const refMs = run.finished_at ? new Date(run.finished_at).getTime() : nowTick;
    const runStartMs = new Date(run.started_at).getTime();
    const sessionStartMs = session?.started_at ? new Date(session.started_at).getTime() : 0;
    // En modo asíncrono, el tiempo corre de forma independiente desde que ESE alumno comienza (run.started_at).
    // En modo presencial, si el alumno entró mientras la sala estaba en espera, su tiempo empieza cuando el profe pulsa Comenzar.
    const effectiveStartMs =
      !isAsyncSession && !Number.isNaN(sessionStartMs) && sessionStartMs > runStartMs
        ? sessionStartMs
        : runStartMs;
    const elapsed = Math.floor((refMs - effectiveStartMs) / 1000) + (run.penalty_seconds || 0);
    return Math.max(0, totalSec - elapsed);
  }, [room, run, session?.extra_seconds, session?.status, session?.started_at, isAsyncSession, nowTick]);

  // --- DEMO LOCAL RESOLVERS (identical behavior to Supabase RPCs) ---
  const handleDemoInspect = (hs: EscapeHotspot) => {
    if (!run) return;
    const solvedSet = new Set(run.solved_hotspot_ids);
    const missingPrereq = (hs.required_hotspot_ids || []).find((id) => !solvedSet.has(id));
    if (missingPrereq) {
      escapeSound.playError();
      showToast(hs.public_config?.locked_message || t('player.missingPrereqInspect'));
      return;
    }
    if (hs.required_item_id && !run.inventory.some((it) => it.id === hs.required_item_id)) {
      escapeSound.playError();
      showToast(hs.public_config?.locked_message || t('player.missingItemInspect'));
      return;
    }

    const secret = localSecrets[hs.id];
    const reward = secret?.reward_payload || {};
    let nextInv = [...run.inventory];
    if (reward.grant_item && !nextInv.some((it) => it.id === reward.grant_item!.id)) {
      nextInv.push(reward.grant_item);
      escapeSound.playPickup();
    } else {
      escapeSound.playClick();
    }

    const nextSolved =
      (hs.action_type === 'pickup' || hs.action_type === 'clue') && !solvedSet.has(hs.id)
        ? [...run.solved_hotspot_ids, hs.id]
        : run.solved_hotspot_ids;

    setRun({
      ...run,
      inventory: nextInv,
      solved_hotspot_ids: nextSolved,
      inspected_hotspot_ids: run.inspected_hotspot_ids.includes(hs.id)
        ? run.inspected_hotspot_ids
        : [...run.inspected_hotspot_ids, hs.id],
      current_scene_id: hs.action_type === 'portal' && hs.target_scene_id ? hs.target_scene_id : run.current_scene_id,
      unlocked_rewards: { ...run.unlocked_rewards, [hs.id]: reward },
    });

    if (reward.message || reward.clue_text || reward.grant_item) {
      setRewardModal({ title: hs.title, reward });
    }
  };

  const handleDemoSubmitChallenge = (hs: EscapeHotspot, answer: Record<string, any>) => {
    if (!run || !room) return;
    const secret = localSecrets[hs.id];
    const sol = secret?.solution_config || {};
    let ok = false;

    if (hs.challenge_type === 'numeric') {
      ok = String(answer.code || '').replace(/\D/g, '') === String(sol.code || '').replace(/\D/g, '');
    } else if (hs.challenge_type === 'word') {
      const norm = normalizeSpanish(answer.word || '');
      ok = (sol.accepted_words || []).some((w: string) => normalizeSpanish(w) === norm);
    } else if (hs.challenge_type === 'quiz') {
      const expected: number[] = sol.correct_indices || [];
      const given: number[] = answer.answers || [];
      const hits = expected.filter((c, i) => given[i] === c).length;
      ok = hits >= (hs.public_config.min_correct || expected.length);
    } else if (hs.challenge_type === 'sequence') {
      ok = JSON.stringify(answer.sequence || []) === JSON.stringify(sol.sequence || []);
    } else if (hs.challenge_type === 'order_match') {
      ok = deepEqualJson(answer.expected, sol.expected);
    } else if (hs.challenge_type === 'item') {
      ok = answer.item_id === hs.required_item_id;
    } else if (hs.challenge_type === 'minigame') {
      ok = Boolean(answer.won);
    }

    if (!ok) {
      escapeSound.playError();
      const nextErrCount = (wrongAttemptsByHotspot[hs.id] || 0) + 1;
      const waitSec = getEscalatedCooldownSeconds(nextErrCount);
      registerWrongAttemptCooldown(hs.id);
      setChallengeFeedback({
        kind: 'error',
        text: t('player.wrongAttemptDemo', { count: nextErrCount, seconds: waitSec }),
      });
      setRun({ ...run, wrong_attempts_count: run.wrong_attempts_count + 1 });
      return;
    }

    setSolvedAnswers((prev) => ({ ...prev, [hs.id]: answer }));

    const reward = secret?.reward_payload || {};
    const nextInv = [...run.inventory];
    if (reward.grant_item && !nextInv.some((it) => it.id === reward.grant_item!.id)) {
      nextInv.push(reward.grant_item);
    }
    const nextSolved = run.solved_hotspot_ids.includes(hs.id)
      ? run.solved_hotspot_ids
      : [...run.solved_hotspot_ids, hs.id];
    const escaped = hs.action_type === 'exit';

    const evalHotspots = hotspots.filter(
      (h) => (h.action_type === 'challenge' || h.action_type === 'exit') && h.challenge_type !== 'minigame'
    );
    const solvedEval = evalHotspots.filter((h) => nextSolved.includes(h.id)).length;
    const maxScore = room.grading_config.max_score || 10;
    const bonus = room.grading_config.escape_bonus || 1;
    const errPen = room.grading_config.error_penalty_points ?? 0.2;
    const penalizedErrors = Object.values(wrongAttemptsByHotspot).reduce(
      (sum, cnt) => sum + Math.max(0, cnt - 1),
      0
    );
    const calcScore = Math.max(
      0,
      Math.min(
        maxScore,
        Math.round(((solvedEval / Math.max(1, evalHotspots.length)) * (maxScore - bonus) + (escaped ? bonus : 0) - penalizedErrors * errPen) * 100) / 100
      )
    );

    setRun({
      ...run,
      inventory: nextInv,
      solved_hotspot_ids: nextSolved,
      unlocked_rewards: { ...run.unlocked_rewards, [hs.id]: reward },
      status: escaped ? 'escaped' : run.status,
      finished_at: escaped ? new Date().toISOString() : run.finished_at,
      score: calcScore,
    });
    setActiveChallengeHs(null);
    setChallengeFeedback(null);

    if (escaped) {
      escapeSound.playVictory();
      confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
    } else {
      escapeSound.playUnlock();
      setRewardModal({ title: `✓ ${hs.title}`, reward });
    }
  };

  const isWaiting = session?.status === 'waiting';
  const isPaused = session?.status === 'paused';
  const isTimedOut =
    !isWaiting &&
    Boolean(run && run.status !== 'escaped') &&
    ((remainingSeconds !== null && remainingSeconds <= 0) || run?.status === 'timeout');

  const handleHotspotClick = async (hs: EscapeHotspot) => {
    if (!run) return;
    if (isWaiting) {
      showToast(t('player.waitingToast'));
      return;
    }
    if (isPaused) {
      showToast(t('player.pausedToast'));
      return;
    }
    if (isTimedOut) {
      showToast(t('player.timeoutToast'));
      return;
    }
    const solved = run.solved_hotspot_ids.includes(hs.id);

    // Si ya fue resuelto y es un portal, navegar directamente
    if (hs.action_type === 'portal' || hs.action_type === 'clue' || hs.action_type === 'pickup' || hs.action_type === 'collab_gate') {
      if (isLocalPlay) {
        handleDemoInspect(hs);
        return;
      }
      const { data, error } = await supabase.rpc('escape_inspect_hotspot', {
        p_run_id: run.id,
        p_hotspot_id: hs.id,
      });
      if (error) {
        showToast(error.message);
        return;
      }
      if (!data?.ok) {
        escapeSound.playError();
        showToast(data?.message || t('player.lockedDefault'));
        return;
      }
      if (data.run) setRun(data.run as EscapeRun);
      if (data.reward && (data.reward.message || data.reward.clue_text || data.reward.grant_item)) {
        escapeSound.playPickup();
        setRewardModal({ title: hs.title, reward: data.reward });
      } else {
        escapeSound.playClick();
      }
      return;
    }

    // Reto o salida ya resuelto: mostrar la prueba, la respuesta dada y la pista/recompensa
    if (solved) {
      const prevReward = run.unlocked_rewards?.[hs.id] || {};
      setRewardModal({
        title: `✓ ${hs.title} ${t('player.solvedSuffix')}`,
        reward: prevReward,
        solvedHotspot: hs,
        solvedAnswer: solvedAnswers[hs.id],
        unlockedHints: run.unlocked_hints?.[hs.id] || [],
      });
      return;
    }

    const solvedSet = new Set(run.solved_hotspot_ids);
    const missingPrereq = (hs.required_hotspot_ids || []).find((id) => !solvedSet.has(id));
    if (missingPrereq) {
      escapeSound.playError();
      showToast(hs.public_config?.locked_message || t('player.missingPrereqChallenge'));
      return;
    }

    escapeSound.playClick();
    setChallengeFeedback(null);
    setActiveChallengeHs(hs);
  };

  const handleSubmitChallenge = async (answer: Record<string, any>, usedItemId?: string | null) => {
    if (!activeChallengeHs || !run) return;
    if (isLocalPlay) {
      handleDemoSubmitChallenge(activeChallengeHs, answer);
      return;
    }
    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('escape_attempt_challenge', {
        p_run_id: run.id,
        p_hotspot_id: activeChallengeHs.id,
        p_answer: answer,
        p_used_item_id: usedItemId || selectedItemId || null,
      });
      if (error) {
        setChallengeFeedback({ kind: 'error', text: error.message });
        return;
      }
      if (data?.run) setRun(data.run as EscapeRun);
      if (!data?.ok) {
        escapeSound.playError();
        const nextErrCount = (wrongAttemptsByHotspot[activeChallengeHs.id] || 0) + 1;
        const waitSec = getEscalatedCooldownSeconds(nextErrCount);
        registerWrongAttemptCooldown(activeChallengeHs.id);
        setChallengeFeedback({
          kind: 'error',
          text: `${data?.message || t('player.wrongSolutionDefault')} ${t('player.wrongAttemptSuffix', { count: nextErrCount, seconds: waitSec })}`,
        });
        return;
      }
      setSolvedAnswers((prev) => ({ ...prev, [activeChallengeHs.id]: answer }));
      setActiveChallengeHs(null);
      setChallengeFeedback(null);
      setSelectedItemId(null);
      if (data.escaped) {
        escapeSound.playVictory();
        confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
      } else {
        escapeSound.playUnlock();
        if (data.reward && (data.reward.message || data.reward.clue_text || data.reward.grant_item)) {
          setRewardModal({ title: `✓ ${activeChallengeHs.title}`, reward: data.reward });
        } else {
          showToast(t('player.unlockedToast', { title: activeChallengeHs.title }));
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestHint = async () => {
    if (!activeChallengeHs || !run) return;
    if (isLocalPlay) {
      const secret = localSecrets[activeChallengeHs.id];
      const existing = run.unlocked_hints[activeChallengeHs.id] || [];
      const nextHint = secret?.hints?.[existing.length];
      if (!nextHint) return;
      setRun({
        ...run,
        unlocked_hints: {
          ...run.unlocked_hints,
          [activeChallengeHs.id]: [...existing, nextHint],
        },
        hints_used_count: run.hints_used_count + 1,
      });
      return;
    }
    const { data, error } = await supabase.rpc('escape_request_hint', {
      p_run_id: run.id,
      p_hotspot_id: activeChallengeHs.id,
    });
    if (error) {
      showToast(error.message);
      return;
    }
    if (data?.run) setRun(data.run as EscapeRun);
  };

  const resetDemo = () => {
    setRun({
      id: 'demo-run',
      session_id: 'demo-session',
      room_id: DEMO_ESCAPE_BUNDLE.room.id,
      run_key: 'demo',
      team_name: t('player.demoTeamName'),
      assigned_role_key: null,
      members: [{ student_key: 'demo', name: t('player.demoMemberName') }],
      current_scene_id: DEMO_ESCAPE_BUNDLE.scenes[0].id,
      inventory: [],
      solved_hotspot_ids: [],
      inspected_hotspot_ids: [],
      unlocked_rewards: {},
      unlocked_hints: {},
      hints_used_count: 0,
      wrong_attempts_count: 0,
      minigame_fails: {},
      cooldown_until: {},
      penalty_seconds: 0,
      elapsed_seconds: 0,
      status: 'in_progress',
      score: null,
      edukard_rewarded: false,
      started_at: new Date().toISOString(),
      finished_at: null,
    });
    setShowIntro(false);
    setSelectedItemId(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
        {t('player.loading')}
      </div>
    );
  }

  if (errorMsg || !room) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-3xl bg-slate-900 border border-white/10 p-7 text-center space-y-4">
          <div className="text-4xl">🔐</div>
          <h1 className="text-lg font-black text-white">{t('player.sessionNotFoundTitle')}</h1>
          <p className="text-xs text-slate-400">{errorMsg}</p>
          <a
            href={MAGRANA_STUDENT_DASHBOARD_URL}
            target="_top"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('player.backToStudentPanel')}
          </a>
        </div>
      </div>
    );
  }

  // Pantalla de entrada con nombre / pareja para sesiones reales
  if (!joined) {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${skinMeta.pageBg} ${skinMeta.fontClass}`}>
        <form
          onSubmit={handleJoinRealSession}
          className={`max-w-md w-full rounded-3xl border p-7 space-y-4 shadow-2xl ${skinMeta.panelBg} ${skinMeta.panelBorder}`}
        >
          <div className="text-center space-y-1.5">
            <div className="text-4xl">{skinMeta.icon}</div>
            <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${skinMeta.accentBadge}`}>
              PIN {cleanPin}
            </span>
            <h1 className="text-xl font-black text-white pt-1">{room.title}</h1>
            <p className="text-xs opacity-75">{room.description}</p>
          </div>

          <div className="space-y-3.5">
            {/* Selector Solo vs En pareja */}
            {room.allow_pairs && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold opacity-80 block">{t('player.joinHowQuestion')}</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPlayMode('solo');
                      setPartnerStudentId('');
                      setPartnerName('');
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      playMode === 'solo'
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                        : 'bg-black/35 text-slate-200 border-white/15 hover:bg-white/10'
                    }`}
                  >
                    <span>👤</span>
                    <span>{t('player.modeSolo')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayMode('pair')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      playMode === 'pair'
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                        : 'bg-black/35 text-slate-200 border-white/15 hover:bg-white/10'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>{t('player.modePair')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Identidad del alumno principal */}
            {resolvedSelf.hasAccount && resolvedSelf.name ? (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                    {t('player.accountDetected')}
                  </div>
                  <div className="text-sm font-black text-white truncate">{resolvedSelf.name}</div>
                </div>
                {resolvedSelf.studentId && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 shrink-0">
                    {t('player.linkedId')}
                  </span>
                )}
              </div>
            ) : (
              <div>
                <label className="text-[11px] font-bold opacity-80 block mb-1">
                  {t('player.yourFullName')}
                </label>
                <input
                  type="text"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder={t('player.yourFullNamePlaceholder')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/45 border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            )}

            {/* Selector o campo de pareja cuando playMode === 'pair' */}
            {room.allow_pairs && playMode === 'pair' && (
              <div>
                <label className="text-[11px] font-bold opacity-80 flex items-center gap-1.5 mb-1">
                  <Users className="w-3.5 h-3.5" />
                  <span>{t('player.partnerLabel')}</span>
                </label>
                {resolvedSelf.hasAccount && availablePartners.length > 0 ? (
                  <select
                    required
                    value={partnerStudentId}
                    onChange={(e) => setPartnerStudentId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-sm text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="">{t('player.partnerSelectPlaceholder')}</option>
                    {availablePartners.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    placeholder={t('player.partnerInputPlaceholder')}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/45 border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
                  />
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={joining}
            className={`w-full py-3 rounded-2xl font-black text-sm cursor-pointer disabled:opacity-40 ${skinMeta.buttonPrimary}`}
          >
            {joining ? t('player.joining') : t('player.startEscape')}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className={`min-h-screen pb-14 ${skinMeta.pageBg} ${skinMeta.fontClass}`}>
      {/* Cabecera */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md ${skinMeta.headerBg}`}>
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {isTeacherPreview && previewRoomId ? (
              <Link
                to={`/editor/${previewRoomId}`}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white shrink-0"
                title={t('player.backToEditor')}
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
            ) : isDemo ? (
              <Link
                to="/"
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white shrink-0"
                title={t('player.exitDemo')}
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
            ) : (
              <a
                href={MAGRANA_STUDENT_DASHBOARD_URL}
                target="_top"
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white shrink-0"
                title={t('player.backToStudentPanel')}
              >
                <ArrowLeft className="w-4 h-4" />
              </a>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-black text-white truncate">{room.title}</h1>
                {isDemo && (
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">
                    {t('player.demoBadge')}
                  </span>
                )}
              </div>
              <p className="text-[11px] opacity-70 truncate">
                {run?.team_name} · {t('player.milestonesSolved', { count: run?.solved_hotspot_ids.length || 0 })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {remainingSeconds !== null && (
              <div
                className={`px-3 py-1.5 rounded-xl border font-mono text-xs sm:text-sm font-black inline-flex items-center gap-1.5 ${
                  remainingSeconds < 300
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                    : 'bg-black/40 border-white/15 text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{formatClock(remainingSeconds)}</span>
              </div>
            )}

            {isDemo && (
              <button
                type="button"
                onClick={() => setDebugRevealAll((d) => !d)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer ${
                  debugRevealAll
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-white/10 text-slate-200 border-white/15'
                }`}
                title={t('player.teacherViewTitle')}
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('player.teacherViewLabel')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                escapeSound.muted = next;
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title={muted ? t('player.unmuteSound') : t('player.muteSound')}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-5 space-y-5">
        {copyPasteNotice && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] px-4 py-2.5 rounded-2xl bg-rose-600 text-white text-xs sm:text-sm font-bold shadow-xl border border-rose-400/50 animate-pulse">
            {copyPasteNotice}
          </div>
        )}
        {/* Banner pausa docente o pista global */}
        {session?.status === 'paused' && (
          <div className="p-4 rounded-2xl bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs sm:text-sm font-black text-center">
            {t('player.pausedBanner')}
          </div>
        )}
        {session?.global_hint && (
          <div className="p-3.5 rounded-2xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-100 text-xs font-bold flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{t('player.globalHintPrefix')} {session.global_hint}</span>
          </div>
        )}

        {/* Barra de Misión Colaborativa (cuando collab_mode !== 'none') */}
        {room.collab_mode !== 'none' && session && (
          <div className="p-3.5 rounded-2xl bg-fuchsia-500/10 border border-fuchsia-400/35 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-black text-fuchsia-300">{t('player.collabMission')}</span>
              {run?.assigned_role_key && (
                <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/25 text-fuchsia-100 font-bold">
                  {t('player.collabYourBranch', { branch: run.assigned_role_key })}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {Object.entries(session.collab_state?.fragments || {}).length === 0 ? (
                <span className="text-[11px] opacity-75">{t('player.collabNoFragments')}</span>
              ) : (
                Object.entries(session.collab_state?.fragments || {}).map(([k, f]) => (
                  <span
                    key={k}
                    className="px-2.5 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-mono font-black"
                  >
                    {f.label || k}: {room.collab_config?.reveal_fragments_globally ? f.value : t('player.collabDiscovered')}
                  </span>
                ))
              )}
            </div>
          </div>
        )}

        {/* Pantalla de Victoria o Tiempo Agotado */}
        {/* Pantalla de sala de espera (PIN preparado antes de iniciar) */}
        {isWaiting ? (
          <div className={`max-w-xl mx-auto my-8 rounded-3xl border p-8 text-center space-y-5 shadow-2xl ${skinMeta.panelBg} ${skinMeta.panelBorder}`}>
            <div className="text-5xl animate-pulse">🕒</div>
            <div className="space-y-1.5">
              <span className="inline-block text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/40">
                {t('player.waitingBadge', { pin: session?.pin_code || '' })}
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white">{room.title}</h2>
              <p className="text-xs sm:text-sm text-slate-300">
                {t('player.waitingMessageBefore')}<strong>{run?.team_name}</strong>{t('player.waitingMessageMiddle')}<strong>{t('player.waitingStartWord')}</strong>.
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-black/30 border border-white/10 text-xs text-slate-400">
              {t('player.waitingKeepTabOpen')}
            </div>
          </div>
        ) : isTimedOut ? (
          <div className={`rounded-3xl border p-8 text-center space-y-5 shadow-2xl ${skinMeta.panelBg} ${skinMeta.panelBorder}`}>
            <div className="w-16 h-16 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center mx-auto">
              <Clock className="w-9 h-9" />
            </div>
            <div className="space-y-2 max-w-xl mx-auto">
              <h2 className="text-2xl sm:text-3xl font-black text-white">{t('player.timeoutTitle')}</h2>
              <p className="text-sm opacity-85 leading-relaxed">
                {room.timeout_story || t('player.timeoutDefaultStory')}
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl mx-auto">
              <div className="p-3.5 rounded-2xl bg-black/35 border border-white/10">
                <div className="text-[10px] uppercase font-bold opacity-60">{t('player.statTeam')}</div>
                <div className="text-sm font-black text-white mt-0.5 truncate">{run?.team_name}</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-black/35 border border-white/10">
                <div className="text-[10px] uppercase font-bold opacity-60">{t('player.statMilestones')}</div>
                <div className="text-lg font-black text-emerald-300 mt-0.5">{run?.solved_hotspot_ids.length || 0}</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-black/35 border border-white/10">
                <div className="text-[10px] uppercase font-bold opacity-60">{t('player.statHints')}</div>
                <div className="text-lg font-black text-amber-300 mt-0.5">{run?.hints_used_count || 0}</div>
              </div>
              {room.grading_mode === 'graded' && run && run.score !== null && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/40">
                  <div className="text-[10px] uppercase font-bold text-emerald-300">{t('player.statScoreReached')}</div>
                  <div className="text-xl font-black text-emerald-300 mt-0.5">
                    {run.score} / {room.grading_config.max_score}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : run?.status === 'escaped' ? (
          <div className={`rounded-3xl border overflow-hidden shadow-2xl ${skinMeta.panelBg} ${skinMeta.panelBorder}`}>
            {room.grading_config?.victory_image_url && (
              <div className="relative w-full aspect-video max-h-[380px] bg-black overflow-hidden border-b border-white/10">
                <img
                  src={room.grading_config.victory_image_url}
                  alt={t('player.victoryImageAlt')}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                <div className="absolute bottom-4 left-5 right-5 flex items-center gap-2">
                  <span className="px-3 py-1 rounded-full bg-emerald-500/90 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow">
                    <Trophy className="w-3.5 h-3.5" />
                    {t('player.missionCompleted')}
                  </span>
                </div>
              </div>
            )}
            <div className="p-7 sm:p-8 text-center space-y-5">
              {!room.grading_config?.victory_image_url && (
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center mx-auto">
                  <Trophy className="w-9 h-9" />
                </div>
              )}
              <div className="space-y-3 max-w-2xl mx-auto">
                <h2 className="text-2xl sm:text-3xl font-black text-white">{t('player.escapedTitle')}</h2>
                <p className="text-sm sm:text-base opacity-95 leading-relaxed bg-black/30 border border-white/10 rounded-2xl p-4 sm:p-5">
                  {room.victory_story}
                </p>
              </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl mx-auto">
              <div className="p-3.5 rounded-2xl bg-black/35 border border-white/10">
                <div className="text-[10px] uppercase font-bold opacity-60">{t('player.statTeam')}</div>
                <div className="text-sm font-black text-white mt-0.5 truncate">{run.team_name}</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-black/35 border border-white/10">
                <div className="text-[10px] uppercase font-bold opacity-60">{t('player.statHintsUsed')}</div>
                <div className="text-lg font-black text-amber-300 mt-0.5">{run.hints_used_count}</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-black/35 border border-white/10">
                <div className="text-[10px] uppercase font-bold opacity-60">{t('player.statMistakes')}</div>
                <div className="text-lg font-black text-rose-300 mt-0.5">{run.wrong_attempts_count}</div>
              </div>
              {room.grading_mode === 'graded' && run.score !== null && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/40">
                  <div className="text-[10px] uppercase font-bold text-emerald-300">{t('player.statScore')}</div>
                  <div className="text-xl font-black text-emerald-300 mt-0.5">
                    {run.score} / {room.grading_config.max_score}
                  </div>
                </div>
              )}
            </div>
            {isDemo ? (
              <button
                type="button"
                onClick={resetDemo}
                className={`px-5 py-2.5 rounded-xl font-black text-xs inline-flex items-center gap-2 cursor-pointer ${skinMeta.buttonPrimary}`}
              >
                <RotateCcw className="w-4 h-4" />
                {t('player.replayDemo')}
              </button>
            ) : isTeacherPreview && previewRoomId ? (
              <Link
                to={`/editor/${previewRoomId}`}
                className={`px-5 py-2.5 rounded-xl font-black text-xs inline-flex items-center gap-2 ${skinMeta.buttonPrimary}`}
              >
                <ArrowLeft className="w-4 h-4" />
                {t('player.backToEditor')}
              </Link>
            ) : (
              <a
                href={MAGRANA_STUDENT_DASHBOARD_URL}
                target="_top"
                className={`px-5 py-2.5 rounded-xl font-black text-xs inline-flex items-center gap-2 ${skinMeta.buttonPrimary}`}
              >
                <ArrowLeft className="w-4 h-4" />
                {t('player.backToStudentPanel')}
              </a>
            )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Escena principal / sub-vista */}
            <div className="lg:col-span-9">
              {currentScene && run && (
                <SceneViewport
                  scene={currentScene}
                  parentSceneTitle={parentScene?.title || null}
                  hotspots={currentSceneHotspots}
                  solvedHotspotIds={run.solved_hotspot_ids}
                  inventory={run.inventory}
                  selectedItemId={selectedItemId}
                  explorationMode={room.exploration_mode}
                  skin={room.theme_skin}
                  debugRevealAll={debugRevealAll}
                  onBackToParent={
                    parentScene
                      ? () => {
                          escapeSound.playClick();
                          setRun({ ...run, current_scene_id: parentScene.id });
                        }
                      : undefined
                  }
                  onHotspotClick={handleHotspotClick}
                />
              )}
            </div>

            {/* Panel lateral: Inventario + Mapa de habitaciones */}
            <aside className="lg:col-span-3 space-y-4">
              {/* Inventario */}
              <div className={`rounded-2xl border p-4 space-y-3 ${skinMeta.panelBg} ${skinMeta.panelBorder}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-white">
                    <Backpack className="w-4 h-4 text-amber-400" />
                    <span>{t('player.inventoryTitle', { count: run?.inventory.length || 0 })}</span>
                  </h3>
                  {selectedItemId && (
                    <button
                      type="button"
                      onClick={() => setSelectedItemId(null)}
                      className="text-[10px] font-bold text-amber-300 hover:underline cursor-pointer"
                    >
                      {t('player.inventoryDrop')}
                    </button>
                  )}
                </div>

                {!run || run.inventory.length === 0 ? (
                  <p className="text-[11px] opacity-65 py-2">
                    {t('player.inventoryEmpty')}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {run.inventory.map((it) => {
                      const active = selectedItemId === it.id;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => setSelectedItemId(active ? null : it.id)}
                          className={`w-full p-2.5 rounded-xl border text-left flex items-start gap-2 transition cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-black/30 border-white/10 hover:border-white/30 text-slate-200'
                          }`}
                        >
                          <span className="text-xl shrink-0">{it.icon}</span>
                          <div className="min-w-0">
                            <div className="text-xs font-black truncate">{it.name}</div>
                            <div className="text-[10px] opacity-70 leading-snug">{it.description}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Cuaderno de pistas descubiertas */}
              {run && Object.values(run.unlocked_rewards || {}).some((rw) => rw?.clue_text) && (
                <div className={`rounded-2xl border p-4 space-y-2.5 ${skinMeta.panelBg} ${skinMeta.panelBorder}`}>
                  <h3 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-white">
                    <Lightbulb className="w-4 h-4 text-amber-400" />
                    <span>{t('player.clueNotebookTitle')}</span>
                  </h3>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {Object.entries(run.unlocked_rewards || {})
                      .filter(([, rw]) => Boolean(rw?.clue_text))
                      .map(([hsId, rw]) => (
                        <div
                          key={hsId}
                          className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/25 text-[11px] text-amber-100 leading-snug"
                        >
                          {rw.clue_text}
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Mapa de salas principales (solo navegables las ya desbloqueadas/visitadas) */}
              {mainRooms.length > 1 && (() => {
                const solvedSet = new Set(run?.solved_hotspot_ids || []);
                const inspectedSet = new Set(run?.inspected_hotspot_ids || []);
                const visitedSet = new Set(visitedRoomIds);
                const isRoomUnlocked = (sc: EscapeScene): boolean => {
                  if (isTeacherPreview) return true;
                  if (sc.is_start) return true;
                  if (visitedSet.has(sc.id)) return true;
                  if (currentScene?.id === sc.id || currentScene?.parent_scene_id === sc.id) return true;
                  const portalsToRoom = hotspots.filter(
                    (h) => h.action_type === 'portal' && h.target_scene_id === sc.id
                  );
                  return portalsToRoom.some((p) => solvedSet.has(p.id) || inspectedSet.has(p.id));
                };

                return (
                  <div className={`rounded-2xl border p-4 space-y-2.5 ${skinMeta.panelBg} ${skinMeta.panelBorder}`}>
                    <h3 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-white">
                      <MapPin className="w-4 h-4 text-emerald-400" />
                      <span>{t('player.roomsTitle')}</span>
                    </h3>
                    <div className="space-y-1.5">
                      {mainRooms.map((sc) => {
                        const isCurrent = currentScene?.id === sc.id || currentScene?.parent_scene_id === sc.id;
                        const unlocked = isRoomUnlocked(sc);
                        if (!unlocked) {
                          return (
                            <div
                              key={sc.id}
                              aria-disabled="true"
                              title={t('player.roomLockedTooltip')}
                              className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 bg-black/20 text-slate-500 border border-white/5 select-none cursor-not-allowed opacity-70"
                            >
                              <span className="truncate flex items-center gap-1.5">
                                <span className="text-[11px]">🔒</span>
                                <span className="truncate">{t('player.roomLockedLabel')}</span>
                              </span>
                            </div>
                          );
                        }
                        return (
                          <button
                            key={sc.id}
                            type="button"
                            onClick={() => {
                              if (!run) return;
                              if (currentScene?.id === sc.id) return;
                              escapeSound.playClick();
                              setRun({ ...run, current_scene_id: sc.id });
                              if (!isLocalPlay) {
                                void supabase.from('escape_runs').update({ current_scene_id: sc.id }).eq('id', run.id);
                              }
                            }}
                            className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                              isCurrent
                                ? 'bg-white/15 text-white border border-white/25'
                                : 'bg-black/30 hover:bg-white/10 text-slate-200 border border-white/10'
                            }`}
                          >
                            <span className="truncate flex items-center gap-1.5">
                              <span className="truncate">{sc.title}</span>
                            </span>
                            <span className="flex items-center gap-1 shrink-0">
                              {sc.lighting_mode === 'dark_flashlight' && <span>🔦</span>}
                              {sc.lighting_mode === 'uv_light' && <span>🟣</span>}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </aside>
          </div>
        )}
      </main>

      {/* Modal Narrativa Inicial */}
      {showIntro && !isWaiting && room.intro_story && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className={`max-w-lg w-full max-h-[90vh] overflow-y-auto rounded-3xl border p-7 space-y-5 shadow-2xl animate-fade-in ${skinMeta.panelBg} ${skinMeta.panelBorder}`}>
            <div className="text-center space-y-2">
              <div className="text-5xl">{skinMeta.icon}</div>
              <h2 className="text-xl sm:text-2xl font-black text-white">{room.title}</h2>
              <p className="text-xs uppercase tracking-wider font-bold opacity-60">{room.subject}</p>
            </div>
            <p className="text-sm leading-relaxed text-slate-200 bg-black/35 border border-white/10 rounded-2xl p-4">
              {room.intro_story}
            </p>
            <button
              type="button"
              onClick={() => setShowIntro(false)}
              className={`w-full py-3 rounded-2xl font-black text-sm cursor-pointer ${skinMeta.buttonPrimary}`}
            >
              {t('player.enterFirstRoom')}
            </button>
          </div>
        </div>
      )}

      {/* Modal Reto / Candado */}
      {activeChallengeHs && run && (() => {
        const serverCd = run.cooldown_until?.[activeChallengeHs.id] || null;
        const localCd = localCooldownUntil[activeChallengeHs.id] || null;
        const serverTs = serverCd ? new Date(serverCd).getTime() : 0;
        const localTs = localCd ? new Date(localCd).getTime() : 0;
        const effectiveCd = localTs >= serverTs ? localCd : serverCd;
        return (
        <ChallengeModal
          hotspot={activeChallengeHs}
          skin={room.theme_skin}
          inventory={run.inventory}
          initialItemId={selectedItemId}
          unlockedHints={run.unlocked_hints?.[activeChallengeHs.id] || []}
          cooldownUntilIso={effectiveCd}
          wrongAttemptsCount={wrongAttemptsByHotspot[activeChallengeHs.id] || 0}
          minigameFails={run.minigame_fails?.[activeChallengeHs.id] || 0}
          submitting={submitting}
          feedback={challengeFeedback}
          onClose={() => {
            setActiveChallengeHs(null);
            setChallengeFeedback(null);
          }}
          onSubmit={handleSubmitChallenge}
          onMinigameFail={() => {
            if (!run || !activeChallengeHs) return;
            const prev = run.minigame_fails?.[activeChallengeHs.id] || 0;
            setRun({
              ...run,
              minigame_fails: { ...run.minigame_fails, [activeChallengeHs.id]: prev + 1 },
            });
          }}
          onRequestHint={handleRequestHint}
        />
        );
      })()}

      {/* Modal Recompensa / Pista / Revisión de prueba resuelta */}
      {rewardModal && (
        <div
          onClick={() => setRewardModal(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`max-w-lg w-full max-h-[90vh] overflow-y-auto rounded-3xl border p-6 space-y-4 shadow-2xl animate-fade-in ${skinMeta.panelBg} ${skinMeta.panelBorder}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                {rewardModal.solvedHotspot && (
                  <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/35">
                    {t('player.challengePassedBadge')}
                  </span>
                )}
                <h3 className="text-base font-black text-white truncate">{rewardModal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setRewardModal(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {rewardModal.solvedHotspot && (
              <div className="space-y-3">
                {rewardModal.solvedHotspot.public_config?.prompt && (
                  <div className="p-3.5 rounded-2xl bg-black/35 border border-white/10 space-y-1">
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      {t('player.challengePromptLabel')}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                      {rewardModal.solvedHotspot.public_config.prompt}
                    </p>
                  </div>
                )}

                {(() => {
                  const lines = formatSolvedAnswerSummary(
                    rewardModal.solvedHotspot,
                    rewardModal.solvedAnswer,
                    run?.inventory || [],
                    t
                  );
                  if (lines.length === 0) return null;
                  return (
                    <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/30 space-y-1.5">
                      <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                        {t('player.yourAnswerLabel')}
                      </div>
                      <ul className="space-y-1 text-xs text-emerald-100 leading-snug">
                        {lines.map((line, i) => (
                          <li key={i} className="break-words">{line}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })()}

                {rewardModal.unlockedHints && rewardModal.unlockedHints.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-amber-300/80">
                      {t('player.hintsUsedInChallenge')}
                    </div>
                    {rewardModal.unlockedHints.map((h, i) => (
                      <div
                        key={i}
                        className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs text-amber-200"
                      >
                        <span className="font-black">{t('player.hintNumber', { level: h.level || i + 1 })}</span>
                        <span>{h.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {rewardModal.reward.grant_item && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center gap-3">
                <span className="text-3xl">{rewardModal.reward.grant_item.icon}</span>
                <div>
                  <div className="text-[10px] font-black uppercase text-emerald-300">{t('player.itemObtained')}</div>
                  <div className="text-sm font-black text-white">{rewardModal.reward.grant_item.name}</div>
                  <div className="text-xs text-emerald-100/80">{rewardModal.reward.grant_item.description}</div>
                </div>
              </div>
            )}
            {rewardModal.reward.message && (
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{rewardModal.reward.message}</p>
            )}
            {rewardModal.reward.clue_text && (
              <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-xs font-bold text-amber-200">
                📜 {rewardModal.reward.clue_text}
              </div>
            )}
            <button
              type="button"
              onClick={() => setRewardModal(null)}
              className={`w-full py-2.5 rounded-xl font-black text-xs cursor-pointer ${skinMeta.buttonPrimary}`}
            >
              {t('player.continueBtn')}
            </button>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black shadow-xl animate-fade-in">
          {toast}
        </div>
      )}
    </div>
  );
}
