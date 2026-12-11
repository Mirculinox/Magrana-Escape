import { describe, it, expect } from 'vitest';
import {
  stripAccents,
  normalizeClozeAnswer,
  shiftCaesar,
  encodeMorse,
} from './cipher';

describe('cipher utilities', () => {
  it('strips accents and normalizes cloze answers case-insensitively', () => {
    expect(stripAccents('Árbol Él Ñandú')).toBe('Arbol El Nandu');
    expect(normalizeClozeAnswer('  Fotosíntesis  ')).toBe('fotosintesis');
  });

  it('shifts text with Caesar cipher wrapping A-Z and preserving spaces/digits', () => {
    expect(shiftCaesar('ABC xyz 123!', 3)).toBe('DEF abc 123!');
    expect(shiftCaesar('DEF abc 123!', -3)).toBe('ABC xyz 123!');
    expect(shiftCaesar('Éxito', 1)).toBe('Fyjup');
  });

  it('encodes words and spaces into standard Morse code', () => {
    expect(encodeMorse('SOS')).toBe('... --- ...');
    expect(encodeMorse('A 1')).toBe('.- / .----');
  });
});
