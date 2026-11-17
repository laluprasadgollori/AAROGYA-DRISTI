import { describe, expect, it } from 'vitest';
import { assessImageQuality } from './imageQuality.js';

function image(width, height, luminanceAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const luminance = luminanceAt(x, y);
      data[offset] = luminance;
      data[offset + 1] = luminance;
      data[offset + 2] = luminance;
      data[offset + 3] = 255;
    }
  }
  return { data, width, height };
}

describe('assessImageQuality', () => {
  it('passes a well-lit detailed image', () => {
    const result = assessImageQuality(image(16, 16, (x, y) => ((x + y) % 2 ? 80 : 180)));
    expect(result).toEqual({ passed: true, issue: null });
  });

  it('rejects a uniform image as blurred', () => {
    expect(assessImageQuality(image(16, 16, () => 128)).issue).toBe('blur');
  });

  it('rejects predominantly dark images', () => {
    const result = assessImageQuality(image(16, 16, (x, y) => (x === 8 && y === 8 ? 255 : 0)));
    expect(result).toEqual({ passed: false, issue: 'dark' });
  });

  it('rejects images with excessive glare', () => {
    const result = assessImageQuality(image(16, 16, (x, y) => (x === 8 && y === 8 ? 0 : 255)));
    expect(result).toEqual({ passed: false, issue: 'glare' });
  });
});
