-- ============================================================================
-- Magrana Escape v1 — Esquema completo, RLS Anti-F12 y RPCs SECURITY DEFINER
-- ============================================================================
-- Compatible con el proyecto Supabase de Magrana (prefijo escape_* aislado).
-- Idempotente: puede ejecutarse de forma segura varias veces.
-- ============================================================================

-- 0. Utilidad pura SQL para normalizar texto en español (sin depender de extensiones)
CREATE OR REPLACE FUNCTION public.escape_normalize_text(p_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(
    translate(
      lower(trim(COALESCE(p_text, ''))),
      'áàäâéèëêíìïîóòöôúùüûñç',
      'aaaaeeeeiiiioooouuuunc'
    ),
    '\s+',
    ' ',
    'g'
  );
$$;

-- 1. Escape Rooms (plantilla del docente)
CREATE TABLE IF NOT EXISTS public.escape_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL,
  title TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  theme_skin TEXT NOT NULL DEFAULT 'mystery'
    CHECK (theme_skin IN ('lab', 'cyber', 'mystery', 'scifi', 'adventure', 'custom')),
  accent_color TEXT NOT NULL DEFAULT '#d97706',
  intro_story TEXT NOT NULL DEFAULT '',
  victory_story TEXT NOT NULL DEFAULT '',
  timeout_story TEXT NOT NULL DEFAULT '',
  time_limit_minutes INTEGER NOT NULL DEFAULT 45 CHECK (time_limit_minutes >= 0),
  exploration_mode TEXT NOT NULL DEFAULT 'guided' CHECK (exploration_mode IN ('guided', 'detective')),
  allow_pairs BOOLEAN NOT NULL DEFAULT TRUE,
  collab_mode TEXT NOT NULL DEFAULT 'none' CHECK (collab_mode IN ('none', 'roles', 'class_gates')),
  collab_config JSONB NOT NULL DEFAULT '{
    "roles": [],
    "gate_threshold_pct": 100,
    "reveal_fragments_globally": false
  }'::jsonb,
  grading_mode TEXT NOT NULL DEFAULT 'graded' CHECK (grading_mode IN ('graded', 'fun')),
  grading_config JSONB NOT NULL DEFAULT '{
    "max_score": 10,
    "escape_bonus": 1.0,
    "hint_penalty_points": 0,
    "error_penalty_points": 0.25,
    "hint_penalty_seconds": 0,
    "wrong_attempt_cooldown_after": 3,
    "cooldown_seconds": 20,
    "grade_minigames": false
  }'::jsonb,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  tags TEXT[] NOT NULL DEFAULT '{}',
  author_name TEXT NOT NULL DEFAULT '',
  downloads_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escape_rooms_teacher ON public.escape_rooms(teacher_id);
CREATE INDEX IF NOT EXISTS idx_escape_rooms_public ON public.escape_rooms(is_public) WHERE is_public = TRUE;

-- 2. Escenas (habitaciones principales + sub-vistas/zooms + iluminación oscura/UV)
CREATE TABLE IF NOT EXISTS public.escape_scenes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.escape_rooms(id) ON DELETE CASCADE,
  parent_scene_id UUID NULL REFERENCES public.escape_scenes(id) ON DELETE CASCADE,
  role_key TEXT NULL,
  title TEXT NOT NULL,
  narrative_text TEXT NOT NULL DEFAULT '',
  image_url TEXT NULL,
  alt_image_url TEXT NULL,
  alt_trigger_hotspot_id UUID NULL,
  image_prompt TEXT NULL,
  lighting_mode TEXT NOT NULL DEFAULT 'normal'
    CHECK (lighting_mode IN ('normal', 'dark_flashlight', 'uv_light')),
  lighting_config JSONB NOT NULL DEFAULT '{
    "radius_px": 115,
    "required_item_id": null,
    "lights_on_trigger_hotspot_id": null,
    "dark_overlays": []
  }'::jsonb,
  is_start BOOLEAN NOT NULL DEFAULT FALSE,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escape_scenes_room ON public.escape_scenes(room_id, order_index);

-- 3. Hotspots públicos (sin soluciones — lectura permitida al alumno en sesión activa)
CREATE TABLE IF NOT EXISTS public.escape_hotspots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.escape_rooms(id) ON DELETE CASCADE,
  scene_id UUID NOT NULL REFERENCES public.escape_scenes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  x NUMERIC(5,2) NOT NULL DEFAULT 50,
  y NUMERIC(5,2) NOT NULL DEFAULT 50,
  w NUMERIC(5,2) NOT NULL DEFAULT 12,
  h NUMERIC(5,2) NOT NULL DEFAULT 12,
  sticker_icon TEXT NULL,
  action_type TEXT NOT NULL
    CHECK (action_type IN ('clue', 'pickup', 'challenge', 'portal', 'collab_gate', 'exit')),
  challenge_type TEXT NULL
    CHECK (challenge_type IS NULL OR challenge_type IN ('numeric', 'word', 'quiz', 'item', 'sequence', 'order_match', 'minigame')),
  target_scene_id UUID NULL REFERENCES public.escape_scenes(id) ON DELETE SET NULL,
  required_item_id TEXT NULL,
  consume_required_item BOOLEAN NOT NULL DEFAULT FALSE,
  required_hotspot_ids UUID[] NOT NULL DEFAULT '{}',
  collab_gate_key TEXT NULL,
  public_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  hint_count INTEGER NOT NULL DEFAULT 0,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escape_hotspots_scene ON public.escape_hotspots(scene_id, order_index);
CREATE INDEX IF NOT EXISTS idx_escape_hotspots_room ON public.escape_hotspots(room_id);

