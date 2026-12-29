import { useEffect, useState } from 'react';

interface ImageLightboxProps {
  url: string;
  alt: string;
  caption?: string;
  onClose: () => void;
}

const ZOOM_LEVELS = [1, 1.5, 2.25, 3];

export function ImageLightbox({ url, alt, caption, onClose }: ImageLightboxProps) {
  const [zoomIndex, setZoomIndex] = useState(0);
  const zoom = ZOOM_LEVELS[zoomIndex];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') {
        setZoomIndex((i) => Math.min(ZOOM_LEVELS.length - 1, i + 1));
      }
      if (e.key === '-') {
        setZoomIndex((i) => Math.max(0, i - 1));
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const cycleZoom = () => {
    setZoomIndex((i) => (i + 1) % ZOOM_LEVELS.length);
  };

  return (
    <div
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={alt || 'Prohlížeč schématu'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lightbox-toolbar">
        <span className="lightbox-title">{alt || 'Schéma'}</span>
        <div className="lightbox-controls">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
            disabled={zoomIndex === 0}
            aria-label="Oddálit"
          >
            −
          </button>
          <span className="lightbox-zoom-label">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZoomIndex((i) => Math.min(ZOOM_LEVELS.length - 1, i + 1))}
            disabled={zoomIndex === ZOOM_LEVELS.length - 1}
            aria-label="Přiblížit"
          >
            +
          </button>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Zavřít
          </button>
        </div>
      </div>

      <div className="lightbox-stage">
        <div
          className="lightbox-image-wrap"
          style={{ width: `${zoom * 100}%`, maxWidth: zoom === 1 ? '100%' : 'none' }}
        >
          <img
            src={url}
            alt={alt}
            className="lightbox-img"
            onClick={cycleZoom}
            title="Klepnutím přepnete přiblížení"
          />
        </div>
      </div>

      {caption && <div className="lightbox-caption">{caption}</div>}
    </div>
  );
}
