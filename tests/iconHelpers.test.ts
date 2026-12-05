import { describe, expect, it } from 'vitest';
import { getRewardDisplayIcon } from '../src/utils/iconHelpers';

describe('getRewardDisplayIcon', () => {
  it('preserves regular emoji and SVG paths', () => {
    expect(getRewardDisplayIcon({ id: 'youtube-tv-30min', emoji: '/icons/youtube.svg' }))
      .toBe('/icons/youtube.svg');
    expect(getRewardDisplayIcon({ id: 'comer-helado', emoji: '🍦' })).toBe('🍦');
  });

  it('distinguishes the two legacy cinema rewards using bundled assets', () => {
    expect(getRewardDisplayIcon({ id: 'ir-cine', emoji: '🎬' })).toBe('/icons/movie-theater.svg');
    expect(getRewardDisplayIcon({ id: 'ver-pelicula', emoji: '🎬' })).toBe('/icons/movie-at-home.svg');
  });

  it('does not override a parents custom icon or other film rewards', () => {
    expect(getRewardDisplayIcon({ id: 'ir-cine', emoji: '🎟️' })).toBe('🎟️');
    expect(getRewardDisplayIcon({ id: 'ver-pelicula', emoji: '/icons/custom.svg' }))
      .toBe('/icons/custom.svg');
    expect(getRewardDisplayIcon({ id: 'ver-pelis-casa', emoji: '🎬' })).toBe('🎬');
  });

  it('returns the normal reward fallback for an icon-less reward', () => {
    expect(getRewardDisplayIcon({ id: 'custom', emoji: null })).toBe('🎁');
  });
});