-- 4. Secretos de Hotspots (RLS ESTRICTA: SOLO docente propietario; invisible para alumnos)
CREATE TABLE IF NOT EXISTS public.escape_hotspot_secrets (
  hotspot_id UUID PRIMARY KEY REFERENCES public.escape_hotspots(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.escape_rooms(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL,
  solution_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  hints JSONB NOT NULL DEFAULT '[]'::jsonb,
  reward_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escape_secrets_room ON public.escape_hotspot_secrets(room_id);

-- 5. Sesiones en vivo lanzadas en clase
CREATE TABLE IF NOT EXISTS public.escape_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.escape_rooms(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL,
  pin_code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  magrana_class_id TEXT NULL,
  edukard_room_id UUID NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('waiting', 'active', 'paused', 'finished')),
  extra_seconds INTEGER NOT NULL DEFAULT 0,
  global_hint TEXT NULL,
  collab_state JSONB NOT NULL DEFAULT '{
    "unlocked_gates": [],
    "fragments": {},
    "forced_roles": []
  }'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paused_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escape_sessions_teacher ON public.escape_sessions(teacher_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_escape_sessions_pin ON public.escape_sessions(pin_code);

-- 6. Partidas individuales o en pareja
CREATE TABLE IF NOT EXISTS public.escape_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.escape_sessions(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.escape_rooms(id) ON DELETE CASCADE,
  run_key TEXT NOT NULL,
  team_name TEXT NOT NULL,
  assigned_role_key TEXT NULL,
  members JSONB NOT NULL DEFAULT '[]'::jsonb,
  current_scene_id UUID NULL,
  inventory JSONB NOT NULL DEFAULT '[]'::jsonb,
  solved_hotspot_ids UUID[] NOT NULL DEFAULT '{}',
  inspected_hotspot_ids UUID[] NOT NULL DEFAULT '{}',
  unlocked_rewards JSONB NOT NULL DEFAULT '{}'::jsonb,
  unlocked_hints JSONB NOT NULL DEFAULT '{}'::jsonb,
  hints_used_count INTEGER NOT NULL DEFAULT 0,
  wrong_attempts_count INTEGER NOT NULL DEFAULT 0,
  wrong_streak JSONB NOT NULL DEFAULT '{}'::jsonb,
  minigame_fails JSONB NOT NULL DEFAULT '{}'::jsonb,
  cooldown_until JSONB NOT NULL DEFAULT '{}'::jsonb,
  penalty_seconds INTEGER NOT NULL DEFAULT 0,
  elapsed_seconds INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'escaped', 'timeout')),
  score NUMERIC(4,2) NULL,
  edukard_rewarded BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, run_key)
);

CREATE INDEX IF NOT EXISTS idx_escape_runs_session ON public.escape_runs(session_id);

-- 7. Registro de intentos (analítica pedagógica + detector de chivatazos)
CREATE TABLE IF NOT EXISTS public.escape_attempt_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.escape_sessions(id) ON DELETE CASCADE,
  run_id UUID NOT NULL REFERENCES public.escape_runs(id) ON DELETE CASCADE,
  hotspot_id UUID NOT NULL REFERENCES public.escape_hotspots(id) ON DELETE CASCADE,
  challenge_type TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL,
  suspect_shortcut BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_summary TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escape_logs_session ON public.escape_attempt_logs(session_id, created_at DESC);

-- ============================================================================
-- RLS (Row Level Security) — Anti-F12 estricto
-- ============================================================================
ALTER TABLE public.escape_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escape_scenes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escape_hotspots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escape_hotspot_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escape_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escape_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escape_attempt_logs ENABLE ROW LEVEL SECURITY;

-- escape_rooms: lectura pública para salas públicas o activas en sesión; escritura solo docente dueño
DROP POLICY IF EXISTS "escape_rooms_select" ON public.escape_rooms;
CREATE POLICY "escape_rooms_select" ON public.escape_rooms FOR SELECT USING (
  is_public = TRUE
  OR teacher_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.escape_sessions s WHERE s.room_id = escape_rooms.id)
);

DROP POLICY IF EXISTS "escape_rooms_write" ON public.escape_rooms;
CREATE POLICY "escape_rooms_write" ON public.escape_rooms FOR ALL
  USING (teacher_id = auth.uid())
  WITH CHECK (teacher_id = auth.uid());

-- escape_scenes: lectura para salas visibles; escritura solo docente dueño
DROP POLICY IF EXISTS "escape_scenes_select" ON public.escape_scenes;
CREATE POLICY "escape_scenes_select" ON public.escape_scenes FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.escape_rooms r
    WHERE r.id = escape_scenes.room_id
      AND (r.is_public = TRUE OR r.teacher_id = auth.uid()
           OR EXISTS (SELECT 1 FROM public.escape_sessions s WHERE s.room_id = r.id))
  )
);

DROP POLICY IF EXISTS "escape_scenes_write" ON public.escape_scenes;
CREATE POLICY "escape_scenes_write" ON public.escape_scenes FOR ALL
  USING (EXISTS (SELECT 1 FROM public.escape_rooms r WHERE r.id = escape_scenes.room_id AND r.teacher_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.escape_rooms r WHERE r.id = escape_scenes.room_id AND r.teacher_id = auth.uid()));

-- escape_hotspots: igual que scenes (SOLO datos públicos, nunca soluciones)
DROP POLICY IF EXISTS "escape_hotspots_select" ON public.escape_hotspots;
CREATE POLICY "escape_hotspots_select" ON public.escape_hotspots FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.escape_rooms r
    WHERE r.id = escape_hotspots.room_id
      AND (r.is_public = TRUE OR r.teacher_id = auth.uid()
           OR EXISTS (SELECT 1 FROM public.escape_sessions s WHERE s.room_id = r.id))
  )
);

DROP POLICY IF EXISTS "escape_hotspots_write" ON public.escape_hotspots;
CREATE POLICY "escape_hotspots_write" ON public.escape_hotspots FOR ALL
  USING (EXISTS (SELECT 1 FROM public.escape_rooms r WHERE r.id = escape_hotspots.room_id AND r.teacher_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.escape_rooms r WHERE r.id = escape_hotspots.room_id AND r.teacher_id = auth.uid()));

