import React from 'react';
import { Shield } from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import type { MinigameKind, ThemeSkin } from '../../types/escape';
import { isAdaptiveAssistActive } from './types';
import DinoJumpGame from './DinoJumpGame';
import WireConnectGame from './WireConnectGame';
import SimonSaysGame from './SimonSaysGame';
import LockpickGame from './LockpickGame';
import MemoryFlashGame from './MemoryFlashGame';
import VirusDodgeGame from './VirusDodgeGame';
import WaveTunerGame from './WaveTunerGame';
import PipeFlowGame from './PipeFlowGame';

interface MinigameRunnerProps {
  kind: MinigameKind;
  difficulty: 'easy' | 'normal' | 'hard';
  skin: ThemeSkin;
  failsCount: number;
  onWin: (result: { elapsed_ms: number; score?: number }) => void;
  onFail: () => void;
}

export default function MinigameRunner({
  kind,
  difficulty,
  skin,
  failsCount,
  onWin,
  onFail,
}: MinigameRunnerProps) {
  const { t } = useMagranaI18n();
  const assist = isAdaptiveAssistActive(failsCount);

  return (
    <div className="space-y-3">
      {assist && (
        <div className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-[11px] font-bold flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{t('minigame.assistBanner')}</span>
        </div>
      )}

      {kind === 'dino_jump' && (
        <DinoJumpGame difficulty={difficulty} skin={skin} failsCount={failsCount} onWin={onWin} onFail={onFail} />
      )}
      {kind === 'wire_connect' && (
        <WireConnectGame difficulty={difficulty} skin={skin} failsCount={failsCount} onWin={onWin} onFail={onFail} />
      )}
      {kind === 'simon_says' && (
        <SimonSaysGame difficulty={difficulty} skin={skin} failsCount={failsCount} onWin={onWin} onFail={onFail} />
      )}
      {kind === 'lockpick' && (
        <LockpickGame difficulty={difficulty} skin={skin} failsCount={failsCount} onWin={onWin} onFail={onFail} />
      )}
      {kind === 'memory_flash' && (
        <MemoryFlashGame difficulty={difficulty} skin={skin} failsCount={failsCount} onWin={onWin} onFail={onFail} />
      )}
      {kind === 'virus_dodge' && (
        <VirusDodgeGame difficulty={difficulty} skin={skin} failsCount={failsCount} onWin={onWin} onFail={onFail} />
      )}
      {kind === 'wave_tuner' && (
        <WaveTunerGame difficulty={difficulty} skin={skin} failsCount={failsCount} onWin={onWin} onFail={onFail} />
      )}
      {kind === 'pipe_flow' && (
        <PipeFlowGame difficulty={difficulty} skin={skin} failsCount={failsCount} onWin={onWin} onFail={onFail} />
      )}
    </div>
  );
}
