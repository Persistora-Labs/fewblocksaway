import { encode } from 'uqr';

/**
 * A QR code as one SVG path, drawn by us (no HTML from the library), so it can be shown, printed
 * on a flyer or saved. Encoded entirely in the browser: the link never goes to a QR service.
 * Error correction "M" survives a little smudging on paper and keeps short links small.
 */
export function qrPath(text: string, border = 2): { size: number; d: string } {
  const { data } = encode(text, { ecc: 'M', border });
  const size = data.length;
  let d = '';
  for (let y = 0; y < size; y++) {
    const row = data[y]!;
    // One horizontal run per stretch of dark modules keeps the path short.
    for (let x = 0; x < size; ) {
      if (!row[x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < size && row[x]) x++;
      d += `M${start} ${y}h${x - start}v1h-${x - start}z`;
    }
  }
  return { size, d };
}

/** A standalone SVG file for the same code: dark on white, whatever the app's theme. */
export function qrSvgFile(text: string, title: string): string {
  const { size, d } = qrPath(text, 4);
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 10}" height="${size * 10}" shape-rendering="crispEdges"><title>${esc(title)}</title><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