-- escape_hotspot_secrets: BLINDADA — NINGÚN alumno puede hacer SELECT directo
DROP POLICY IF EXISTS "escape_secrets_owner_only" ON public.escape_hotspot_secrets;
CREATE POLICY "escape_secrets_owner_only" ON public.escape_hotspot_secrets FOR ALL
  USING (teacher_id = auth.uid())
  WITH CHECK (teacher_id = auth.uid());

-- escape_sessions: lectura pública por PIN; escritura solo docente dueño
DROP POLICY IF EXISTS "escape_sessions_select" ON public.escape_sessions;
CREATE POLICY "escape_sessions_select" ON public.escape_sessions FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "escape_sessions_write" ON public.escape_sessions;
CREATE POLICY "escape_sessions_write" ON public.escape_sessions FOR ALL
  USING (teacher_id = auth.uid())
  WITH CHECK (teacher_id = auth.uid());

-- escape_runs: lectura por sesión; mutaciones sensibles vía RPC SECURITY DEFINER
DROP POLICY IF EXISTS "escape_runs_select" ON public.escape_runs;
CREATE POLICY "escape_runs_select" ON public.escape_runs FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "escape_runs_teacher_write" ON public.escape_runs;
CREATE POLICY "escape_runs_teacher_write" ON public.escape_runs FOR ALL
  USING (EXISTS (SELECT 1 FROM public.escape_sessions s WHERE s.id = escape_runs.session_id AND s.teacher_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.escape_sessions s WHERE s.id = escape_runs.session_id AND s.teacher_id = auth.uid()));

-- escape_attempt_logs: solo el docente dueño de la sesión lee los logs analíticos
DROP POLICY IF EXISTS "escape_logs_teacher_select" ON public.escape_attempt_logs;
CREATE POLICY "escape_logs_teacher_select" ON public.escape_attempt_logs FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.escape_sessions s WHERE s.id = escape_attempt_logs.session_id AND s.teacher_id = auth.uid()));

-- ============================================================================
-- RPC 1: Unirse o reanudar partida (soporta individual, pareja y reparto de ramas)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.escape_join_session(
  p_pin_code TEXT,
  p_run_key TEXT,
  p_team_name TEXT,
  p_members JSONB DEFAULT '[]'::jsonb,
  p_preferred_role TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.escape_sessions;
  v_room public.escape_rooms;
  v_run public.escape_runs;
  v_role_key TEXT := NULL;
  v_start_scene_id UUID;
  v_roles JSONB;
  v_role_item JSONB;
  v_best_role TEXT := NULL;
  v_best_count INTEGER := 999999;
  v_cnt INTEGER;
BEGIN
  SELECT * INTO v_session
  FROM public.escape_sessions
  WHERE UPPER(pin_code) = UPPER(TRIM(COALESCE(p_pin_code, '')))
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe ninguna sesión activa con el PIN %', p_pin_code;
  END IF;

  IF v_session.status = 'finished' THEN
    RAISE EXCEPTION 'Esta sesión de Escape Room ya ha finalizado';
  END IF;

  SELECT * INTO v_room FROM public.escape_rooms WHERE id = v_session.room_id;

  -- Buscar partida existente (reanudación tras F5 o al día siguiente)
  SELECT * INTO v_run
  FROM public.escape_runs
  WHERE session_id = v_session.id AND run_key = TRIM(p_run_key)
  LIMIT 1;

  IF NOT FOUND THEN
    -- Si el Escape Room es colaborativo por roles, asignar rama equilibrada
    IF v_room.collab_mode = 'roles' THEN
      v_roles := COALESCE(v_room.collab_config -> 'roles', '[]'::jsonb);
      IF jsonb_array_length(v_roles) > 0 THEN
        IF p_preferred_role IS NOT NULL AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(v_roles) elem WHERE elem ->> 'key' = p_preferred_role
        ) THEN
          v_role_key := p_preferred_role;
        ELSE
          FOR v_role_item IN SELECT * FROM jsonb_array_elements(v_roles) LOOP
            SELECT COUNT(*) INTO v_cnt
            FROM public.escape_runs
            WHERE session_id = v_session.id AND assigned_role_key = (v_role_item ->> 'key');
            IF v_cnt < v_best_count THEN
              v_best_count := v_cnt;
              v_best_role := v_role_item ->> 'key';
            END IF;
          END LOOP;
          v_role_key := v_best_role;
        END IF;
      END IF;
    END IF;

    -- Escena inicial para ese rol (o escena inicial común)
    SELECT id INTO v_start_scene_id
    FROM public.escape_scenes
    WHERE room_id = v_room.id
      AND parent_scene_id IS NULL
      AND (v_role_key IS NULL OR role_key = v_role_key OR role_key IS NULL)
    ORDER BY
      (CASE WHEN role_key = v_role_key THEN 0 ELSE 1 END),
      (CASE WHEN is_start THEN 0 ELSE 1 END),
      order_index ASC
    LIMIT 1;

    INSERT INTO public.escape_runs (
      session_id, room_id, run_key, team_name, assigned_role_key,
      members, current_scene_id
    )
    VALUES (
      v_session.id,
      v_room.id,
      TRIM(p_run_key),
      COALESCE(NULLIF(TRIM(p_team_name), ''), 'Equipo'),
      v_role_key,
      COALESCE(p_members, '[]'::jsonb),
      v_start_scene_id
    )
    RETURNING * INTO v_run;
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'session', to_jsonb(v_session),
    'room', to_jsonb(v_room),
    'run', to_jsonb(v_run)
  );
END;
$$;

