import { useEffect, useState } from 'react';
import type { ThemeMode } from '../types';
import { getAvatarColors, getInitials, getUserInitials, sanitizeAvatarUrl } from '../utils/format';

interface AvatarProps {
  kind: 'subject' | 'user';
  name: string;
  handle: string;
  avatarUrl?: string;
  theme: ThemeMode;
  size?: 'sm' | 'md' | 'lg';
  isSelf?: boolean;
}

export function Avatar({
  kind,
  name,
  handle,
  avatarUrl,
  theme,
  size = 'md',
  isSelf = false,
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeUrl = sanitizeAvatarUrl(avatarUrl);
  useEffect(() => {
    setImgFailed(false);
  }, [safeUrl]);
  const colors = getAvatarColors(handle || name, theme);
  const label = kind === 'subject' ? getInitials(name, 'PR') : getUserInitials(name, handle);

  const showImg = kind === 'user' && safeUrl && !imgFailed;

  return (
    <span
      className={`avatar avatar-${size} avatar-${kind}${isSelf ? ' avatar-self' : ''}`}
      style={
        showImg
          ? undefined
          : {
              backgroundColor: colors.bg,
              color: colors.fg,
              borderColor: isSelf ? 'var(--border-strong)' : colors.border,
            }
      }
      aria-hidden="true"
    >
      {showImg ? (
        <img
          src={safeUrl}
          alt=""
          className="avatar-img"
          loading="lazy"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span className="avatar-initials">{label}</span>
      )}
    </span>
  );
}
