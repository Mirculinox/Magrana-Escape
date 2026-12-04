import React, { useMemo, useState } from 'react';
import { Check, Copy, Sparkles, Upload, X } from 'lucide-react';
import { supabase } from '../utils/supabase';
import { THEME_SKINS } from '../utils/skins';
import { copyTextSafe } from '../utils/clipboard';
import { encodeMorse, normalizeClozeAnswer, shiftCaesar } from '../utils/cipher';
import type { ThemeSkin } from '../types/escape';

interface AiEscapeModalProps {
  teacherId: string;
  authorName: string;
  onClose: () => void;
  onCreated: (roomId: string) => void;
}

type ChallengeCountKey =
  | 'quiz'
  | 'numeric'
  | 'word'
  | 'cipher'
  | 'switches'
  | 'cloze'
  | 'buckets'
  | 'order_match'
  | 'sequence'
  | 'item'
  | 'minigame';

const CHALLENGE_COUNT_DEFS: Array<{ key: ChallengeCountKey; label: string; promptLabel: string }> = [
  { key: 'quiz', label: '📝 Test de temario', promptLabel: 'Test de temario ("quiz")' },
  { key: 'numeric', label: '🔢 Candado numérico', promptLabel: 'Candado numérico ("numeric")' },
  { key: 'word', label: '🔤 Palabra / Contraseña', promptLabel: 'Candado de palabra/contraseña ("word")' },
  { key: 'cipher', label: '🔐 Cifrado César/Morse', promptLabel: 'Cifrado César o Morse ("word" con public_config.cipher)' },
  { key: 'switches', label: '🎛️ Interruptores V/F', promptLabel: 'Panel de interruptores V/F ("sequence" con public_config.switches)' },
  { key: 'cloze', label: '📄 Texto con huecos', promptLabel: 'Texto con huecos ("order_match" con public_config.cloze)' },
  { key: 'buckets', label: '🗂️ Clasificador cubos', promptLabel: 'Clasificador en cubos ("order_match" con public_config.buckets)' },
  { key: 'order_match', label: '🧩 Ordenar / Emparejar', promptLabel: 'Ordenar pasos o emparejar ("order_match")' },
  { key: 'sequence', label: '🧭 Secuencia direccional', promptLabel: 'Secuencia direccional ("sequence")' },
  { key: 'item', label: '🔑 Objeto inventario', promptLabel: 'Uso de objeto de inventario ("item")' },
  { key: 'minigame', label: '🕹️ Minijuegos arcade', promptLabel: 'Minijuego arcade ("minigame")' },
];

function buildSuggestedCounts(targetTotal: number): Record<ChallengeCountKey, number> {
  const counts: Record<ChallengeCountKey, number> = {
    quiz: 0,
    numeric: 0,
    word: 0,
    cipher: 0,
    switches: 0,
    cloze: 0,
    buckets: 0,
    order_match: 0,
    sequence: 0,
    item: 0,
    minigame: 0,
  };
  const order: ChallengeCountKey[] = [
    'quiz',
    'numeric',
    'word',
    'minigame',
    'switches',
    'cloze',
    'cipher',
    'item',
    'buckets',
    'order_match',
    'quiz',
    'minigame',
    'numeric',
    'sequence',
  ];
  for (let i = 0; i < Math.max(1, targetTotal); i++) {
    const k = order[i % order.length];
    counts[k] += 1;
  }
  return counts;
}