-- ============================================================================
-- RPC 2: Inspeccionar hotspot sin reto (clue / pickup / portal / collab_gate)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.escape_inspect_hotspot(
  p_run_id UUID,
  p_hotspot_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_run public.escape_runs;
  v_session public.escape_sessions;
  v_hs public.escape_hotspots;
  v_secret public.escape_hotspot_secrets;
  v_req_id UUID;
  v_has_item BOOLEAN := FALSE;
  v_new_inv JSONB;
  v_grant_item JSONB;
  v_reward JSONB;
  v_gate_unlocked BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_run FROM public.escape_runs WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Partida no encontrada'; END IF;

  SELECT * INTO v_session FROM public.escape_sessions WHERE id = v_run.session_id;
  IF v_session.status = 'paused' THEN
    RETURN jsonb_build_object('ok', FALSE, 'paused', TRUE, 'message', 'La sesión está en pausa por el docente.');
  END IF;

  SELECT * INTO v_hs FROM public.escape_hotspots WHERE id = p_hotspot_id AND room_id = v_run.room_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Elemento no encontrado'; END IF;

  -- Comprobar prerrequisitos de hotspots previos
  IF array_length(v_hs.required_hotspot_ids, 1) > 0 THEN
    FOREACH v_req_id IN ARRAY v_hs.required_hotspot_ids LOOP
      IF NOT (v_req_id = ANY(v_run.solved_hotspot_ids)) THEN
        RETURN jsonb_build_object(
          'ok', FALSE,
          'locked', TRUE,
          'message', COALESCE(v_hs.public_config ->> 'locked_message', 'Todavía falta resolver algo antes de acceder aquí.')
        );
      END IF;
    END LOOP;
  END IF;

  -- Comprobar compuerta colaborativa si aplica
  IF v_hs.action_type = 'collab_gate' AND v_hs.collab_gate_key IS NOT NULL THEN
    v_gate_unlocked := COALESCE(v_session.collab_state -> 'unlocked_gates', '[]'::jsonb) ? v_hs.collab_gate_key;
    IF NOT v_gate_unlocked THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'locked', TRUE,
        'collab_waiting', TRUE,
        'message', COALESCE(v_hs.public_config ->> 'locked_message', 'Esperando a que los demás equipos desbloqueen esta compuerta colaborativa.')
      );
    END IF;
  END IF;

  -- Comprobar objeto requerido del inventario
  IF v_hs.required_item_id IS NOT NULL AND TRIM(v_hs.required_item_id) <> '' THEN
    SELECT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_run.inventory) it
      WHERE it ->> 'id' = v_hs.required_item_id
    ) INTO v_has_item;

    IF NOT v_has_item THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'locked', TRUE,
        'needs_item', v_hs.required_item_id,
        'message', COALESCE(v_hs.public_config ->> 'locked_message', 'Necesitas un objeto concreto de tu inventario para interactuar aquí.')
      );
    END IF;
  END IF;

  SELECT * INTO v_secret FROM public.escape_hotspot_secrets WHERE hotspot_id = v_hs.id;
  v_reward := COALESCE(v_secret.reward_payload, '{}'::jsonb);
  v_new_inv := v_run.inventory;

  -- Añadir objeto al inventario si es pickup o si reward trae grant_item (sin duplicar)
  v_grant_item := v_reward -> 'grant_item';
  IF v_grant_item IS NOT NULL AND (v_grant_item ->> 'id') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_new_inv) it
      WHERE it ->> 'id' = (v_grant_item ->> 'id')
    ) THEN
      v_new_inv := v_new_inv || jsonb_build_array(v_grant_item);
    END IF;
  END IF;

  -- Consumir objeto requerido si corresponde
  IF v_hs.consume_required_item AND v_hs.required_item_id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(it), '[]'::jsonb) INTO v_new_inv
    FROM jsonb_array_elements(v_new_inv) it
    WHERE it ->> 'id' <> v_hs.required_item_id;
  END IF;

  UPDATE public.escape_runs
  SET
    inventory = v_new_inv,
    inspected_hotspot_ids = CASE
      WHEN p_hotspot_id = ANY(inspected_hotspot_ids) THEN inspected_hotspot_ids
      ELSE array_append(inspected_hotspot_ids, p_hotspot_id)
    END,
    solved_hotspot_ids = CASE
      WHEN v_hs.action_type IN ('pickup', 'clue') AND NOT (p_hotspot_id = ANY(solved_hotspot_ids))
      THEN array_append(solved_hotspot_ids, p_hotspot_id)
      ELSE solved_hotspot_ids
    END,
    unlocked_rewards = unlocked_rewards || jsonb_build_object(p_hotspot_id::TEXT, v_reward),
    current_scene_id = CASE
      WHEN v_hs.action_type IN ('portal', 'collab_gate') AND v_hs.target_scene_id IS NOT NULL
      THEN v_hs.target_scene_id
      ELSE current_scene_id
    END,
    updated_at = NOW()
  WHERE id = v_run.id
  RETURNING * INTO v_run;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'reward', v_reward,
    'target_scene_id', v_hs.target_scene_id,
    'run', to_jsonb(v_run)
  );
END;
$$;

