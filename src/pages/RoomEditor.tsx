import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Flashlight,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { supabase } from '../utils/supabase';
import { useAuth } from '../context/AuthContext';
import { THEME_SKINS, getSkin } from '../utils/skins';
import { uploadSceneImage } from '../utils/imageUpload';
import { validateEscapeGraph, type SecretLite } from '../utils/graphValidator';
import { copyTextSafe } from '../utils/clipboard';
import { encodeMorse, normalizeClozeAnswer, shiftCaesar } from '../utils/cipher';
import { MINIGAME_CATALOG } from '../components/minigames/types';
import type {
  ChallengeType,
  CollabMode,
  DarkOverlay,
  EscapeHotspot,
  EscapeRoom,
  EscapeScene,
  EvaluationStyle,
  ExplorationMode,
  HotspotActionType,
  LightingMode,
  MinigameKind,
  ThemeSkin,
} from '../types/escape';

interface FullSecret extends SecretLite {
  hints: Array<{ level: number; text: string }>;
}

export default function RoomEditor() {
  const { roomId } = useParams<{ roomId: string }>();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [room, setRoom] = useState<EscapeRoom | null>(null);
  const [scenes, setScenes] = useState<EscapeScene[]>([]);
  const [hotspots, setHotspots] = useState<EscapeHotspot[]>([]);
  const [secrets, setSecrets] = useState<Record<string, FullSecret>>({});

  const [tab, setTab] = useState<'scenes' | 'settings' | 'validator'>('scenes');
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null);
  const [placingMode, setPlacingMode] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [editorZoom, setEditorZoom] = useState<number>(1);
  const [expandedCanvas, setExpandedCanvas] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const dragOpRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    moved: boolean;
  } | null>(null);
  const dragPreviewRef = useRef<typeof dragPreview>(null);
  dragPreviewRef.current = dragPreview;
  const justDraggedRef = useRef(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2500);
  };

  const loadRoom = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    try {
      const [{ data: rm }, { data: scs }, { data: hss }, { data: secs }] = await Promise.all([
        supabase.from('escape_rooms').select('*').eq('id', roomId).single(),
        supabase.from('escape_scenes').select('*').eq('room_id', roomId).order('order_index', { ascending: true }),
        supabase.from('escape_hotspots').select('*').eq('room_id', roomId).order('order_index', { ascending: true }),
        supabase.from('escape_hotspot_secrets').select('*').eq('room_id', roomId),
      ]);
      setRoom(rm as EscapeRoom);
      const scList = (scs || []) as EscapeScene[];
      setScenes(scList);
      setHotspots((hss || []) as EscapeHotspot[]);
      const secMap: Record<string, FullSecret> = {};
      (secs || []).forEach((s: any) => {
        secMap[s.hotspot_id] = {
          hotspot_id: s.hotspot_id,
          solution_config: s.solution_config || {},
          hints: Array.isArray(s.hints) ? s.hints : [],
          reward_payload: s.reward_payload || {},
        };
      });
      setSecrets(secMap);
      setSelectedSceneId((prev) => (prev && scList.some((s) => s.id === prev) ? prev : scList[0]?.id || null));
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    loadRoom();
  }, [loadRoom]);

  const activeScene = useMemo(
    () => scenes.find((s) => s.id === selectedSceneId) || scenes[0] || null,
    [scenes, selectedSceneId]
  );

  const sceneHotspots = useMemo(
    () => (activeScene ? hotspots.filter((h) => h.scene_id === activeScene.id) : []),
    [hotspots, activeScene]
  );

  const activeHotspot = useMemo(
    () => hotspots.find((h) => h.id === selectedHotspotId) || null,
    [hotspots, selectedHotspotId]
  );

  const validation = useMemo(
    () => validateEscapeGraph(scenes, hotspots, secrets),
    [scenes, hotspots, secrets]
  );

  // --- ROOM SETTINGS ---
  const saveRoomSettings = async (patch: Partial<EscapeRoom>) => {
    if (!room) return;
    const next = { ...room, ...patch };
    setRoom(next);
    await supabase.from('escape_rooms').update(patch).eq('id', room.id);
    showToast('Ajustes guardados');
  };

  // --- SCENES ---
  const addScene = async (parentSceneId: string | null) => {
    if (!room) return;
    const title = parentSceneId
      ? `Sub-vista ${scenes.length + 1}`
      : `Habitación ${scenes.filter((s) => !s.parent_scene_id).length + 1}`;
    const { data, error } = await supabase
      .from('escape_scenes')
      .insert({
        room_id: room.id,
        parent_scene_id: parentSceneId,
        title,
        is_start: scenes.length === 0,
        order_index: scenes.length,
      })
      .select()
      .single();
    if (error || !data) return alert(error?.message || 'Error al crear escena');
    const created = data as EscapeScene;
    setScenes((prev) => [...prev, created]);
    setSelectedSceneId(created.id);
    showToast(parentSceneId ? 'Sub-vista creada' : 'Habitación creada');
  };

  const updateScene = async (sceneId: string, patch: Partial<EscapeScene>) => {
    setScenes((prev) => prev.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)));
    await supabase.from('escape_scenes').update(patch).eq('id', sceneId);
  };

  const deleteScene = async (sceneId: string) => {
    if (!window.confirm('¿Eliminar esta escena y sus hotspots?')) return;
    await supabase.from('escape_scenes').delete().eq('id', sceneId);
    const remaining = scenes.filter((s) => s.id !== sceneId && s.parent_scene_id !== sceneId);
    setScenes(remaining);
    setHotspots((prev) => prev.filter((h) => h.scene_id !== sceneId));
    setSelectedSceneId(remaining[0]?.id || null);
    setSelectedHotspotId(null);
  };

  const handleSceneImageUpload = async (file: File) => {
    if (!user?.id || !room || !activeScene) return;
    setUploadingImg(true);
    try {
      const url = await uploadSceneImage(file, user.id, room.id, activeScene.id);
      await updateScene(activeScene.id, { image_url: url });
      showToast('Imagen comprimida a WebP y guardada');
    } catch (err: any) {
      alert(err?.message || 'Error al subir imagen');
    } finally {
      setUploadingImg(false);
    }
  };

  // Pegar imagen directamente con Ctrl+V / Cmd+V (como en Actimagen)
  useEffect(() => {
    if (tab !== 'scenes' || !activeScene) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleSceneImageUpload(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const addDarkOverlay = async () => {
    if (!activeScene) return;
    const prev = activeScene.lighting_config?.dark_overlays || [];
    const nextOv: DarkOverlay = {
      id: `ov_${Date.now()}`,
      x: 50,
      y: 30,
      text: 'CÓDIGO: 1234',
      rotation: -4,
      color: '#fde047',
      fontSize: 18,
    };
    await updateScene(activeScene.id, {
      lighting_config: {
        ...(activeScene.lighting_config || {}),
        dark_overlays: [...prev, nextOv],
      },
    });
  };

  // --- HOTSPOTS ---
  const addHotspotAt = async (xPct = 35, yPct = 40) => {
    if (!room || !activeScene || !user?.id) return;
    const { data: hs, error } = await supabase
      .from('escape_hotspots')
      .insert({
        room_id: room.id,
        scene_id: activeScene.id,
        title: `Objeto ${sceneHotspots.length + 1}`,
        x: Math.round(xPct * 10) / 10,
        y: Math.round(yPct * 10) / 10,
        w: 18,
        h: 20,
        sticker_icon: '🔍',
        action_type: 'clue',
        order_index: sceneHotspots.length,
      })
      .select()
      .single();
    if (error || !hs) return alert(error?.message || 'Error al crear hotspot');

    const emptySecret: FullSecret = {
      hotspot_id: hs.id,
      solution_config: {},
      hints: [],
      reward_payload: { message: 'Has encontrado una pista.' },
    };
    await supabase.from('escape_hotspot_secrets').insert({
      hotspot_id: hs.id,
      room_id: room.id,
      teacher_id: user.id,
      solution_config: emptySecret.solution_config,
      hints: emptySecret.hints,
      reward_payload: emptySecret.reward_payload,
    });

    setHotspots((prev) => [...prev, hs as EscapeHotspot]);
    setSecrets((prev) => ({ ...prev, [hs.id]: emptySecret }));
    setSelectedHotspotId(hs.id);
    setPlacingMode(false);
    showToast('Hotspot añadido');
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (justDraggedRef.current) {
      justDraggedRef.current = false;
      return;
    }
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(84, ((e.clientX - rect.left) / rect.width) * 100 - 8));
    const yPct = Math.max(0, Math.min(82, ((e.clientY - rect.top) / rect.height) * 100 - 9));

    if (placingMode) {
      addHotspotAt(xPct, yPct);
    } else if (activeHotspot && activeHotspot.scene_id === activeScene?.id) {
      updateHotspot(activeHotspot.id, {
        x: Math.round(xPct * 10) / 10,
        y: Math.round(yPct * 10) / 10,
      });
    }
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const op = dragOpRef.current;
      const el = canvasRef.current;
      if (!op || !el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dxPct = ((e.clientX - op.startClientX) / rect.width) * 100;
      const dyPct = ((e.clientY - op.startClientY) / rect.height) * 100;
      if (Math.abs(e.clientX - op.startClientX) > 2 || Math.abs(e.clientY - op.startClientY) > 2) {
        op.moved = true;
      }

      if (op.mode === 'move') {
        const nx = Math.max(0, Math.min(100 - op.origW, op.origX + dxPct));
        const ny = Math.max(0, Math.min(100 - op.origH, op.origY + dyPct));
        setDragPreview({
          id: op.id,
          x: Math.round(nx * 10) / 10,
          y: Math.round(ny * 10) / 10,
          w: op.origW,
          h: op.origH,
        });
      } else {
        const nw = Math.max(4, Math.min(100 - op.origX, op.origW + dxPct));
        const nh = Math.max(4, Math.min(100 - op.origY, op.origH + dyPct));
        setDragPreview({
          id: op.id,
          x: op.origX,
          y: op.origY,
          w: Math.round(nw * 10) / 10,
          h: Math.round(nh * 10) / 10,
        });
      }
    };

    const onPointerUp = () => {
      const op = dragOpRef.current;
      const preview = dragPreviewRef.current;
      if (!op) return;
      dragOpRef.current = null;
      if (op.moved) {
        justDraggedRef.current = true;
      }
      if (preview && preview.id === op.id && op.moved) {
        updateHotspot(op.id, {
          x: preview.x,
          y: preview.y,
          w: preview.w,
          h: preview.h,
        });
      }
      setDragPreview(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  });

  const updateHotspot = async (hsId: string, patch: Partial<EscapeHotspot>) => {
    setHotspots((prev) => prev.map((h) => (h.id === hsId ? { ...h, ...patch } : h)));
    await supabase.from('escape_hotspots').update(patch).eq('id', hsId);
  };

  const updateSecret = async (hsId: string, patch: Partial<FullSecret>) => {
    if (!room || !user?.id) return;
    const current = secrets[hsId] || { hotspot_id: hsId, solution_config: {}, hints: [], reward_payload: {} };
    const next = { ...current, ...patch };
    setSecrets((prev) => ({ ...prev, [hsId]: next }));
    await supabase.from('escape_hotspot_secrets').upsert({
      hotspot_id: hsId,
      room_id: room.id,
      teacher_id: user.id,
      solution_config: next.solution_config || {},
      hints: next.hints || [],
      reward_payload: next.reward_payload || {},
      updated_at: new Date().toISOString(),
    });
    if (patch.hints) {
      await updateHotspot(hsId, { hint_count: patch.hints.length });
    }
  };

  const deleteHotspot = async (hsId: string) => {
    await supabase.from('escape_hotspots').delete().eq('id', hsId);
    setHotspots((prev) => prev.filter((h) => h.id !== hsId));
    setSelectedHotspotId(null);
    showToast('Hotspot eliminado');
  };

  if (loading) {
    return (
      <div className="min-h-screen mosaic-geometric-bg flex items-center justify-center text-slate-600 dark:text-slate-300 text-sm">
        Cargando editor de Escape Room...
      </div>
    );
  }

  if (!room) {
    return (
      <div className="min-h-screen mosaic-geometric-bg flex items-center justify-center p-4 text-slate-700 dark:text-slate-300">
        Escape Room no encontrado.
      </div>
    );
  }

  const skinMeta = getSkin(room.theme_skin);
  const activeSecret: FullSecret | null = activeHotspot
    ? secrets[activeHotspot.id] || {
        hotspot_id: activeHotspot.id,
        solution_config: {},
        hints: [],
        reward_payload: {},
      }
    : null;
  const errCount = validation.issues.filter((i) => i.level === 'error').length;
  const warnCount = validation.issues.filter((i) => i.level === 'warning').length;

  return (
    <div className="min-h-screen mosaic-geometric-bg text-slate-100 pb-14">
      {/* Cabecera */}
      <header className="sticky top-0 z-30 border-b border-[#D9CEC3] dark:border-slate-800 bg-white/90 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/teacher"
              className="p-2 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-700 dark:text-white transition"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span>{skinMeta.icon}</span>
                <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">{room.title}</h1>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {scenes.length} escenas · {hotspots.length} hotspots ·{' '}
                {(room.grading_config?.evaluation_style || (room.grading_mode === 'graded' ? 'graded' : 'manual')) === 'graded'
                  ? 'Evaluado'
                  : (room.grading_config?.evaluation_style || 'manual') === 'formative'
                  ? 'Formativo'
                  : 'Manual'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setTab('validator')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                errCount > 0
                  ? 'bg-rose-500/10 border-rose-500/40 text-rose-700 dark:text-amber-300'
                  : warnCount > 0
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-300'
                  : 'bg-[#15803D]/10 border-[#15803D]/35 text-[#15803D] dark:text-emerald-300'
              }`}
            >
              {errCount > 0 ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>
                {errCount > 0 ? `${errCount} errores` : warnCount > 0 ? `Válido (${warnCount} avisos)` : 'Grafo válido ✓'}
              </span>
            </button>

            <div className="inline-flex rounded-xl bg-[#EBE3DA] dark:bg-slate-800 p-0.5 text-xs font-bold border border-[#D9CEC3] dark:border-slate-700">
              <button
                type="button"
                onClick={() => setTab('scenes')}
                className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                  tab === 'scenes' ? 'bg-[#78350F] text-white shadow-sm' : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                🗺️ Escenas
              </button>
              <button
                type="button"
                onClick={() => setTab('settings')}
                className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                  tab === 'settings' ? 'bg-[#78350F] text-white shadow-sm' : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                ⚙️ Ajustes
              </button>
            </div>

            <Link
              to={`/preview/${room.id}${activeScene ? `?sceneId=${activeScene.id}` : ''}`}
              title={
                activeScene
                  ? `Probar desde «${activeScene.title}» con los objetos y pistas de salas anteriores`
                  : 'Probar Escape Room'
              }
              className="px-3.5 py-1.5 rounded-xl bg-[#78350F] hover:bg-[#5C280B] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>{activeScene && !activeScene.is_start ? 'Probar esta sala' : 'Probar'}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 pt-5">
        {tab === 'scenes' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Columna 1: Lista de habitaciones y sub-vistas */}
            <aside className="lg:col-span-3 rounded-2xl bg-slate-900 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-black uppercase tracking-wider text-slate-300">Escenas</h2>
                <button
                  type="button"
                  onClick={() => addScene(null)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Habitación
                </button>
              </div>

              <div className="space-y-1.5">
                {scenes
                  .filter((s) => !s.parent_scene_id)
                  .map((mainSc) => {
                    const subs = scenes.filter((s) => s.parent_scene_id === mainSc.id);
                    return (
                      <div key={mainSc.id} className="space-y-1">
                        <div
                          onClick={() => {
                            setSelectedSceneId(mainSc.id);
                            setSelectedHotspotId(null);
                          }}
                          className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer ${
                            activeScene?.id === mainSc.id
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <span className="truncate">
                            {mainSc.lighting_mode === 'dark_flashlight' ? '🔦 ' : mainSc.lighting_mode === 'uv_light' ? '🟣 ' : ''}
                            {mainSc.title}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              addScene(mainSc.id);
                            }}
                            title="Añadir sub-vista / zoom dentro de esta habitación"
                            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] shrink-0 cursor-pointer"
                          >
                            + Zoom
                          </button>
                        </div>

                        {subs.map((sub) => (
                          <div
                            key={sub.id}
                            onClick={() => {
                              setSelectedSceneId(sub.id);
                              setSelectedHotspotId(null);
                            }}
                            className={`ml-4 p-2 rounded-xl border text-[11px] font-semibold flex items-center justify-between gap-1 cursor-pointer ${
                              activeScene?.id === sub.id
                                ? 'bg-indigo-500/25 border-indigo-400 text-white'
                                : 'bg-slate-950/40 border-white/10 text-slate-400 hover:border-white/25'
                            }`}
                          >
                            <span className="truncate">↳ {sub.title}</span>
                          </div>
                        ))}
                      </div>
                    );
                  })}
              </div>
            </aside>

            {/* Columna 2: Lienzo visual 16:9 + ajustes rápidos de la escena */}
            <section className="lg:col-span-5 space-y-4">
              {activeScene ? (
                <>
                  <div className="rounded-2xl bg-slate-900 border border-white/10 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={activeScene.title}
                        onChange={(e) => updateScene(activeScene.id, { title: e.target.value })}
                        className="flex-1 px-3 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-xs font-black text-white"
                      />
                      {scenes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteScene(activeScene.id)}
                          className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                          title="Eliminar escena"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <textarea
                      rows={2}
                      value={activeScene.narrative_text}
                      onChange={(e) => updateScene(activeScene.id, { narrative_text: e.target.value })}
                      placeholder="Texto narrativo al entrar en esta escena..."
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-slate-200"
                    />

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={activeScene.lighting_mode}
                        onChange={(e) => updateScene(activeScene.id, { lighting_mode: e.target.value as LightingMode })}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-xs font-bold text-white"
                      >
                        <option value="normal">☀️ Luz normal</option>
                        <option value="dark_flashlight">🔦 A oscuras (Linterna)</option>
                        <option value="uv_light">🟣 Luz UV (Tinta invisible)</option>
                      </select>

                      <label
                        title="Sube una imagen, arrástrala al lienzo o pégala directamente con Ctrl+V"
                        className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingImg ? 'Subiendo WebP...' : 'Subir / Ctrl+V'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleSceneImageUpload(f);
                          }}
                        />
                      </label>

                      {activeScene.image_prompt && (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyTextSafe(activeScene.image_prompt || '');
                            if (ok) {
                              setCopiedPrompt(true);
                              showToast('Prompt de imagen copiado');
                              setTimeout(() => setCopiedPrompt(false), 1800);
                            } else {
                              window.prompt('Copia manualmente el prompt de la imagen:', activeScene.image_prompt || '');
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedPrompt ? 'Prompt copiado' : 'Prompt imagen IA'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Lienzo interactivo para colocar hotspots */}
                  <div
                    className={
                      expandedCanvas
                        ? 'fixed inset-3 sm:inset-6 z-40 rounded-3xl bg-slate-900 border border-white/20 p-4 sm:p-6 shadow-2xl flex flex-col gap-3'
                        : 'space-y-2'
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400">
                        {placingMode
                          ? '📍 Haz clic en la imagen donde quieras situar el nuevo hotspot'
                          : activeHotspot
                          ? `🖱️ Arrastra «${activeHotspot.title}» o su esquina para ajustar`
                          : 'Selecciona un hotspot o pulsa "+ Colocar hotspot"'}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <div className="inline-flex rounded-xl bg-slate-800 p-0.5 text-[11px] font-bold">
                          {[1, 1.5, 2, 2.5].map((z) => (
                            <button
                              key={z}
                              type="button"
                              onClick={() => setEditorZoom(z)}
                              className={`px-2 py-1 rounded-lg cursor-pointer ${
                                editorZoom === z ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {z}x
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setExpandedCanvas((v) => !v)}
                          title={expandedCanvas ? 'Reducir lienzo' : 'Ampliar lienzo a pantalla completa'}
                          className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {expandedCanvas ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                          <span>{expandedCanvas ? 'Reducir' : 'Ampliar'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlacingMode((p) => !p)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                            placingMode
                              ? 'bg-rose-500 text-white'
                              : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          }`}
                        >
                          {placingMode ? 'Cancelar' : '+ Colocar hotspot'}
                        </button>
                      </div>
                    </div>

                    <div
                      className={`rounded-2xl border-2 bg-black/50 ${
                        editorZoom > 1 ? 'overflow-auto' : 'overflow-hidden'
                      } ${expandedCanvas ? 'flex-1 min-h-0' : 'max-h-[70vh]'} ${
                        placingMode ? 'border-amber-400' : 'border-white/15'
                      }`}
                    >
                      <div
                        ref={canvasRef}
                        onClick={handleCanvasClick}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const f = e.dataTransfer?.files?.[0];
                          if (f && f.type.startsWith('image/')) {
                            handleSceneImageUpload(f);
                          }
                        }}
                        style={{ width: `${editorZoom * 100}%` }}
                        className={`relative aspect-video bg-gradient-to-br ${skinMeta.sceneFallbackBg} ${
                          placingMode ? 'cursor-crosshair' : 'cursor-pointer'
                        }`}
                      >
                      {activeScene.image_url ? (
                        <img
                          src={activeScene.image_url}
                          alt={activeScene.title}
                          draggable={false}
                          className="w-full h-full object-cover pointer-events-none"
                        />
                      ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center opacity-25 pointer-events-none">
                          <ImageIcon className="w-10 h-10" />
                          <span className="text-xs font-bold mt-1">Sin imagen (sube WebP o usa el prompt IA)</span>
                        </div>
                      )}

                      {sceneHotspots.map((hs) => {
                        const selected = hs.id === selectedHotspotId;
                        const box = dragPreview && dragPreview.id === hs.id ? dragPreview : hs;
                        return (
                          <div
                            key={hs.id}
                            role="button"
                            tabIndex={0}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedHotspotId(hs.id);
                              setPlacingMode(false);
                              dragOpRef.current = {
                                id: hs.id,
                                mode: 'move',
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                origX: hs.x,
                                origY: hs.y,
                                origW: hs.w,
                                origH: hs.h,
                                moved: false,
                              };
                            }}
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              left: `${box.x}%`,
                              top: `${box.y}%`,
                              width: `${box.w}%`,
                              height: `${box.h}%`,
                            }}
                            className={`absolute rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 select-none touch-none ${
                              selected
                                ? 'bg-amber-500/35 border-amber-300 shadow-lg z-10 cursor-move'
                                : 'bg-black/45 border-white/40 hover:border-amber-300 cursor-move'
                            }`}
                          >
                            {hs.sticker_icon && <span className="text-lg leading-none pointer-events-none">{hs.sticker_icon}</span>}
                            <span className="px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-bold max-w-full truncate pointer-events-none">
                              {hs.title}
                            </span>
                            {selected && (
                              <div
                                title="Arrastra para cambiar tamaño"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  dragOpRef.current = {
                                    id: hs.id,
                                    mode: 'resize',
                                    startClientX: e.clientX,
                                    startClientY: e.clientY,
                                    origX: hs.x,
                                    origY: hs.y,
                                    origW: hs.w,
                                    origH: hs.h,
                                    moved: false,
                                  };
                                }}
                                className="absolute -bottom-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-400 border-2 border-slate-950 shadow cursor-nwse-resize z-20"
                              />
                            )}
                          </div>
                        );
                      })}
                      </div>
                    </div>
                  </div>

                  {/* Textos ocultos para sala oscura / UV */}
                  {activeScene.lighting_mode !== 'normal' && (
                    <div className="rounded-2xl bg-slate-900 border border-amber-400/30 p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                          <Flashlight className="w-4 h-4" />
                          Textos ocultos (solo visibles con linterna / UV)
                        </span>
                        <button
                          type="button"
                          onClick={addDarkOverlay}
                          className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-black cursor-pointer"
                        >
                          + Añadir texto
                        </button>
                      </div>
                      {(activeScene.lighting_config?.dark_overlays || []).map((ov, idx) => (
                        <div key={ov.id} className="grid grid-cols-12 gap-1.5 items-center text-xs">
                          <input
                            type="text"
                            value={ov.text}
                            onChange={(e) => {
                              const next = [...(activeScene.lighting_config?.dark_overlays || [])];
                              next[idx] = { ...ov, text: e.target.value };
                              updateScene(activeScene.id, {
                                lighting_config: { ...(activeScene.lighting_config || {}), dark_overlays: next },
                              });
                            }}
                            className="col-span-6 px-2 py-1 rounded-lg bg-slate-950 border border-white/15 text-amber-200 font-mono text-xs"
                          />
                          <input
                            type="number"
                            value={ov.x}
                            onChange={(e) => {
                              const next = [...(activeScene.lighting_config?.dark_overlays || [])];
                              next[idx] = { ...ov, x: Number(e.target.value) || 0 };
                              updateScene(activeScene.id, {
                                lighting_config: { ...(activeScene.lighting_config || {}), dark_overlays: next },
                              });
                            }}
                            title="Posición X %"
                            className="col-span-2 px-1.5 py-1 rounded-lg bg-slate-950 border border-white/15 text-center text-xs"
                          />
                          <input
                            type="number"
                            value={ov.y}
                            onChange={(e) => {
                              const next = [...(activeScene.lighting_config?.dark_overlays || [])];
                              next[idx] = { ...ov, y: Number(e.target.value) || 0 };
                              updateScene(activeScene.id, {
                                lighting_config: { ...(activeScene.lighting_config || {}), dark_overlays: next },
                              });
                            }}
                            title="Posición Y %"
                            className="col-span-2 px-1.5 py-1 rounded-lg bg-slate-950 border border-white/15 text-center text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = (activeScene.lighting_config?.dark_overlays || []).filter((x) => x.id !== ov.id);
                              updateScene(activeScene.id, {
                                lighting_config: { ...(activeScene.lighting_config || {}), dark_overlays: next },
                              });
                            }}
                            className="col-span-2 p-1 rounded-lg bg-rose-500/15 text-rose-300 flex justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="p-8 rounded-2xl bg-slate-900 border border-white/10 text-center text-xs text-slate-400">
                  Crea una habitación para empezar.
                </div>
              )}
            </section>

            {/* Columna 3: Inspector del Hotspot seleccionado (público + secreto anti-F12) */}
            <aside className="lg:col-span-4 rounded-2xl bg-slate-900 border border-white/10 p-4 space-y-3">
              {activeHotspot && activeSecret ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                      Inspector de Hotspot
                    </h3>
                    <button
                      type="button"
                      onClick={() => deleteHotspot(activeHotspot.id)}
                      className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      maxLength={4}
                      value={activeHotspot.sticker_icon || ''}
                      onChange={(e) => updateHotspot(activeHotspot.id, { sticker_icon: e.target.value || null })}
                      placeholder="🔍"
                      className="col-span-3 px-2 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-center text-base"
                    />
                    <input
                      type="text"
                      value={activeHotspot.title}
                      onChange={(e) => updateHotspot(activeHotspot.id, { title: e.target.value })}
                      className="col-span-9 px-3 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-xs font-bold text-white"
                    />
                  </div>

                  {/* Posición y tamaño fino */}
                  <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                    <label className="space-y-0.5 text-slate-400 font-bold">
                      <span>X (%)</span>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={96}
                        value={activeHotspot.x}
                        onChange={(e) =>
                          updateHotspot(activeHotspot.id, {
                            x: Math.max(0, Math.min(100 - activeHotspot.w, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-white/15 text-white text-center font-mono"
                      />
                    </label>
                    <label className="space-y-0.5 text-slate-400 font-bold">
                      <span>Y (%)</span>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={96}
                        value={activeHotspot.y}
                        onChange={(e) =>
                          updateHotspot(activeHotspot.id, {
                            y: Math.max(0, Math.min(100 - activeHotspot.h, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-white/15 text-white text-center font-mono"
                      />
                    </label>
                    <label className="space-y-0.5 text-slate-400 font-bold">
                      <span>Ancho</span>
                      <input
                        type="number"
                        step="0.5"
                        min={4}
                        max={100}
                        value={activeHotspot.w}
                        onChange={(e) =>
                          updateHotspot(activeHotspot.id, {
                            w: Math.max(4, Math.min(100 - activeHotspot.x, Number(e.target.value) || 4)),
                          })
                        }
                        className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-white/15 text-white text-center font-mono"
                      />
                    </label>
                    <label className="space-y-0.5 text-slate-400 font-bold">
                      <span>Alto</span>
                      <input
                        type="number"
                        step="0.5"
                        min={4}
                        max={100}
                        value={activeHotspot.h}
                        onChange={(e) =>
                          updateHotspot(activeHotspot.id, {
                            h: Math.max(4, Math.min(100 - activeHotspot.y, Number(e.target.value) || 4)),
                          })
                        }
                        className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-white/15 text-white text-center font-mono"
                      />
                    </label>
                  </div>

                  {/* Opción de hotspot invisible para el alumno */}
                  <label className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-[11px] font-bold text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeHotspot.public_config?.hide_hotspot_marker)}
                      onChange={(e) =>
                        updateHotspot(activeHotspot.id, {
                          public_config: {
                            ...(activeHotspot.public_config || {}),
                            hide_hotspot_marker: e.target.checked,
                          },
                        })
                      }
                      className="w-4 h-4 accent-amber-500"
                    />
                    <span>👁️ Ocultar zona al alumno (hotspot invisible sobre la imagen)</span>
                  </label>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="space-y-1 font-bold text-slate-400">
                      <span>Acción</span>
                      <select
                        value={activeHotspot.action_type}
                        onChange={(e) => {
                          const nextAction = e.target.value as HotspotActionType;
                          updateHotspot(activeHotspot.id, {
                            action_type: nextAction,
                            challenge_type:
                              nextAction === 'challenge' || nextAction === 'exit'
                                ? activeHotspot.challenge_type || 'numeric'
                                : null,
                          });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-white font-bold"
                      >
                        <option value="clue">🔍 Pista / Nota</option>
                        <option value="pickup">🎒 Recoger objeto</option>
                        <option value="challenge">🔒 Reto / Candado</option>
                        <option value="portal">🚪 Ir a habitación / Zoom</option>
                        <option value="collab_gate">🤝 Compuerta colaborativa</option>
                        <option value="exit">🏆 Salida Final</option>
                      </select>
                    </label>

                    {(activeHotspot.action_type === 'challenge' || activeHotspot.action_type === 'exit') && (
                      <label className="space-y-1 font-bold text-slate-400">
                        <span>Tipo de reto</span>
                        <select
                          value={
                            activeHotspot.challenge_type === 'word' && activeHotspot.public_config?.cipher
                              ? 'cipher'
                              : activeHotspot.challenge_type === 'sequence' && activeHotspot.public_config?.switches
                              ? 'switches'
                              : activeHotspot.challenge_type === 'order_match' && activeHotspot.public_config?.image_target
                              ? 'image_target'
                              : activeHotspot.challenge_type === 'order_match' && activeHotspot.public_config?.cloze
                              ? 'cloze'
                              : activeHotspot.challenge_type === 'order_match' && activeHotspot.public_config?.buckets
                              ? 'buckets'
                              : activeHotspot.challenge_type || 'numeric'
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            const cleanPub = { ...(activeHotspot.public_config || {}) };
                            delete cleanPub.cipher;
                            delete cleanPub.switches;
                            delete cleanPub.image_target;
                            delete cleanPub.cloze;
                            delete cleanPub.buckets;

                            if (val === 'cipher') {
                              const existingCipher = activeHotspot.public_config?.cipher || {
                                mode: 'caesar' as const,
                                encoded_text: 'HVGDSH',
                                hint_shift: 'Desplazamiento +3',
                              };
                              updateHotspot(activeHotspot.id, {
                                challenge_type: 'word',
                                public_config: { ...cleanPub, cipher: existingCipher },
                              });
                              if (!Array.isArray(activeSecret.solution_config?.accepted_words) || activeSecret.solution_config.accepted_words.length === 0) {
                                updateSecret(activeHotspot.id, {
                                  solution_config: { ...(activeSecret.solution_config || {}), accepted_words: ['escape'] },
                                });
                              }
                            } else if (val === 'switches') {
                              const existingSwitches = activeHotspot.public_config?.switches || [
                                { id: 'sw1', label: 'Afirmación 1 (Verdadera)' },
                                { id: 'sw2', label: 'Afirmación 2 (Falsa)' },
                                { id: 'sw3', label: 'Afirmación 3 (Verdadera)' },
                              ];
                              updateHotspot(activeHotspot.id, {
                                challenge_type: 'sequence',
                                public_config: { ...cleanPub, switches: existingSwitches },
                              });
                              updateSecret(activeHotspot.id, {
                                solution_config: {
                                  ...(activeSecret.solution_config || {}),
                                  sequence: existingSwitches.map((_, i) => (i % 2 === 0 ? '1' : '0')),
                                },
                              });
                            } else if (val === 'image_target') {
                              const existingTarget = activeHotspot.public_config?.image_target || {
                                image_url: activeScene?.image_url || '',
                                zones: [{ id: 'target_1', label: 'Zona correcta', x: 40, y: 40, w: 18, h: 18 }],
                                show_zones: false,
                              };
                              updateHotspot(activeHotspot.id, {
                                challenge_type: 'order_match',
                                public_config: { ...cleanPub, image_target: existingTarget },
                              });
                              updateSecret(activeHotspot.id, {
                                solution_config: { ...(activeSecret.solution_config || {}), expected: 'target_1' },
                              });
                            } else if (val === 'cloze') {
                              const existingCloze = activeHotspot.public_config?.cloze || {
                                text_template: 'La {{0}} es la central energética de la célula y el {{1}} contiene el ADN.',
                                blanks: [{ id: 'b0' }, { id: 'b1' }],
                              };
                              updateHotspot(activeHotspot.id, {
                                challenge_type: 'order_match',
                                public_config: { ...cleanPub, cloze: existingCloze },
                              });
                              updateSecret(activeHotspot.id, {
                                solution_config: {
                                  ...(activeSecret.solution_config || {}),
                                  expected: ['mitocondria', 'nucleo'],
                                },
                              });
                            } else if (val === 'buckets') {
                              const existingBuckets = activeHotspot.public_config?.buckets || {
                                categories: [
                                  { id: 'cat_1', label: 'Categoría A' },
                                  { id: 'cat_2', label: 'Categoría B' },
                                ],
                                cards: [
                                  { id: 'card_1', label: 'Elemento 1' },
                                  { id: 'card_2', label: 'Elemento 2' },
                                  { id: 'card_3', label: 'Elemento 3' },
                                ],
                              };
                              updateHotspot(activeHotspot.id, {
                                challenge_type: 'order_match',
                                public_config: { ...cleanPub, buckets: existingBuckets },
                              });
                              updateSecret(activeHotspot.id, {
                                solution_config: {
                                  ...(activeSecret.solution_config || {}),
                                  expected: { card_1: 'cat_1', card_2: 'cat_2', card_3: 'cat_1' },
                                },
                              });
                            } else {
                              updateHotspot(activeHotspot.id, {
                                challenge_type: val as ChallengeType,
                                public_config: cleanPub,
                              });
                            }
                          }}
                          className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-white font-bold"
                        >
                          <option value="numeric">🔢 Código numérico</option>
                          <option value="word">🔤 Palabra / Contraseña</option>
                          <option value="cipher">🔐 Cifrado (César / Morse)</option>
                          <option value="quiz">📝 Test de temario</option>
                          <option value="switches">🎛️ Interruptores V/F</option>
                          <option value="cloze">📄 Texto con huecos (Cloze)</option>
                          <option value="buckets">🗂️ Clasificador en cubos</option>
                          <option value="image_target">🎯 Tocar zona en imagen (Mapa de calor)</option>
                          <option value="item">🔑 Objeto inventario</option>
                          <option value="sequence">🧭 Secuencia direccional</option>
                          <option value="order_match">🧩 Ordenar / Emparejar</option>
                          <option value="minigame">🕹️ Minijuego arcade</option>
                        </select>
                      </label>
                    )}

                    {(activeHotspot.action_type === 'portal' || activeHotspot.action_type === 'collab_gate') && (
                      <label className="space-y-1 font-bold text-slate-400">
                        <span>Escena destino</span>
                        <select
                          value={activeHotspot.target_scene_id || ''}
                          onChange={(e) =>
                            updateHotspot(activeHotspot.id, { target_scene_id: e.target.value || null })
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-white font-bold"
                        >
                          <option value="">Selecciona destino...</option>
                          {scenes
                            .filter((s) => s.id !== activeHotspot.scene_id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.title}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                  </div>

                  {/* Configuración específica del reto + solución secreta */}
                  {(activeHotspot.action_type === 'challenge' || activeHotspot.action_type === 'exit') && (() => {
                    const cType = activeHotspot.challenge_type || 'numeric';
                    const sc = activeSecret.solution_config || {};
                    const numericVal = String(sc.code ?? sc.pin ?? sc.answer ?? sc.solution ?? '');
                    const wordList: string[] = Array.isArray(sc.accepted_words)
                      ? sc.accepted_words.map(String)
                      : Array.isArray(sc.words)
                      ? sc.words.map(String)
                      : [sc.word, sc.password, sc.answer, sc.solution, sc.code]
                          .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
                          .map(String);

                    return (
                      <div className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-2.5 text-xs">
                        <textarea
                          rows={2}
                          value={activeHotspot.public_config?.prompt || ''}
                          onChange={(e) =>
                            updateHotspot(activeHotspot.id, {
                              public_config: { ...(activeHotspot.public_config || {}), prompt: e.target.value },
                            })
                          }
                          placeholder="Enunciado visible para el alumno..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                        />

                        {cType === 'numeric' && (
                          <div className="space-y-1">
                            <span className="font-bold text-emerald-300 block">🔑 Código numérico / PIN del candado:</span>
                            <input
                              type="text"
                              value={numericVal}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                                updateSecret(activeHotspot.id, {
                                  solution_config: { ...sc, code: digits },
                                });
                                updateHotspot(activeHotspot.id, {
                                  challenge_type: 'numeric',
                                  public_config: { ...(activeHotspot.public_config || {}), digits: Math.max(3, digits.length) },
                                });
                              }}
                              placeholder="Ej. 4827"
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-emerald-400/40 font-mono text-sm font-black tracking-widest text-emerald-300"
                            />
                          </div>
                        )}

                        {cType === 'word' && activeHotspot.public_config?.cipher && (() => {
                          const cipherCfg = activeHotspot.public_config.cipher;
                          const saveCipher = (patch: Partial<typeof cipherCfg>) => {
                            updateHotspot(activeHotspot.id, {
                              challenge_type: 'word',
                              public_config: {
                                ...(activeHotspot.public_config || {}),
                                cipher: { ...cipherCfg, ...patch },
                              },
                            });
                          };
                          return (
                            <div className="space-y-2.5">
                              <div className="grid grid-cols-2 gap-2">
                                <label className="space-y-1">
                                  <span className="font-bold text-emerald-300 block">🔐 Modo de cifrado:</span>
                                  <select
                                    value={cipherCfg.mode || 'caesar'}
                                    onChange={(e) => saveCipher({ mode: e.target.value as 'caesar' | 'morse' })}
                                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white font-bold"
                                  >
                                    <option value="caesar">Cifrado César</option>
                                    <option value="morse">Código Morse</option>
                                  </select>
                                </label>
                                <label className="space-y-1">
                                  <span className="font-bold text-slate-300 block">Pista de clave (opc.):</span>
                                  <input
                                    type="text"
                                    value={cipherCfg.hint_shift || ''}
                                    onChange={(e) => saveCipher({ hint_shift: e.target.value })}
                                    placeholder={cipherCfg.mode === 'morse' ? 'Ej. Código internacional' : 'Ej. Desplazamiento +3'}
                                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white text-xs"
                                  />
                                </label>
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-amber-300">Mensaje cifrado visible:</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const baseWord = wordList[0] || '';
                                      if (!baseWord) {
                                        showToast('Escribe primero la palabra solución abajo');
                                        return;
                                      }
                                      const encoded =
                                        cipherCfg.mode === 'morse'
                                          ? encodeMorse(baseWord)
                                          : shiftCaesar(baseWord.toUpperCase(), 3);
                                      saveCipher({
                                        encoded_text: encoded,
                                        ...(cipherCfg.mode === 'caesar' && !cipherCfg.hint_shift
                                          ? { hint_shift: 'Desplazamiento +3' }
                                          : {}),
                                      });
                                      showToast(
                                        cipherCfg.mode === 'morse'
                                          ? 'Codificado a Morse automáticamente'
                                          : 'Cifrado con César (+3) automáticamente'
                                      );
                                    }}
                                    className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[10px] font-bold cursor-pointer"
                                  >
                                    ✨ Cifrar automáticamente
                                  </button>
                                </div>
                                <input
                                  type="text"
                                  value={cipherCfg.encoded_text || ''}
                                  onChange={(e) => saveCipher({ encoded_text: e.target.value })}
                                  placeholder={cipherCfg.mode === 'morse' ? 'Ej. ... --- ...' : 'Ej. HVGDSH'}
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-amber-400/40 font-mono font-bold text-amber-200 tracking-wider"
                                />
                              </div>

                              <label className="block space-y-1">
                                <span className="font-bold text-emerald-300">🔑 Palabra(s) decodificada(s) válida(s) (separadas por coma):</span>
                                <input
                                  type="text"
                                  key={`cipher-word-${activeHotspot.id}`}
                                  defaultValue={wordList.join(', ')}
                                  onBlur={(e) => {
                                    const words = e.target.value
                                      .split(',')
                                      .map((w) => w.trim())
                                      .filter(Boolean);
                                    updateSecret(activeHotspot.id, {
                                      solution_config: { ...sc, accepted_words: words },
                                    });
                                  }}
                                  onChange={(e) => {
                                    const words = e.target.value
                                      .split(',')
                                      .map((w) => w.trim())
                                      .filter(Boolean);
                                    updateSecret(activeHotspot.id, {
                                      solution_config: { ...sc, accepted_words: words },
                                    });
                                  }}
                                  placeholder="Ej. escape, escapar"
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-emerald-400/40 text-emerald-200 font-bold"
                                />
                              </label>
                            </div>
                          );
                        })()}

                        {cType === 'word' && !activeHotspot.public_config?.cipher && (
                          <label className="block space-y-1">
                            <span className="font-bold text-emerald-300">🔑 Contraseña / Palabras válidas (separadas por coma):</span>
                            <input
                              type="text"
                              key={`word-${activeHotspot.id}`}
                              defaultValue={wordList.join(', ')}
                              onBlur={(e) => {
                                const words = e.target.value
                                  .split(',')
                                  .map((w) => w.trim())
                                  .filter(Boolean);
                                updateSecret(activeHotspot.id, {
                                  solution_config: { ...sc, accepted_words: words },
                                });
                              }}
                              onChange={(e) => {
                                const words = e.target.value
                                  .split(',')
                                  .map((w) => w.trim())
                                  .filter(Boolean);
                                updateSecret(activeHotspot.id, {
                                  solution_config: { ...sc, accepted_words: words },
                                });
                              }}
                              placeholder="Ej. mitocondria, mitocondrias"
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-emerald-400/40 text-emerald-200 font-bold"
                            />
                            <span className="text-[10px] text-slate-400 block">
                              No distingue mayúsculas ni tildes al validar al alumno.
                            </span>
                          </label>
                        )}

                        {cType === 'quiz' && (() => {
                          const questions = activeHotspot.public_config?.questions?.length
                            ? activeHotspot.public_config.questions.map((q: any, i: number) => ({
                                id: q.id || `q_${i + 1}`,
                                question:
                                  q.question ||
                                  q.text ||
                                  q.enunciado ||
                                  q.pregunta ||
                                  q.prompt ||
                                  `Pregunta ${i + 1}`,
                                options: Array.isArray(q.options) && q.options.length > 0
                                  ? q.options
                                  : ['Opción A', 'Opción B', 'Opción C', 'Opción D'],
                              }))
                            : [{ id: 'q_1', question: 'Pregunta 1', options: ['Opción A', 'Opción B', 'Opción C', 'Opción D'] }];
                          const correctIndices: number[] = Array.isArray(sc.correct_indices)
                            ? sc.correct_indices.map(Number)
                            : [Number(sc.correct_index ?? 0)];

                          const saveQuiz = (
                            nextQs: Array<{ id: string; question: string; options: string[] }>,
                            nextCorrect?: number[]
                          ) => {
                            updateHotspot(activeHotspot.id, {
                              challenge_type: 'quiz',
                              public_config: { ...(activeHotspot.public_config || {}), questions: nextQs },
                            });
                            if (nextCorrect) {
                              updateSecret(activeHotspot.id, {
                                solution_config: { ...sc, correct_indices: nextCorrect },
                              });
                            }
                          };

                          return (
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-emerald-300">
                                  📝 Preguntas tipo test (marca la correcta):
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextQs = [
                                      ...questions,
                                      {
                                        id: `q_${Date.now()}`,
                                        question: `Pregunta ${questions.length + 1}`,
                                        options: ['Opción A', 'Opción B', 'Opción C', 'Opción D'],
                                      },
                                    ];
                                    const nextCorrect = [...questions.map((_, i) => correctIndices[i] ?? 0), 0];
                                    saveQuiz(nextQs, nextCorrect);
                                  }}
                                  className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[10px] font-bold cursor-pointer"
                                >
                                  + Pregunta
                                </button>
                              </div>

                              {questions.map((q, qIdx) => (
                                <div key={q.id || qIdx} className="p-2 rounded-lg bg-slate-900/70 border border-white/10 space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={q.question}
                                      onChange={(e) => {
                                        const nextQs = questions.map((item, idx) =>
                                          idx === qIdx ? { ...item, question: e.target.value } : item
                                        );
                                        saveQuiz(nextQs);
                                      }}
                                      placeholder={`Enunciado pregunta ${qIdx + 1}`}
                                      className="flex-1 px-2 py-1 rounded bg-slate-950 border border-white/15 text-white font-bold text-xs"
                                    />
                                    {questions.length > 1 && (
                                      <button
                                        type="button"
                                        title="Eliminar pregunta"
                                        onClick={() => {
                                          const nextQs = questions.filter((_, idx) => idx !== qIdx);
                                          const nextCorrect = questions
                                            .map((_, i) => correctIndices[i] ?? 0)
                                            .filter((_, idx) => idx !== qIdx);
                                          saveQuiz(nextQs, nextCorrect);
                                        }}
                                        className="px-1.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[10px] font-bold cursor-pointer"
                                      >
                                        ✕
                                      </button>
                                    )}
                                  </div>

                                  {(q.options || []).map((opt, optIdx) => (
                                    <div key={optIdx} className="flex items-center gap-1.5">
                                      <input
                                        type="radio"
                                        name={`quiz-correct-${activeHotspot.id}-${qIdx}`}
                                        checked={(correctIndices[qIdx] ?? 0) === optIdx}
                                        onChange={() => {
                                          const nextIdx = questions.map((_, idx) =>
                                            idx === qIdx ? optIdx : (correctIndices[idx] ?? 0)
                                          );
                                          updateSecret(activeHotspot.id, {
                                            solution_config: { ...sc, correct_indices: nextIdx },
                                          });
                                        }}
                                        className="accent-emerald-400 cursor-pointer"
                                        title="Marcar como respuesta correcta"
                                      />
                                      <input
                                        type="text"
                                        value={opt}
                                        onChange={(e) => {
                                          const nextQs = questions.map((item, idx) =>
                                            idx === qIdx
                                              ? {
                                                  ...item,
                                                  options: item.options.map((o, oi) =>
                                                    oi === optIdx ? e.target.value : o
                                                  ),
                                                }
                                              : item
                                          );
                                          saveQuiz(nextQs);
                                        }}
                                        className="flex-1 px-2 py-1 rounded bg-slate-950 border border-white/15 text-white text-xs"
                                      />
                                      {(q.options || []).length > 2 && (
                                        <button
                                          type="button"
                                          title="Quitar opción"
                                          onClick={() => {
                                            const nextQs = questions.map((item, idx) =>
                                              idx === qIdx
                                                ? { ...item, options: item.options.filter((_, oi) => oi !== optIdx) }
                                                : item
                                            );
                                            const nextCorrect = questions.map((_, idx) => {
                                              const cur = correctIndices[idx] ?? 0;
                                              if (idx !== qIdx) return cur;
                                              if (cur === optIdx) return 0;
                                              return cur > optIdx ? cur - 1 : cur;
                                            });
                                            saveQuiz(nextQs, nextCorrect);
                                          }}
                                          className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 text-[10px] cursor-pointer"
                                        >
                                          ✕
                                        </button>
                                      )}
                                    </div>
                                  ))}

                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextLetter = String.fromCharCode(65 + (q.options?.length || 0));
                                      const nextQs = questions.map((item, idx) =>
                                        idx === qIdx
                                          ? { ...item, options: [...(item.options || []), `Opción ${nextLetter}`] }
                                          : item
                                      );
                                      saveQuiz(nextQs);
                                    }}
                                    className="text-[10px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                                  >
                                    + Añadir opción
                                  </button>
                                </div>
                              ))}

                              <span className="text-[10px] text-slate-400 block">
                                🔀 Al jugar, el orden de las opciones se baraja automáticamente para cada alumno.
                              </span>
                            </div>
                          );
                        })()}

                        {cType === 'item' && (
                          <label className="block space-y-1">
                            <span className="font-bold text-emerald-300">🔑 ID del objeto necesario:</span>
                            <input
                              type="text"
                              value={String(sc.required_item_id || activeHotspot.required_item_id || '')}
                              onChange={(e) => {
                                const val = e.target.value.trim();
                                updateSecret(activeHotspot.id, {
                                  solution_config: { ...sc, required_item_id: val },
                                });
                                updateHotspot(activeHotspot.id, { required_item_id: val || null });
                              }}
                              placeholder="Ej. llave_roja"
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-emerald-400/40 font-mono text-emerald-200 font-bold"
                            />
                          </label>
                        )}

                        {cType === 'sequence' && activeHotspot.public_config?.switches && (() => {
                          const swList = activeHotspot.public_config.switches || [];
                          const swSeq: string[] = Array.isArray(sc.sequence)
                            ? sc.sequence.map((v: any) => (String(v) === '1' ? '1' : '0'))
                            : swList.map(() => '0');

                          const saveSwitches = (
                            nextList: Array<{ id: string; label: string }>,
                            nextSeq: string[]
                          ) => {
                            updateHotspot(activeHotspot.id, {
                              challenge_type: 'sequence',
                              public_config: {
                                ...(activeHotspot.public_config || {}),
                                switches: nextList,
                              },
                            });
                            updateSecret(activeHotspot.id, {
                              solution_config: { ...sc, sequence: nextSeq },
                            });
                          };

                          return (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-emerald-300">
                                  🎛️ Interruptores V/F (marca el estado correcto):
                                </span>
                                {swList.length < 6 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextList = [
                                        ...swList,
                                        { id: `sw_${Date.now()}`, label: `Afirmación ${swList.length + 1}` },
                                      ];
                                      const nextSeq = [...swList.map((_, i) => swSeq[i] || '0'), '1'];
                                      saveSwitches(nextList, nextSeq);
                                    }}
                                    className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[10px] font-bold cursor-pointer"
                                  >
                                    + Afirmación
                                  </button>
                                )}
                              </div>
                              {swList.map((sw, idx) => {
                                const isOn = (swSeq[idx] || '0') === '1';
                                return (
                                  <div key={sw.id || idx} className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextSeq = swList.map((_, i) =>
                                          i === idx ? (isOn ? '0' : '1') : (swSeq[i] || '0')
                                        );
                                        saveSwitches(swList, nextSeq);
                                      }}
                                      className={`px-2 py-1 rounded-lg font-mono text-[10px] font-black shrink-0 border cursor-pointer ${
                                        isOn
                                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                                          : 'bg-slate-800 border-white/15 text-slate-400'
                                      }`}
                                      title="Alternar estado correcto ON (V) / OFF (F)"
                                    >
                                      {isOn ? 'ON (V)' : 'OFF (F)'}
                                    </button>
                                    <input
                                      type="text"
                                      value={sw.label}
                                      onChange={(e) => {
                                        const nextList = swList.map((item, i) =>
                                          i === idx ? { ...item, label: e.target.value } : item
                                        );
                                        saveSwitches(
                                          nextList,
                                          swList.map((_, i) => swSeq[i] || '0')
                                        );
                                      }}
                                      className="flex-1 px-2 py-1 rounded bg-slate-900 border border-white/15 text-white text-xs"
                                    />
                                    {swList.length > 2 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextList = swList.filter((_, i) => i !== idx);
                                          const nextSeq = swList
                                            .map((_, i) => swSeq[i] || '0')
                                            .filter((_, i) => i !== idx);
                                          saveSwitches(nextList, nextSeq);
                                        }}
                                        className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 text-[10px] cursor-pointer"
                                      >
                                        ✕
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}

                        {cType === 'sequence' && !activeHotspot.public_config?.switches && (
                          <label className="block space-y-1">
                            <span className="font-bold text-emerald-300">🧭 Secuencia direccional (U, D, L, R separados por coma):</span>
                            <input
                              type="text"
                              key={`seq-${activeHotspot.id}`}
                              defaultValue={(sc.sequence || []).join(',')}
                              onChange={(e) => {
                                const arr = e.target.value
                                  .toUpperCase()
                                  .split(/[,\s]+/)
                                  .filter((x) => ['U', 'D', 'L', 'R'].includes(x));
                                updateSecret(activeHotspot.id, {
                                  solution_config: { ...sc, sequence: arr },
                                });
                                updateHotspot(activeHotspot.id, {
                                  public_config: {
                                    ...(activeHotspot.public_config || {}),
                                    sequence_mode: 'directions',
                                    sequence_length: Math.max(2, arr.length),
                                  },
                                });
                              }}
                              placeholder="U,R,D,L"
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-emerald-400/40 font-mono font-bold text-emerald-200"
                            />
                          </label>
                        )}

                        {cType === 'order_match' && activeHotspot.public_config?.image_target && (() => {
                          const itCfg = activeHotspot.public_config.image_target;
                          const zone = itCfg.zones?.[0] || { id: 'target_1', label: 'Zona correcta', x: 40, y: 40, w: 18, h: 18 };
                          const saveImageTarget = (patch: Partial<typeof itCfg>) => {
                            updateHotspot(activeHotspot.id, {
                              challenge_type: 'order_match',
                              public_config: {
                                ...(activeHotspot.public_config || {}),
                                image_target: { ...itCfg, ...patch },
                              },
                            });
                            updateSecret(activeHotspot.id, {
                              solution_config: { ...sc, expected: zone.id },
                            });
                          };
                          return (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-bold text-emerald-300">
                                  🎯 Imagen interactiva (haz clic para situar la zona correcta):
                                </span>
                                <label className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer">
                                  <Upload className="w-3 h-3" />
                                  <span>Subir imagen</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const f = e.target.files?.[0];
                                      if (!f || !user?.id || !room) return;
                                      try {
                                        const url = await uploadSceneImage(f, user.id, room.id, `target_${activeHotspot.id}`);
                                        saveImageTarget({ image_url: url });
                                        showToast('Imagen del reto guardada');
                                      } catch (err: any) {
                                        alert(err?.message || 'Error al subir imagen');
                                      }
                                    }}
                                  />
                                </label>
                              </div>

                              <div
                                onClick={(e) => {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const xPct = Math.max(0, Math.min(100 - zone.w, ((e.clientX - rect.left) / rect.width) * 100 - zone.w / 2));
                                  const yPct = Math.max(0, Math.min(100 - zone.h, ((e.clientY - rect.top) / rect.height) * 100 - zone.h / 2));
                                  saveImageTarget({
                                    zones: [
                                      {
                                        ...zone,
                                        x: Math.round(xPct * 10) / 10,
                                        y: Math.round(yPct * 10) / 10,
                                      },
                                    ],
                                  });
                                }}
                                className="relative w-full aspect-video rounded-xl overflow-hidden border border-emerald-400/40 bg-black cursor-crosshair select-none"
                              >
                                {itCfg.image_url ? (
                                  <img
                                    src={itCfg.image_url}
                                    alt="Zona objetivo"
                                    draggable={false}
                                    className="w-full h-full object-contain pointer-events-none"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-[11px] text-slate-400">
                                    Sube una imagen (ej. dentadura, mapa, órgano…)
                                  </div>
                                )}
                                <div
                                  style={{ left: `${zone.x}%`, top: `${zone.y}%`, width: `${zone.w}%`, height: `${zone.h}%` }}
                                  className="absolute rounded-lg border-2 border-emerald-400 bg-emerald-400/25 pointer-events-none flex items-center justify-center text-[10px] font-black text-white"
                                >
                                  🎯
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-2 text-[11px]">
                                <label className="space-y-0.5 text-slate-400 font-bold">
                                  <span>Ancho zona (%)</span>
                                  <input
                                    type="number"
                                    min={4}
                                    max={60}
                                    value={zone.w}
                                    onChange={(e) => {
                                      const nw = Math.max(4, Math.min(60, Number(e.target.value) || 12));
                                      saveImageTarget({ zones: [{ ...zone, w: nw }] });
                                    }}
                                    className="w-full px-2 py-1 rounded bg-slate-950 border border-white/15 text-white text-center font-mono"
                                  />
                                </label>
                                <label className="space-y-0.5 text-slate-400 font-bold">
                                  <span>Alto zona (%)</span>
                                  <input
                                    type="number"
                                    min={4}
                                    max={60}
                                    value={zone.h}
                                    onChange={(e) => {
                                      const nh = Math.max(4, Math.min(60, Number(e.target.value) || 12));
                                      saveImageTarget({ zones: [{ ...zone, h: nh }] });
                                    }}
                                    className="w-full px-2 py-1 rounded bg-slate-950 border border-white/15 text-white text-center font-mono"
                                  />
                                </label>
                              </div>
                            </div>
                          );
                        })()}

                        {cType === 'order_match' && activeHotspot.public_config?.cloze && (() => {
                          const clozeCfg = activeHotspot.public_config.cloze;
                          const expectedArr: string[] = Array.isArray(sc.expected)
                            ? sc.expected.map(String)
                            : [];
                          return (
                            <div className="space-y-2.5">
                              <label className="block space-y-1">
                                <span className="font-bold text-emerald-300">
                                  📄 Texto con huecos (usa {'{{0}}'}, {'{{1}}'}, {'{{2}}'}…):
                                </span>
                                <textarea
                                  rows={3}
                                  value={clozeCfg.text_template || ''}
                                  onChange={(e) => {
                                    const tpl = e.target.value;
                                    const matches: string[] = tpl.match(/\{\{(\d+)\}\}/g) || [];
                                    const maxIdx = matches.reduce<number>(
                                      (acc, m) => Math.max(acc, Number(m.replace(/\D/g, '')) + 1),
                                      0
                                    );
                                    const blanks = Array.from({ length: Math.max(maxIdx, expectedArr.length, 1) }).map(
                                      (_, i) => clozeCfg.blanks?.[i] || { id: `b${i}` }
                                    );
                                    updateHotspot(activeHotspot.id, {
                                      challenge_type: 'order_match',
                                      public_config: {
                                        ...(activeHotspot.public_config || {}),
                                        cloze: { ...clozeCfg, text_template: tpl, blanks },
                                      },
                                    });
                                  }}
                                  placeholder="La {{0}} es la central energética de la célula y el {{1}} contiene el ADN."
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white text-xs"
                                />
                              </label>

                              <label className="block space-y-1">
                                <span className="font-bold text-emerald-300">
                                  🔑 Respuestas esperadas en orden (separadas por coma):
                                </span>
                                <input
                                  type="text"
                                  key={`cloze-exp-${activeHotspot.id}`}
                                  defaultValue={expectedArr.join(', ')}
                                  onChange={(e) => {
                                    const norm = e.target.value
                                      .split(',')
                                      .map((v) => normalizeClozeAnswer(v))
                                      .filter(Boolean);
                                    const blanks = norm.map((_, i) => clozeCfg.blanks?.[i] || { id: `b${i}` });
                                    updateSecret(activeHotspot.id, {
                                      solution_config: { ...sc, expected: norm },
                                    });
                                    updateHotspot(activeHotspot.id, {
                                      challenge_type: 'order_match',
                                      public_config: {
                                        ...(activeHotspot.public_config || {}),
                                        cloze: { ...clozeCfg, blanks },
                                      },
                                    });
                                  }}
                                  placeholder="Ej. mitocondria, nucleo"
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-emerald-400/40 font-mono text-emerald-200 font-bold"
                                />
                                <span className="text-[10px] text-slate-400 block">
                                  Se normalizan automáticamente a minúsculas sin tildes ({expectedArr.join(' · ') || 'vacío'}).
                                </span>
                              </label>
                            </div>
                          );
                        })()}

                        {cType === 'order_match' && activeHotspot.public_config?.buckets && (() => {
                          const bCfg = activeHotspot.public_config.buckets;
                          const categories = bCfg.categories || [];
                          const cards = bCfg.cards || [];
                          const expMap: Record<string, string> =
                            sc.expected && typeof sc.expected === 'object' && !Array.isArray(sc.expected)
                              ? sc.expected
                              : {};

                          const saveBuckets = (
                            nextCats: Array<{ id: string; label: string }>,
                            nextCards: Array<{ id: string; label: string }>,
                            nextExp: Record<string, string>
                          ) => {
                            updateHotspot(activeHotspot.id, {
                              challenge_type: 'order_match',
                              public_config: {
                                ...(activeHotspot.public_config || {}),
                                buckets: { categories: nextCats, cards: nextCards },
                              },
                            });
                            updateSecret(activeHotspot.id, {
                              solution_config: { ...sc, expected: nextExp },
                            });
                          };

                          return (
                            <div className="space-y-3">
                              {/* Categorías (2-3) */}
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-amber-300">🗂️ Cubos / Categorías (2–3):</span>
                                  {categories.length < 3 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextCats = [
                                          ...categories,
                                          { id: `cat_${Date.now()}`, label: `Categoría ${categories.length + 1}` },
                                        ];
                                        saveBuckets(nextCats, cards, expMap);
                                      }}
                                      className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[10px] font-bold cursor-pointer"
                                    >
                                      + Cubo
                                    </button>
                                  )}
                                </div>
                                {categories.map((cat, idx) => (
                                  <div key={cat.id} className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={cat.label}
                                      onChange={(e) => {
                                        const nextCats = categories.map((c, i) =>
                                          i === idx ? { ...c, label: e.target.value } : c
                                        );
                                        saveBuckets(nextCats, cards, expMap);
                                      }}
                                      className="flex-1 px-2 py-1 rounded bg-slate-900 border border-amber-400/30 text-white text-xs font-bold"
                                    />
                                    {categories.length > 2 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextCats = categories.filter((_, i) => i !== idx);
                                          const fallbackCatId = nextCats[0]?.id || '';
                                          const nextExp: Record<string, string> = {};
                                          cards.forEach((card) => {
                                            nextExp[card.id] =
                                              expMap[card.id] === cat.id
                                                ? fallbackCatId
                                                : expMap[card.id] || fallbackCatId;
                                          });
                                          saveBuckets(nextCats, cards, nextExp);
                                        }}
                                        className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 text-[10px] cursor-pointer"
                                      >
                                        ✕
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>

                              {/* Tarjetas */}
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-emerald-300">🃏 Tarjetas y su cubo correcto:</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const newId = `card_${Date.now()}`;
                                      const nextCards = [
                                        ...cards,
                                        { id: newId, label: `Elemento ${cards.length + 1}` },
                                      ];
                                      const nextExp = {
                                        ...expMap,
                                        [newId]: categories[0]?.id || 'cat_1',
                                      };
                                      saveBuckets(categories, nextCards, nextExp);
                                    }}
                                    className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[10px] font-bold cursor-pointer"
                                  >
                                    + Tarjeta
                                  </button>
                                </div>
                                {cards.map((card, idx) => (
                                  <div key={card.id} className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={card.label}
                                      onChange={(e) => {
                                        const nextCards = cards.map((c, i) =>
                                          i === idx ? { ...c, label: e.target.value } : c
                                        );
                                        saveBuckets(categories, nextCards, expMap);
                                      }}
                                      className="flex-1 px-2 py-1 rounded bg-slate-900 border border-white/15 text-white text-xs"
                                    />
                                    <select
                                      value={expMap[card.id] || categories[0]?.id || ''}
                                      onChange={(e) => {
                                        const nextExp = { ...expMap, [card.id]: e.target.value };
                                        saveBuckets(categories, cards, nextExp);
                                      }}
                                      className="px-2 py-1 rounded bg-slate-900 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold max-w-[110px]"
                                    >
                                      {categories.map((cat) => (
                                        <option key={cat.id} value={cat.id}>
                                          {cat.label}
                                        </option>
                                      ))}
                                    </select>
                                    {cards.length > 2 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextCards = cards.filter((_, i) => i !== idx);
                                          const nextExp = { ...expMap };
                                          delete nextExp[card.id];
                                          saveBuckets(categories, nextCards, nextExp);
                                        }}
                                        className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 text-[10px] cursor-pointer"
                                      >
                                        ✕
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}

                        {cType === 'order_match' &&
                          !activeHotspot.public_config?.image_target &&
                          !activeHotspot.public_config?.cloze &&
                          !activeHotspot.public_config?.buckets && (() => {
                          const om = activeHotspot.public_config?.order_match || {
                            mode: 'order' as const,
                            items: [
                              { id: 'p1', label: 'Paso 1' },
                              { id: 'p2', label: 'Paso 2' },
                              { id: 'p3', label: 'Paso 3' },
                            ],
                          };
                          const items = om.items || [];
                          return (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-emerald-300">
                                  🧩 {om.mode === 'match' ? 'Emparejar conceptos' : 'Ordenar pasos (orden correcto de arriba a abajo)'}:
                                </span>
                                {om.mode !== 'match' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextItems = [
                                        ...items,
                                        { id: `p${Date.now()}`, label: `Paso ${items.length + 1}` },
                                      ];
                                      updateHotspot(activeHotspot.id, {
                                        challenge_type: 'order_match',
                                        public_config: {
                                          ...(activeHotspot.public_config || {}),
                                          order_match: { ...om, mode: 'order', items: nextItems },
                                        },
                                      });
                                      updateSecret(activeHotspot.id, {
                                        solution_config: { ...sc, expected: nextItems.map((x) => x.id) },
                                      });
                                    }}
                                    className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[10px] font-bold cursor-pointer"
                                  >
                                    + Paso
                                  </button>
                                )}
                              </div>
                              {items.map((it, idx) => (
                                <div key={it.id} className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-mono text-amber-300 w-4">{idx + 1}.</span>
                                  <input
                                    type="text"
                                    value={it.label}
                                    onChange={(e) => {
                                      const nextItems = items.map((x, i) =>
                                        i === idx ? { ...x, label: e.target.value } : x
                                      );
                                      updateHotspot(activeHotspot.id, {
                                        public_config: {
                                          ...(activeHotspot.public_config || {}),
                                          order_match: { ...om, items: nextItems },
                                        },
                                      });
                                      if (om.mode !== 'match') {
                                        updateSecret(activeHotspot.id, {
                                          solution_config: { ...sc, expected: nextItems.map((x) => x.id) },
                                        });
                                      }
                                    }}
                                    className="flex-1 px-2 py-1 rounded bg-slate-950 border border-white/15 text-white text-xs"
                                  />
                                  {om.mode !== 'match' && items.length > 2 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextItems = items.filter((_, i) => i !== idx);
                                        updateHotspot(activeHotspot.id, {
                                          public_config: {
                                            ...(activeHotspot.public_config || {}),
                                            order_match: { ...om, items: nextItems },
                                          },
                                        });
                                        updateSecret(activeHotspot.id, {
                                          solution_config: { ...sc, expected: nextItems.map((x) => x.id) },
                                        });
                                      }}
                                      className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 text-[10px] cursor-pointer"
                                    >
                                      ✕
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        })()}

                        {cType === 'minigame' && (
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={activeHotspot.public_config?.minigame_kind || 'dino_jump'}
                              onChange={(e) =>
                                updateHotspot(activeHotspot.id, {
                                  public_config: {
                                    ...(activeHotspot.public_config || {}),
                                    minigame_kind: e.target.value as MinigameKind,
                                  },
                                })
                              }
                              className="px-2 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white font-bold"
                            >
                              {MINIGAME_CATALOG.map((m) => (
                                <option key={m.kind} value={m.kind}>
                                  {m.icon} {m.title}
                                </option>
                              ))}
                            </select>
                            <select
                              value={activeHotspot.public_config?.minigame_difficulty || 'normal'}
                              onChange={(e) =>
                                updateHotspot(activeHotspot.id, {
                                  public_config: {
                                    ...(activeHotspot.public_config || {}),
                                    minigame_difficulty: e.target.value as 'easy' | 'normal' | 'hard',
                                  },
                                })
                              }
                              className="px-2 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white font-bold"
                            >
                              <option value="easy">Fácil</option>
                              <option value="normal">Normal</option>
                              <option value="hard">Difícil</option>
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Recompensa / Pista / Objeto entregado */}
                  <div className="p-3 rounded-xl bg-slate-950/60 border border-white/10 space-y-2 text-xs">
                    <span className="font-black text-slate-300 block">Recompensa al inspeccionar / resolver</span>
                    <input
                      type="text"
                      value={activeSecret.reward_payload?.message || ''}
                      onChange={(e) =>
                        updateSecret(activeHotspot.id, {
                          reward_payload: { ...(activeSecret.reward_payload || {}), message: e.target.value },
                        })
                      }
                      placeholder="Mensaje al desbloquear..."
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                    />
                    <input
                      type="text"
                      value={activeSecret.reward_payload?.clue_text || ''}
                      onChange={(e) =>
                        updateSecret(activeHotspot.id, {
                          reward_payload: { ...(activeSecret.reward_payload || {}), clue_text: e.target.value },
                        })
                      }
                      placeholder="Texto de pista revelada (opcional)..."
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-amber-200"
                    />
                  </div>

                  {/* Pistas progresivas (conserva Nivel 2+ al editar Nivel 1) */}
                  <div className="p-3 rounded-xl bg-slate-950/60 border border-white/10 space-y-2 text-xs">
                    <span className="font-black text-amber-300 block">💡 Pistas progresivas</span>
                    <input
                      type="text"
                      value={activeSecret.hints?.[0]?.text || ''}
                      onChange={(e) => {
                        const txt = e.target.value;
                        const rest = (activeSecret.hints || []).slice(1);
                        const nextHints = txt.trim()
                          ? [{ level: 1, text: txt }, ...rest]
                          : rest;
                        updateSecret(activeHotspot.id, { hints: nextHints });
                      }}
                      placeholder="Pista nivel 1 (ayuda sutil)..."
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                    />
                    <input
                      type="text"
                      value={activeSecret.hints?.[1]?.text || ''}
                      onChange={(e) => {
                        const txt = e.target.value;
                        const first = activeSecret.hints?.[0] || { level: 1, text: '' };
                        const rest = (activeSecret.hints || []).slice(2);
                        const nextHints = [
                          ...(first.text.trim() ? [first] : []),
                          ...(txt.trim() ? [{ level: 2, text: txt }] : []),
                          ...rest,
                        ];
                        updateSecret(activeHotspot.id, { hints: nextHints });
                      }}
                      placeholder="Pista nivel 2 (opcional, más directa)..."
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-slate-200"
                    />
                  </div>
                </>
              ) : (
                <div className="py-12 text-center text-xs text-slate-400 space-y-2">
                  <p>Haz clic en cualquier hotspot del lienzo para editar su reto, solución secreta, pistas y recompensa.</p>
                </div>
              )}
            </aside>
          </div>
        )}

        {tab === 'settings' && (
          <div className="max-w-3xl mx-auto rounded-3xl bg-slate-900 border border-white/10 p-6 space-y-5">
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-amber-400" />
              <h2 className="text-base font-black text-white">Configuración del Escape Room</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 font-bold text-slate-300">
                <span>Título</span>
                <input
                  type="text"
                  value={room.title}
                  onChange={(e) => setRoom({ ...room, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                />
              </label>
              <label className="space-y-1 font-bold text-slate-300">
                <span>Asignatura / Módulo</span>
                <input
                  type="text"
                  value={room.subject}
                  onChange={(e) => setRoom({ ...room, subject: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                />
              </label>
              <label className="space-y-1 font-bold text-slate-300">
                <span>Piel temática</span>
                <select
                  value={room.theme_skin}
                  onChange={(e) => setRoom({ ...room, theme_skin: e.target.value as ThemeSkin })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                >
                  {Object.values(THEME_SKINS).map((sk) => (
                    <option key={sk.id} value={sk.id}>
                      {sk.icon} {sk.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 font-bold text-slate-300">
                <span>Límite de tiempo (min, 0 = sin límite)</span>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={room.time_limit_minutes}
                  onChange={(e) => setRoom({ ...room, time_limit_minutes: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white font-bold"
                />
              </label>
              <label className="space-y-1 font-bold text-slate-300">
                <span>Tipo de evaluación</span>
                <select
                  value={room.grading_config?.evaluation_style || (room.grading_mode === 'graded' ? 'graded' : 'manual')}
                  onChange={(e) => {
                    const style = e.target.value as EvaluationStyle;
                    setRoom({
                      ...room,
                      grading_mode: style === 'graded' ? 'graded' : 'fun',
                      grading_config: {
                        ...(room.grading_config || {
                          max_score: 10,
                          escape_bonus: 1,
                          hint_penalty_points: 0,
                          error_penalty_points: 0.2,
                          hint_penalty_seconds: 0,
                          wrong_attempt_cooldown_after: 1,
                          cooldown_seconds: 30,
                          grade_minigames: false,
                        }),
                        evaluation_style: style,
                        hint_penalty_points: 0,
                        grade_minigames: false,
                      },
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                >
                  <option value="graded">📊 Evaluado (nota 0–10 automática solo sobre temario)</option>
                  <option value="manual">📝 Manual (sin nota automática, evalúa el docente)</option>
                  <option value="formative">🎯 Formativo (sin nota al alumno, analítica al docente)</option>
                </select>
                <span className="text-[10px] font-normal text-slate-400 block">
                  Los minijuegos arcade y las pistas nunca restan nota. En los 3 modos el alumnado gana monedas Edukard si vinculas sala al lanzar.
                </span>
              </label>
              <label className="space-y-1 font-bold text-slate-300">
                <span>Penalización desde el 2.º error en una prueba (pts)</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step={0.05}
                  value={room.grading_config?.error_penalty_points ?? 0.2}
                  onChange={(e) =>
                    setRoom({
                      ...room,
                      grading_config: {
                        ...(room.grading_config || {
                          max_score: 10,
                          escape_bonus: 1,
                          hint_penalty_points: 0,
                          hint_penalty_seconds: 0,
                          wrong_attempt_cooldown_after: 1,
                          cooldown_seconds: 30,
                          grade_minigames: false,
                        }),
                        hint_penalty_points: 0,
                        error_penalty_points: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white font-bold"
                />
                <span className="text-[10px] font-normal text-slate-400 block">
                  El 1.º error en cada prueba no penaliza; a partir del 2.º fallo en la misma prueba resta estos puntos.
                </span>
              </label>
              <label className="space-y-1 font-bold text-slate-300">
                <span>Monedas Edukard al completar (🪙)</span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={room.grading_config?.edukard_coins_reward ?? 25}
                  onChange={(e) =>
                    setRoom({
                      ...room,
                      grading_config: {
                        ...(room.grading_config || {
                          max_score: 10,
                          escape_bonus: 1,
                          hint_penalty_points: 0,
                          error_penalty_points: 0.2,
                          hint_penalty_seconds: 0,
                          wrong_attempt_cooldown_after: 1,
                          cooldown_seconds: 30,
                          grade_minigames: false,
                        }),
                        edukard_coins_reward: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white font-bold"
                />
              </label>
              <label className="space-y-1 font-bold text-slate-300">
                <span>Modo colaborativo</span>
                <select
                  value={room.collab_mode}
                  onChange={(e) => setRoom({ ...room, collab_mode: e.target.value as CollabMode })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                >
                  <option value="none">Individual / Parejas independientes</option>
                  <option value="roles">🤝 Colaborativo por ramas/roles (contraseña compartida)</option>
                  <option value="class_gates">🚪 Compuertas de clase sincronizadas</option>
                </select>
              </label>
              <label className="space-y-1 font-bold text-slate-300">
                <span>Exploración de hotspots</span>
                <select
                  value={room.exploration_mode}
                  onChange={(e) => setRoom({ ...room, exploration_mode: e.target.value as ExplorationMode })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                >
                  <option value="guided">🔍 Guiada (botón Inspeccionar sala)</option>
                  <option value="detective">🕵️ Detective (sin ayudas visuales)</option>
                </select>
              </label>
              <label className="flex items-center gap-2 font-bold text-slate-200 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={room.allow_pairs}
                  onChange={(e) => setRoom({ ...room, allow_pairs: e.target.checked })}
                  className="w-4 h-4 accent-amber-500"
                />
                <span>Permitir parejas en un mismo PC</span>
              </label>
            </div>

            {/* Narrativa y Escena Final (Cierre) */}
            <div className="pt-4 border-t border-white/10 space-y-4 text-xs">
              <h3 className="text-sm font-black text-amber-300">🎬 Narrativa y Escena Final (Cierre de la historia)</h3>
              <label className="block space-y-1.5 font-bold text-slate-300">
                <span>Historia inicial (al empezar el Escape Room)</span>
                <textarea
                  rows={5}
                  value={room.intro_story || ''}
                  onChange={(e) => setRoom({ ...room, intro_story: e.target.value })}
                  placeholder="Escribe la introducción inmersiva que leerá el alumnado antes de entrar..."
                  className="w-full min-h-[120px] resize-y px-4 py-3 rounded-xl bg-slate-950 border border-white/15 text-sm leading-relaxed text-white focus:outline-none focus:border-amber-400"
                />
              </label>
              <label className="block space-y-1.5 font-bold text-slate-300">
                <span>Historia final / Desenlace (diapositiva de cierre al escapar)</span>
                <textarea
                  rows={6}
                  value={room.victory_story || ''}
                  onChange={(e) => setRoom({ ...room, victory_story: e.target.value })}
                  placeholder="Cuenta cómo termina la aventura cuando logran abrir la última puerta..."
                  className="w-full min-h-[140px] resize-y px-4 py-3 rounded-xl bg-slate-950 border border-emerald-400/35 text-sm leading-relaxed text-white focus:outline-none focus:border-emerald-400"
                />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{room.grading_config?.victory_image_url ? 'Cambiar imagen de cierre' : 'Subir imagen de cierre (diapo final)'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f || !user?.id || !room) return;
                      try {
                        const url = await uploadSceneImage(f, user.id, room.id, 'victory_closing');
                        const nextCfg = { ...(room.grading_config || {}), victory_image_url: url } as any;
                        setRoom({ ...room, grading_config: nextCfg });
                        await supabase.from('escape_rooms').update({ grading_config: nextCfg }).eq('id', room.id);
                        showToast('Imagen de cierre guardada');
                      } catch (err: any) {
                        alert(err?.message || 'Error al subir imagen de cierre');
                      }
                    }}
                  />
                </label>
                {room.grading_config?.victory_image_prompt && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextSafe(room.grading_config?.victory_image_prompt || '');
                      if (ok) showToast('Prompt de imagen final copiado');
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Prompt imagen final IA</span>
                  </button>
                )}
              </div>
              {room.grading_config?.victory_image_url && (
                <div className="relative w-full max-w-md aspect-video rounded-2xl overflow-hidden border border-emerald-400/40">
                  <img
                    src={room.grading_config.victory_image_url}
                    alt="Escena final"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <label className="block space-y-1.5 font-bold text-slate-300">
                <span>Mensaje si se agota el tiempo</span>
                <textarea
                  rows={4}
                  value={room.timeout_story || ''}
                  onChange={(e) => setRoom({ ...room, timeout_story: e.target.value })}
                  placeholder="Mensaje narrativo que aparece si el cronómetro llega a 00:00..."
                  className="w-full min-h-[100px] resize-y px-4 py-3 rounded-xl bg-slate-950 border border-white/15 text-sm leading-relaxed text-white focus:outline-none focus:border-amber-400"
                />
              </label>
            </div>

            {/* Visibilidad de la plantilla en Comunidad */}
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                  {room.is_public ? (
                    <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span>
                    {room.is_public
                      ? 'Plantilla pública en la Comunidad Magrana'
                      : 'Plantilla privada (solo visible para ti)'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Solo se comparte esta <strong>plantilla</strong> para que otros docentes puedan clonarla. Nunca se comparten tus salas lanzadas ni los datos de tus alumnos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => saveRoomSettings({ is_public: !room.is_public })}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer shrink-0 ${
                  room.is_public
                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/30'
                    : 'bg-slate-800 border-white/15 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {room.is_public ? '🌐 Pública (hacer privada)' : '🔒 Privada (hacer pública)'}
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  saveRoomSettings({
                    title: room.title,
                    subject: room.subject,
                    theme_skin: room.theme_skin,
                    time_limit_minutes: room.time_limit_minutes,
                    intro_story: room.intro_story,
                    victory_story: room.victory_story,
                    timeout_story: room.timeout_story,
                    grading_mode: room.grading_mode,
                    grading_config: {
                      ...(room.grading_config || {}),
                      grade_minigames: false,
                    } as any,
                    collab_mode: room.collab_mode,
                    exploration_mode: room.exploration_mode,
                    allow_pairs: room.allow_pairs,
                    is_public: Boolean(room.is_public),
                  })
                }
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Guardar ajustes</span>
              </button>
            </div>
          </div>
        )}

        {tab === 'validator' && (
          <div className="max-w-3xl mx-auto rounded-3xl bg-slate-900 border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className={`w-5 h-5 ${validation.valid ? 'text-emerald-400' : 'text-rose-400'}`} />
                <h2 className="text-base font-black text-white">Validador Automático del Grafo (Anti Soft-Lock)</h2>
              </div>
              <span className="text-xs font-bold text-slate-400">
                Escenas alcanzables: {validation.reachableSceneCount}/{validation.totalScenes}
              </span>
            </div>

            {validation.issues.length === 0 ? (
              <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-xs font-bold">
                ✓ ¡Perfecto! Desde la habitación inicial existe una ruta resoluble hasta la salida y no se han detectado bloqueos ni retos incompletos.
              </div>
            ) : (
              <div className="space-y-2">
                {validation.issues.map((iss, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border text-xs font-bold ${
                      iss.level === 'error'
                        ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                        : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                    }`}
                  >
                    {iss.level === 'error' ? '❌ Error: ' : '⚠️ Aviso: '}
                    {iss.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black shadow-xl animate-fade-in">
          ✓ {toast}
        </div>
      )}
    </div>
  );
}
