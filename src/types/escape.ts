export type ThemeSkin = 'lab' | 'cyber' | 'mystery' | 'scifi' | 'adventure' | 'custom';
export type ExplorationMode = 'guided' | 'detective';
export type CollabMode = 'none' | 'roles' | 'class_gates';
export type GradingMode = 'graded' | 'fun';
export type EvaluationStyle = 'manual' | 'graded' | 'formative';
export type LightingMode = 'normal' | 'dark_flashlight' | 'uv_light';

export type HotspotActionType =
  | 'clue'
  | 'pickup'
  | 'challenge'
  | 'portal'
  | 'collab_gate'
  | 'exit';

export type ChallengeType =
  | 'numeric'
  | 'word'
  | 'quiz'
  | 'item'
  | 'sequence'
  | 'order_match'
  | 'minigame';

export type MinigameKind =
  | 'dino_jump'
  | 'wire_connect'
  | 'simon_says'
  | 'lockpick'
  | 'memory_flash'
  | 'virus_dodge'
  | 'wave_tuner'
  | 'pipe_flow';

export interface GradingConfig {
  evaluation_style?: EvaluationStyle;
  edukard_coins_reward?: number;
  victory_image_url?: string | null;
  victory_image_prompt?: string | null;
  max_score: number;
  escape_bonus: number;
  hint_penalty_points: number;
  error_penalty_points?: number;
  hint_penalty_seconds: number;
  wrong_attempt_cooldown_after: number;
  cooldown_seconds: number;
  grade_minigames: boolean;
}

export interface CollabRoleDef {
  key: string;
  label: string;
  color: string;
  description?: string;
}

export interface CollabConfig {
  roles: CollabRoleDef[];
  gate_threshold_pct: number;
  reveal_fragments_globally: boolean;
}

export interface EscapeRoom {
  id: string;
  teacher_id: string;
  title: string;
  subject: string;
  description: string;
  theme_skin: ThemeSkin;
  accent_color: string;
  intro_story: string;
  victory_story: string;
  timeout_story: string;
  time_limit_minutes: number;
  exploration_mode: ExplorationMode;
  allow_pairs: boolean;
  collab_mode: CollabMode;
  collab_config: CollabConfig;
  grading_mode: GradingMode;
  grading_config: GradingConfig;
  is_public: boolean;
  tags: string[];
  author_name: string;
  downloads_count: number;
  created_at?: string;
  updated_at?: string;
}

export interface DarkOverlay {
  id: string;
  x: number; // 0..100 %
  y: number; // 0..100 %
  text: string;
  rotation?: number;
  color?: string;
  fontSize?: number;
  uvOnly?: boolean;
}

export interface LightingConfig {
  radius_px?: number;
  required_item_id?: string | null;
  lights_on_trigger_hotspot_id?: string | null;
  dark_overlays?: DarkOverlay[];
}

export interface EscapeScene {
  id: string;
  room_id: string;
  parent_scene_id: string | null;
  role_key: string | null;
  title: string;
  narrative_text: string;
  image_url: string | null;
  alt_image_url: string | null;
  alt_trigger_hotspot_id: string | null;
  image_prompt: string | null;
  lighting_mode: LightingMode;
  lighting_config: LightingConfig;
  is_start: boolean;
  order_index: number;
}

export interface QuizQuestionPublic {
  id: string;
  question: string;
  options: string[];
}

export interface OrderMatchPublicConfig {
  mode: 'order' | 'match';
  items: Array<{ id: string; label: string }>;
  right_items?: Array<{ id: string; label: string }>;
}

export interface ImageTargetZone {
  id: string;
  label?: string;
  x: number; // 0..100 %
  y: number; // 0..100 %
  w: number; // 0..100 %
  h: number; // 0..100 %
}

export interface ImageTargetConfig {
  image_url: string;
  zones: ImageTargetZone[];
  show_zones?: boolean;
}

export interface CipherPublicConfig {
  mode: 'caesar' | 'morse';
  encoded_text: string;
  hint_shift?: string;
}

export interface SwitchItemConfig {
  id: string;
  label: string;
}

