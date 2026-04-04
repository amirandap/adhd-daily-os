/**
 * Fix mojibake (double-encoded UTF-8 characters) commonly seen in
 * Spanish/Portuguese text stored through Latin-1 intermediaries.
 *
 * Examples:
 *   "Baã±o"  → "Baño"
 *   "mÃ¡s"   → "más"
 *   "fÃºtbol" → "fútbol"
 */

// Common mojibake patterns: UTF-8 bytes misinterpreted as Latin-1
const MOJIBAKE_MAP: [RegExp, string][] = [
  [/Ã¡/g, 'á'],
  [/Ã©/g, 'é'],
  [/Ã­/g, 'í'],
  [/Ã³/g, 'ó'],
  [/Ãº/g, 'ú'],
  [/Ã±/g, 'ñ'],
  [/Ã¼/g, 'ü'],
  [/Ã\u0081/g, 'Á'],
  [/Ã‰/g, 'É'],
  [/Ã\u008D/g, 'Í'],
  [/Ã"/g, 'Ó'],
  [/Ãš/g, 'Ú'],
  [/Ã'/g, 'Ñ'],
  [/Ãœ/g, 'Ü'],
  [/Â¿/g, '¿'],
  [/Â¡/g, '¡'],
  // Lowercase accented vowels (alternate patterns)
  [/ã¡/g, 'á'],
  [/ã©/g, 'é'],
  [/ã­/g, 'í'],
  [/ã³/g, 'ó'],
  [/ãº/g, 'ú'],
  [/ã±/g, 'ñ'],
  [/ã¼/g, 'ü'],
];

export function fixMojibake(text: string): string {
  if (!text) return text;
  
  let fixed = text;
  for (const [pattern, replacement] of MOJIBAKE_MAP) {
    fixed = fixed.replace(pattern, replacement);
  }
  return fixed;
}
