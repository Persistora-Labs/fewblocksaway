import { Download } from 'lucide-react';
import { useMemo } from 'react';
import { qrPath, qrSvgFile } from '../lib/qr';
import { Button } from '../ui/primitives';

/**
 * A scannable code for a link: for a flyer at the courts, or a phone held up at a meetup.
 * Always dark on white (scanners struggle with inverted codes), in both themes.
 */
export function QrCode({ value, label, fileName, size = 176 }: { value: string; label: string; fileName: string; size?: number }) {
  const { size: n, d } = useMemo(() => qrPath(value), [value]);
  const download = () => {
    const blob = new Blob([qrSvgFile(value, label)], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.svg`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <figure className="flex flex-col items-center gap-2">
      <svg role="img" aria-label={label} viewBox={`0 0 ${n} ${n}`} width={size} height={size} shapeRendering="crispEdges" className="rounded-lg">
        <rect width={n} height={n} fill="#fff" />
        <path d={d} fill="#000" />
      </svg>
      <figcaption className="text-center text-[12px] text-muted">Scan with a phone camera</figcaption>
      <Button size="sm" variant="ghost" icon={<Download className="size-4" />} onClick={download}>
        Save QR code
      </Button>
    </figure>
  );
}
