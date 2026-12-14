import { describe, expect, it } from 'vitest';
import { resolveMessage } from '@magrana/ui';
import { ESCAPE_MESSAGES } from './escapeMessages';

function extractPlaceholders(text: string): string[] {
  const matches = text.match(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g) || [];
  return matches.map((m) => m.replace(/[\{\}\s]/g, '')).sort();
}

describe('ESCAPE_MESSAGES i18n dictionary', () => {
  const esDict = ESCAPE_MESSAGES.es || {};
  const esKeys = Object.keys(esDict);

  it('defines a comprehensive set of student gameplay keys in es', () => {
    expect(esKeys.length).toBeGreaterThan(100);
    for (const key of esKeys) {
      expect(esDict[key]?.trim().length, `es key "${key}" should be non-empty`).toBeGreaterThan(0);
    }
  });

  for (const locale of ['ca', 'gl', 'eu'] as const) {
    it(`contains 100% of es keys non-empty in ${locale} with matching placeholders`, () => {
      const dict = ESCAPE_MESSAGES[locale] || {};
      const missing: string[] = [];
      const empty: string[] = [];
      const badPlaceholders: string[] = [];

      for (const key of esKeys) {
        if (!(key in dict)) {
          missing.push(key);
          continue;
        }
        const val = dict[key];
        if (!val || !val.trim()) {
          empty.push(key);
          continue;
        }
        const expectedPh = extractPlaceholders(esDict[key]);
        const actualPh = extractPlaceholders(val);
        if (JSON.stringify(expectedPh) !== JSON.stringify(actualPh)) {
          badPlaceholders.push(`${key}: expected [${expectedPh.join(', ')}] got [${actualPh.join(', ')}]`);
        }
      }

      const extraKeys = Object.keys(dict).filter((k) => !(k in esDict));

      expect(missing, `Missing keys in ${locale}`).toEqual([]);
      expect(empty, `Empty keys in ${locale}`).toEqual([]);
      expect(badPlaceholders, `Placeholder mismatches in ${locale}`).toEqual([]);
      expect(extraKeys, `Unknown extra keys in ${locale}`).toEqual([]);
    });
  }

  it('inherits cleanly from ca in va and applies Valencian overrides', () => {
    const vaDict = ESCAPE_MESSAGES.va || {};
    const caDict = ESCAPE_MESSAGES.ca || {};

    expect(Object.keys(vaDict).length).toBeGreaterThan(0);

    for (const [key, val] of Object.entries(vaDict)) {
      expect(key in esDict, `va override "${key}" must exist in es`).toBe(true);
      expect(val.trim().length, `va override "${key}" must be non-empty`).toBeGreaterThan(0);
      expect(extractPlaceholders(val)).toEqual(extractPlaceholders(esDict[key]));
    }

    // Verify 100% resolution in va via @magrana/ui resolveMessage
    for (const key of esKeys) {
      const resolved = resolveMessage('va', key, [ESCAPE_MESSAGES]);
      expect(resolved.trim().length, `va resolved "${key}" must be non-empty`).toBeGreaterThan(0);
      if (key in vaDict) {
        expect(resolved).toBe(vaDict[key]);
      } else {
        expect(resolved).toBe(caDict[key]);
      }
    }

    // Spot-check Valencian override vs Catalan inheritance
    expect(resolveMessage('va', 'challenge.badgeExit', [ESCAPE_MESSAGES])).toBe('🚪 Eixida Final');
    expect(resolveMessage('ca', 'challenge.badgeExit', [ESCAPE_MESSAGES])).toBe('🚪 Sortida Final');
    expect(resolveMessage('va', 'player.inventoryDrop', [ESCAPE_MESSAGES])).toBe(caDict['player.inventoryDrop']);
  });
});