-- ============================================================================
-- RPC 3: Validar reto/candado/minijuego en servidor (Anti-F12 + Cooldown + Nota)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.escape_attempt_challenge(
  p_run_id UUID,
  p_hotspot_id UUID,
  p_answer JSONB DEFAULT '{}'::jsonb,
  p_used_item_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_run public.escape_runs;
  v_session public.escape_sessions;
  v_room public.escape_rooms;
  v_hs public.escape_hotspots;
  v_secret public.escape_hotspot_secrets;
  v_sol JSONB;
  v_reward JSONB;
  v_is_correct BOOLEAN := FALSE;
  v_cooldown_str TEXT;
  v_cooldown_ts TIMESTAMPTZ;
  v_streak INTEGER := 0;
  v_cooldown_after INTEGER;
  v_cooldown_sec INTEGER;
  v_next_cooldown TIMESTAMPTZ;
  v_new_inv JSONB;
  v_grant_item JSONB;
  v_frag JSONB;
  v_expected_code TEXT;
  v_sub_code TEXT;
  v_sub_norm TEXT;
  v_word_elem TEXT;
  v_q_answers JSONB;
  v_q_correct JSONB;
  v_q_len INTEGER;
  v_q_hits INTEGER := 0;
  v_q_min INTEGER;
  i INTEGER;
  v_suspect BOOLEAN := FALSE;
  v_total_eval INTEGER;
  v_solved_eval INTEGER;
  v_max_score NUMERIC;
  v_bonus NUMERIC;
  v_error_pen NUMERIC;
  v_penalized_errors INTEGER := 0;
  v_calc_score NUMERIC;
  v_escaped BOOLEAN := FALSE;
  v_min_ms INTEGER;
  v_elapsed_ms INTEGER;
  v_mg_fails INTEGER;
BEGIN
  SELECT * INTO v_run FROM public.escape_runs WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Partida no encontrada'; END IF;

  SELECT * INTO v_session FROM public.escape_sessions WHERE id = v_run.session_id FOR UPDATE;
  IF v_session.status = 'paused' THEN
    RETURN jsonb_build_object('ok', FALSE, 'paused', TRUE, 'message', 'La sesión está pausada por el docente.');
  END IF;

  SELECT * INTO v_room FROM public.escape_rooms WHERE id = v_run.room_id;
  SELECT * INTO v_hs FROM public.escape_hotspots WHERE id = p_hotspot_id AND room_id = v_run.room_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reto no encontrado'; END IF;

  -- Si ya estaba resuelto, devolver recompensa guardada sin penalizar
  IF p_hotspot_id = ANY(v_run.solved_hotspot_ids) THEN
    RETURN jsonb_build_object(
      'ok', TRUE,
      'already_solved', TRUE,
      'reward', COALESCE(v_run.unlocked_rewards -> (p_hotspot_id::TEXT), '{}'::jsonb),
      'run', to_jsonb(v_run)
    );
  END IF;

  -- Comprobar cooldown activo (no aplica a minijuegos)
  IF COALESCE(v_hs.challenge_type, '') <> 'minigame' THEN
    v_cooldown_str := v_run.cooldown_until ->> (p_hotspot_id::TEXT);
    IF v_cooldown_str IS NOT NULL AND v_cooldown_str <> '' THEN
      v_cooldown_ts := v_cooldown_str::TIMESTAMPTZ;
      IF v_cooldown_ts > NOW() THEN
        RETURN jsonb_build_object(
          'ok', FALSE,
          'cooldown_seconds', CEIL(EXTRACT(EPOCH FROM (v_cooldown_ts - NOW()))),
          'message', 'Demasiados intentos seguidos. Espera unos segundos antes de volver a probar.'
        );
      END IF;
    END IF;
  END IF;

  SELECT * INTO v_secret FROM public.escape_hotspot_secrets WHERE hotspot_id = v_hs.id;
  v_sol := COALESCE(v_secret.solution_config, '{}'::jsonb);
  v_reward := COALESCE(v_secret.reward_payload, '{}'::jsonb);

  -- Evaluar según tipo de reto
  IF v_hs.challenge_type = 'numeric' THEN
    v_expected_code := regexp_replace(COALESCE(v_sol ->> 'code', ''), '[^0-9]', '', 'g');
    v_sub_code := regexp_replace(COALESCE(p_answer ->> 'code', ''), '[^0-9]', '', 'g');
    v_is_correct := (v_expected_code <> '' AND v_sub_code = v_expected_code);

  ELSIF v_hs.challenge_type = 'word' THEN
    v_sub_norm := public.escape_normalize_text(COALESCE(p_answer ->> 'word', ''));
    IF v_sub_norm <> '' AND jsonb_typeof(v_sol -> 'accepted_words') = 'array' THEN
      FOR v_word_elem IN SELECT jsonb_array_elements_text(v_sol -> 'accepted_words') LOOP
        IF public.escape_normalize_text(v_word_elem) = v_sub_norm THEN
          v_is_correct := TRUE;
          EXIT;
        END IF;
      END LOOP;
    END IF;

  ELSIF v_hs.challenge_type = 'quiz' THEN
    v_q_answers := COALESCE(p_answer -> 'answers', '[]'::jsonb);
    v_q_correct := COALESCE(v_sol -> 'correct_indices', '[]'::jsonb);
    v_q_len := jsonb_array_length(v_q_correct);
    v_q_min := GREATEST(1, COALESCE((v_hs.public_config ->> 'min_correct')::INTEGER, v_q_len));
    IF v_q_len > 0 AND jsonb_array_length(v_q_answers) = v_q_len THEN
      FOR i IN 0..(v_q_len - 1) LOOP
        IF (v_q_answers -> i)::TEXT = (v_q_correct -> i)::TEXT THEN
          v_q_hits := v_q_hits + 1;
        END IF;
      END LOOP;
      v_is_correct := (v_q_hits >= v_q_min);
    END IF;

  ELSIF v_hs.challenge_type = 'item' THEN
    v_is_correct := (
      v_hs.required_item_id IS NOT NULL
      AND COALESCE(p_used_item_id, p_answer ->> 'item_id') = v_hs.required_item_id
      AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_run.inventory) it
        WHERE it ->> 'id' = v_hs.required_item_id
      )
    );

  ELSIF v_hs.challenge_type = 'sequence' THEN
    v_is_correct := (
      jsonb_typeof(v_sol -> 'sequence') = 'array'
      AND (p_answer -> 'sequence') = (v_sol -> 'sequence')
    );

  ELSIF v_hs.challenge_type = 'order_match' THEN
    v_is_correct := (
      (v_sol -> 'expected') IS NOT NULL
      AND (p_answer -> 'expected') = (v_sol -> 'expected')
    );

  ELSIF v_hs.challenge_type = 'minigame' THEN
    v_min_ms := GREATEST(3000, COALESCE((v_sol ->> 'min_duration_ms')::INTEGER, 5000));
    v_elapsed_ms := COALESCE((p_answer ->> 'elapsed_ms')::INTEGER, 0);
    v_is_correct := (COALESCE((p_answer ->> 'won')::BOOLEAN, FALSE) AND v_elapsed_ms >= v_min_ms);
  END IF;

  -- Detector suave de chivatazo (solo en modo no colaborativo para candados de código/palabra)
  IF v_is_correct AND v_room.collab_mode = 'none'
     AND v_hs.challenge_type IN ('numeric', 'word', 'sequence')
     AND COALESCE(array_length(v_run.inspected_hotspot_ids, 1), 0) = 0
     AND EXTRACT(EPOCH FROM (NOW() - v_run.started_at)) < 45 THEN
    v_suspect := TRUE;
  END IF;

  INSERT INTO public.escape_attempt_logs (
    session_id, run_id, hotspot_id, challenge_type, is_correct, suspect_shortcut, submitted_summary
  ) VALUES (
    v_session.id, v_run.id, v_hs.id, COALESCE(v_hs.challenge_type, 'unknown'),
    v_is_correct, v_suspect, LEFT(COALESCE(p_answer::TEXT, ''), 180)
  );

  -- Caso FALLO
  IF NOT v_is_correct THEN
    IF v_hs.challenge_type = 'minigame' THEN
      v_mg_fails := COALESCE((v_run.minigame_fails ->> (p_hotspot_id::TEXT))::INTEGER, 0) + 1;
      UPDATE public.escape_runs
      SET minigame_fails = minigame_fails || jsonb_build_object(p_hotspot_id::TEXT, v_mg_fails),
          updated_at = NOW()
      WHERE id = v_run.id
      RETURNING * INTO v_run;

      RETURN jsonb_build_object(
        'ok', FALSE,
        'minigame_fails', v_mg_fails,
        'message', '¡Casi! Inténtalo de nuevo.',
        'run', to_jsonb(v_run)
      );
    END IF;

    v_streak := COALESCE((v_run.wrong_streak ->> (p_hotspot_id::TEXT))::INTEGER, 0) + 1;
    v_cooldown_after := GREATEST(1, COALESCE((v_room.grading_config ->> 'wrong_attempt_cooldown_after')::INTEGER, 3));
    v_cooldown_sec := GREATEST(5, COALESCE((v_room.grading_config ->> 'cooldown_seconds')::INTEGER, 20));
    v_next_cooldown := CASE
      WHEN v_streak >= v_cooldown_after THEN NOW() + make_interval(secs => v_cooldown_sec * LEAST(3, (v_streak - v_cooldown_after + 1)))
      ELSE NULL
    END;

    UPDATE public.escape_runs
    SET wrong_attempts_count = wrong_attempts_count + 1,
        wrong_streak = wrong_streak || jsonb_build_object(p_hotspot_id::TEXT, v_streak),
        cooldown_until = CASE
          WHEN v_next_cooldown IS NOT NULL THEN cooldown_until || jsonb_build_object(p_hotspot_id::TEXT, v_next_cooldown::TEXT)
          ELSE cooldown_until
        END,
        updated_at = NOW()
    WHERE id = v_run.id
    RETURNING * INTO v_run;

    RETURN jsonb_build_object(
      'ok', FALSE,
      'quiz_hits', CASE WHEN v_hs.challenge_type = 'quiz' THEN v_q_hits ELSE NULL END,
      'cooldown_seconds', CASE WHEN v_next_cooldown IS NOT NULL THEN CEIL(EXTRACT(EPOCH FROM (v_next_cooldown - NOW()))) ELSE 0 END,
      'message', CASE
        WHEN v_next_cooldown IS NOT NULL THEN 'Código incorrecto. Bloqueo temporal por demasiados intentos.'
        ELSE 'No es correcto. Revisa las pistas y vuelve a intentarlo.'
      END,
      'run', to_jsonb(v_run)
    );
  END IF;

  -- Caso ACIERTO: entregar objeto, actualizar colaborativo y recalcular nota
  v_new_inv := v_run.inventory;
  v_grant_item := v_reward -> 'grant_item';
  IF v_grant_item IS NOT NULL AND (v_grant_item ->> 'id') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_new_inv) it
      WHERE it ->> 'id' = (v_grant_item ->> 'id')
    ) THEN
      v_new_inv := v_new_inv || jsonb_build_array(v_grant_item);
    END IF;
  END IF;

  IF v_hs.consume_required_item AND v_hs.required_item_id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(it), '[]'::jsonb) INTO v_new_inv
    FROM jsonb_array_elements(v_new_inv) it
    WHERE it ->> 'id' <> v_hs.required_item_id;
  END IF;

  v_escaped := (v_hs.action_type = 'exit');

  -- Actualizar estado colaborativo si entrega fragmento o abre compuerta
  v_frag := v_reward -> 'collab_fragment';
  IF v_frag IS NOT NULL AND (v_frag ->> 'key') IS NOT NULL THEN
    UPDATE public.escape_sessions
    SET collab_state = jsonb_set(
      collab_state,
      ARRAY['fragments', v_frag ->> 'key'],
      jsonb_build_object(
        'value', v_frag ->> 'value',
        'label', COALESCE(v_frag ->> 'label', v_frag ->> 'key'),
        'by_team', v_run.team_name
      ),
      TRUE
    )
    WHERE id = v_session.id;
  END IF;

  -- Calcular nota proporcional si grading_mode = 'graded'
  IF v_room.grading_mode = 'graded' THEN
    SELECT COUNT(*) INTO v_total_eval
    FROM public.escape_hotspots h
    WHERE h.room_id = v_room.id
      AND h.action_type IN ('challenge', 'exit')
      AND (COALESCE((v_room.grading_config ->> 'grade_minigames')::BOOLEAN, FALSE) OR COALESCE(h.challenge_type, '') <> 'minigame');

    SELECT COUNT(*) INTO v_solved_eval
    FROM public.escape_hotspots h
    WHERE h.room_id = v_room.id
      AND h.action_type IN ('challenge', 'exit')
      AND (COALESCE((v_room.grading_config ->> 'grade_minigames')::BOOLEAN, FALSE) OR COALESCE(h.challenge_type, '') <> 'minigame')
      AND (h.id = p_hotspot_id OR h.id = ANY(v_run.solved_hotspot_ids));

    v_max_score := COALESCE((v_room.grading_config ->> 'max_score')::NUMERIC, 10);
    v_bonus := COALESCE((v_room.grading_config ->> 'escape_bonus')::NUMERIC, 1.0);
    v_error_pen := COALESCE((v_room.grading_config ->> 'error_penalty_points')::NUMERIC, 0.25);

    -- Penalizar únicamente a partir del 2.º error en cada prueba (el 1.º error no resta; las pistas no restan)
    SELECT COALESCE(SUM(GREATEST(0, fail_cnt - 1)), 0) INTO v_penalized_errors
    FROM (
      SELECT l.hotspot_id, COUNT(*) AS fail_cnt
      FROM public.escape_attempt_logs l
      WHERE l.run_id = v_run.id AND l.is_correct = FALSE
      GROUP BY l.hotspot_id
    ) sub;

    IF v_total_eval > 0 THEN
      v_calc_score := (v_solved_eval::NUMERIC / v_total_eval::NUMERIC) * GREATEST(0, v_max_score - v_bonus)
        + CASE WHEN v_escaped THEN v_bonus ELSE 0 END
        - (v_penalized_errors * v_error_pen);
      v_calc_score := LEAST(v_max_score, GREATEST(0, ROUND(v_calc_score, 2)));
    ELSE
      v_calc_score := CASE WHEN v_escaped THEN v_max_score ELSE 0 END;
    END IF;
  ELSE
    v_calc_score := NULL;
  END IF;

  UPDATE public.escape_runs
  SET
    inventory = v_new_inv,
    solved_hotspot_ids = array_append(solved_hotspot_ids, p_hotspot_id),
    unlocked_rewards = unlocked_rewards || jsonb_build_object(p_hotspot_id::TEXT, v_reward),
    wrong_streak = wrong_streak - (p_hotspot_id::TEXT),
    cooldown_until = cooldown_until - (p_hotspot_id::TEXT),
    status = CASE WHEN v_escaped THEN 'escaped' ELSE status END,
    finished_at = CASE WHEN v_escaped THEN NOW() ELSE finished_at END,
    score = v_calc_score,
    updated_at = NOW()
  WHERE id = v_run.id
  RETURNING * INTO v_run;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'escaped', v_escaped,
    'reward', v_reward,
    'target_scene_id', v_hs.target_scene_id,
    'run', to_jsonb(v_run)
  );
