import type { EscapeHotspot, EscapeScene, RewardPayload } from '../types/escape';

export interface SecretLite {
  hotspot_id: string;
  solution_config?: Record<string, any>;
  reward_payload?: RewardPayload;
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  message: string;
  sceneId?: string;
  hotspotId?: string;
}

export interface GraphValidationReport {
  valid: boolean;
  reachableExit: boolean;
  reachableSceneCount: number;
  totalScenes: number;
  issues: ValidationIssue[];
}

/**
 * Validador automático del grafo del Escape Room (BFS con simulación de inventario y prerrequisitos).
 * Detecta soft-locks, ciclos imposibles, salidas inalcanzables y retos sin solución antes de entrar a clase.
 */
export function validateEscapeGraph(
  scenes: EscapeScene[],
  hotspots: EscapeHotspot[],
  secretsByHotspotId: Record<string, SecretLite>
): GraphValidationReport {
  const issues: ValidationIssue[] = [];

  if (scenes.length === 0) {
    return {
      valid: false,
      reachableExit: false,
      reachableSceneCount: 0,
      totalScenes: 0,
      issues: [{ level: 'error', message: 'El Escape Room no tiene ninguna habitación creada.' }],
    };
  }

  const startScene = scenes.find((s) => s.is_start && !s.parent_scene_id) || scenes.find((s) => !s.parent_scene_id) || scenes[0];
  const exitHotspots = hotspots.filter((h) => h.action_type === 'exit');

  if (exitHotspots.length === 0) {
    issues.push({
      level: 'error',
      message: 'Falta un hotspot de tipo «Salida Final (exit)» para poder completar el Escape Room.',
    });
  }

  // Verificar soluciones en retos
  for (const hs of hotspots) {
    if (hs.action_type === 'challenge' || hs.action_type === 'exit') {
      const sec = secretsByHotspotId[hs.id];
      const sol = sec?.solution_config || {};
      if (hs.challenge_type === 'numeric' && !String(sol.code || '').trim()) {
        issues.push({ level: 'error', message: `«${hs.title}» no tiene código numérico definido.`, sceneId: hs.scene_id, hotspotId: hs.id });
      } else if (hs.challenge_type === 'word' && (!Array.isArray(sol.accepted_words) || sol.accepted_words.length === 0)) {
        issues.push({ level: 'error', message: `«${hs.title}» no tiene palabras válidas configuradas.`, sceneId: hs.scene_id, hotspotId: hs.id });
      } else if (hs.challenge_type === 'quiz' && (!Array.isArray(sol.correct_indices) || sol.correct_indices.length === 0)) {
        issues.push({ level: 'error', message: `«${hs.title}» no tiene preguntas o respuestas correctas.`, sceneId: hs.scene_id, hotspotId: hs.id });
      } else if (hs.challenge_type === 'sequence' && (!Array.isArray(sol.sequence) || sol.sequence.length === 0)) {
        issues.push({ level: 'error', message: `«${hs.title}» no tiene secuencia configurada.`, sceneId: hs.scene_id, hotspotId: hs.id });
      } else if (hs.challenge_type === 'item' && !hs.required_item_id) {
        issues.push({ level: 'error', message: `«${hs.title}» es de tipo Objeto pero no indica qué objeto requiere.`, sceneId: hs.scene_id, hotspotId: hs.id });
      }
    }
    if ((hs.action_type === 'portal' || hs.action_type === 'collab_gate') && !hs.target_scene_id) {
      issues.push({ level: 'error', message: `El portal «${hs.title}» no apunta a ninguna habitación destino.`, sceneId: hs.scene_id, hotspotId: hs.id });
    }
  }

  // Simulación BFS de alcanzabilidad (punto fijo hasta que no se desbloquee nada nuevo)
  const reachableScenes = new Set<string>([startScene.id]);
  const ownedItems = new Set<string>();
  const solvedIds = new Set<string>();
  let progress = true;
  let guard = 0;

  while (progress && guard < 100) {
    progress = false;
    guard += 1;

    for (const hs of hotspots) {
      if (!reachableScenes.has(hs.scene_id)) continue;

      const prereqsOk = (hs.required_hotspot_ids || []).every((id) => solvedIds.has(id));
      const itemOk = !hs.required_item_id || ownedItems.has(hs.required_item_id);
      if (!prereqsOk || !itemOk) continue;

      if (!solvedIds.has(hs.id)) {
        solvedIds.add(hs.id);
        progress = true;
      }

      const grantItem = secretsByHotspotId[hs.id]?.reward_payload?.grant_item;
      if (grantItem?.id && !ownedItems.has(grantItem.id)) {
        ownedItems.add(grantItem.id);
        progress = true;
      }

      if ((hs.action_type === 'portal' || hs.action_type === 'collab_gate') && hs.target_scene_id) {
        if (!reachableScenes.has(hs.target_scene_id)) {
          reachableScenes.add(hs.target_scene_id);
          progress = true;
        }
      }
    }
  }

  const reachableExit = exitHotspots.some((ex) => solvedIds.has(ex.id));
  if (exitHotspots.length > 0 && !reachableExit) {
    issues.push({
      level: 'error',
      message: '¡Posible bloqueo (soft-lock)! Desde la habitación inicial no existe un camino resoluble hasta la Salida Final. Revisa objetos requeridos y prerrequisitos.',
    });
  }

  // Advertencias no bloqueantes
  for (const sc of scenes) {
    if (!reachableScenes.has(sc.id)) {
      issues.push({
        level: 'warning',
        message: `La escena «${sc.title}» no es accesible desde la habitación inicial (falta un portal hacia ella).`,
        sceneId: sc.id,
      });
    }
    if (!sc.image_url) {
      issues.push({
        level: 'warning',
        message: `La escena «${sc.title}» aún no tiene imagen (se mostrará el fondo temático por defecto).`,
        sceneId: sc.id,
      });
    }
  }

  const hasErrors = issues.some((i) => i.level === 'error');
  return {
    valid: !hasErrors && reachableExit,
    reachableExit,
    reachableSceneCount: reachableScenes.size,
    totalScenes: scenes.length,
    issues,
  };
}
