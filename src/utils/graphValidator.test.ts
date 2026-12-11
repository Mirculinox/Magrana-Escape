import { describe, it, expect } from 'vitest';
import { validateEscapeGraph } from './graphValidator';

describe('graphValidator', () => {
  it('flags empty escape room as invalid', () => {
    const report = validateEscapeGraph([], [], {});
    expect(report.valid).toBe(false);
    expect(report.reachableExit).toBe(false);
    expect(report.issues[0].level).toBe('error');
  });

  it('validates a solvable multi-scene escape room with item reward + portal + exit', () => {
    const scenes: any[] = [
      { id: 's1', title: 'Entrada', is_start: true, image_url: 'https://img/1.jpg' },
      { id: 's2', title: 'Laboratorio', is_start: false, image_url: 'https://img/2.jpg' },
    ];
    const hotspots: any[] = [
      { id: 'h1', scene_id: 's1', title: 'Cofre', action_type: 'challenge', challenge_type: 'numeric' },
      { id: 'h2', scene_id: 's1', title: 'Puerta Lab', action_type: 'portal', target_scene_id: 's2', required_item_id: 'key-1' },
      { id: 'h3', scene_id: 's2', title: 'Salida', action_type: 'exit', challenge_type: 'word' },
    ];
    const secrets = {
      h1: { hotspot_id: 'h1', solution_config: { code: '1234' }, reward_payload: { grant_item: { id: 'key-1', name: 'Llave', icon: '🔑', description: 'Abre el lab' } } },
      h3: { hotspot_id: 'h3', solution_config: { accepted_words: ['magrana'] } },
    };

    const report = validateEscapeGraph(scenes, hotspots, secrets);
    expect(report.valid).toBe(true);
    expect(report.reachableExit).toBe(true);
    expect(report.reachableSceneCount).toBe(2);
    expect(report.issues).toHaveLength(0);
  });

  it('detects soft-lock when exit requires an unobtainable item', () => {
    const scenes: any[] = [{ id: 's1', title: 'Sala 1', is_start: true, image_url: 'x' }];
    const hotspots: any[] = [
      { id: 'h-exit', scene_id: 's1', title: 'Salida', action_type: 'exit', challenge_type: 'item', required_item_id: 'missing-key' },
    ];

    const report = validateEscapeGraph(scenes, hotspots, {});
    expect(report.valid).toBe(false);
    expect(report.reachableExit).toBe(false);
    expect(report.issues.some((i) => i.message.includes('soft-lock'))).toBe(true);
  });
});
