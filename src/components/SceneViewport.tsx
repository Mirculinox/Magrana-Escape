import React, { useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Flashlight, Lock, Search, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';
import type { EscapeHotspot, EscapeScene, ExplorationMode, InventoryItem, ThemeSkin } from '../types/escape';
import { getSkin } from '../utils/skins';

interface SceneViewportProps {
  scene: EscapeScene;
  parentSceneTitle?: string | null;
  hotspots: EscapeHotspot[];
  solvedHotspotIds: string[];
  inventory: InventoryItem[];
  selectedItemId: string | null;
  explorationMode: ExplorationMode;
  skin: ThemeSkin;
  debugRevealAll?: boolean;
  onBackToParent?: () => void;
  onHotspotClick: (hotspot: EscapeHotspot) => void;
}

export default function SceneViewport({
  scene,
  parentSceneTitle,
  hotspots,
  solvedHotspotIds,
  inventory,
  selectedItemId,
  explorationMode,
  skin,
  debugRevealAll = false,
  onBackToParent,
  onHotspotClick,
}: SceneViewportProps) {
  const skinMeta = getSkin(skin);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });
  const [zoom, setZoom] = useState<number>(1);
  const [scanActive, setScanActive] = useState(false);
  const [scanCooldownUntil, setScanCooldownUntil] = useState(0);

  const solvedSet = new Set(solvedHotspotIds);
  const lightingCfg = scene.lighting_config || {};
  const lightsTurnedOn =
    Boolean(lightingCfg.lights_on_trigger_hotspot_id) &&
    solvedSet.has(lightingCfg.lights_on_trigger_hotspot_id!);

  const effectiveLighting = lightsTurnedOn ? 'normal' : scene.lighting_mode || 'normal';
  const isDarkMode = effectiveLighting === 'dark_flashlight';
  const isUvMode = effectiveLighting === 'uv_light';

  const requiredLightItem = lightingCfg.required_item_id || null;
  const hasLightItem =
    !requiredLightItem || inventory.some((it) => it.id === requiredLightItem);
  const rawRadius = Number(lightingCfg.radius_px);
  // Si viene del antiguo valor por defecto (~120-125px) o no está definido, usar un haz estrecho de 68px
  const baseRadius = !rawRadius || rawRadius >= 115 ? 68 : Math.max(45, Math.min(110, rawRadius));
  const beamRadius = hasLightItem ? baseRadius : 28;

  const altActive =
    Boolean(scene.alt_image_url && scene.alt_trigger_hotspot_id) &&
    solvedSet.has(scene.alt_trigger_hotspot_id!);
  const activeImageUrl = altActive ? scene.alt_image_url : scene.image_url;

  const updatePointerFromClient = (clientX: number, clientY: number, isTouch = false) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const xPx = clientX - rect.left;
    const yPx = clientY - rect.top - (isTouch ? 38 : 0);
    setPointer({
      x: Math.max(0, Math.min(rect.width, xPx)),
      y: Math.max(0, Math.min(rect.height, yPx)),
      active: true,
    });
  };

  const handleScanRoom = () => {
    const now = Date.now();
    if (now < scanCooldownUntil) return;
    setScanActive(true);
    setScanCooldownUntil(now + 15_000);
    setTimeout(() => setScanActive(false), 3200);
  };

  const darkOverlays = lightingCfg.dark_overlays || [];

  return (
    <div className="space-y-2.5">
      {/* Barra superior de escena (volver de sub-vista, controles de zoom, inspeccionar y linterna) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          {scene.parent_scene_id && onBackToParent && (
            <button
              type="button"
              onClick={onBackToParent}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Volver a {parentSceneTitle || 'la habitación'}</span>
            </button>
          )}
          <h2 className="text-sm sm:text-base font-black tracking-tight flex items-center gap-2">
            <span>{scene.title}</span>
            {isDarkMode && (
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40 inline-flex items-center gap-1">
                <Flashlight className="w-3 h-3" />
                {hasLightItem ? 'Sala a oscuras · Linterna activa' : 'Oscuridad total · Falta linterna'}
              </span>
            )}
            {isUvMode && (
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/40 inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                Luz UV activa
              </span>
            )}
            {lightsTurnedOn && scene.lighting_mode === 'dark_flashlight' && (
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                💡 ¡Luz restaurada!
              </span>
            )}
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          {explorationMode === 'guided' && !isDarkMode && (
            <button
              type="button"
              onClick={handleScanRoom}
              disabled={Date.now() < scanCooldownUntil}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
              title="Resalta brevemente los puntos interactivos de esta sala"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Inspeccionar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setZoom((z) => (z > 1 ? 1 : 1.35))}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
            title={zoom > 1 ? 'Restablecer zoom' : 'Acercar escena'}
          >
            {zoom > 1 ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {scene.narrative_text && (
        <p className="text-xs sm:text-sm opacity-85 leading-relaxed bg-black/25 border border-white/10 rounded-xl px-3.5 py-2.5">
          {scene.narrative_text}
        </p>
      )}

      {selectedItemId && (
        <div className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold">
          🎒 Objeto seleccionado: haz clic sobre un elemento de la escena para usarlo.
        </div>
      )}

      {/* Viewport 16:9 interactivo */}
      <div className={`${zoom > 1 ? 'overflow-auto' : 'overflow-hidden'} rounded-2xl border border-white/15 shadow-2xl bg-black`}>
        <div
          ref={containerRef}
          onMouseMove={(e) => updatePointerFromClient(e.clientX, e.clientY, false)}
          onMouseLeave={() => setPointer((p) => ({ ...p, active: false }))}
          onTouchStart={(e) => {
            if (e.touches[0]) updatePointerFromClient(e.touches[0].clientX, e.touches[0].clientY, true);
          }}
          onTouchMove={(e) => {
            if (e.touches[0]) updatePointerFromClient(e.touches[0].clientX, e.touches[0].clientY, true);
          }}
          style={{
            transform: zoom > 1 ? `scale(${zoom})` : undefined,
            transformOrigin: 'top left',
          }}
          className={`relative w-full aspect-video select-none overflow-hidden transition-transform duration-200 ${
            isDarkMode || isUvMode ? 'cursor-crosshair' : ''
          }`}
        >
          {/* Fondo de escena (imagen WebP o arquitectura estilizada por skin) */}
          {activeImageUrl ? (
            <img
              src={activeImageUrl}
              alt={scene.title}
              draggable={false}
              className="w-full h-full object-cover pointer-events-none"
            />
          ) : (
            <div className={`w-full h-full bg-gradient-to-br ${skinMeta.sceneFallbackBg} relative`}>
              {/* Cuadrícula arquitectónica sutil para escenas sin foto aún */}
              <div
                className="absolute inset-0 opacity-15 pointer-events-none"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)',
                  backgroundSize: '48px 48px',
                }}
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none opacity-20">
                <span className="text-7xl">{skinMeta.icon}</span>
                <span className="text-xs font-black uppercase tracking-[0.25em] mt-2">{scene.title}</span>
              </div>
            </div>
          )}

          {/* Hotspots interactivos (coordenadas en porcentaje 0..100%) */}
          {hotspots.map((hs) => {
            const isSolved = solvedSet.has(hs.id);
            const isInvisibleToStudent = Boolean(hs.public_config?.hide_hotspot_marker) && !debugRevealAll && !isSolved;
            const hasSticker = Boolean(hs.sticker_icon);
            const showHighlight =
              !isInvisibleToStudent && (debugRevealAll || scanActive || !activeImageUrl || hasSticker);
            const isLockedByPrereq =
              (hs.required_hotspot_ids || []).some((reqId) => !solvedSet.has(reqId));

            return (
              <button
                key={hs.id}
                type="button"
                onClick={() => onHotspotClick(hs)}
                style={{
                  left: `${hs.x}%`,
                  top: `${hs.y}%`,
                  width: `${hs.w}%`,
                  height: `${hs.h}%`,
                }}
                title={
                  !isInvisibleToStudent && (explorationMode === 'guided' || isSolved || debugRevealAll)
                    ? hs.title
                    : undefined
                }
                className={`absolute rounded-xl transition flex flex-col items-center justify-center gap-0.5 cursor-pointer group ${
                  isInvisibleToStudent
                    ? 'bg-transparent border border-transparent'
                    : showHighlight
                    ? isSolved
                      ? 'bg-emerald-500/20 border-2 border-emerald-400/70 hover:bg-emerald-500/30'
                      : scanActive
                      ? 'bg-amber-400/25 border-2 border-amber-300 animate-hotspot-pulse'
                      : 'bg-black/35 hover:bg-amber-500/25 border border-white/30 hover:border-amber-300 backdrop-blur-[1px]'
                    : 'bg-transparent hover:bg-amber-400/15 border border-transparent hover:border-amber-300/60'
                }`}
              >
                {!isInvisibleToStudent && hs.sticker_icon && (
                  <span className="text-xl sm:text-2xl drop-shadow-md leading-none">
                    {hs.sticker_icon}
                  </span>
                )}
                {!isInvisibleToStudent && (showHighlight || isSolved) && (
                  <span className="px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] sm:text-[11px] font-bold leading-tight max-w-full truncate">
                    {isSolved ? '✓ ' : isLockedByPrereq ? '🔒 ' : ''}
                    {hs.title}
                  </span>
                )}
                {!isInvisibleToStudent && isSolved && !showHighlight && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 drop-shadow" />
                )}
                {!isInvisibleToStudent && isLockedByPrereq && !showHighlight && (
                  <Lock className="w-3.5 h-3.5 text-amber-300/70 opacity-0 group-hover:opacity-100" />
                )}
              </button>
            );
          })}

          {/* Textos/pistas ocultas SOLO visibles dentro del haz de la linterna o luz UV */}
          {darkOverlays.length > 0 && (isDarkMode || isUvMode || debugRevealAll) && (
            <div
              className="absolute inset-0 pointer-events-none z-10"
              style={
                debugRevealAll
                  ? undefined
                  : pointer.active && hasLightItem
                  ? {
                      clipPath: `circle(${beamRadius}px at ${pointer.x}px ${pointer.y}px)`,
                      WebkitClipPath: `circle(${beamRadius}px at ${pointer.x}px ${pointer.y}px)`,
                    }
                  : {
                      clipPath: 'circle(0px at 0px 0px)',
                      WebkitClipPath: 'circle(0px at 0px 0px)',
                    }
              }
            >
              {darkOverlays.map((ov) => (
                <div
                  key={ov.id}
                  style={{
                    left: `${ov.x}%`,
                    top: `${ov.y}%`,
                    transform: `translate(-50%, -50%) rotate(${ov.rotation || 0}deg)`,
                    color: ov.color || (isUvMode ? '#e879f9' : '#fde047'),
                    fontSize: `${ov.fontSize || 18}px`,
                    textShadow: isUvMode
                      ? '0 0 12px rgba(232,121,249,0.95), 0 0 4px rgba(255,255,255,0.8)'
                      : '0 0 8px rgba(0,0,0,0.9)',
                  }}
                  className="absolute font-mono font-black tracking-wider whitespace-nowrap select-none"
                >
                  {ov.text}
                </div>
              ))}
            </div>
          )}

          {/* Capa de oscuridad con linterna interactiva */}
          {isDarkMode && !debugRevealAll && (
            <div
              className="absolute inset-0 pointer-events-none z-20 transition-opacity duration-500"
              style={{
                background: pointer.active
                  ? `radial-gradient(circle ${beamRadius}px at ${pointer.x}px ${pointer.y}px, rgba(255,248,220,0.04) 0%, rgba(2,6,23,0.28) 48%, rgba(2,6,23,0.95) 82%, rgba(2,6,23,0.995) 100%)`
                  : 'rgba(2, 6, 23, 0.992)',
              }}
            >
              {!pointer.active && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="px-4 py-2 rounded-2xl bg-black/80 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-2">
                    <Flashlight className="w-4 h-4 text-amber-400" />
                    <span>
                      {hasLightItem
                        ? 'Mueve el ratón (o arrastra el dedo) para iluminar la sala con tu linterna'
                        : 'Está todo a oscuras… busca una linterna en otra sala primero'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Haz violeta sutil en modo Luz UV */}
          {isUvMode && pointer.active && !debugRevealAll && (
            <div
              className="absolute inset-0 pointer-events-none z-20"
              style={{
                background: `radial-gradient(circle ${beamRadius}px at ${pointer.x}px ${pointer.y}px, rgba(192,38,211,0.22) 0%, rgba(88,28,135,0.12) 55%, rgba(15,23,42,0.55) 100%)`,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
