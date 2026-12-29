import { useEffect, useState } from 'react';
import type { ImageSpec } from '../types';
import { getImageBlob } from '../storage/db';

interface CachedImageProps {
  deckId: string;
  image: ImageSpec;
  onOpenLightbox: (url: string, alt: string, caption?: string) => void;
}

export function CachedImage({ deckId, image, onOpenLightbox }: CachedImageProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    setMissing(false);
    setObjectUrl(null);

    getImageBlob(deckId, image.src)
      .then((blob) => {
        if (!active) return;
        if (blob) {
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        } else {
          setMissing(true);
        }
      })
      .catch(() => {
        if (active) setMissing(true);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [deckId, image.src]);

  if (missing) {
    return (
      <figure className="diagram-figure diagram-missing">
        <div className="diagram-missing-box">
          Schéma není dostupné offline: <code>{image.src}</code>
        </div>
        {image.caption && <figcaption className="diagram-caption">{image.caption}</figcaption>}
      </figure>
    );
  }

  if (!objectUrl) {
    return (
      <figure className="diagram-figure">
        <div className="diagram-placeholder">Načítám schéma…</div>
      </figure>
    );
  }

  return (
    <figure className="diagram-figure">
      <button
        type="button"
        className="diagram-button"
        onClick={() => onOpenLightbox(objectUrl, image.alt, image.caption)}
        aria-label={`Zvětšit schéma: ${image.alt || 'obrázek'}`}
      >
        <img src={objectUrl} alt={image.alt} className="diagram-img" loading="lazy" />
        <span className="diagram-zoom-hint">Klepnutím zvětšíte</span>
      </button>
      {image.caption && <figcaption className="diagram-caption">{image.caption}</figcaption>}
    </figure>
  );
}