END;
$$;

-- ============================================================================
-- RPC 4: Solicitar pista progresiva (Nivel 1, 2, 3...)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.escape_request_hint(
  p_run_id UUID,
  p_hotspot_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_run public.escape_runs;
  v_room public.escape_rooms;
  v_secret public.escape_hotspot_secrets;
  v_existing JSONB;
  v_next_idx INTEGER;
  v_hint_obj JSONB;
  v_pen_sec INTEGER;
BEGIN
  SELECT * INTO v_run FROM public.escape_runs WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Partida no encontrada'; END IF;

  SELECT * INTO v_room FROM public.escape_rooms WHERE id = v_run.room_id;
  SELECT * INTO v_secret FROM public.escape_hotspot_secrets WHERE hotspot_id = p_hotspot_id;
  IF NOT FOUND OR jsonb_typeof(v_secret.hints) <> 'array' THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'No hay más pistas disponibles para este enigma.');
  END IF;

  v_existing := COALESCE(v_run.unlocked_hints -> (p_hotspot_id::TEXT), '[]'::jsonb);
  v_next_idx := jsonb_array_length(v_existing);

  IF v_next_idx >= jsonb_array_length(v_secret.hints) THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'Ya has desbloqueado todas las pistas de este enigma.');
  END IF;

  v_hint_obj := v_secret.hints -> v_next_idx;
  v_pen_sec := GREATEST(0, COALESCE((v_room.grading_config ->> 'hint_penalty_seconds')::INTEGER, 0));

  UPDATE public.escape_runs
  SET
    unlocked_hints = unlocked_hints || jsonb_build_object(p_hotspot_id::TEXT, v_existing || jsonb_build_array(v_hint_obj)),
    hints_used_count = hints_used_count + 1,
    penalty_seconds = penalty_seconds + v_pen_sec,
    updated_at = NOW()
  WHERE id = v_run.id
  RETURNING * INTO v_run;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'hint', v_hint_obj,
    'run', to_jsonb(v_run)
  );