export interface ClozePublicConfig {
  text_template: string;
  blanks: Array<{ id: string; options?: string[] }>;
}

export interface BucketsPublicConfig {
  categories: Array<{ id: string; label: string }>;
  cards: Array<{ id: string; label: string }>;
}

export interface HotspotPublicConfig {
  prompt?: string;
  hide_hotspot_marker?: boolean;
  // numeric
  digits?: number;
  // word
  placeholder?: string;
  case_hint?: string;
  // cipher (word + decodificador César o Morse)
  cipher?: CipherPublicConfig;
  // quiz
  questions?: QuizQuestionPublic[];
  min_correct?: number;
  // sequence (directions or colors/symbols)
  sequence_mode?: 'directions' | 'symbols';
  symbols?: Array<{ id: string; label: string; color?: string }>;
  sequence_length?: number;
  // switches (sequence + panel de interruptores V/F)
  switches?: SwitchItemConfig[];
  // order_match
  order_match?: OrderMatchPublicConfig;
  // image_target (mapa de calor / tocar zona exacta en imagen)
  image_target?: ImageTargetConfig;
  // cloze (order_match + texto con huecos)
  cloze?: ClozePublicConfig;
  // buckets (order_match + clasificador en cubos)
  buckets?: BucketsPublicConfig;
  // minigame
  minigame_kind?: MinigameKind;
  minigame_difficulty?: 'easy' | 'normal' | 'hard';
  minigame_target?: number;
  // portal / gate
  locked_message?: string;
}

export interface EscapeHotspot {
  id: string;
  room_id: string;
  scene_id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  sticker_icon: string | null;
  action_type: HotspotActionType;
  challenge_type: ChallengeType | null;
  target_scene_id: string | null;
  required_item_id: string | null;
  consume_required_item: boolean;
  required_hotspot_ids: string[];
  collab_gate_key: string | null;
  public_config: HotspotPublicConfig;
  hint_count: number;
  order_index: number;
}

export interface InventoryItem {
  id: string;
  name: string;
  icon: string;
  description: string;
}

export interface RewardPayload {
  message?: string;
  clue_text?: string;
  clue_image_url?: string | null;
  grant_item?: InventoryItem | null;
  collab_fragment?: {
    key: string;
    value: string;
    label: string;
  } | null;
}

export interface UnlockedHint {
  level: number;
  text: string;
}

export interface RunMember {
  student_key: string;
  magrana_student_id?: string | null;
  name: string;
}

export interface EscapeRun {
  id: string;
  session_id: string;
  room_id: string;
  run_key: string;
  team_name: string;
  assigned_role_key: string | null;
  members: RunMember[];
  current_scene_id: string | null;
  inventory: InventoryItem[];
  solved_hotspot_ids: string[];
  inspected_hotspot_ids: string[];
  unlocked_rewards: Record<string, RewardPayload>;
  unlocked_hints: Record<string, UnlockedHint[]>;
  hints_used_count: number;
  wrong_attempts_count: number;
  minigame_fails: Record<string, number>;
  cooldown_until: Record<string, string>;
  penalty_seconds: number;
  elapsed_seconds: number;
  status: 'in_progress' | 'escaped' | 'timeout';
  score: number | null;
  edukard_rewarded: boolean;
  started_at: string;
  finished_at: string | null;
}

export interface EscapeSession {
  id: string;
  room_id: string;
  teacher_id: string;
  pin_code: string;
  title: string;
  magrana_class_id: string | null;
  edukard_room_id: string | null;
  status: 'waiting' | 'active' | 'paused' | 'finished';
  extra_seconds: number;
  global_hint: string | null;
  collab_state: {
    unlocked_gates: string[];
    fragments: Record<string, { value: string; label: string; by_team?: string }>;
    forced_roles: string[];
    session_mode?: 'live' | 'async';
    class_roster?: Array<{ id: string; name: string; user_auth_id?: string | null; email?: string | null }>;
    class_name?: string | null;
  };
  started_at: string;
  paused_at: string | null;
  created_at?: string;
}
