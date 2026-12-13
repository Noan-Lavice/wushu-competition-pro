'use client';

import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { cn } from '@wcp/ui/utils';

/** QR code SVG d'un texte (adresse), généré dans le navigateur, sans réseau. */
export function QrCode({ value, className, label }: { value: string; className?: string; label?: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void QRCode.toString(value, { type: 'svg', errorCorrectionLevel: 'M', margin: 1 }).then((text) => {
      if (!cancelled) setSvg(text);
    });
    return () => {
      cancelled = true;
    };
  }, [value]);
  return (
    <div
      role="img"
      aria-label={label ?? `QR code : ${value}`}
      data-testid="qr-code"
      className={cn('aspect-square rounded-md bg-white p-1 [&>svg]:size-full', className)}
      // SVG produit par la bibliothèque qrcode à partir d'une adresse : pas de contenu utilisateur interprété.
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}