END;
$$;

-- ============================================================================
-- RPC 5: Emergencia docente colaborativa (desbloquear compuerta o revelar rama)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.escape_teacher_override_collab(
  p_session_id UUID,
  p_action TEXT, -- 'unlock_gate' | 'reveal_fragment'
  p_key TEXT,
  p_value TEXT DEFAULT NULL,
  p_label TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_session public.escape_sessions;
  v_gates JSONB;
BEGIN
  SELECT * INTO v_session FROM public.escape_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.teacher_id <> v_uid THEN
    RAISE EXCEPTION 'No tienes permiso sobre esta sesión';
  END IF;

  IF p_action = 'unlock_gate' THEN
    v_gates := COALESCE(v_session.collab_state -> 'unlocked_gates', '[]'::jsonb);
    IF NOT (v_gates ? p_key) THEN
      v_gates := v_gates || jsonb_build_array(p_key);
    END IF;
    UPDATE public.escape_sessions
    SET collab_state = jsonb_set(collab_state, ARRAY['unlocked_gates'], v_gates, TRUE)
    WHERE id = p_session_id
    RETURNING * INTO v_session;

  ELSIF p_action = 'reveal_fragment' THEN
    UPDATE public.escape_sessions
    SET collab_state = jsonb_set(
      collab_state,
      ARRAY['fragments', p_key],
      jsonb_build_object('value', COALESCE(p_value, ''), 'label', COALESCE(p_label, p_key), 'by_team', 'Docente'),
      TRUE
    )
    WHERE id = p_session_id
    RETURNING * INTO v_session;
  END IF;

  RETURN jsonb_build_object('ok', TRUE, 'session', to_jsonb(v_session));
END;
$$;

-- ============================================================================
-- RPC 6: Clonar Escape Room público en 1 clic (remapeando IDs de escenas/hotspots)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.escape_clone_room(
  p_source_room_id UUID,
  p_author_name TEXT DEFAULT 'Docente'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_src public.escape_rooms;
  v_new_room_id UUID;
  v_scene RECORD;
  v_hs RECORD;
  v_sec public.escape_hotspot_secrets;
  v_scene_map JSONB := '{}'::jsonb;
  v_hs_map JSONB := '{}'::jsonb;
  v_new_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Debes iniciar sesión.');
  END IF;

  SELECT * INTO v_src
  FROM public.escape_rooms
  WHERE id = p_source_room_id AND (is_public = TRUE OR teacher_id = v_uid);
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Escape Room no encontrado o privado.');
  END IF;

  INSERT INTO public.escape_rooms (
    teacher_id, title, subject, description, theme_skin, accent_color,
    intro_story, victory_story, timeout_story, time_limit_minutes,
    exploration_mode, allow_pairs, collab_mode, collab_config,
    grading_mode, grading_config, is_public, tags, author_name
  ) VALUES (
    v_uid, v_src.title || ' (Copia)', v_src.subject, v_src.description, v_src.theme_skin, v_src.accent_color,
    v_src.intro_story, v_src.victory_story, v_src.timeout_story, v_src.time_limit_minutes,
    v_src.exploration_mode, v_src.allow_pairs, v_src.collab_mode, v_src.collab_config,
    v_src.grading_mode, v_src.grading_config, FALSE, v_src.tags, COALESCE(NULLIF(TRIM(p_author_name), ''), 'Docente')
  )
  RETURNING id INTO v_new_room_id;

  -- Mapear escenas
  FOR v_scene IN SELECT * FROM public.escape_scenes WHERE room_id = p_source_room_id ORDER BY parent_scene_id NULLS FIRST, order_index ASC LOOP
    v_new_id := gen_random_uuid();
    v_scene_map := v_scene_map || jsonb_build_object(v_scene.id::TEXT, v_new_id::TEXT);
    INSERT INTO public.escape_scenes (
      id, room_id, parent_scene_id, role_key, title, narrative_text,
      image_url, alt_image_url, image_prompt, lighting_mode, lighting_config, is_start, order_index
    ) VALUES (
      v_new_id, v_new_room_id,
      CASE WHEN v_scene.parent_scene_id IS NOT NULL THEN (v_scene_map ->> v_scene.parent_scene_id::TEXT)::UUID ELSE NULL END,
      v_scene.role_key, v_scene.title, v_scene.narrative_text,
      v_scene.image_url, v_scene.alt_image_url, v_scene.image_prompt, v_scene.lighting_mode, v_scene.lighting_config,
      v_scene.is_start, v_scene.order_index
    );
  END LOOP;

  -- Mapear hotspots y secretos
  FOR v_hs IN SELECT * FROM public.escape_hotspots WHERE room_id = p_source_room_id ORDER BY order_index ASC LOOP
    v_new_id := gen_random_uuid();
    v_hs_map := v_hs_map || jsonb_build_object(v_hs.id::TEXT, v_new_id::TEXT);
    INSERT INTO public.escape_hotspots (
      id, room_id, scene_id, title, x, y, w, h, sticker_icon, action_type, challenge_type,
      target_scene_id, required_item_id, consume_required_item, collab_gate_key, public_config, hint_count, order_index
    ) VALUES (
      v_new_id, v_new_room_id, (v_scene_map ->> v_hs.scene_id::TEXT)::UUID,
      v_hs.title, v_hs.x, v_hs.y, v_hs.w, v_hs.h, v_hs.sticker_icon, v_hs.action_type, v_hs.challenge_type,
      CASE WHEN v_hs.target_scene_id IS NOT NULL THEN (v_scene_map ->> v_hs.target_scene_id::TEXT)::UUID ELSE NULL END,
      v_hs.required_item_id, v_hs.consume_required_item, v_hs.collab_gate_key, v_hs.public_config, v_hs.hint_count, v_hs.order_index
    );

    SELECT * INTO v_sec FROM public.escape_hotspot_secrets WHERE hotspot_id = v_hs.id;
    IF FOUND THEN
      INSERT INTO public.escape_hotspot_secrets (hotspot_id, room_id, teacher_id, solution_config, hints, reward_payload)
      VALUES (v_new_id, v_new_room_id, v_uid, v_sec.solution_config, v_sec.hints, v_sec.reward_payload);
    END IF;
  END LOOP;

  UPDATE public.escape_rooms SET downloads_count = downloads_count + 1 WHERE id = p_source_room_id;
  RETURN jsonb_build_object('ok', TRUE, 'room_id', v_new_room_id);
END;
$$;

-- ============================================================================
-- Storage bucket 'escape-assets' (imágenes WebP comprimidas de habitaciones)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('escape-assets', 'escape-assets', TRUE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "escape_assets_public_read" ON storage.objects;
CREATE POLICY "escape_assets_public_read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'escape-assets');

DROP POLICY IF EXISTS "escape_assets_auth_write" ON storage.objects;
CREATE POLICY "escape_assets_auth_write"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'escape-assets' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "escape_assets_auth_delete" ON storage.objects;
CREATE POLICY "escape_assets_auth_delete"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'escape-assets' AND auth.uid() = owner);
