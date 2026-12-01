import type { MinigameKind, ThemeSkin } from '../../types/escape';

export interface MinigameProps {
  difficulty: 'easy' | 'normal' | 'hard';
  skin: ThemeSkin;
  failsCount: number;
  onWin: (result: { elapsed_ms: number; score?: number }) => void;
  onFail: () => void;
}

export interface MinigameMeta {
  kind: MinigameKind;
  title: string;
  icon: string;
  shortDesc: string;
  durationHint: string;
}

export const MINIGAME_CATALOG: MinigameMeta[] = [
  {
    kind: 'dino_jump',
    title: 'Salto Sin Conexión',
    icon: '🦖',
    shortDesc: 'Estilo dinosaurio de Chrome: salta obstáculos hasta restaurar la energía.',
    durationHint: '20–28 s',
  },
  {
    kind: 'wire_connect',
    title: 'Reconectar Cables',
    icon: '⚡',
    shortDesc: 'Empalma cada cable con su terminal del mismo color antes del apagón.',
    durationHint: '15–30 s',
  },
  {
    kind: 'simon_says',
    title: 'Simón Luminoso',
    icon: '🧠',
    shortDesc: 'Memoriza y repite la secuencia de colores del panel de seguridad.',
    durationHint: '20–35 s',
  },
  {
    kind: 'lockpick',
    title: 'Forzar Cerradura',
    icon: '🎯',
    shortDesc: 'Detén la aguja justo en la zona verde para alinear los pistones.',
    durationHint: '15–25 s',
  },
  {
    kind: 'memory_flash',
    title: 'Memorama Relámpago',
    icon: '🃏',
    shortDesc: 'Encuentra las 6 parejas de símbolos encriptados antes de que acabe el tiempo.',
    durationHint: '20–40 s',
  },
  {
    kind: 'virus_dodge',
    title: 'Esquiva el Virus',
    icon: '👾',
    shortDesc: 'Mueve el escudo lateralmente esquivando paquetes corruptos hasta el 100 %.',
    durationHint: '18–26 s',
  },
];

/**
 * Tras 5 fallos seguidos en el mismo minijuego, reduce velocidad/meta un 20%
 * para evitar que un alumno quede atascado indefinidamente.
 */
export function isAdaptiveAssistActive(failsCount: number): boolean {
  return failsCount >= 5;
}
