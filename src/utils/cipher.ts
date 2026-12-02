export const MORSE_TABLE: Array<{ char: string; code: string }> = [
  { char: 'A', code: '.-' },
  { char: 'B', code: '-...' },
  { char: 'C', code: '-.-.' },
  { char: 'D', code: '-..' },
  { char: 'E', code: '.' },
  { char: 'F', code: '..-.' },
  { char: 'G', code: '--.' },
  { char: 'H', code: '....' },
  { char: 'I', code: '..' },
  { char: 'J', code: '.---' },
  { char: 'K', code: '-.-' },
  { char: 'L', code: '.-..' },
  { char: 'M', code: '--' },
  { char: 'N', code: '-.' },
  { char: 'O', code: '---' },
  { char: 'P', code: '.--.' },
  { char: 'Q', code: '--.-' },
  { char: 'R', code: '.-.' },
  { char: 'S', code: '...' },
  { char: 'T', code: '-' },
  { char: 'U', code: '..-' },
  { char: 'V', code: '...-' },
  { char: 'W', code: '.--' },
  { char: 'X', code: '-..-' },
  { char: 'Y', code: '-.--' },
  { char: 'Z', code: '--..' },
  { char: '0', code: '-----' },
  { char: '1', code: '.----' },
  { char: '2', code: '..---' },
  { char: '3', code: '...--' },
  { char: '4', code: '....-' },
  { char: '5', code: '.....' },
  { char: '6', code: '-....' },
  { char: '7', code: '--...' },
  { char: '8', code: '---..' },
  { char: '9', code: '----.' },
];

const MORSE_BY_CHAR: Record<string, string> = Object.fromEntries(
  MORSE_TABLE.map((entry) => [entry.char, entry.code])
);

export function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normalizeClozeAnswer(val: string): string {
  return stripAccents(val.trim().toLowerCase());
}

/**
 * Desplaza letras A-Z / a-z por `shift` posiciones en el alfabeto latino básico (26 letras).
 * Mantiene espacios, dígitos y signos de puntuación intactos.
 */
export function shiftCaesar(text: string, shift: number): string {
  const s = ((shift % 26) + 26) % 26;
  const clean = stripAccents(text);
  let out = '';
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      out += String.fromCharCode(((code - 65 + s) % 26) + 65);
    } else if (code >= 97 && code <= 122) {
      out += String.fromCharCode(((code - 97 + s) % 26) + 97);
    } else {
      out += clean[i];
    }
  }
  return out;
}

export function encodeMorse(text: string): string {
  const clean = stripAccents(text).toUpperCase().trim();
  return clean
    .split(/\s+/)
    .filter(Boolean)
    .map((word) =>
      word
        .split('')
        .map((ch) => MORSE_BY_CHAR[ch] || ch)
        .join(' ')
    )
    .join(' / ');
}
