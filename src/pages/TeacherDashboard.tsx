import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Check,
  ClipboardCheck,
  Clock,
  Copy,
  CopyPlus,
  Download,
  Edit3,
  ExternalLink,
  Folder,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  Globe,
  KeyRound,
  Layers,
  Link2,
  Lock,
  LogOut,
  Menu,
  Moon,
  Plus,
  Radio,
  Rocket,
  Search,
  Sparkles,
  Square,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../utils/supabase';
import { useAuth } from '../context/AuthContext';
import { getSkin, THEME_SKINS } from '../utils/skins';
import { copyTextSafe } from '../utils/clipboard';
import AiEscapeModal from '../components/AiEscapeModal';
import EvaluationView from '../components/EvaluationView';
import type { EscapeRoom, EscapeSession, ThemeSkin } from '../types/escape';

const FOLDER_PREFIX = 'folder:';

function getRoomFolder(room: EscapeRoom): string | null {
  const tag = (room.tags || []).find((t) => t.startsWith(FOLDER_PREFIX));
  return tag ? tag.slice(FOLDER_PREFIX.length).trim() || null : null;
}

function generatePin(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function formatDateShort(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

interface RoomSceneMeta {
  count: number;
  coverUrl: string | null;
}

export default function TeacherDashboard() {
  const { user, isLoading, theme, toggleTheme, signInWithEmail, logout } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'mine' | 'sessions' | 'evaluation' | 'community'>(() => {
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t === 'community' || t === 'explore') return 'community';
      if (t === 'evaluation') return 'evaluation';
      if (t === 'sessions') return 'sessions';
    }
    return 'mine';
  });
  const [evalRoomFilter, setEvalRoomFilter] = useState<string>('all');
  const [selectedFolder, setSelectedFolder] = useState<string>('__all__');
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Search & filters
  const [roomSearch, setRoomSearch] = useState('');
  const [communitySearch, setCommunitySearch] = useState('');
  const [communitySkinFilter, setCommunitySkinFilter] = useState<string>('all');

  // Data
  const [rooms, setRooms] = useState<EscapeRoom[]>([]);
  const [sceneMetaByRoom, setSceneMetaByRoom] = useState<Record<string, RoomSceneMeta>>({});
  const [communityRooms, setCommunityRooms] = useState<EscapeRoom[]>([]);
  const [communitySceneCovers, setCommunitySceneCovers] = useState<Record<string, string>>({});
  const [sessions, setSessions] = useState<EscapeSession[]>([]);
  const [controlClasses, setControlClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [edukardRooms, setEdukardRooms] = useState<Array<{ id: string; title: string }>>([]);

  // UI states
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [loadingCommunity, setLoadingCommunity] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [creatingBlank, setCreatingBlank] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Modal crear sala / sesión en vivo
  const [launchingRoom, setLaunchingRoom] = useState<EscapeRoom | null>(null);
  const [launchTitle, setLaunchTitle] = useState('');
  const [launchClassId, setLaunchClassId] = useState('');
  const [launchEdukardId, setLaunchEdukardId] = useState('');
  const [launching, setLaunching] = useState(false);

  // Login standalone fallback
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginErr, setLoginErr] = useState<string | null>(null);

  const flashCopy = async (key: string, text: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
    }
  };

  // Cargar carpetas guardadas en localStorage
  useEffect(() => {
    if (!user?.id) return;
    try {
      const raw = localStorage.getItem(`magrana_escape_folders_${user.id}`);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) setCustomFolders(arr.map(String));
      }
    } catch {
      // ignore
    }
  }, [user?.id]);

  const persistFolders = useCallback(
    (next: string[]) => {
      setCustomFolders(next);
      if (user?.id) {
        localStorage.setItem(`magrana_escape_folders_${user.id}`, JSON.stringify(next));
      }
    },
    [user?.id]
  );

  const loadData = useCallback(async () => {
    if (!user?.id) return;
    setLoadingRooms(true);
    try {
      const [roomsRes, sessRes, clsRes, eduRes] = await Promise.all([
        supabase.from('escape_rooms').select('*').eq('teacher_id', user.id).order('created_at', { ascending: false }),
        supabase
          .from('escape_sessions')
          .select('*')
          .eq('teacher_id', user.id)
          .order('created_at', { ascending: false })
          .limit(40),
        supabase.from('app_data').select('id, payload').eq('user_id', user.id).eq('collection_name', 'classes'),
        supabase.from('edukard_rooms').select('id, title').eq('teacher_id', user.id).eq('is_active', true),
      ]);
      const fetchedRooms = (roomsRes.data || []) as EscapeRoom[];
      setRooms(fetchedRooms);
      setSessions((sessRes.data || []) as EscapeSession[]);
      setControlClasses(
        (clsRes.data || [])
          .filter((c: any) => !c.payload?.is_archived)
          .map((c: any) => ({ id: String(c.id), name: c.payload?.name || 'Clase' }))
      );
      setEdukardRooms((eduRes.data || []) as Array<{ id: string; title: string }>);

      // Cargar conteo de escenas e imagen de portada por sala
      if (fetchedRooms.length > 0) {
        const roomIds = fetchedRooms.map((r) => r.id);
        const { data: scenesData } = await supabase
          .from('escape_scenes')
          .select('room_id, image_url, is_start, order_index')
          .in('room_id', roomIds)
          .order('order_index', { ascending: true });

        const meta: Record<string, RoomSceneMeta> = {};
        (scenesData || []).forEach((sc: any) => {
          const rid = String(sc.room_id);
          if (!meta[rid]) {
            meta[rid] = { count: 0, coverUrl: null };
          }
          meta[rid].count += 1;
          if (sc.image_url && (!meta[rid].coverUrl || sc.is_start)) {
            meta[rid].coverUrl = String(sc.image_url);
          }
        });
        setSceneMetaByRoom(meta);
      } else {
        setSceneMetaByRoom({});
      }
    } finally {
      setLoadingRooms(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (tab !== 'community') return;
    let cancelled = false;
    (async () => {
      setLoadingCommunity(true);
      try {
        const { data } = await supabase
          .from('escape_rooms')
          .select('*')
          .eq('is_public', true)
          .order('created_at', { ascending: false })
          .limit(60);
        if (cancelled) return;
        const list = (data || []) as EscapeRoom[];
        setCommunityRooms(list);
        if (list.length > 0) {
          const { data: scenes } = await supabase
            .from('escape_scenes')
            .select('room_id, image_url, is_start, order_index')
            .in(
              'room_id',
              list.map((r) => r.id)
            )
            .order('order_index', { ascending: true });
          if (cancelled) return;
          const covers: Record<string, string> = {};
          (scenes || []).forEach((sc: any) => {
            const rid = String(sc.room_id);
            if (sc.image_url && (!covers[rid] || sc.is_start)) {
              covers[rid] = String(sc.image_url);
            }
          });
          setCommunitySceneCovers(covers);
        }
      } finally {
        if (!cancelled) setLoadingCommunity(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab]);

  // Carpetas combinadas
  const allFolders = useMemo(() => {
    const set = new Set<string>(customFolders);
    rooms.forEach((rm) => {
      const f = getRoomFolder(rm);
      if (f) set.add(f);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [customFolders, rooms]);

  // Sesiones separadas: en vivo/espera vs finalizadas
  const liveSessions = useMemo(
    () => sessions.filter((s) => s.status !== 'finished'),
    [sessions]
  );
  const finishedSessions = useMemo(
    () => sessions.filter((s) => s.status === 'finished'),
    [sessions]
  );

  // Salas filtradas por carpeta + buscador
  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return rooms.filter((r) => {
      if (selectedFolder === '__none__' && getRoomFolder(r)) return false;
      if (selectedFolder !== '__all__' && selectedFolder !== '__none__' && getRoomFolder(r) !== selectedFolder) {
        return false;
      }
      if (!q) return true;
      const folder = getRoomFolder(r) || '';
      return (
        r.title.toLowerCase().includes(q) ||
        (r.subject || '').toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q) ||
        folder.toLowerCase().includes(q)
      );
    });
  }, [rooms, selectedFolder, roomSearch]);

  // Comunidad filtrada
  const filteredCommunityRooms = useMemo(() => {
    const q = communitySearch.trim().toLowerCase();
    return communityRooms.filter((r) => {
      if (communitySkinFilter !== 'all' && r.theme_skin !== communitySkinFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        (r.subject || '').toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q) ||
        (r.author_name || '').toLowerCase().includes(q)
      );
    });
  }, [communityRooms, communitySearch, communitySkinFilter]);

  const handleCreateFolder = () => {
    const name = window.prompt('Nombre de la nueva carpeta (ej. 1º SMR, Historia, 3º ESO):')?.trim();
    if (!name) return;
    if (!allFolders.includes(name)) {
      persistFolders([...customFolders, name]);
    }
    setTab('mine');
    setSelectedFolder(name);
  };

  const handleTogglePublicRoom = async (rm: EscapeRoom) => {
    const nextPublic = !rm.is_public;
    setRooms((prev) => prev.map((r) => (r.id === rm.id ? { ...r, is_public: nextPublic } : r)));
    const { error } = await supabase
      .from('escape_rooms')
      .update({ is_public: nextPublic })
      .eq('id', rm.id);
    if (error) {
      setRooms((prev) => prev.map((r) => (r.id === rm.id ? { ...r, is_public: rm.is_public } : r)));
      alert(error.message || 'No se pudo cambiar la visibilidad de la plantilla');
    }
  };

  const handleDeleteFolder = async (folderName: string) => {
    if (!window.confirm(`¿Eliminar la carpeta «${folderName}»? Los Escape Rooms pasarán a «Sin carpeta».`)) return;
    const affected = rooms.filter((r) => getRoomFolder(r) === folderName);
    for (const rm of affected) {
      const nextTags = (rm.tags || []).filter((t) => !t.startsWith(FOLDER_PREFIX));
      await supabase.from('escape_rooms').update({ tags: nextTags }).eq('id', rm.id);
    }
    persistFolders(customFolders.filter((f) => f !== folderName));
    if (selectedFolder === folderName) setSelectedFolder('__all__');
    loadData();
  };

  const handleMoveRoomToFolder = async (room: EscapeRoom, folderName: string) => {
    const cleanTags = (room.tags || []).filter((t) => !t.startsWith(FOLDER_PREFIX));
    const nextTags = folderName ? [...cleanTags, `${FOLDER_PREFIX}${folderName}`] : cleanTags;
    setRooms((prev) => prev.map((r) => (r.id === room.id ? { ...r, tags: nextTags } : r)));
    await supabase.from('escape_rooms').update({ tags: nextTags }).eq('id', room.id);
  };

  const handleCreateBlank = async () => {
    if (!user?.id || creatingBlank) return;
    setCreatingBlank(true);
    try {
      const initialTags =
        selectedFolder !== '__all__' && selectedFolder !== '__none__' ? [`${FOLDER_PREFIX}${selectedFolder}`] : [];
      const { data: room, error } = await supabase
        .from('escape_rooms')
        .insert({
          teacher_id: user.id,
          title: 'Nuevo Escape Room',
          subject: '',
          description: 'Escape Room creado desde cero.',
          theme_skin: 'mystery',
          intro_story: 'Bienvenidos. Explorad cada rincón y resolved los enigmas antes de que se agote el tiempo.',
          victory_story: '¡Enhorabuena! Habéis conseguido escapar.',
          author_name: user.name,
          tags: initialTags,
        })
        .select()
        .single();
      if (error || !room) {
        alert(error?.message || 'Error al crear Escape Room. Comprueba que SQL v1 esté ejecutado en Supabase.');
        return;
      }
      await supabase.from('escape_scenes').insert({
        room_id: room.id,
        title: 'Habitación 1 · Entrada',
        narrative_text: 'Observa los objetos de esta sala para empezar.',
        is_start: true,
        order_index: 0,
      });
      navigate(`/editor/${room.id}`);
    } finally {
      setCreatingBlank(false);
    }
  };

  const handleDuplicateRoom = async (rm: EscapeRoom) => {
    if (duplicatingId) return;
    setDuplicatingId(rm.id);
    try {
      const { data, error } = await supabase.rpc('escape_clone_room', {
        p_source_room_id: rm.id,
        p_author_name: user?.name || 'Docente',
      });
      if (error || !data?.ok) {
        alert(data?.error || error?.message || 'No se pudo duplicar la plantilla');
        return;
      }
      await loadData();
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleFinishSession = async (session: EscapeSession) => {
    if (!window.confirm(`¿Finalizar la sala «${session.title}» (PIN ${session.pin_code})?`)) return;
    const { error } = await supabase
      .from('escape_sessions')
      .update({ status: 'finished', ends_at: new Date().toISOString() })
      .eq('id', session.id);
    if (error) {
      alert(error.message || 'No se pudo finalizar la sala');
      return;
    }
    setSessions((prev) => prev.map((s) => (s.id === session.id ? { ...s, status: 'finished' } : s)));
  };

  const handleDeleteSession = async (session: EscapeSession) => {
    if (!window.confirm(`¿Eliminar el registro de la sesión «${session.title}»? Se borrarán los resultados de esa sesión.`)) return;
    const { error } = await supabase.from('escape_sessions').delete().eq('id', session.id);
    if (error) {
      alert(error.message || 'No se pudo eliminar la sesión');
      return;
    }
    setSessions((prev) => prev.filter((s) => s.id !== session.id));
  };

  const createSessionWithStatus = async (initialStatus: 'active' | 'waiting') => {
    if (!user?.id || !launchingRoom || launching) return;
    setLaunching(true);
    try {
      const pin = generatePin();
      const selectedCls = controlClasses.find((c) => c.id === launchClassId);
      const sessionTitle =
        launchTitle.trim() ||
        (selectedCls ? `${launchingRoom.title} · ${selectedCls.name}` : launchingRoom.title);

      let classRoster: Array<{ id: string; name: string; user_auth_id?: string | null; email?: string | null }> = [];
      if (launchClassId) {
        try {
          const { data: stuRows } = await supabase
            .from('app_data')
            .select('id, payload')
            .eq('user_id', user.id)
            .eq('collection_name', 'students')
            .eq('payload->>class_id', launchClassId);
          classRoster = (stuRows || [])
            .map((s: any) => {
              const fn = String(s.payload?.first_name || '').trim();
              const ln = String(s.payload?.last_name || '').trim();
              const fullName = `${fn} ${ln}`.trim() || String(s.payload?.name || '').trim();
              return {
                id: String(s.id),
                name: fullName,
                user_auth_id: s.payload?.user_auth_id ? String(s.payload.user_auth_id) : null,
                email: s.payload?.email ? String(s.payload.email).trim().toLowerCase() : null,
              };
            })
            .filter((s) => Boolean(s.name))
            .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        } catch {
          // non-fatal
        }
      }

      const { data, error } = await supabase
        .from('escape_sessions')
        .insert({
          room_id: launchingRoom.id,
          teacher_id: user.id,
          pin_code: pin,
          title: sessionTitle,
          magrana_class_id: launchClassId || null,
          edukard_room_id: launchEdukardId || null,
          status: initialStatus,
          collab_state: {
            unlocked_gates: [],
            fragments: {},
            forced_roles: [],
            class_roster: classRoster,
            class_name: selectedCls?.name || null,
          },
        })
        .select()
        .single();
      if (error || !data) {
        alert(error?.message || 'Error al crear sala');
        return;
      }
      setLaunchingRoom(null);
      setLaunchTitle('');
      navigate(`/session/${data.id}`);
    } finally {
      setLaunching(false);
    }
  };

  const handleLaunchSession = async (e: React.FormEvent) => {
    e.preventDefault();
    await createSessionWithStatus('active');
  };

  const handleCloneCommunity = async (rm: EscapeRoom) => {
    const { data, error } = await supabase.rpc('escape_clone_room', {
      p_source_room_id: rm.id,
      p_author_name: user?.name || 'Docente',
    });
    if (error || !data?.ok) {
      alert(data?.error || error?.message || 'No se pudo clonar');
      return;
    }
    setTab('mine');
    await loadData();
    if (data.room_id) navigate(`/editor/${data.room_id}`);
  };

  const handleDeleteRoom = async (room: EscapeRoom) => {
    if (!window.confirm(`¿Eliminar definitivamente «${room.title}»?`)) return;
    await supabase.from('escape_rooms').delete().eq('id', room.id);
    loadData();
  };

  if (isLoading) {
    return (
      <div className="min-h-screen mosaic-geometric-bg flex items-center justify-center text-slate-600 dark:text-slate-300 text-sm font-medium">
        Comprobando sesión docente...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen mosaic-geometric-bg flex items-center justify-center p-4">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setLoginErr(null);
            const err = await signInWithEmail(email, password);
            if (err) setLoginErr(err);
          }}
          className="magrana-card max-w-md w-full rounded-3xl p-7 space-y-4 shadow-xl"
        >
          <div className="text-center space-y-1.5">
            <img src="/logo_new.jpg" alt="Magrana" className="w-12 h-12 rounded-xl mx-auto border border-[#D9CEC3] dark:border-slate-700" />
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Magrana Escape · Docentes</h1>
            <p className="text-xs text-slate-600 dark:text-slate-300">Inicia sesión con tu cuenta de Magrana EDU</p>
          </div>
          {loginErr && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-200 text-xs font-bold">
              {loginErr}
            </div>
          )}
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Correo docente"
            className="magrana-input w-full px-3.5 py-2.5 rounded-xl text-sm"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Contraseña"
            className="magrana-input w-full px-3.5 py-2.5 rounded-xl text-sm"
          />
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-[#78350F] hover:bg-[#5C280B] text-white font-bold text-sm cursor-pointer transition shadow-sm"
          >
            Entrar al Panel Docente
          </button>
          <div className="text-center">
            <Link to="/" className="text-xs text-slate-500 dark:text-slate-400 hover:text-[#78350F] dark:hover:text-amber-300">
              ← Volver a inicio
            </Link>
          </div>
        </form>
      </div>
    );
  }

  const publicRoomsCount = rooms.filter((r) => r.is_public).length;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#1C1611] text-stone-100 border-r border-white/10">
      {/* Cabecera marca */}
      <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
        <Link to="/" className="flex items-center gap-2.5 min-w-0">
          <img src="/logo_new.jpg" alt="Magrana" className="w-9 h-9 rounded-xl object-contain shrink-0" />
          <div className="min-w-0">
            <span className="font-extrabold text-sm text-white block leading-none">Magrana</span>
            <span className="text-[10px] font-extrabold tracking-widest uppercase text-amber-400">ESCAPE</span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg hover:bg-white/10 text-stone-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Acciones rápidas de creación */}
      <div className="p-3 space-y-2 border-b border-white/10">
        <button
          type="button"
          onClick={() => {
            setShowAiModal(true);
            setMobileMenuOpen(false);
          }}
          className="w-full px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-[#78350F] to-[#92400E] hover:from-[#92400E] hover:to-[#B45309] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm transition"
        >
          <Sparkles className="w-4 h-4 text-amber-300" />
          <span>Crear con IA</span>
        </button>
        <button
          type="button"
          disabled={creatingBlank}
          onClick={() => {
            setMobileMenuOpen(false);
            handleCreateBlank();
          }}
          className="w-full px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-stone-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{creatingBlank ? 'Creando...' : 'Nuevo desde cero'}</span>
        </button>
      </div>

      {/* Navegación principal (4 secciones limpias) */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-6">
        <div className="space-y-1">
          <div className="px-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
            Espacio docente
          </div>

          <button
            type="button"
            onClick={() => {
              setTab('mine');
              setMobileMenuOpen(false);
            }}
            className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition ${
              tab === 'mine' ? 'bg-[#78350F] text-white shadow-xs' : 'text-stone-300 hover:bg-white/10'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <KeyRound className="w-4 h-4" />
              <span>Mis Escape Rooms</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/30">{rooms.length}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('sessions');
              setMobileMenuOpen(false);
            }}
            className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition ${
              tab === 'sessions' ? 'bg-[#78350F] text-white shadow-xs' : 'text-stone-300 hover:bg-white/10'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <Radio className="w-4 h-4" />
              <span>Salas y Sesiones</span>
            </span>
            {liveSessions.length > 0 ? (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-black animate-pulse">
                {liveSessions.length} LIVE
              </span>
            ) : (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/30">{sessions.length}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('evaluation');
              setMobileMenuOpen(false);
            }}
            className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition ${
              tab === 'evaluation' ? 'bg-[#78350F] text-white shadow-xs' : 'text-stone-300 hover:bg-white/10'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <ClipboardCheck className="w-4 h-4" />
              <span>Evaluación</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('community');
              setMobileMenuOpen(false);
            }}
            className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition ${
              tab === 'community' ? 'bg-[#78350F] text-white shadow-xs' : 'text-stone-300 hover:bg-white/10'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <Globe className="w-4 h-4" />
              <span>Comunidad</span>
            </span>
          </button>
        </div>

        {/* Recursos interactivos */}
        <div className="space-y-1 pt-3 border-t border-white/10">
          <div className="px-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
            Herramientas
          </div>
          <Link
            to="/minigames"
            className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-stone-300 hover:bg-white/10 flex items-center gap-2.5 transition"
          >
            <span>🕹️</span>
            <span>Minijuegos Arcade</span>
          </Link>
          <Link
            to="/demo"
            className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-stone-300 hover:bg-white/10 flex items-center gap-2.5 transition"
          >
            <Gamepad2 className="w-4 h-4 text-amber-400" />
            <span>Demo Interactiva</span>
          </Link>
        </div>
      </nav>

      {/* Pie de barra lateral */}
      <div className="p-3 border-t border-white/10 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-white truncate">{user.name}</div>
          <div className="text-[10px] text-stone-400">Docente</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-stone-200 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={logout}
            title="Cerrar sesión"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/25 text-stone-300 hover:text-rose-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  const pageMeta =
    tab === 'sessions'
      ? {
          title: 'Salas y Sesiones',
          subtitle: 'Gestiona tus salas en vivo, copia códigos PIN al instante y revisa sesiones anteriores.',
        }
      : tab === 'evaluation'
      ? {
          title: 'Evaluación del Alumnado',
          subtitle: 'Consulta tiempos, pistas utilizadas, puntuaciones y exporta resultados.',
        }
      : tab === 'community'
      ? {
          title: 'Comunidad de Escape Rooms',
          subtitle: 'Prueba plantillas creadas por otros docentes y clónalas en tu espacio con un clic.',
        }
      : {
          title: 'Mis Escape Rooms',
          subtitle: 'Crea, organiza y lanza tus experiencias inmersivas de aula.',
        };

  return (
    <div className="h-screen overflow-hidden mosaic-geometric-bg text-slate-900 dark:text-slate-100 flex">
      {/* Sidebar escritorio fija */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 h-full overflow-hidden">{sidebarContent}</aside>

      {/* Drawer móvil */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs lg:hidden flex"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-72 max-w-[85vw] h-full">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Contenido principal con scroll independiente */}
      <div className="flex-1 min-w-0 h-full overflow-y-auto flex flex-col">
        <header className="sticky top-0 z-30 border-b border-[#D9CEC3] dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
          <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate leading-tight">
                  {pageMeta.title}
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                  {pageMeta.subtitle}
                </p>
              </div>
            </div>

            {tab === 'mine' && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCreateFolder}
                  className="hidden sm:inline-flex px-3 py-1.5 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold items-center gap-1.5 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>Nueva carpeta</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAiModal(true)}
                  className="lg:hidden px-3.5 py-1.5 rounded-xl bg-[#78350F] hover:bg-[#5C280B] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Crear con IA</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="max-w-6xl w-full mx-auto px-4 py-6 space-y-6 flex-1">
          {/* ── VISTA 1: MIS ESCAPE ROOMS ── */}
          {tab === 'mine' && (
            <>
              {/* Banner destacado si hay salas en vivo / en espera */}
              {liveSessions.length > 0 && (
                <section className="rounded-2xl bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-900 text-white p-4 shadow-md border border-emerald-500/30 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                      <h2 className="text-xs font-extrabold uppercase tracking-wider text-emerald-200">
                        {liveSessions.length === 1
                          ? 'Tienes 1 sala activa ahora mismo'
                          : `Tienes ${liveSessions.length} salas activas ahora mismo`}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('sessions')}
                      className="text-[11px] font-bold text-emerald-200 hover:text-white underline cursor-pointer"
                    >
                      Gestionar todas →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {liveSessions.slice(0, 4).map((s) => {
                      const studentUrl = `${window.location.origin}/play/${s.pin_code}`;
                      return (
                        <div
                          key={s.id}
                          className="rounded-xl bg-black/25 border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-black tracking-wider text-amber-300">
                                {s.pin_code}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  s.status === 'waiting'
                                    ? 'bg-indigo-500/30 text-indigo-200'
                                    : s.status === 'paused'
                                    ? 'bg-amber-500/30 text-amber-200'
                                    : 'bg-emerald-500/30 text-emerald-200'
                                }`}
                              >
                                {s.status === 'waiting' ? 'En espera' : s.status === 'paused' ? 'Pausa' : 'En vivo'}
                              </span>
                            </div>
                            <div className="text-xs font-bold text-white truncate mt-0.5">{s.title}</div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => flashCopy(`pin-${s.id}`, s.pin_code)}
                              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs cursor-pointer transition"
                              title="Copiar PIN"
                            >
                              {copiedKey === `pin-${s.id}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-300" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => flashCopy(`url-${s.id}`, studentUrl)}
                              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs cursor-pointer transition"
                              title="Copiar enlace de acceso para alumnos"
                            >
                              {copiedKey === `url-${s.id}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-300" />
                              ) : (
                                <Link2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <Link
                              to={`/session/${s.id}`}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1 transition"
                            >
                              <span>Sala de Mando</span>
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Resumen operativo rápido */}
              <section className="grid grid-cols-3 gap-3">
                <div className="magrana-card rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Plantillas</div>
                    <div className="text-xl font-black text-slate-900 dark:text-white leading-tight mt-0.5">
                      {rooms.length}
                    </div>
                  </div>
                  <span className="hidden sm:inline-flex text-[10px] font-bold px-2 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                    {publicRoomsCount} públicas
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setTab('sessions')}
                  className="magrana-card rounded-2xl px-4 py-3 flex items-center justify-between gap-2 text-left hover:border-emerald-500/50 transition cursor-pointer"
                >
                  <div>
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Salas activas</div>
                    <div className="text-xl font-black text-emerald-700 dark:text-emerald-400 leading-tight mt-0.5">
                      {liveSessions.length}
                    </div>
                  </div>
                  <Radio className={`w-5 h-5 ${liveSessions.length > 0 ? 'text-emerald-500' : 'text-slate-400'}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setTab('evaluation')}
                  className="magrana-card rounded-2xl px-4 py-3 flex items-center justify-between gap-2 text-left hover:border-amber-500/50 transition cursor-pointer"
                >
                  <div>
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Sesiones totales</div>
                    <div className="text-xl font-black text-slate-900 dark:text-white leading-tight mt-0.5">
                      {sessions.length}
                    </div>
                  </div>
                  <ClipboardCheck className="w-5 h-5 text-[#78350F] dark:text-amber-400" />
                </button>
              </section>

              {/* Buscador + Píldoras de carpetas */}
              <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  <button
                    type="button"
                    onClick={() => setSelectedFolder('__all__')}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer border inline-flex items-center gap-1.5 ${
                      selectedFolder === '__all__'
                        ? 'bg-[#78350F] text-white border-[#78350F] shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-[#D9CEC3] dark:border-slate-700 hover:border-[#78350F]'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Todos ({rooms.length})</span>
                  </button>

                  {rooms.some((r) => !getRoomFolder(r)) && allFolders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedFolder('__none__')}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer border inline-flex items-center gap-1.5 ${
                        selectedFolder === '__none__'
                          ? 'bg-[#78350F] text-white border-[#78350F] shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-[#D9CEC3] dark:border-slate-700 hover:border-[#78350F]'
                      }`}
                    >
                      <Folder className="w-3.5 h-3.5 opacity-70" />
                      <span>Sin carpeta ({rooms.filter((r) => !getRoomFolder(r)).length})</span>
                    </button>
                  )}

                  {allFolders.map((folder) => {
                    const count = rooms.filter((r) => getRoomFolder(r) === folder).length;
                    const active = selectedFolder === folder;
                    return (
                      <div
                        key={folder}
                        className={`group rounded-full text-xs font-bold whitespace-nowrap transition border inline-flex items-center ${
                          active
                            ? 'bg-[#78350F] text-white border-[#78350F] shadow-xs'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-[#D9CEC3] dark:border-slate-700 hover:border-[#78350F]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedFolder(folder)}
                          className="pl-3.5 pr-2 py-1.5 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Folder className="w-3.5 h-3.5" />
                          <span>
                            {folder} ({count})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFolder(folder)}
                          title="Eliminar carpeta"
                          className="pr-2.5 pl-0.5 py-1.5 opacity-60 hover:opacity-100 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={handleCreateFolder}
                    className="sm:hidden px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border border-dashed border-[#D9CEC3] dark:border-slate-600 text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>Carpeta</span>
                  </button>
                </div>

                <div className="relative w-full md:w-72 shrink-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={roomSearch}
                    onChange={(e) => setRoomSearch(e.target.value)}
                    placeholder="Buscar por título o asignatura..."
                    className="magrana-input w-full pl-9 pr-8 py-2 rounded-xl text-xs font-medium"
                  />
                  {roomSearch && (
                    <button
                      type="button"
                      onClick={() => setRoomSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </section>

              {/* Grid de Escape Rooms */}
              {loadingRooms ? (
                <div className="text-center py-16 text-xs text-slate-500 dark:text-slate-400">
                  Cargando tus Escape Rooms...
                </div>
              ) : filteredRooms.length === 0 ? (
                <div className="magrana-card rounded-3xl border-dashed p-12 text-center space-y-4">
                  <div className="text-5xl">🔐</div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {rooms.length === 0
                      ? 'Aún no has creado ningún Escape Room'
                      : roomSearch
                      ? 'No hay Escape Rooms que coincidan con tu búsqueda'
                      : 'No hay Escape Rooms en esta carpeta'}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                    Pulsa <strong>«Crear con IA»</strong>, pega tus apuntes y tu temática, y en minutos tendrás salas, oscuridad con linterna, minijuegos y enigmas listos para clase.
                  </p>
                  <div className="flex justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setShowAiModal(true)}
                      className="px-5 py-2.5 rounded-xl bg-[#78350F] hover:bg-[#5C280B] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Crear con IA</span>
                    </button>
                    <Link
                      to="/demo"
                      className="px-4 py-2.5 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Gamepad2 className="w-4 h-4" />
                      <span>Ver Demo</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {filteredRooms.map((rm) => {
                    const sk = getSkin(rm.theme_skin);
                    const curFolder = getRoomFolder(rm) || '';
                    const evalStyle =
                      rm.grading_config?.evaluation_style || (rm.grading_mode === 'graded' ? 'graded' : 'manual');
                    const meta = sceneMetaByRoom[rm.id];
                    const sceneCount = meta?.count || 0;
                    const coverUrl = meta?.coverUrl || null;

                    return (
                      <div
                        key={rm.id}
                        className="group magrana-card rounded-3xl overflow-hidden flex flex-col justify-between hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200"
                      >
                        {/* Cabecera visual (imagen de la 1ª escena o degradado del skin) */}
                        <div className="relative h-28 w-full overflow-hidden bg-slate-900">
                          {coverUrl ? (
                            <>
                              <img
                                src={coverUrl}
                                alt={rm.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/30 to-slate-950/20" />
                            </>
                          ) : (
                            <div className={`w-full h-full bg-gradient-to-br ${sk.sceneFallbackBg} relative`}>
                              <div className="absolute right-4 bottom-2 text-5xl opacity-20 select-none">
                                {sk.icon}
                              </div>
                            </div>
                          )}

                          {/* Top-left: Skin */}
                          <span className="absolute top-3 left-3 text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-slate-950/75 text-white backdrop-blur-md border border-white/15">
                            {sk.icon} {sk.label}
                          </span>

                          {/* Top-right: Visibilidad Pública/Privada */}
                          <button
                            type="button"
                            onClick={() => handleTogglePublicRoom(rm)}
                            className={`absolute top-3 right-3 inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full border backdrop-blur-md transition cursor-pointer ${
                              rm.is_public
                                ? 'bg-emerald-500/90 border-emerald-300/60 text-slate-950 hover:bg-emerald-400'
                                : 'bg-slate-950/70 border-white/15 text-slate-200 hover:bg-slate-900'
                            }`}
                            title={
                              rm.is_public
                                ? 'Plantilla pública en la Comunidad (nunca tus salas lanzadas). Pulsa para hacer privada.'
                                : 'Plantilla privada. Pulsa para compartirla en la Comunidad.'
                            }
                          >
                            {rm.is_public ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                            <span>{rm.is_public ? 'Pública' : 'Privada'}</span>
                          </button>

                          {/* Bottom-left: Meta rápida (escenas + tiempo + modalidad) */}
                          <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[10px] font-bold text-white/95">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1 bg-black/50 backdrop-blur-xs px-2 py-0.5 rounded-full">
                                <Layers className="w-3 h-3 text-amber-300" />
                                {sceneCount} {sceneCount === 1 ? 'escena' : 'escenas'}
                              </span>
                              <span className="inline-flex items-center gap-1 bg-black/50 backdrop-blur-xs px-2 py-0.5 rounded-full">
                                <Clock className="w-3 h-3 text-amber-300" />
                                {rm.time_limit_minutes || 45} min
                              </span>
                            </div>
                            <span className="bg-black/50 backdrop-blur-xs px-2 py-0.5 rounded-full">
                              {evalStyle === 'graded' ? '📊 Evaluado' : evalStyle === 'formative' ? '🎯 Formativo' : '📝 Manual'}
                            </span>
                          </div>
                        </div>

                        {/* Cuerpo de la tarjeta */}
                        <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                          <div className="space-y-1.5">
                            <Link
                              to={`/editor/${rm.id}`}
                              className="block text-base font-extrabold text-slate-900 dark:text-white hover:text-[#78350F] dark:hover:text-amber-300 transition leading-snug line-clamp-1"
                            >
                              {rm.title}
                            </Link>
                            {rm.subject && (
                              <div className="text-[11px] font-bold text-[#78350F] dark:text-amber-400">
                                {rm.subject}
                              </div>
                            )}
                            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed min-h-[34px]">
                              {rm.description || 'Sin descripción añadida.'}
                            </p>
                          </div>

                          <div className="space-y-3">
                            {/* Dos acciones principales claras */}
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setLaunchingRoom(rm);
                                  setLaunchTitle('');
                                  setLaunchClassId('');
                                  setLaunchEdukardId(edukardRooms[0]?.id || '');
                                }}
                                className="py-2 px-3 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition"
                              >
                                <Rocket className="w-3.5 h-3.5" />
                                <span>Lanzar sala</span>
                              </button>
                              <Link
                                to={`/editor/${rm.id}`}
                                className="py-2 px-3 rounded-xl bg-[#78350F]/10 hover:bg-[#78350F]/20 text-[#78350F] dark:bg-amber-500/20 dark:hover:bg-amber-500/30 dark:text-amber-300 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Editar</span>
                              </Link>
                            </div>

                            {/* Barra secundaria limpia: Carpeta + Probar + Evaluaciones + Duplicar + Eliminar */}
                            <div className="pt-2.5 border-t border-[#D9CEC3]/70 dark:border-slate-700/80 flex items-center justify-between gap-2">
                              <select
                                value={curFolder}
                                onChange={(e) => handleMoveRoomToFolder(rm, e.target.value)}
                                aria-label="Mover a carpeta"
                                className="magrana-input text-[11px] font-semibold px-2 py-1 rounded-lg max-w-[130px] truncate"
                              >
                                <option value="">📁 Sin carpeta</option>
                                {allFolders.map((f) => (
                                  <option key={f} value={f}>
                                    📁 {f}
                                  </option>
                                ))}
                              </select>

                              <div className="flex items-center gap-1">
                                <Link
                                  to={`/preview/${rm.id}`}
                                  className="p-1.5 rounded-lg border border-[#D9CEC3] dark:border-slate-700 bg-[#EBE3DA]/50 dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
                                  title="Probar como alumno"
                                >
                                  <Gamepad2 className="w-3.5 h-3.5" />
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEvalRoomFilter(rm.id);
                                    setTab('evaluation');
                                  }}
                                  className="p-1.5 rounded-lg border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-[#78350F] dark:text-amber-400 cursor-pointer transition"
                                  title="Ver evaluaciones de este Escape Room"
                                >
                                  <ClipboardCheck className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={duplicatingId === rm.id}
                                  onClick={() => handleDuplicateRoom(rm)}
                                  className="p-1.5 rounded-lg border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer transition disabled:opacity-40"
                                  title="Duplicar plantilla"
                                >
                                  <CopyPlus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRoom(rm)}
                                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 cursor-pointer transition"
                                  title="Eliminar plantilla"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ── VISTA 2: SALAS Y SESIONES ── */}
          {tab === 'sessions' && (
            <div className="space-y-6">
              {/* Activas y en espera */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                    <Radio className="w-4 h-4" />
                    <span>En vivo y en espera ({liveSessions.length})</span>
                  </h2>
                </div>

                {liveSessions.length === 0 ? (
                  <div className="magrana-card rounded-2xl border-dashed p-8 text-center space-y-2">
                    <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                      No tienes ninguna sala activa en este momento
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Ve a «Mis Escape Rooms» y pulsa <strong>Lanzar sala</strong> en cualquier plantilla para generar un PIN.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('mine')}
                      className="mt-2 px-4 py-2 rounded-xl bg-[#78350F] hover:bg-[#5C280B] text-white text-xs font-bold cursor-pointer"
                    >
                      Ir a Mis Escape Rooms
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {liveSessions.map((s) => {
                      const studentUrl = `${window.location.origin}/play/${s.pin_code}`;
                      return (
                        <div
                          key={s.id}
                          className="magrana-card rounded-2xl p-5 border-l-4 border-l-emerald-600 flex flex-col justify-between gap-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                                    s.status === 'waiting'
                                      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                                      : s.status === 'paused'
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  }`}
                                >
                                  {s.status === 'waiting' ? '🕒 En espera' : s.status === 'paused' ? '⏸️ En pausa' : '🟢 En vivo'}
                                </span>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {formatDateShort(s.created_at)}
                                </span>
                              </div>
                              <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-1.5 truncate">
                                {s.title}
                              </h3>
                            </div>

                            <div className="px-3 py-1.5 rounded-xl bg-[#EBE3DA]/70 dark:bg-slate-800 border border-[#D9CEC3] dark:border-slate-700 text-center shrink-0">
                              <div className="text-[9px] font-extrabold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                                PIN
                              </div>
                              <div className="font-mono text-base font-black text-[#78350F] dark:text-amber-300 tracking-wider">
                                {s.pin_code}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#D9CEC3]/70 dark:border-slate-700/80 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => flashCopy(`sess-pin-${s.id}`, s.pin_code)}
                                className="px-2.5 py-1.5 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                {copiedKey === `sess-pin-${s.id}` ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>PIN copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copiar PIN</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => flashCopy(`sess-url-${s.id}`, studentUrl)}
                                className="px-2.5 py-1.5 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                {copiedKey === `sess-url-${s.id}` ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Enlace copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <Link2 className="w-3.5 h-3.5" />
                                    <span>Enlace</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleFinishSession(s)}
                                className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                title="Finalizar esta sala"
                              >
                                <Square className="w-3 h-3 fill-current" />
                                <span>Finalizar</span>
                              </button>
                              <Link
                                to={`/session/${s.id}`}
                                className="px-3.5 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold inline-flex items-center gap-1 shadow-xs"
                              >
                                <span>Sala de Mando</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </Link>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Historial de finalizadas */}
              <section className="space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Historial de sesiones finalizadas ({finishedSessions.length})
                </h2>

                {finishedSessions.length === 0 ? (
                  <div className="magrana-card rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Todavía no hay sesiones finalizadas.
                  </div>
                ) : (
                  <div className="magrana-card rounded-2xl divide-y divide-[#D9CEC3]/70 dark:divide-slate-800 overflow-hidden">
                    {finishedSessions.map((s) => (
                      <div
                        key={s.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap hover:bg-[#EBE3DA]/30 dark:hover:bg-slate-800/40 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono text-xs font-extrabold px-2 py-1 rounded-lg bg-[#EBE3DA] dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {s.pin_code}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{s.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatDateShort(s.created_at)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEvalRoomFilter(s.room_id);
                              setTab('evaluation');
                            }}
                            className="px-3 py-1.5 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5 text-[#78350F] dark:text-amber-400" />
                            <span>Evaluación</span>
                          </button>
                          <Link
                            to={`/session/${s.id}`}
                            className="px-3 py-1.5 rounded-xl bg-[#78350F]/10 hover:bg-[#78350F]/20 text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300 text-xs font-bold"
                          >
                            Ver sala
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDeleteSession(s)}
                            className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 cursor-pointer"
                            title="Eliminar sesión del historial"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ── VISTA 3: EVALUACIÓN ── */}
          {tab === 'evaluation' && (
            <EvaluationView
              teacherId={user.id}
              rooms={rooms}
              controlClasses={controlClasses}
              initialRoomId={evalRoomFilter}
            />
          )}

          {/* ── VISTA 4: COMUNIDAD ── */}
          {tab === 'community' && (
            <div className="space-y-5">
              {/* Buscador + filtro por temática */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  <button
                    type="button"
                    onClick={() => setCommunitySkinFilter('all')}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer border ${
                      communitySkinFilter === 'all'
                        ? 'bg-[#78350F] text-white border-[#78350F]'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-[#D9CEC3] dark:border-slate-700'
                    }`}
                  >
                    Todas ({communityRooms.length})
                  </button>
                  {(Object.keys(THEME_SKINS) as ThemeSkin[])
                    .filter((k) => k !== 'custom')
                    .map((skinKey) => {
                      const sk = THEME_SKINS[skinKey];
                      return (
                        <button
                          key={skinKey}
                          type="button"
                          onClick={() => setCommunitySkinFilter(skinKey)}
                          className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer border ${
                            communitySkinFilter === skinKey
                              ? 'bg-[#78350F] text-white border-[#78350F]'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-[#D9CEC3] dark:border-slate-700'
                          }`}
                        >
                          {sk.icon} {sk.label.split(' / ')[0]}
                        </button>
                      );
                    })}
                </div>

                <div className="relative w-full md:w-72 shrink-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={communitySearch}
                    onChange={(e) => setCommunitySearch(e.target.value)}
                    placeholder="Buscar en la comunidad..."
                    className="magrana-input w-full pl-9 pr-8 py-2 rounded-xl text-xs font-medium"
                  />
                  {communitySearch && (
                    <button
                      type="button"
                      onClick={() => setCommunitySearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {loadingCommunity ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Cargando Escape Rooms de la Comunidad...
                </div>
              ) : filteredCommunityRooms.length === 0 ? (
                <div className="magrana-card rounded-2xl border-dashed py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No se encontraron Escape Rooms públicos para este filtro.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {filteredCommunityRooms.map((rm) => {
                    const sk = getSkin(rm.theme_skin);
                    const coverUrl = communitySceneCovers[rm.id] || null;
                    return (
                      <div
                        key={rm.id}
                        className="group magrana-card rounded-3xl overflow-hidden flex flex-col justify-between hover:shadow-xl hover:-translate-y-0.5 transition-all"
                      >
                        <div className="relative h-28 w-full overflow-hidden bg-slate-900">
                          {coverUrl ? (
                            <>
                              <img
                                src={coverUrl}
                                alt={rm.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-transparent" />
                            </>
                          ) : (
                            <div className={`w-full h-full bg-gradient-to-br ${sk.sceneFallbackBg} relative`}>
                              <div className="absolute right-4 bottom-2 text-5xl opacity-20 select-none">
                                {sk.icon}
                              </div>
                            </div>
                          )}
                          <span className="absolute top-3 left-3 text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-slate-950/75 text-white backdrop-blur-md border border-white/15">
                            {sk.icon} {sk.label}
                          </span>
                          <span className="absolute bottom-2.5 right-3 text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/55 text-white inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-amber-300" />
                            {rm.time_limit_minutes || 45} min
                          </span>
                        </div>

                        <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                          <div className="space-y-1.5">
                            <h3 className="text-base font-extrabold text-slate-900 dark:text-white leading-snug line-clamp-1">
                              {rm.title}
                            </h3>
                            {rm.subject && (
                              <div className="text-[11px] font-bold text-[#78350F] dark:text-amber-400">
                                {rm.subject}
                              </div>
                            )}
                            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 min-h-[34px]">
                              {rm.description}
                            </p>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                              Por <strong className="text-slate-700 dark:text-slate-200">{rm.author_name || 'Docente'}</strong>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <Link
                              to={`/preview/${rm.id}`}
                              className="py-2 px-3 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition"
                            >
                              <Gamepad2 className="w-3.5 h-3.5" />
                              <span>Probar</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleCloneCommunity(rm)}
                              className="py-2 px-3 rounded-xl bg-[#78350F] hover:bg-[#5C280B] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Clonar</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modal Lanzar Sesión PIN */}
      {launchingRoom && (
        <div
          onClick={() => setLaunchingRoom(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleLaunchSession}
            className="magrana-modal max-w-md w-full rounded-3xl p-6 space-y-4 animate-fade-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Rocket className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
                <span>Crear sala · «{launchingRoom.title}»</span>
              </h3>
              <button
                type="button"
                onClick={() => setLaunchingRoom(null)}
                className="p-1.5 rounded-lg bg-[#EBE3DA] dark:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1 font-bold text-slate-700 dark:text-slate-300">
                <span>Nombre de la sala (opcional)</span>
                <input
                  type="text"
                  value={launchTitle}
                  onChange={(e) => setLaunchTitle(e.target.value)}
                  placeholder={`Ej. ${launchingRoom.title} · 1º A`}
                  className="magrana-input w-full px-3 py-2 rounded-xl"
                />
              </label>

              <label className="block space-y-1 font-bold text-slate-700 dark:text-slate-300">
                <span>Vincular clase de Magrana Control (recomendado)</span>
                <select
                  value={launchClassId}
                  onChange={(e) => setLaunchClassId(e.target.value)}
                  className="magrana-input w-full px-3 py-2 rounded-xl"
                >
                  <option value="">Sin vincular (acceso libre por PIN)</option>
                  {controlClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 font-bold text-slate-700 dark:text-slate-300">
                <span>Recompensar monedas en Magrana Edukard (opcional)</span>
                <select
                  value={launchEdukardId}
                  onChange={(e) => setLaunchEdukardId(e.target.value)}
                  className="magrana-input w-full px-3 py-2 rounded-xl"
                >
                  <option value="">Sin vincular a Edukard</option>
                  {edukardRooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      🃏 {r.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="submit"
                disabled={launching}
                className="w-full py-3 rounded-2xl bg-[#15803D] hover:bg-[#166534] disabled:opacity-40 text-white font-bold text-sm cursor-pointer shadow-sm"
              >
                {launching ? 'Creando sesión...' : '🚀 Lanzar ahora (en vivo) →'}
              </button>
              <button
                type="button"
                disabled={launching}
                onClick={() => void createSessionWithStatus('waiting')}
                className="w-full py-2.5 rounded-2xl border border-[#78350F]/35 dark:border-amber-400/40 bg-[#78350F]/10 hover:bg-[#78350F]/20 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 disabled:opacity-40 text-[#78350F] dark:text-amber-300 font-bold text-xs cursor-pointer"
              >
                🕒 Preparar PIN (en espera, sin iniciar todavía)
              </button>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                Con «Preparar PIN» obtienes ya el código y enlace para compartirlos; el reloj no arrancará hasta que pulses <strong>Iniciar</strong> en la Sala de Mando.
              </p>
            </div>
          </form>
        </div>
      )}

      {showAiModal && (
        <AiEscapeModal
          teacherId={user.id}
          authorName={user.name}
          onClose={() => setShowAiModal(false)}
          onCreated={(newRoomId) => {
            setShowAiModal(false);
            navigate(`/editor/${newRoomId}`);
          }}
        />
      )}
    </div>
  );
}
