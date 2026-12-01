import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Edit3,
  Gamepad2,
  LogOut,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { supabase } from '../utils/supabase';
import { useAuth } from '../context/AuthContext';
import { getSkin } from '../utils/skins';
import AiEscapeModal from '../components/AiEscapeModal';
import type { EscapeRoom } from '../types/escape';

export default function TeacherDashboard() {
  const { user, isLoading, signInWithEmail, logout } = useAuth();
  const navigate = useNavigate();

  const [rooms, setRooms] = useState<EscapeRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [creatingBlank, setCreatingBlank] = useState(false);

  // Login standalone fallback (cuando no se abre dentro del iframe SSO de Magrana)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginErr, setLoginErr] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    if (!user?.id) return;
    setLoadingRooms(true);
    try {
      const { data } = await supabase
        .from('escape_rooms')
        .select('*')
        .eq('teacher_id', user.id)
        .order('created_at', { ascending: false });
      setRooms((data || []) as EscapeRoom[]);
    } finally {
      setLoadingRooms(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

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

  const handleDeleteRoom = async (room: EscapeRoom) => {
    if (!window.confirm(`¿Eliminar definitivamente «${room.title}»?`)) return;
    await supabase.from('escape_rooms').delete().eq('id', room.id);
    loadRooms();
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
        Comprobando sesión docente...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setLoginErr(null);
            const err = await signInWithEmail(email, password);
            if (err) setLoginErr(err);
          }}
          className="max-w-md w-full rounded-3xl bg-slate-900 border border-white/15 p-7 space-y-4 shadow-2xl"
        >
          <div className="text-center space-y-1">
            <img src="/logo_new.jpg" alt="Magrana" className="w-12 h-12 rounded-xl mx-auto" />
            <h1 className="text-xl font-black text-white">Magrana Escape · Docentes</h1>
            <p className="text-xs text-slate-400">Inicia sesión con tu cuenta de Magrana EDU</p>
          </div>
          {loginErr && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs font-bold">
              {loginErr}
            </div>
          )}
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Correo docente"
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Contraseña"
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
          />
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer"
          >
            Entrar al Panel Docente
          </button>
          <div className="text-center">
            <Link to="/" className="text-xs text-slate-400 hover:text-white">
              ← Volver a inicio
            </Link>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-14">
      <header className="border-b border-white/10 bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/" className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white">
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-base font-black text-white">Panel Docente · Magrana Escape</h1>
              <p className="text-[11px] text-slate-400">{user.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAiModal(true)}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Crear con IA</span>
            </button>
            <button
              type="button"
              disabled={creatingBlank}
              onClick={handleCreateBlank}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Desde cero</span>
            </button>
            <button
              type="button"
              onClick={logout}
              title="Cerrar sesión"
              className="p-2 rounded-xl bg-white/10 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-6 space-y-5">
        {loadingRooms ? (
          <div className="text-center py-16 text-xs text-slate-400">Cargando tus Escape Rooms...</div>
        ) : rooms.length === 0 ? (
          <div className="rounded-3xl bg-slate-900/70 border border-dashed border-white/15 p-12 text-center space-y-4">
            <div className="text-5xl">🔐</div>
            <h2 className="text-lg font-black text-white">Aún no has creado ningún Escape Room</h2>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Pulsa <strong>«Crear con IA»</strong>, pega tus apuntes y tu temática, y en minutos tendrás salas, oscuridad con linterna, minijuegos y enigmas listos para clase.
            </p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setShowAiModal(true)}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Crear con IA</span>
              </button>
              <Link
                to="/demo"
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5"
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
                  className="rounded-2xl bg-slate-900 border border-white/10 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${sk.accentBadge}`}>
                        {sk.icon} {sk.label}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400">
                        {rm.time_limit_minutes > 0 ? `${rm.time_limit_minutes} min` : 'Sin límite'}
                      </span>
                    </div>
                    <h3 className="text-base font-black text-white">{rm.title}</h3>
                    {rm.subject && <div className="text-[11px] font-bold text-amber-300">{rm.subject}</div>}
                    <p className="text-xs text-slate-400 line-clamp-2">{rm.description}</p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to={`/editor/${rm.id}`}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-extrabold inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </Link>
                      <Link
                        to={`/preview/${rm.id}`}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-xs font-extrabold inline-flex items-center gap-1"
                      >
                        <Gamepad2 className="w-3.5 h-3.5" />
                        <span>Probar</span>
                      </Link>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteRoom(rm)}
                      className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                      title="Eliminar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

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
