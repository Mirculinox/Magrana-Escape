import { Copy, Globe, Lock, Save, Settings, Upload } from 'lucide-react';
import { supabase } from '../../utils/supabase';
import { THEME_SKINS } from '../../utils/skins';
import { uploadSceneImage } from '../../utils/imageUpload';
import { copyTextSafe } from '../../utils/clipboard';
import type {
  CollabMode,
  EscapeRoom,
  EvaluationStyle,
  ExplorationMode,
  ThemeSkin,
} from '../../types/escape';

interface EscapeRoomSettingsTabProps {
  room: EscapeRoom;
  userId?: string;
  onChangeRoom: (next: EscapeRoom) => void;
  onSaveRoomSettings: (patch: Partial<EscapeRoom>) => void;
  onShowToast: (msg: string) => void;
}

export function EscapeRoomSettingsTab({
  room,
  userId,
  onChangeRoom,
  onSaveRoomSettings,
  onShowToast,
}: EscapeRoomSettingsTabProps) {
  return (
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
            onChange={(e) => onChangeRoom({ ...room, title: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
          />
        </label>
        <label className="space-y-1 font-bold text-slate-300">
          <span>Asignatura / Módulo</span>
          <input
            type="text"
            value={room.subject}
            onChange={(e) => onChangeRoom({ ...room, subject: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
          />
        </label>
        <label className="space-y-1 font-bold text-slate-300">
          <span>Piel temática</span>
          <select
            value={room.theme_skin}
            onChange={(e) => onChangeRoom({ ...room, theme_skin: e.target.value as ThemeSkin })}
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
            onChange={(e) =>
              onChangeRoom({ ...room, time_limit_minutes: Math.max(0, Number(e.target.value) || 0) })
            }
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white font-bold"
          />
        </label>
        <label className="space-y-1 font-bold text-slate-300">
          <span>Tipo de evaluación</span>
          <select
            value={
              room.grading_config?.evaluation_style ||
              (room.grading_mode === 'graded' ? 'graded' : 'manual')
            }
            onChange={(e) => {
              const style = e.target.value as EvaluationStyle;
              onChangeRoom({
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
              onChangeRoom({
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
              onChangeRoom({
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
            onChange={(e) => onChangeRoom({ ...room, collab_mode: e.target.value as CollabMode })}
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
            onChange={(e) =>
              onChangeRoom({ ...room, exploration_mode: e.target.value as ExplorationMode })
            }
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
            onChange={(e) => onChangeRoom({ ...room, allow_pairs: e.target.checked })}
            className="w-4 h-4 accent-amber-500"
          />
          <span>Permitir parejas en un mismo PC</span>
        </label>
      </div>

      {/* Narrativa y Escena Final (Cierre) */}
      <div className="pt-4 border-t border-white/10 space-y-4 text-xs">
        <h3 className="text-sm font-black text-amber-300">
          🎬 Narrativa y Escena Final (Cierre de la historia)
        </h3>
        <label className="block space-y-1.5 font-bold text-slate-300">
          <span>Historia inicial (al empezar el Escape Room)</span>
          <textarea
            rows={5}
            value={room.intro_story || ''}
            onChange={(e) => onChangeRoom({ ...room, intro_story: e.target.value })}
            placeholder="Escribe la introducción inmersiva que leerá el alumnado antes de entrar..."
            className="w-full min-h-[120px] resize-y px-4 py-3 rounded-xl bg-slate-950 border border-white/15 text-sm leading-relaxed text-white focus:outline-none focus:border-amber-400"
          />
        </label>
        <label className="block space-y-1.5 font-bold text-slate-300">
          <span>Historia final / Desenlace (diapositiva de cierre al escapar)</span>
          <textarea
            rows={6}
            value={room.victory_story || ''}
            onChange={(e) => onChangeRoom({ ...room, victory_story: e.target.value })}
            placeholder="Cuenta cómo termina la aventura cuando logran abrir la última puerta..."
            className="w-full min-h-[140px] resize-y px-4 py-3 rounded-xl bg-slate-950 border border-emerald-400/35 text-sm leading-relaxed text-white focus:outline-none focus:border-emerald-400"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <label className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>
              {room.grading_config?.victory_image_url
                ? 'Cambiar imagen de cierre'
                : 'Subir imagen de cierre (diapo final)'}
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f || !userId || !room) return;
                try {
                  const url = await uploadSceneImage(f, userId, room.id, 'victory_closing');
                  const nextCfg = { ...(room.grading_config || {}), victory_image_url: url } as any;
                  onChangeRoom({ ...room, grading_config: nextCfg });
                  await supabase
                    .from('escape_rooms')
                    .update({ grading_config: nextCfg })
                    .eq('id', room.id);
                  onShowToast('Imagen de cierre guardada');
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
                if (ok) onShowToast('Prompt de imagen final copiado');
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
            onChange={(e) => onChangeRoom({ ...room, timeout_story: e.target.value })}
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
          onClick={() => onSaveRoomSettings({ is_public: !room.is_public })}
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
            onSaveRoomSettings({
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
  );
}
