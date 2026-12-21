import { describe, it, expect } from 'vitest';
import { safeReturnTo, loginPathWithReturn } from '../src/utils/returnTo';

describe('safeReturnTo', () => {
  it('acepta rutas internas con query y hash', () => {
    expect(safeReturnTo('/miranda/chichi')).toBe('/miranda/chichi');
    expect(safeReturnTo('/miranda/chichi/tienda/premios?cat=a#x')).toBe('/miranda/chichi/tienda/premios?cat=a#x');
    expect(safeReturnTo('/admin')).toBe('/admin');
  });

  it.each([
    'https://evil.example/x',
    'http://evil.example',
    '//evil.example',
    '///evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    'javascript:alert(1)',
    'evil.example/x',
    'miranda/chichi',
    '',
  ])('rechaza %j (open-redirect)', raw => {
    expect(safeReturnTo(raw)).toBeNull();
  });

  it('rechaza nulos y valores enormes', () => {
    expect(safeReturnTo(null)).toBeNull();
    expect(safeReturnTo(undefined)).toBeNull();
    expect(safeReturnTo(`/${'a'.repeat(600)}`)).toBeNull();
  });

  it('no vuelve al login (bucle)', () => {
    expect(safeReturnTo('/login')).toBeNull();
    expect(safeReturnTo('/login?returnTo=/x')).toBeNull();
    expect(safeReturnTo('/signup')).toBeNull();
  });

  it('las barras codificadas no escapan del origen', () => {
    expect(safeReturnTo('/%2F%2Fevil.example')).toBe('/%2F%2Fevil.example'); // sigue siendo una ruta interna
  });
});

describe('loginPathWithReturn', () => {
  it('codifica la URL pedida y agrega la familia', () => {
    const path = loginPathWithReturn('/miranda/chichi?x=1', 'miranda');
    const params = new URL(path, 'http://x').searchParams;
    expect(params.get('returnTo')).toBe('/miranda/chichi?x=1');
    expect(params.get('familySlug')).toBe('miranda');
  });

  it('el valor que genera pasa por safeReturnTo', () => {
    const params = new URL(loginPathWithReturn('/miranda/chichi'), 'http://x').searchParams;
    expect(safeReturnTo(params.get('returnTo'))).toBe('/miranda/chichi');
  });
});
