import { useEffect, useState } from 'react';
import type { TutorialVideoItem } from '@magrana/ui';

export type EscapeTutorialSection =
  | 'panel'
  | 'editor'
  | 'sessions'
  | 'student-play'
  | 'evaluation';

const CACHE_KEY = 'magrana_escape_tutorials_v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

const PORTAL_TUTORIALS_API = import.meta.env.VITE_PORTAL_URL
  ? `${String(import.meta.env.VITE_PORTAL_URL).replace(/\/$/, '')}/api/tutorials?app=escape&role=teacher`
  : 'https://magranaedu.com/api/tutorials?app=escape&role=teacher';

export const FALLBACK_ESCAPE_TUTORIALS: TutorialVideoItem[] = [
  {
    slug: 'escape_01_panel_carpetas_y_crear_con_ia',
    title: '01 · Panel principal, carpetas y Crear Escape Room con IA',
    description:
      'Recorrido por la barra lateral, botones de tarjetas, carpetas personalizadas y generación completa de Escape Rooms con IA desde temática o PDF.',
    app: 'escape',
    section: 'panel',
    duration_label: '1:22',
    youtube_url_es: 'https://youtu.be/YFOVfLCoZ0w',
    youtube_url_ca: '',
  },
  {
    slug: 'escape_02_editor_escenas_hotspots_y_retos',
    title: '02 · Editor de Escenas, Inspector de Hotspots paso a paso y Validador',
    description:
      'Habitaciones, Zooms, linterna/UV con textos ocultos, todas las casillas del Inspector de Hotspot (6 acciones y 12 retos) y Validador Anti Soft-Lock.',
    app: 'escape',
    section: 'editor',
    duration_label: '2:50',
    youtube_url_es: 'https://youtu.be/ItwEppj2bgI',
    youtube_url_ca: '',
  },
  {
    slug: 'escape_03_salas_mando_en_vivo_y_reactivar',
    title: '03 · Lanzar salas (Presencial vs Asíncrono), Sala de Mando y Reactivar',
    description:
      'Vincular Control y Edukard, modo Presencial vs. Asíncrono, Sala de Mando en directo, Vista Proyector y Reactivar sala desde el historial.',
    app: 'escape',
    section: 'sessions',
    duration_label: '1:16',
    youtube_url_es: 'https://youtu.be/kCDxtuYywYc',
    youtube_url_ca: '',
  },
  {
    slug: 'escape_04_experiencia_alumno_en_vivo',
    title: '04 · Así lo vive el alumnado: exploración, linterna, inventario y retos',
    description:
      'Experiencia real del estudiante: historia inicial, Inspeccionar, Inventario, zoom de detalle, habitación a oscuras con linterna y retos con pistas progresivas.',
    app: 'escape',
    section: 'student-play',
    duration_label: '1:14',
    youtube_url_es: 'https://youtu.be/Rv2draHeoXA',
    youtube_url_ca: '',
  },
  {
    slug: 'escape_05_evaluacion_minijuegos_y_comunidad',
    title: '05 · Evaluación, configurar calificación/penalización, Minijuegos y Comunidad',
    description:
      'Resultados con Magrana Control, configurar Evaluado/Manual/Formativo y penalización por fallo, los 8 Minijuegos Arcade y clonar en Comunidad.',
    app: 'escape',
    section: 'evaluation',
    duration_label: '1:29',
    youtube_url_es: 'https://youtu.be/3CsvUlp0UWc',
    youtube_url_ca: '',
  },
];

let memoryCache: { ts: number; items: TutorialVideoItem[] } | null = null;
let inflightPromise: Promise<TutorialVideoItem[]> | null = null;

function readSessionCache(): TutorialVideoItem[] | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts?: number; items?: TutorialVideoItem[] };
    if (!parsed?.ts || !Array.isArray(parsed.items)) return null;
    if (Date.now() - parsed.ts > CACHE_TTL_MS) return null;
    return parsed.items;
  } catch {
    return null;
  }
}

function writeSessionCache(items: TutorialVideoItem[]) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), items }));
  } catch {
    // ignore storage quota errors
  }
}

function hasAnyVideo(item: TutorialVideoItem): boolean {
  return Boolean(item?.youtube_url_es?.trim() || item?.youtube_url_ca?.trim());
}

async function fetchEscapeTutorials(): Promise<TutorialVideoItem[]> {
  if (memoryCache && Date.now() - memoryCache.ts <= CACHE_TTL_MS) {
    return memoryCache.items;
  }
  const cached = readSessionCache();
  if (cached && cached.length > 0) {
    memoryCache = { ts: Date.now(), items: cached };
    return cached;
  }
  if (inflightPromise) return inflightPromise;

  inflightPromise = fetch(PORTAL_TUTORIALS_API, { method: 'GET' })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { tutorials?: TutorialVideoItem[] };
      const items = Array.isArray(json?.tutorials)
        ? json.tutorials.filter(hasAnyVideo)
        : [];
      const finalItems = items.length > 0 ? items : FALLBACK_ESCAPE_TUTORIALS;
      memoryCache = { ts: Date.now(), items: finalItems };
      writeSessionCache(finalItems);
      return finalItems;
    })
    .catch(() => {
      memoryCache = { ts: Date.now(), items: FALLBACK_ESCAPE_TUTORIALS };
      return FALLBACK_ESCAPE_TUTORIALS;
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

export function useEscapeTutorials(): TutorialVideoItem[] {
  const [items, setItems] = useState<TutorialVideoItem[]>(
    () => memoryCache?.items || FALLBACK_ESCAPE_TUTORIALS
  );

  useEffect(() => {
    let active = true;
    fetchEscapeTutorials().then((list) => {
      if (active && list.length > 0) setItems(list);
    });
    return () => {
      active = false;
    };
  }, []);

  return items;
}