export default function AiEscapeModal({
  teacherId,
  authorName,
  onClose,
  onCreated,
}: AiEscapeModalProps) {
  const [step, setStep] = useState<'prompt' | 'import'>('prompt');
  const [themeIdea, setThemeIdea] = useState('');
  const [subject, setSubject] = useState('');
  const [notes, setNotes] = useState('');
  const [skin, setSkin] = useState<ThemeSkin>('cyber');
  const [sceneCount, setSceneCount] = useState(3);
  const [timeLimit, setTimeLimit] = useState(45);
  const [includeDarkRoom, setIncludeDarkRoom] = useState(true);
  const [isCollaborative, setIsCollaborative] = useState(false);
  const [challengeCounts, setChallengeCounts] = useState<Record<ChallengeCountKey, number>>(() =>
    buildSuggestedCounts(8)
  );

  const totalSelectedChallenges = useMemo(
    () => Object.values(challengeCounts).reduce((acc, n) => acc + n, 0),
    [challengeCounts]
  );

  const suggestedMin = Math.max(2, Math.round(timeLimit / 6.5));
  const suggestedMax = Math.max(suggestedMin + 1, Math.round(timeLimit / 4.8));

  const [copied, setCopied] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const generatedPrompt = useMemo(() => {
    const breakdownLines = CHALLENGE_COUNT_DEFS.filter((d) => (challengeCounts[d.key] || 0) > 0)
      .map((d) => `  * ${challengeCounts[d.key]} × ${d.promptLabel}`)
      .join('\n');

    return `Actúa como un diseñador experto de Escape Rooms educativos y pedagogía gamificada.
Crea un Escape Room completo y 100% resoluble en formato JSON estricto (SIN texto fuera del bloque JSON) siguiendo estas indicaciones:

DATOS DEL DOCENTE:
- Asignatura / Módulo: ${subject.trim() || 'General'}
- Piel visual: ${skin}
- Habitaciones principales: EXACTAMENTE ${sceneCount} habitaciones principales (los zooms o sub-vistas con parent_temp_id NO cuentan dentro de este número; añade zooms solo cuando la historia o algún objeto detallado lo necesite).
- Duración orientativa: ${timeLimit} minutos
- Incluir al menos 1 habitación a oscuras con linterna (lighting_mode: "dark_flashlight" + dark_overlays): ${includeDarkRoom ? 'SÍ' : 'NO'}
- Modo colaborativo por roles (collab_mode: "roles" con 2-3 roles y fragmentos): ${isCollaborative ? 'SÍ' : 'NO'}

PRUEBAS SOLICITADAS (TOTAL: ${totalSelectedChallenges} pruebas repartidas entre las ${sceneCount} habitaciones):
${breakdownLines || '  * Reparte pruebas variadas de temario de forma equilibrada.'}
(Para los minijuegos arcade usa minigame_kind en ["dino_jump","wire_connect","simon_says","lockpick","memory_flash","virus_dodge","wave_tuner","pipe_flow"]).

HISTORIA, TEMÁTICA Y REPARTO DE CONCEPTOS POR SALAS (RESPETA FIELMENTE ESTA ESTRUCTURA):
"""
${themeIdea.trim() || 'Aventura educativa de misterio repartida de forma equilibrada entre las salas.'}
"""

CONTENIDOS / APUNTES DEL TEMARIO A INTEGRAR EN LOS ENIGMAS:
"""
${notes.trim() || '(Crea retos educativos coherentes con la asignatura indicada)'}
"""

REGLAS DE ORO:
1. Cada reto de temario debe OBLIGAR A PENSAR: combina variedad de mecánicas: preguntas tipo test ("quiz"), candados de palabra ("word"), cifrados César/Morse ("word" con public_config.cipher), candados numéricos ("numeric"), interruptores Verdadero/Falso ("sequence" con public_config.switches), secuencias direccionales ("sequence"), texto con huecos ("order_match" con public_config.cloze), clasificador en cubos ("order_match" con public_config.buckets), ordenar/emparejar ("order_match"), mapa de calor sobre imagen ("order_match" con public_config.image_target) y objetos de inventario ("item").
2. Verifica que NO haya bloqueos imposibles (soft-locks): todo objeto requerido debe poderse conseguir ANTES de necesitarlo, y toda escena debe tener portal de ida y vuelta.
3. Incluye SIEMPRE un "image_prompt" en inglés o español para cada escena (composición frontal 16:9, sin texto legible, situando claramente los objetos interactivos a izquierda/centro/derecha).
4. PISTAS SIN SPOILERS (MUY IMPORTANTE): Incluye 1-2 pistas progresivas en "hints" para cada reto, pero PROHIBIDO dar la respuesta literal, la palabra clave o el código numérico en las pistas. Nivel 1 = orientación muy sutil (dónde mirar o qué tema recordar). Nivel 2 = ayuda metodológica o pista parcial (fórmula, relación o primer paso), NUNCA la solución final.
5. CIERRE DE LA HISTORIA: Escribe un "victory_story" completo (3-4 frases narrativas que cierren la trama de forma satisfactoria) e incluye un "victory_image_prompt" para ilustrar la escena/diapositiva final al escapar.

DEVUELVE EXACTAMENTE ESTA ESTRUCTURA JSON:
{
  "title": "Título atractivo",
  "subject": "${subject.trim() || 'Asignatura'}",
  "description": "Resumen breve",
  "theme_skin": "${skin}",
  "intro_story": "Historia inicial inmersiva",
  "victory_story": "Narración completa del desenlace final al escapar (3-4 frases)",
  "victory_image_prompt": "Frontal 16:9 celebratory closing scene illustrating how the story ends, dramatic lighting, no text",
  "timeout_story": "Mensaje si se acaba el tiempo",
  "time_limit_minutes": ${timeLimit},
  "collab_mode": "${isCollaborative ? 'roles' : 'none'}",
  "collab_config": { "roles": [], "gate_threshold_pct": 100, "reveal_fragments_globally": false },
  "scenes": [
    {
      "temp_id": "s1",
      "parent_temp_id": null,
      "role_key": null,
      "title": "Habitación 1 · ...",
      "narrative_text": "Descripción breve al entrar",
      "image_prompt": "Frontal 16:9 scene of ... with [object A] on the left, [object B] in center, [door] on right, dramatic lighting, no text",
      "lighting_mode": "normal",
      "lighting_config": { "radius_px": 68, "required_item_id": null, "lights_on_trigger_temp_id": null, "dark_overlays": [] },
      "is_start": true
    }
  ],
  "hotspots": [
    {
      "temp_id": "h1",
      "scene_temp_id": "s1",
      "title": "Nombre del objeto",
      "x": 15, "y": 55, "w": 18, "h": 22,
      "sticker_icon": "🔦",
      "action_type": "pickup|clue|challenge|portal|collab_gate|exit",
      "challenge_type": "null | numeric | word | quiz | item | sequence | order_match | minigame",
      "target_scene_temp_id": null,
      "required_item_id": null,
      "required_hotspot_temp_ids": [],
      "public_config": {},
      "solution_config": {},
      "hints": [{ "level": 1, "text": "Pista sutil..." }],
      "reward_payload": { "message": "...", "clue_text": "...", "grant_item": { "id": "item_1", "name": "...", "icon": "🔑", "description": "..." } }
    }
  ]
}

FORMATOS EXACTOS SEGÚN challenge_type (ÚSALOS TAL CUAL):
- "quiz" (test, 4 opciones por pregunta y varía la posición correcta 0/1/2/3 en correct_indices para que no sea siempre la primera): public_config: { "prompt": "Responde para desbloquear", "questions": [{ "id": "q1", "question": "¿Pregunta?", "options": ["Opción A", "Opción B", "Opción C", "Opción D"] }] }, solution_config: { "correct_indices": [2] }
- "numeric" (candado numérico): public_config: { "prompt": "...", "digits": 4 }, solution_config: { "code": "4827" }
- "word" (contraseña/palabra): public_config: { "prompt": "..." }, solution_config: { "accepted_words": ["mitocondria", "mitocondrias"] }
- "word" + cifrado César o Morse (cipher): public_config: { "prompt": "Decodifica el mensaje interceptado", "cipher": { "mode": "caesar", "encoded_text": "PLWRFRQGULD", "hint_shift": "Desplazamiento +3" } }, solution_config: { "accepted_words": ["mitocondria"] } (para Morse usa "mode": "morse" y "encoded_text": "... --- ...")
- "sequence" (direccional): public_config: { "prompt": "...", "sequence_mode": "directions", "sequence_length": 4 }, solution_config: { "sequence": ["U","R","D","L"] }
- "sequence" + interruptores V/F (switches): public_config: { "prompt": "Activa ON (V) o OFF (F) según cada afirmación", "switches": [{ "id": "sw1", "label": "Afirmación verdadera" }, { "id": "sw2", "label": "Afirmación falsa" }, { "id": "sw3", "label": "Otra verdadera" }] }, solution_config: { "sequence": ["1", "0", "1"] }
- "order_match" (ordenar pasos): public_config: { "prompt": "Ordena los pasos correctamente", "order_match": { "mode": "order", "items": [{ "id": "p1", "label": "Paso 1" }, { "id": "p2", "label": "Paso 2" }, { "id": "p3", "label": "Paso 3" }] } }, solution_config: { "expected": ["p1", "p2", "p3"] }
- "order_match" (emparejar): public_config: { "prompt": "Empareja cada concepto", "order_match": { "mode": "match", "items": [{ "id": "l1", "label": "Concepto A" }, { "id": "l2", "label": "Concepto B" }], "right_items": [{ "id": "r1", "label": "Definición A" }, { "id": "r2", "label": "Definición B" }] } }, solution_config: { "expected": { "l1": "r1", "l2": "r2" } }
- "order_match" + texto con huecos (cloze): public_config: { "prompt": "Completa el texto", "cloze": { "text_template": "La {{0}} produce energía y el {{1}} guarda el ADN.", "blanks": [{ "id": "b0" }, { "id": "b1", "options": ["nucleo", "ribosoma", "vacuola"] }] } }, solution_config: { "expected": ["mitocondria", "nucleo"] } (respuestas en minúsculas sin tildes)
- "order_match" + clasificador en cubos (buckets): public_config: { "prompt": "Clasifica cada elemento en su categoría", "buckets": { "categories": [{ "id": "c1", "label": "Categoría A" }, { "id": "c2", "label": "Categoría B" }], "cards": [{ "id": "k1", "label": "Tarjeta 1" }, { "id": "k2", "label": "Tarjeta 2" }] } }, solution_config: { "expected": { "k1": "c1", "k2": "c2" } }
- "order_match" + zona en imagen (image_target): public_config: { "prompt": "Toca la zona correcta", "image_target": { "image_url": "", "zones": [{ "id": "target_1", "label": "Zona correcta", "x": 40, "y": 40, "w": 18, "h": 18 }], "show_zones": false } }, solution_config: { "expected": "target_1" }
- "item" (usar objeto del inventario): PON "required_item_id": "item_1" EN EL HOTSPOT, public_config: { "prompt": "Usa el objeto adecuado" }, solution_config: { "required_item_id": "item_1" }
- "minigame": public_config: { "prompt": "...", "minigame_kind": "dino_jump | wire_connect | simon_says | lockpick | memory_flash | virus_dodge | wave_tuner | pipe_flow", "minigame_difficulty": "normal" }, solution_config: {}`;
  }, [themeIdea, subject, notes, skin, sceneCount, timeLimit, includeDarkRoom, isCollaborative, challengeCounts, totalSelectedChallenges]);

  const handleCopyPrompt = async () => {
    const ok = await copyTextSafe(generatedPrompt);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      window.prompt('Copia manualmente el prompt para la IA:', generatedPrompt);
    }
  };

  const handleImportJson = async () => {
    setImportError(null);
    setImporting(true);
    try {
      // Limpiar bloques markdown ```json ... ```
      const cleaned = jsonInput
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      const parsed = JSON.parse(cleaned);
      if (!parsed?.title || !Array.isArray(parsed?.scenes) || parsed.scenes.length === 0) {
        throw new Error('El JSON debe incluir "title" y al menos una escena en "scenes".');
      }

      // 1. Crear Escape Room
      const { data: roomRow, error: roomErr } = await supabase
        .from('escape_rooms')
        .insert({
          teacher_id: teacherId,
          title: String(parsed.title).trim(),
          subject: String(parsed.subject || subject || '').trim(),
          description: String(parsed.description || '').trim(),
          theme_skin: THEME_SKINS[parsed.theme_skin as ThemeSkin] ? parsed.theme_skin : skin,
          intro_story: String(parsed.intro_story || '').trim(),
          victory_story: String(parsed.victory_story || '¡Habéis escapado!').trim(),
          timeout_story: String(parsed.timeout_story || 'El tiempo se agotó.').trim(),
          time_limit_minutes: Math.max(0, Number(parsed.time_limit_minutes) || timeLimit),
          grading_config: {
            max_score: 10,
            escape_bonus: 1,
            hint_penalty_points: 0,
            error_penalty_points: 0.25,
            hint_penalty_seconds: 0,
            wrong_attempt_cooldown_after: 3,
            cooldown_seconds: 20,
            grade_minigames: false,
            victory_image_prompt: parsed.victory_image_prompt ? String(parsed.victory_image_prompt) : null,
          },
          collab_mode: parsed.collab_mode === 'roles' || parsed.collab_mode === 'class_gates' ? parsed.collab_mode : 'none',
          collab_config: parsed.collab_config || { roles: [], gate_threshold_pct: 100, reveal_fragments_globally: false },
          author_name: authorName,
        })
        .select()
        .single();

      if (roomErr || !roomRow) throw new Error(roomErr?.message || 'Error al crear el Escape Room');

      // 2. Generar UUIDs para escenas y hotspots para resolver referencias cruzadas
      const sceneUuidByTemp = new Map<string, string>();
      for (const sc of parsed.scenes) {
        sceneUuidByTemp.set(String(sc.temp_id || sc.id || Math.random()), crypto.randomUUID());
      }
      const hsUuidByTemp = new Map<string, string>();
      const rawHotspots = Array.isArray(parsed.hotspots) ? parsed.hotspots : [];
      for (const hs of rawHotspots) {
        hsUuidByTemp.set(String(hs.temp_id || hs.id || Math.random()), crypto.randomUUID());
      }

      // 3. Insertar escenas (primero principales, luego sub-vistas para respetar FK parent_scene_id)
      const sceneRows = parsed.scenes.map((sc: any, idx: number) => {
        const tempId = String(sc.temp_id || sc.id);
        const realId = sceneUuidByTemp.get(tempId)!;
        const parentRealId = sc.parent_temp_id ? sceneUuidByTemp.get(String(sc.parent_temp_id)) || null : null;
        const lCfg = sc.lighting_config || {};
        const lightsOnId = lCfg.lights_on_trigger_temp_id
          ? hsUuidByTemp.get(String(lCfg.lights_on_trigger_temp_id)) || null
          : null;

        return {
          id: realId,
          room_id: roomRow.id,
          parent_scene_id: parentRealId,
          role_key: sc.role_key || null,
          title: String(sc.title || `Escena ${idx + 1}`),
          narrative_text: String(sc.narrative_text || ''),
          image_prompt: sc.image_prompt ? String(sc.image_prompt) : null,
          lighting_mode:
            sc.lighting_mode === 'dark_flashlight' || sc.lighting_mode === 'uv_light'
              ? sc.lighting_mode
              : 'normal',
          lighting_config: {
            radius_px: Number(lCfg.radius_px) && Number(lCfg.radius_px) < 115 ? Number(lCfg.radius_px) : 68,
            required_item_id: lCfg.required_item_id || null,
            lights_on_trigger_hotspot_id: lightsOnId,
            dark_overlays: Array.isArray(lCfg.dark_overlays) ? lCfg.dark_overlays : [],
          },
          is_start: Boolean(sc.is_start) || idx === 0,
          order_index: idx,
        };
      });

      // Insertar padres primero y luego hijos
      const parentScenes = sceneRows.filter((s: any) => !s.parent_scene_id);
      const childScenes = sceneRows.filter((s: any) => Boolean(s.parent_scene_id));
      if (parentScenes.length > 0) {
        const { error: scErr } = await supabase.from('escape_scenes').insert(parentScenes);
        if (scErr) throw new Error(scErr.message);
      }
      if (childScenes.length > 0) {
        const { error: chErr } = await supabase.from('escape_scenes').insert(childScenes);
        if (chErr) throw new Error(chErr.message);
      }

      // 4. Insertar hotspots públicos + tabla secreta separada
      const fallbackSceneId = sceneRows[0]?.id;
      const hotspotRows: any[] = [];
      const secretRows: any[] = [];

      rawHotspots.forEach((hs: any, idx: number) => {
        const tempId = String(hs.temp_id || hs.id);
        const realId = hsUuidByTemp.get(tempId)!;
        const sceneId = sceneUuidByTemp.get(String(hs.scene_temp_id || hs.scene_id)) || fallbackSceneId;
        const targetSceneId = hs.target_scene_temp_id
          ? sceneUuidByTemp.get(String(hs.target_scene_temp_id)) || null
          : null;
        const reqIds = Array.isArray(hs.required_hotspot_temp_ids)
          ? hs.required_hotspot_temp_ids
              .map((tid: string) => hsUuidByTemp.get(String(tid)))
              .filter(Boolean)
          : [];
        const hintsArr = Array.isArray(hs.hints) ? hs.hints : [];

        // Normalizar action_type y challenge_type para tolerar sinónimos generados por la IA
        const actionType = ['clue', 'pickup', 'challenge', 'portal', 'collab_gate', 'exit'].includes(hs.action_type)
          ? hs.action_type
          : 'clue';
        const pubCfg: Record<string, any> = { ...(hs.public_config || {}) };
        const solCfg: Record<string, any> = { ...(hs.solution_config || {}) };

        const rawCt = String(hs.challenge_type || '').trim().toLowerCase();
        let challengeType: string | null = null;
        if (['numeric', 'word', 'quiz', 'item', 'sequence', 'order_match', 'minigame'].includes(rawCt)) {
          challengeType = rawCt;
        } else if (['cipher', 'caesar', 'cesar', 'morse', 'cifrado', 'decodificador'].includes(rawCt) || pubCfg.cipher) {
          challengeType = 'word';
        } else if (['switches', 'switch', 'true_false', 'vf', 'interruptores', 'verdadero_falso'].includes(rawCt) || Array.isArray(pubCfg.switches)) {
          challengeType = 'sequence';
        } else if (
          ['cloze', 'fill_blanks', 'blanks', 'huecos', 'buckets', 'classify', 'categories', 'clasificar', 'cubos', 'image_target', 'heatmap', 'hotspot_image'].includes(rawCt) ||
          pubCfg.cloze ||
          pubCfg.buckets ||
          pubCfg.image_target
        ) {
          challengeType = 'order_match';
        } else if (
          ['test', 'multiple_choice', 'mcq', 'trivia', 'question', 'questions', 'cuestionario'].includes(rawCt) ||
          Array.isArray(pubCfg.questions) ||
          Array.isArray(pubCfg.options)
        ) {
          challengeType = 'quiz';
        } else if (['text', 'password', 'string', 'keyword', 'palabra', 'contrasena', 'contraseña'].includes(rawCt)) {
          challengeType = 'word';
        } else if (['number', 'pin', 'code', 'padlock', 'numerico', 'numérico'].includes(rawCt)) {
          challengeType = 'numeric';
        } else if (['directional', 'directions', 'arrows', 'direccional'].includes(rawCt)) {
          challengeType = 'sequence';
        } else if (['order', 'sort', 'match', 'ordering', 'ordenar'].includes(rawCt)) {
          challengeType = 'order_match';
        } else if (['object', 'key', 'inventory', 'objeto'].includes(rawCt)) {
          challengeType = 'item';
        } else if (pubCfg.minigame_kind) {
          challengeType = 'minigame';
        } else if (actionType === 'challenge' || actionType === 'exit') {
          challengeType = 'numeric';
        }

        // Normalizar estructura interna según tipo de reto
        if (challengeType === 'quiz') {
          if (!Array.isArray(pubCfg.questions) && Array.isArray(pubCfg.options)) {
            pubCfg.questions = [
              {
                id: 'q1',
                question: String(
                  pubCfg.question ||
                    pubCfg.text ||
                    pubCfg.enunciado ||
                    pubCfg.pregunta ||
                    pubCfg.prompt ||
                    hs.question ||
                    hs.title ||
                    'Pregunta'
                ),
                options: pubCfg.options.map(String),
              },
            ];
          }
          if (Array.isArray(pubCfg.questions)) {
            pubCfg.questions = pubCfg.questions.map((q: any, qIdx: number) => ({
              id: String(q?.id || `q${qIdx + 1}`),
              question: String(
                q?.question ||
                  q?.text ||
                  q?.enunciado ||
                  q?.pregunta ||
                  q?.statement ||
                  q?.prompt ||
                  q?.title ||
                  `Pregunta ${qIdx + 1}`
              ),
              options: Array.isArray(q?.options) ? q.options.map(String) : ['Opción A', 'Opción B', 'Opción C', 'Opción D'],
            }));
          }
          if (!Array.isArray(solCfg.correct_indices)) {
            if (typeof solCfg.correct_index === 'number') {
              solCfg.correct_indices = [solCfg.correct_index];
            } else if (typeof solCfg.answer === 'number') {
              solCfg.correct_indices = [solCfg.answer];
            } else if (typeof solCfg.correct_answer === 'string' && Array.isArray(pubCfg.questions?.[0]?.options)) {
              const found = pubCfg.questions[0].options.findIndex(
                (o: string) => o.trim().toLowerCase() === solCfg.correct_answer.trim().toLowerCase()
              );
              solCfg.correct_indices = [found >= 0 ? found : 0];
            } else {
              solCfg.correct_indices = (pubCfg.questions || [0]).map(() => 0);
            }
          }
        } else if (challengeType === 'numeric') {
          const rawCode = String(solCfg.code ?? solCfg.pin ?? solCfg.answer ?? solCfg.solution ?? '').replace(/\D/g, '');
          if (rawCode) {
            solCfg.code = rawCode;
            if (!pubCfg.digits) pubCfg.digits = Math.max(3, rawCode.length);
          }
        } else if (challengeType === 'word') {
          if (!Array.isArray(solCfg.accepted_words)) {
            if (Array.isArray(solCfg.words)) {
              solCfg.accepted_words = solCfg.words.map(String);
            } else {
              const single = solCfg.word ?? solCfg.password ?? solCfg.answer ?? solCfg.solution ?? solCfg.code;
              if (single) solCfg.accepted_words = [String(single)];
            }
          }
          if (pubCfg.cipher || ['cipher', 'caesar', 'cesar', 'morse', 'cifrado', 'decodificador'].includes(rawCt)) {
            const rawCipher = pubCfg.cipher || {};
            const mode: 'caesar' | 'morse' =
              rawCipher.mode === 'morse' || rawCt === 'morse' ? 'morse' : 'caesar';
            const firstWord = Array.isArray(solCfg.accepted_words) ? String(solCfg.accepted_words[0] || '') : '';
            const encodedText =
              String(rawCipher.encoded_text || rawCipher.ciphertext || '').trim() ||
              (firstWord
                ? mode === 'morse'
                  ? encodeMorse(firstWord)
                  : shiftCaesar(firstWord.toUpperCase(), 3)
                : '');
            pubCfg.cipher = {
              mode,
              encoded_text: encodedText,
              ...(rawCipher.hint_shift ? { hint_shift: String(rawCipher.hint_shift) } : {}),
            };
          }
        } else if (challengeType === 'sequence') {
          if (Array.isArray(pubCfg.switches) && pubCfg.switches.length > 0) {
            pubCfg.switches = pubCfg.switches.slice(0, 6).map((sw: any, i: number) =>
              typeof sw === 'string'
                ? { id: `sw${i + 1}`, label: sw }
                : { id: String(sw?.id || `sw${i + 1}`), label: String(sw?.label || sw?.text || sw?.statement || `Afirmación ${i + 1}`) }
            );
            const rawSeq = Array.isArray(solCfg.sequence)
              ? solCfg.sequence
              : Array.isArray(solCfg.answers)
              ? solCfg.answers
              : pubCfg.switches.map(() => '1');
            solCfg.sequence = pubCfg.switches.map((_: any, i: number) => {
              const v = rawSeq[i];
              if (v === true || v === 1) return '1';
              const s = String(v ?? '').trim().toLowerCase();
              return ['1', 'true', 'v', 'on', 'verdadero', 'si', 'sí'].includes(s) ? '1' : '0';
            });
          } else {
            const dirMap: Record<string, string> = {
              u: 'U', up: 'U', arriba: 'U', n: 'U', '↑': 'U',
              d: 'D', down: 'D', abajo: 'D', s: 'D', '↓': 'D',
              l: 'L', left: 'L', izquierda: 'L', w: 'L', o: 'L', '←': 'L',
              r: 'R', right: 'R', derecha: 'R', e: 'R', '→': 'R',
            };
            const rawSeq = solCfg.sequence ?? solCfg.directions ?? solCfg.answer ?? [];
            const rawArr = Array.isArray(rawSeq) ? rawSeq : String(rawSeq).split(/[,\s-]+/);
            const normSeq = rawArr
              .map((tok: any) => {
                const s = String(tok || '').trim();
                return dirMap[s.toLowerCase()] || s;
              })
              .filter(Boolean);
            if (normSeq.length > 0) {
              solCfg.sequence = normSeq;
              if (!pubCfg.sequence_mode) pubCfg.sequence_mode = 'directions';
              pubCfg.sequence_length = normSeq.length;
            }
          }
        } else if (challengeType === 'order_match') {
          if (pubCfg.image_target) {
            const rawZones = Array.isArray(pubCfg.image_target.zones) ? pubCfg.image_target.zones : [];
            const normZones = rawZones.length > 0
              ? rawZones.map((z: any, i: number) => ({
                  id: String(z?.id || `target_${i + 1}`),
                  label: z?.label ? String(z.label) : `Zona ${i + 1}`,
                  x: Number(z?.x) || 40,
                  y: Number(z?.y) || 40,
                  w: Number(z?.w) || 18,
                  h: Number(z?.h) || 18,
                }))
              : [{ id: 'target_1', label: 'Zona correcta', x: 40, y: 40, w: 18, h: 18 }];
            pubCfg.image_target = {
              image_url: String(pubCfg.image_target.image_url || ''),
              zones: normZones,
              show_zones: Boolean(pubCfg.image_target.show_zones),
            };
            if (!solCfg.expected) solCfg.expected = normZones[0].id;
          } else if (pubCfg.cloze) {
            const tpl = String(pubCfg.cloze.text_template || pubCfg.cloze.template || '');
            const rawExp = Array.isArray(solCfg.expected)
              ? solCfg.expected
              : Array.isArray(solCfg.answers)
              ? solCfg.answers
              : [];
            const normExp = rawExp.map((v: any) => normalizeClozeAnswer(String(v || '')));
            const rawBlanks = Array.isArray(pubCfg.cloze.blanks) ? pubCfg.cloze.blanks : [];
            const blankCount = Math.max(rawBlanks.length, normExp.length);
            pubCfg.cloze = {
              text_template: tpl,
              blanks: Array.from({ length: blankCount }).map((_, i) => {
                const b = rawBlanks[i];
                return {
                  id: String(b?.id || `b${i}`),
                  ...(Array.isArray(b?.options) && b.options.length > 0 ? { options: b.options.map(String) } : {}),
                };
              }),
            };
            solCfg.expected = normExp;
          } else if (pubCfg.buckets) {
            const rawCats = Array.isArray(pubCfg.buckets.categories) ? pubCfg.buckets.categories : [];
            const normCats = rawCats.map((c: any, i: number) =>
              typeof c === 'string'
                ? { id: `cat_${i + 1}`, label: c }
                : { id: String(c?.id || `cat_${i + 1}`), label: String(c?.label || c?.name || `Categoría ${i + 1}`) }
            );
            const rawCards = Array.isArray(pubCfg.buckets.cards) ? pubCfg.buckets.cards : [];
            const normCards = rawCards.map((c: any, i: number) =>
              typeof c === 'string'
                ? { id: `card_${i + 1}`, label: c }
                : { id: String(c?.id || `card_${i + 1}`), label: String(c?.label || c?.text || `Tarjeta ${i + 1}`) }
            );
            pubCfg.buckets = { categories: normCats, cards: normCards };
            const resolveCatId = (rawVal: any): string => {
              const s = String(rawVal || '').trim();
              const byId = normCats.find((c: any) => c.id === s);
              if (byId) return byId.id;
              const byLabel = normCats.find((c: any) => c.label.trim().toLowerCase() === s.toLowerCase());
              return byLabel ? byLabel.id : s;
            };
            if (solCfg.expected && typeof solCfg.expected === 'object' && !Array.isArray(solCfg.expected)) {
              const cleaned: Record<string, string> = {};
              for (const [k, v] of Object.entries(solCfg.expected)) {
                cleaned[String(k)] = resolveCatId(v);
              }
              solCfg.expected = cleaned;
            } else {
              const autoMap: Record<string, string> = {};
              rawCards.forEach((rawCard: any, i: number) => {
                const cardId = normCards[i]?.id;
                if (!cardId || normCats.length === 0) return;
                const inlineCat = rawCard?.category_id ?? rawCard?.bucket_id ?? rawCard?.category;
                autoMap[cardId] = inlineCat ? resolveCatId(inlineCat) : normCats[i % normCats.length].id;
              });
              solCfg.expected = autoMap;
            }
          } else {
            // Normalizar tanto public_config.order_match como formatos simplificados (items: string[] + correct_order)
            const omRaw = pubCfg.order_match || {};
            const rawItems = Array.isArray(omRaw.items)
              ? omRaw.items
              : Array.isArray(pubCfg.items)
              ? pubCfg.items
              : [];
            const normItems = rawItems.map((it: any, i: number) =>
              typeof it === 'string'
                ? { id: `i${i + 1}`, label: it }
                : { id: String(it?.id || `i${i + 1}`), label: String(it?.label || it?.text || it?.name || `Paso ${i + 1}`) }
            );
            const rawRight = Array.isArray(omRaw.right_items)
              ? omRaw.right_items
              : Array.isArray(pubCfg.right_items)
              ? pubCfg.right_items
              : [];
            const normRight = rawRight.map((it: any, i: number) =>
              typeof it === 'string'
                ? { id: `r${i + 1}`, label: it }
                : { id: String(it?.id || `r${i + 1}`), label: String(it?.label || it?.text || it?.name || `Pareja ${i + 1}`) }
            );
            const mode: 'order' | 'match' =
              omRaw.mode === 'match' || pubCfg.mode === 'match' || normRight.length > 0 ? 'match' : 'order';

            pubCfg.order_match = {
              mode,
              items: normItems,
              ...(mode === 'match' ? { right_items: normRight } : {}),
            };

            if (solCfg.expected === undefined || solCfg.expected === null) {
              if (mode === 'order') {
                const rawOrder = Array.isArray(solCfg.correct_order)
                  ? solCfg.correct_order
                  : Array.isArray(solCfg.order)
                  ? solCfg.order
                  : normItems.map((_: any, i: number) => i);
                solCfg.expected = rawOrder.map((entry: any) => {
                  if (typeof entry === 'number' && normItems[entry]) return normItems[entry].id;
                  const byId = normItems.find((x: any) => x.id === String(entry));
                  if (byId) return byId.id;
                  const byLabel = normItems.find((x: any) => x.label.toLowerCase() === String(entry).toLowerCase());
                  return byLabel ? byLabel.id : String(entry);
                });
              } else {
                const pairs = solCfg.pairs || solCfg.matches || {};
                if (Object.keys(pairs).length > 0) {
                  solCfg.expected = pairs;
                } else {
                  const autoMap: Record<string, string> = {};
                  normItems.forEach((l: any, i: number) => {
                    if (normRight[i]) autoMap[l.id] = normRight[i].id;
                  });
                  solCfg.expected = autoMap;
                }
              }
            }
          }
        } else if (challengeType === 'minigame') {
          const rawKind = String(pubCfg.minigame_kind || solCfg.minigame_kind || hs.minigame_kind || '').toLowerCase();
          const validKinds = ['dino_jump', 'wire_connect', 'simon_says', 'lockpick', 'memory_flash', 'virus_dodge', 'wave_tuner', 'pipe_flow'];
          if (validKinds.includes(rawKind)) {
            pubCfg.minigame_kind = rawKind;
          } else if (rawKind.includes('wire') || rawKind.includes('cable')) {
            pubCfg.minigame_kind = 'wire_connect';
          } else if (rawKind.includes('simon')) {
            pubCfg.minigame_kind = 'simon_says';
          } else if (rawKind.includes('lock') || rawKind.includes('ganz')) {
            pubCfg.minigame_kind = 'lockpick';
          } else if (rawKind.includes('mem')) {
            pubCfg.minigame_kind = 'memory_flash';
          } else if (rawKind.includes('virus') || rawKind.includes('dodge')) {
            pubCfg.minigame_kind = 'virus_dodge';
          } else if (rawKind.includes('wave') || rawKind.includes('tuner') || rawKind.includes('signal') || rawKind.includes('sinton') || rawKind.includes('onda')) {
            pubCfg.minigame_kind = 'wave_tuner';
          } else if (rawKind.includes('pipe') || rawKind.includes('flow') || rawKind.includes('tuber') || rawKind.includes('circuit')) {
            pubCfg.minigame_kind = 'pipe_flow';
          } else {
            pubCfg.minigame_kind = 'dino_jump';
          }
          if (!pubCfg.minigame_difficulty) pubCfg.minigame_difficulty = 'normal';
        }

        const resolvedRequiredItemId =
          hs.required_item_id || solCfg.required_item_id || pubCfg.required_item_id || null;
        if (challengeType === 'item' && resolvedRequiredItemId) {
          solCfg.required_item_id = String(resolvedRequiredItemId);
        }

        hotspotRows.push({
          id: realId,
          room_id: roomRow.id,
          scene_id: sceneId,
          title: String(hs.title || `Elemento ${idx + 1}`),
          x: Math.max(2, Math.min(88, Number(hs.x) || 20 + ((idx * 17) % 60))),
          y: Math.max(2, Math.min(84, Number(hs.y) || 25 + ((idx * 19) % 50))),
          w: Math.max(8, Math.min(40, Number(hs.w) || 18)),
          h: Math.max(8, Math.min(40, Number(hs.h) || 20)),
          sticker_icon: hs.sticker_icon || null,
          action_type: actionType,
          challenge_type: challengeType,
          target_scene_id: targetSceneId,
          required_item_id: resolvedRequiredItemId ? String(resolvedRequiredItemId) : null,
          consume_required_item: Boolean(hs.consume_required_item),
          required_hotspot_ids: reqIds,
          collab_gate_key: hs.collab_gate_key || null,
          public_config: pubCfg,
          hint_count: hintsArr.length,
          order_index: idx,
        });

        secretRows.push({
          hotspot_id: realId,
          room_id: roomRow.id,
          teacher_id: teacherId,
          solution_config: solCfg,
          hints: hintsArr,
          reward_payload: hs.reward_payload || {},
        });
      });

      if (hotspotRows.length > 0) {
        const { error: hsErr } = await supabase.from('escape_hotspots').insert(hotspotRows);
        if (hsErr) throw new Error(hsErr.message);
      }
      if (secretRows.length > 0) {
        const { error: secErr } = await supabase.from('escape_hotspot_secrets').insert(secretRows);
        if (secErr) throw new Error(secErr.message);
      }

      onCreated(roomRow.id);
    } catch (err: any) {
      setImportError(err?.message || 'Error al importar el JSON');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="magrana-modal max-w-3xl w-full max-h-[90vh] overflow-y-auto rounded-3xl p-6 space-y-5 animate-fade-in"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#78350F] dark:text-amber-400" />
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Asistente IA · Crear Escape Room</h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Pega tus apuntes y tu historia → copia el prompt → pega el JSON generado y tendrás el Escape Room listo.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-[#EBE3DA] dark:bg-slate-800 hover:bg-[#D9CEC3] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setStep('prompt')}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
              step === 'prompt'
                ? 'bg-[#78350F] text-white shadow-sm'
                : 'bg-[#EBE3DA] dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            1. Configurar y copiar Prompt
          </button>
          <button
            type="button"
            onClick={() => setStep('import')}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
              step === 'import'
                ? 'bg-[#15803D] text-white shadow-sm'
                : 'bg-[#EBE3DA] dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            2. Pegar JSON e Importar
          </button>
        </div>

        {step === 'prompt' ? (
          <div className="space-y-4">
            <label className="block space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
              <span>Asignatura / Módulo</span>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ej. Redes Locales · 1.º SMR"
                className="magrana-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </label>

            <label className="block space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
              <span>Historia, temática y reparto de conceptos a lo largo de la aventura</span>
              <textarea
                rows={4}
                value={themeIdea}
                onChange={(e) => setThemeIdea(e.target.value)}
                placeholder="Describe la historia y cómo quieres repartir el temario entre salas. Ej: Un apagón bloquea el laboratorio; en la Sala 1 repasan direcciones IP (test + candado numérico), en la Sala 2 (a oscuras con linterna) buscan la máscara de subred oculta, y en la Sala 3 superan los cables y abren la salida con la contraseña final..."
                className="magrana-input w-full px-3.5 py-2.5 rounded-xl text-xs leading-relaxed"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>Piel visual</span>
                <select
                  value={skin}
                  onChange={(e) => setSkin(e.target.value as ThemeSkin)}
                  className="magrana-input w-full px-3 py-2 rounded-xl text-xs"
                >
                  {Object.values(THEME_SKINS).map((sk) => (
                    <option key={sk.id} value={sk.id}>
                      {sk.icon} {sk.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>Habitaciones (sin zooms)</span>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={sceneCount}
                  onChange={(e) => setSceneCount(Math.max(1, Math.min(8, Number(e.target.value) || 3)))}
                  className="magrana-input w-full px-3 py-2 rounded-xl text-xs font-bold"
                />
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>Tiempo de clase (min)</span>
                <input
                  type="number"
                  min={15}
                  max={120}
                  step={5}
                  value={timeLimit}
                  onChange={(e) => setTimeLimit(Math.max(15, Math.min(120, Number(e.target.value) || 45)))}
                  className="magrana-input w-full px-3 py-2 rounded-xl text-xs font-bold"
                />
              </label>
            </div>

            {/* Selector visual de tipos y número de pruebas + sugerencia según tiempo */}
            <div className="rounded-2xl border border-[#D9CEC3] dark:border-slate-700 bg-[#FAF6F2] dark:bg-slate-900/60 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Tipos y número de pruebas ({totalSelectedChallenges} seleccionadas)
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    Sugerido para <strong>{timeLimit} min</strong>: entre{' '}
                    <strong className="text-[#78350F] dark:text-amber-300">
                      {suggestedMin} y {suggestedMax} pruebas
                    </strong>
                    . Los zooms se crearán automáticamente según necesidad.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setChallengeCounts(buildSuggestedCounts(Math.round((suggestedMin + suggestedMax) / 2)))}
                  className="px-3 py-1.5 rounded-xl bg-[#78350F]/10 hover:bg-[#78350F]/20 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-[#78350F] dark:text-amber-300 text-[11px] font-extrabold cursor-pointer transition"
                >
                  ✨ Aplicar sugerencia ({Math.round((suggestedMin + suggestedMax) / 2)})
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {CHALLENGE_COUNT_DEFS.map((item) => {
                  const val = challengeCounts[item.key] || 0;
                  return (
                    <div
                      key={item.key}
                      className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs transition ${
                        val > 0
                          ? 'bg-white dark:bg-slate-800 border-[#78350F]/45 dark:border-amber-400/40'
                          : 'bg-white/50 dark:bg-slate-900/40 border-[#D9CEC3]/70 dark:border-slate-800 opacity-75'
                      }`}
                    >
                      <span className="font-bold text-slate-800 dark:text-slate-200 truncate">{item.label}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setChallengeCounts((prev) => ({
                              ...prev,
                              [item.key]: Math.max(0, (prev[item.key] || 0) - 1),
                            }))
                          }
                          className="w-6 h-6 rounded-lg bg-[#EBE3DA] dark:bg-slate-700 hover:bg-[#D9CEC3] dark:hover:bg-slate-600 text-slate-800 dark:text-white font-black cursor-pointer"
                        >
                          −
                        </button>
                        <span className="w-5 text-center font-mono font-extrabold text-slate-900 dark:text-white">
                          {val}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setChallengeCounts((prev) => ({
                              ...prev,
                              [item.key]: Math.min(6, (prev[item.key] || 0) + 1),
                            }))
                          }
                          className="w-6 h-6 rounded-lg bg-[#78350F] hover:bg-[#5C280B] text-white font-black cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-700 dark:text-slate-200">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDarkRoom}
                  onChange={(e) => setIncludeDarkRoom(e.target.checked)}
                  className="w-4 h-4 accent-[#78350F]"
                />
                <span>🔦 Incluir sala a oscuras con linterna</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isCollaborative}
                  onChange={(e) => setIsCollaborative(e.target.checked)}
                  className="w-4 h-4 accent-[#78350F]"
                />
                <span>🤝 Modo colaborativo por equipos/ramas</span>
              </label>
            </div>

            <label className="block space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
              <span>Apuntes / Contenidos del temario</span>
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Pega aquí el resumen del tema, conceptos clave, fórmulas o procesos que deben repasar..."
                className="magrana-input w-full px-3.5 py-2.5 rounded-xl text-xs"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="px-5 py-2.5 rounded-xl bg-[#78350F] hover:bg-[#5C280B] text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer shadow-sm"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? '¡Prompt copiado! Pégalo en Gemini o ChatGPT' : 'Copiar Prompt para IA'}</span>
              </button>
              <button
                type="button"
                onClick={() => setStep('import')}
                className="px-4 py-2.5 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-[#EBE3DA]/70 dark:bg-slate-800 hover:bg-[#EBE3DA] dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs cursor-pointer"
              >
                Ya tengo el JSON → Importar
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <textarea
              rows={11}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='Pega aquí el JSON devuelto por la IA ({ "title": ..., "scenes": [...], "hotspots": [...] })'
              className="magrana-input w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
            />
            {importError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-200 text-xs font-bold">
                ⚠️ {importError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStep('prompt')}
                className="px-4 py-2 rounded-xl border border-[#D9CEC3] dark:border-slate-700 bg-[#EBE3DA]/70 dark:bg-slate-800 text-slate-800 dark:text-white text-xs font-bold cursor-pointer"
              >
                ← Volver al prompt
              </button>
              <button
                type="button"
                disabled={importing || !jsonInput.trim()}
                onClick={handleImportJson}
                className="px-5 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] disabled:opacity-40 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer shadow-sm"
              >
                <Upload className="w-4 h-4" />
                <span>{importing ? 'Importando...' : 'Importar Escape Room'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
