import { describe, expect, it } from 'vitest';
import { qrPath, qrSvgFile } from '../src/lib/qr';

/** Dark modules from the path, for checking structure without a decoder. */
function modules(text: string, border = 2) {
  const { size, d } = qrPath(text, border);
  const dark = new Set<string>();
  for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
    const [x, y, w] = [Number(m[1]), Number(m[2]), Number(m[3])];
    for (let i = 0; i < w; i++) dark.add(`${x + i},${y}`);
  }
  return { size, dark };
}

describe('QR codes', () => {
  const link = 'https://staging.fewblocksaway.persistoralab.com/s/i/vedm3wegsj8264tc';

  it('has a valid QR size and the three finder patterns', () => {
    const { size, dark } = modules(link, 2);
    const inner = size - 4;
    expect((inner - 17) % 4).toBe(0); // 21, 25, 29… modules: a real QR version
    // Each finder pattern: a 7×7 dark ring with a dark 3×3 centre, at three corners.
    for (const [ox, oy] of [[2, 2], [2 + inner - 7, 2], [2, 2 + inner - 7]] as const) {
      for (let i = 0; i < 7; i++) {
        expect(dark.has(`${ox + i},${oy}`)).toBe(true);
        expect(dark.has(`${ox + i},${oy + 6}`)).toBe(true);
        expect(dark.has(`${ox},${oy + i}`)).toBe(true);
        expect(dark.has(`${ox + 6},${oy + i}`)).toBe(true);
      }
      expect(dark.has(`${ox + 1},${oy + 1}`)).toBe(false);
      expect(dark.has(`${ox + 3},${oy + 3}`)).toBe(true);
    }
    // The quiet zone stays light.
    for (let i = 0; i < size; i++) expect(dark.has(`${i},0`) || dark.has(`0,${i}`)).toBe(false);
  });

  it('is deterministic and changes with the link', () => {
    expect(qrPath(link).d).toBe(qrPath(link).d);
    expect(qrPath(link).d).not.toBe(qrPath(`${link}x`).d);
  });

  it('saves a standalone, escaped SVG file', () => {
    const svg = qrSvgFile(link, 'Join <Cary> & "friends"');
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('<title>Join &lt;Cary&gt; &amp; &quot;friends&quot;</title>');
    expect(svg).not.toContain('<Cary>');
  });
});
