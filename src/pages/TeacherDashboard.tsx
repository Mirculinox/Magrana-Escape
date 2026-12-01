import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  Edit3,
  Gamepad2,
  Globe,
  LogOut,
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
import type { EscapeRoom, EscapeSession } from '../types/escape';

function generatePin(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export default function TeacherDashboard() {
  const { user, isLoading, theme, toggleTheme, signInWithEmail, logout } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'mine' | 'community'>('mine');
  const [rooms, setRooms] = useState<EscapeRoom[]>([]);
  const [communityRooms, setCommunityRooms] = useState<EscapeRoom[]>([]);
  const [sessions, setSessions] = useState<EscapeSession[]>([]);
  const [controlClasses, setControlClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [edukardRooms, setEdukardRooms] = useState<Array<{ id: string; title: string }>>([]);

  const [loadingRooms, setLoadingRooms] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [creatingBlank, setCreatingBlank] = useState(false);

  // Modal lanzar sesión en vivo
  const [launchingRoom, setLaunchingRoom] = useState<EscapeRoom | null>(null);
  const [launchClassId, setLaunchClassId] = useState('');
  const [launchEdukardId, setLaunchEdukardId] = useState('');
  const [launching, setLaunching] = useState(false);

  // Login standalone fallback
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginErr, setLoginErr] = useState<string | null>(null);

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

  const handleCreateBlank = async () => {
    if (!user?.id || creatingBlank) return;
    setCreatingBlank(true);
    try {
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

  const handleLaunchSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !launchingRoom || launching) return;
    setLaunching(true);
    try {
      const pin = generatePin();
      const { data, error } = await supabase
        .from('escape_sessions')
        .insert({
          room_id: launchingRoom.id,
          teacher_id: user.id,
          pin_code: pin,
          title: launchingRoom.title,
          magrana_class_id: launchClassId || null,
          edukard_room_id: launchEdukardId || null,
          status: 'active',
        })
        .select()
        .single();
      if (error || !data) {
        alert(error?.message || 'Error al lanzar sesión');
        return;
      }
      setLaunchingRoom(null);
      navigate(`/session/${data.id}`);
    } finally {
      setLaunching(false);
    }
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
            <img src="/logo_new.jpg" alt="Magrana" className="w-12 h-12 rounded-xl mx-auto border border-[#D7CFE8] dark:border-slate-700" />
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
            className="w-full py-3 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white font-bold text-sm cursor-pointer transition shadow-sm"
          >
            Entrar al Panel Docente
          </button>
          <div className="text-center">
            <Link to="/" className="text-xs text-slate-500 dark:text-slate-400 hover:text-[#6D28D9] dark:hover:text-rose-300">
              ← Volver a inicio
            </Link>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen mosaic-geometric-bg text-slate-900 dark:text-slate-100 pb-14">
      <header className="sticky top-0 z-30 border-b border-[#D7CFE8] dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="p-2 rounded-xl border border-[#D7CFE8] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EAE4F5] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <img
              src="/logo_new.jpg"
              alt="Magrana"
              className="w-9 h-9 rounded-xl object-contain border border-[#D7CFE8] dark:border-slate-700 hidden sm:block"
            />
            <div>
              <h1 className="text-base font-extrabold text-slate-900 dark:text-white">
                Panel Docente · <span className="text-[#6D28D9] dark:text-violet-400">Magrana Escape</span>
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{user.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex rounded-xl bg-[#EAE4F5] dark:bg-slate-800 p-0.5 text-xs font-bold border border-[#D7CFE8] dark:border-slate-700">
              <button
                type="button"
                onClick={() => setTab('mine')}
                className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                  tab === 'mine'
                    ? 'bg-[#6D28D9] text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Mis Escape Rooms ({rooms.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('community')}
                className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition ${
                  tab === 'community'
                    ? 'bg-[#6D28D9] text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Comunidad</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowAiModal(true)}
              className="px-4 py-2 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm transition"
            >
              <Sparkles className="w-4 h-4" />
              <span>Crear con IA</span>
            </button>
            <button
              type="button"
              disabled={creatingBlank}
              onClick={handleCreateBlank}
              className="px-3.5 py-2 rounded-xl border border-[#D7CFE8] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EAE4F5] dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              <span>Desde cero</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="p-2 rounded-xl border border-[#D7CFE8] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EAE4F5] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer transition"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={logout}
              title="Cerrar sesión"
              className="p-2 rounded-xl border border-[#D7CFE8] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/20 text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-6 space-y-6">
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
                  className="px-3.5 py-2 rounded-xl bg-[#EAE4F5]/60 dark:bg-slate-900 border border-[#D7CFE8] dark:border-slate-700 hover:border-[#15803D] text-xs flex items-center gap-2 transition"
                >
                  <span className="font-mono font-extrabold text-[#6D28D9] dark:text-amber-300">{s.pin_code}</span>
                  <span className="font-bold text-slate-900 dark:text-white">{s.title}</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      s.status === 'finished'
                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                        : 'bg-[#15803D]/15 text-[#15803D] dark:text-emerald-300'
                    }`}
                  >
                    {s.status === 'finished' ? 'Finalizada' : s.status === 'paused' ? 'Pausa' : 'En vivo'}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {tab === 'mine' ? (
          loadingRooms ? (
            <div className="text-center py-16 text-xs text-slate-500 dark:text-slate-400">Cargando tus Escape Rooms...</div>
          ) : rooms.length === 0 ? (
            <div className="magrana-card rounded-3xl border-dashed p-12 text-center space-y-4">
              <div className="text-5xl">🔐</div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Aún no has creado ningún Escape Room</h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                Pulsa <strong>«Crear con IA»</strong>, pega tus apuntes y tu temática, y en minutos tendrás salas, oscuridad con linterna, minijuegos y enigmas listos para clase.
              </p>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAiModal(true)}
                  className="px-5 py-2.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Crear con IA</span>
                </button>
                <Link
                  to="/demo"
                  className="px-4 py-2.5 rounded-xl border border-[#D7CFE8] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EAE4F5] dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>Ver Demo</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rooms.map((rm) => {
                const sk = getSkin(rm.theme_skin);
                return (
                  <div
                    key={rm.id}
                    className="magrana-card rounded-2xl p-5 flex flex-col justify-between gap-4 hover:shadow-md transition"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${sk.accentBadge}`}>
                          {sk.icon} {sk.label}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {rm.time_limit_minutes > 0 ? `${rm.time_limit_minutes} min` : 'Sin límite'}
                        </span>
                      </div>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{rm.title}</h3>
                      {rm.subject && (
                        <div className="text-[11px] font-bold text-[#6D28D9] dark:text-violet-400">{rm.subject}</div>
                      )}
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{rm.description}</p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#D7CFE8]/70 dark:border-slate-700/80 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setLaunchingRoom(rm);
                            setLaunchClassId('');
                            setLaunchEdukardId('');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shadow-sm"
                        >
                          <Rocket className="w-3.5 h-3.5" />
                          <span>Lanzar</span>
                        </button>
                        <Link
                          to={`/editor/${rm.id}`}
                          className="px-2.5 py-1.5 rounded-xl bg-[#6D28D9]/10 hover:bg-[#6D28D9]/20 text-[#6D28D9] dark:bg-violet-500/20 dark:hover:bg-violet-500/30 dark:text-violet-300 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </Link>
                        <Link
                          to={`/preview/${rm.id}`}
                          className="p-1.5 rounded-xl border border-[#D7CFE8] dark:border-slate-700 bg-[#EAE4F5]/50 dark:bg-slate-800 hover:bg-[#EAE4F5] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                          title="Probar como alumno"
                        >
                          <Gamepad2 className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteRoom(rm)}
                        className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-violet-400 cursor-pointer"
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
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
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
                      className="w-full py-2 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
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
                <span>Lanzar «{launchingRoom.title}»</span>
              </h3>
              <button
                type="button"
                onClick={() => setLaunchingRoom(null)}
                className="p-1.5 rounded-lg bg-[#EAE4F5] dark:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1 font-bold text-slate-700 dark:text-slate-300">
                <span>Vincular clase de Magrana Control (opcional)</span>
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

            <button
              type="submit"
              disabled={launching}
              className="w-full py-3 rounded-2xl bg-[#15803D] hover:bg-[#166534] disabled:opacity-40 text-white font-bold text-sm cursor-pointer shadow-sm"
            >
              {launching ? 'Creando sesión...' : 'Generar PIN y abrir Sala de Mando →'}
            </button>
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
