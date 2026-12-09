import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  Download,
  Edit3,
  Folder,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Menu,
  Moon,
  Plus,
  Radio,
  Rocket,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../utils/supabase';
import { useAuth } from '../context/AuthContext';
import { getSkin } from '../utils/skins';
import AiEscapeModal from '../components/AiEscapeModal';
import EvaluationView from '../components/EvaluationView';
import type { EscapeRoom, EscapeSession } from '../types/escape';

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

export default function TeacherDashboard() {
  const { user, isLoading, theme, toggleTheme, signInWithEmail, logout } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'mine' | 'evaluation' | 'community'>(() => {
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t === 'community' || t === 'explore') return 'community';
      if (t === 'evaluation') return 'evaluation';
    }
    return 'mine';
  });
  const [evalRoomFilter, setEvalRoomFilter] = useState<string>('all');
  const [selectedFolder, setSelectedFolder] = useState<string>('__all__');
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [rooms, setRooms] = useState<EscapeRoom[]>([]);
  const [communityRooms, setCommunityRooms] = useState<EscapeRoom[]>([]);
  const [sessions, setSessions] = useState<EscapeSession[]>([]);
  const [controlClasses, setControlClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [edukardRooms, setEdukardRooms] = useState<Array<{ id: string; title: string }>>([]);

  const [loadingRooms, setLoadingRooms] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [creatingBlank, setCreatingBlank] = useState(false);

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
        supabase.from('escape_sessions').select('*').eq('teacher_id', user.id).order('created_at', { ascending: false }).limit(8),
        supabase.from('app_data').select('id, payload').eq('user_id', user.id).eq('collection_name', 'classes'),
        supabase.from('edukard_rooms').select('id, title').eq('teacher_id', user.id).eq('is_active', true),
      ]);
      setRooms((roomsRes.data || []) as EscapeRoom[]);
      setSessions((sessRes.data || []) as EscapeSession[]);
      setControlClasses(
        (clsRes.data || [])
          .filter((c: any) => !c.payload?.is_archived)
          .map((c: any) => ({ id: String(c.id), name: c.payload?.name || 'Clase' }))
      );
      setEdukardRooms((eduRes.data || []) as Array<{ id: string; title: string }>);
    } finally {
      setLoadingRooms(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (tab !== 'community') return;
    supabase
      .from('escape_rooms')
      .select('*')
      .eq('is_public', true)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => setCommunityRooms((data || []) as EscapeRoom[]));
  }, [tab]);

  // Lista combinada de carpetas (las presentes en rooms.tags + las creadas manualmente)
  const allFolders = useMemo(() => {
    const set = new Set<string>(customFolders);
    rooms.forEach((rm) => {
      const f = getRoomFolder(rm);
      if (f) set.add(f);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [customFolders, rooms]);

  const filteredRooms = useMemo(() => {
    if (selectedFolder === '__all__') return rooms;
    if (selectedFolder === '__none__') return rooms.filter((r) => !getRoomFolder(r));
    return rooms.filter((r) => getRoomFolder(r) === selectedFolder);
  }, [rooms, selectedFolder]);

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

  const createSessionWithStatus = async (initialStatus: 'active' | 'waiting') => {
    if (!user?.id || !launchingRoom || launching) return;
    setLaunching(true);
    try {
      const pin = generatePin();
      const selectedCls = controlClasses.find((c) => c.id === launchClassId);
      const sessionTitle =
        launchTitle.trim() ||
        (selectedCls ? `${launchingRoom.title} · ${selectedCls.name}` : launchingRoom.title);

      // Si se vincula a una clase de Magrana Control, guardar snapshot del alumnado (id, nombre, user_auth_id, email)
      // en collab_state.class_roster para identificación automática y selector de pareja por ID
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
          className="w-full px-3.5 py-2.5 rounded-xl bg-[#78350F] hover:bg-[#92400E] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm transition"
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
          <span>Nuevo desde cero</span>
        </button>
      </div>

      {/* Navegación principal */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-5">
        <div className="space-y-1">
          <div className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
            Navegación
          </div>
          <button
            type="button"
            onClick={() => {
              setTab('mine');
              setMobileMenuOpen(false);
            }}
            className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition ${
              tab === 'mine' ? 'bg-[#78350F] text-white' : 'text-stone-300 hover:bg-white/10'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <KeyRound className="w-4 h-4" />
              <span>Mis Escape Rooms</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/30">{rooms.length}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('evaluation');
              setMobileMenuOpen(false);
            }}
            className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition ${
              tab === 'evaluation' ? 'bg-[#78350F] text-white' : 'text-stone-300 hover:bg-white/10'
            }`}
          >
            <span className="inline-flex items-center gap-2">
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
            className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition ${
              tab === 'community' ? 'bg-[#78350F] text-white' : 'text-stone-300 hover:bg-white/10'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Globe className="w-4 h-4" />
              <span>Comunidad</span>
            </span>
          </button>
        </div>

        {/* Carpetas de Mis Escape Rooms */}
        <div className="space-y-1">
          <div className="px-2 flex items-center justify-between">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
              Carpetas
            </span>
            <button
              type="button"
              onClick={handleCreateFolder}
              title="Crear nueva carpeta"
              className="p-1 rounded-lg hover:bg-white/10 text-amber-300 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setTab('mine');
              setSelectedFolder('__all__');
              setMobileMenuOpen(false);
            }}
            className={`w-full px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition ${
              tab === 'mine' && selectedFolder === '__all__'
                ? 'bg-white/15 text-amber-300'
                : 'text-stone-300 hover:bg-white/10'
            }`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Todos</span>
            </span>
            <span className="text-[10px] opacity-70">{rooms.length}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('mine');
              setSelectedFolder('__none__');
              setMobileMenuOpen(false);
            }}
            className={`w-full px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition ${
              tab === 'mine' && selectedFolder === '__none__'
                ? 'bg-white/15 text-amber-300'
                : 'text-stone-300 hover:bg-white/10'
            }`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Folder className="w-3.5 h-3.5 shrink-0 opacity-70" />
              <span className="truncate">Sin carpeta</span>
            </span>
            <span className="text-[10px] opacity-70">{rooms.filter((r) => !getRoomFolder(r)).length}</span>
          </button>

          {allFolders.map((folder) => {
            const count = rooms.filter((r) => getRoomFolder(r) === folder).length;
            const active = tab === 'mine' && selectedFolder === folder;
            return (
              <div
                key={folder}
                className={`group px-2 py-1 rounded-xl flex items-center justify-between gap-1 transition ${
                  active ? 'bg-white/15 text-amber-300' : 'text-stone-300 hover:bg-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setTab('mine');
                    setSelectedFolder(folder);
                    setMobileMenuOpen(false);
                  }}
                  className="flex-1 text-left px-1 py-0.5 text-xs font-semibold flex items-center gap-2 min-w-0 cursor-pointer"
                >
                  <Folder className="w-3.5 h-3.5 shrink-0 text-amber-400/80" />
                  <span className="truncate">{folder}</span>
                </button>
                <span className="text-[10px] opacity-70 shrink-0">{count}</span>
                <button
                  type="button"
                  onClick={() => handleDeleteFolder(folder)}
                  title="Eliminar carpeta"
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-500/20 text-stone-400 hover:text-rose-300 cursor-pointer transition"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Enlaces rápidos */}
        <div className="space-y-1 pt-2 border-t border-white/10">
          <Link
            to="/minigames"
            className="w-full px-3 py-1.5 rounded-xl text-xs font-semibold text-stone-300 hover:bg-white/10 flex items-center gap-2"
          >
            <span>🕹️</span>
            <span>Minijuegos Arcade</span>
          </Link>
          <Link
            to="/demo"
            className="w-full px-3 py-1.5 rounded-xl text-xs font-semibold text-stone-300 hover:bg-white/10 flex items-center gap-2"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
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

  const pageTitle =
    tab === 'evaluation'
      ? 'Evaluación del Alumnado'
      : tab === 'community'
      ? 'Comunidad de Escape Rooms'
      : selectedFolder === '__all__'
      ? 'Mis Escape Rooms'
      : selectedFolder === '__none__'
      ? 'Sin carpeta'
      : `Carpeta · ${selectedFolder}`;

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
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                  {pageTitle}
                </h1>
              </div>
            </div>

            {tab === 'mine' && (
              <div className="flex items-center gap-2">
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
                  className="px-3.5 py-1.5 rounded-xl bg-[#78350F] hover:bg-[#5C280B] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Crear con IA</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="max-w-6xl w-full mx-auto px-4 py-6 space-y-6 flex-1">
          {/* Sesiones activas / recientes */}
          {tab === 'mine' && sessions.length > 0 && (
            <section className="magrana-card rounded-2xl border-l-4 border-l-[#15803D] p-4 space-y-2.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#15803D] dark:text-emerald-400 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5" />
                <span>Sesiones en Vivo y Recientes</span>
              </h2>
              <div className="flex flex-wrap gap-2">
                {sessions.map((s) => (
                  <Link
                    key={s.id}
                    to={`/session/${s.id}`}
                    className="px-3.5 py-2 rounded-xl bg-[#EBE3DA]/60 dark:bg-slate-900 border border-[#D9CEC3] dark:border-slate-700 hover:border-[#15803D] text-xs flex items-center gap-2 transition"
                  >
                    <span className="font-mono font-extrabold text-[#78350F] dark:text-amber-300">{s.pin_code}</span>
                    <span className="font-bold text-slate-900 dark:text-white">{s.title}</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        s.status === 'finished'
                          ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          : s.status === 'waiting'
                          ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'bg-[#15803D]/15 text-[#15803D] dark:text-emerald-300'
                      }`}
                    >
                      {s.status === 'finished'
                        ? 'Finalizada'
                        : s.status === 'waiting'
                        ? 'En espera'
                        : s.status === 'paused'
                        ? 'Pausa'
                        : 'En vivo'}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {tab === 'evaluation' ? (
            <EvaluationView
              teacherId={user.id}
              rooms={rooms}
              controlClasses={controlClasses}
              initialRoomId={evalRoomFilter}
            />
          ) : tab === 'mine' ? (
            loadingRooms ? (
              <div className="text-center py-16 text-xs text-slate-500 dark:text-slate-400">
                Cargando tus Escape Rooms...
              </div>
            ) : filteredRooms.length === 0 ? (
              <div className="magrana-card rounded-3xl border-dashed p-12 text-center space-y-4">
                <div className="text-5xl">🔐</div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {rooms.length === 0
                    ? 'Aún no has creado ningún Escape Room'
                    : 'No hay Escape Rooms en esta carpeta'}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                  Pulsa <strong>«Crear con IA»</strong>, pega tus apuntes y tu temática, y en minutos tendrás salas, oscuridad con linterna, minijuegos y enigmas listos para clase.
                </p>
                <div className="flex justify-center gap-2">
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
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredRooms.map((rm) => {
                  const sk = getSkin(rm.theme_skin);
                  const curFolder = getRoomFolder(rm) || '';
                  const evalStyle = rm.grading_config?.evaluation_style || (rm.grading_mode === 'graded' ? 'graded' : 'manual');
                  return (
                    <div
                      key={rm.id}
                      className="magrana-card rounded-2xl p-5 flex flex-col justify-between gap-4 hover:shadow-md transition"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${sk.accentBadge}`}>
                            {sk.icon} {sk.label}
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleTogglePublicRoom(rm)}
                              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border transition cursor-pointer ${
                                rm.is_public
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                                  : 'bg-[#EBE3DA] dark:bg-slate-800 border-[#D9CEC3] dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                              }`}
                              title={
                                rm.is_public
                                  ? 'Plantilla pública en la Comunidad (solo la plantilla, nunca tus salas lanzadas). Pulsa para hacer privada.'
                                  : 'Plantilla privada. Pulsa para compartirla en la Comunidad de docentes.'
                              }
                            >
                              {rm.is_public ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                              <span>{rm.is_public ? 'Pública' : 'Privada'}</span>
                            </button>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EBE3DA] dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {evalStyle === 'graded' ? '📊 Evaluado' : evalStyle === 'formative' ? '🎯 Formativo' : '📝 Manual'}
                            </span>
                          </div>
                        </div>
                        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{rm.title}</h3>
                        {rm.subject && (
                          <div className="text-[11px] font-bold text-[#78350F] dark:text-amber-400">{rm.subject}</div>
                        )}
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{rm.description}</p>

                        {/* Selector rápido de carpeta */}
                        <div className="pt-1">
                          <select
                            value={curFolder}
                            onChange={(e) => handleMoveRoomToFolder(rm, e.target.value)}
                            aria-label="Mover a carpeta"
                            className="magrana-input text-[11px] font-semibold px-2.5 py-1 rounded-lg max-w-full"
                          >
                            <option value="">📁 Sin carpeta</option>
                            {allFolders.map((f) => (
                              <option key={f} value={f}>
                                📁 {f}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#D9CEC3]/70 dark:border-slate-700/80 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setLaunchingRoom(rm);
                              setLaunchTitle('');
                              setLaunchClassId('');
                              setLaunchEdukardId(edukardRooms[0]?.id || '');
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shadow-sm"
                          >
                            <Rocket className="w-3.5 h-3.5" />
                            <span>Crear sala</span>
                          </button>
                          <Link
                            to={`/editor/${rm.id}`}
                            className="px-2.5 py-1.5 rounded-xl bg-[#78350F]/10 hover:bg-[#78350F]/20 text-[#78350F] dark:bg-amber-500/20 dark:hover:bg-amber-500/30 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </Link>
                          <Link
                            to={`/preview/${rm.id}`}
                            className="p-1.5 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-[#EBE3DA]/50 dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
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
                            className="px-2.5 py-1.5 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Ver historial, resumen global y analíticas de este Escape Room"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5 text-[#78350F] dark:text-amber-400" />
                            <span>Evaluaciones</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteRoom(rm)}
                          className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 cursor-pointer"
                          title="Eliminar"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {communityRooms.length === 0 ? (
                <div className="col-span-full py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Todavía no hay Escape Rooms públicos compartidos en la Comunidad.
                </div>
              ) : (
                communityRooms.map((rm) => {
                  const sk = getSkin(rm.theme_skin);
                  return (
                    <div key={rm.id} className="magrana-card rounded-2xl p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${sk.accentBadge}`}>
                          {sk.icon} {sk.label}
                        </span>
                        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{rm.title}</h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{rm.description}</p>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Por {rm.author_name || 'Docente'}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCloneCommunity(rm)}
                        className="w-full py-2 rounded-xl bg-[#78350F] hover:bg-[#5C280B] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Clonar a mis Escape Rooms</span>
                      </button>
                    </div>
                  );
                })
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
