import React, { useEffect, useState } from 'react';

interface ServerEmblemProps {
  name: string;
  iconUrl: string | null;
  size?: 'large' | 'small';
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Displays a server or group DM's embedded/CDN icon if available,
 * falling back cleanly on missing or expired icon URLs to a deterministic
 * geometric Checkpoint monogram emblem.
 */
export const ServerEmblem: React.FC<ServerEmblemProps> = ({ name, iconUrl, size = 'large' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [iconUrl]);

  if (iconUrl && !failed) {
    return (
      <img
        src={iconUrl}
        alt={name}
        className={`server-emblem-img ${size}`}
        onError={() => setFailed(true)}
      />
    );
  }

  const cleanWords = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    cleanWords.length >= 2
      ? (cleanWords[0][0] + cleanWords[1][0]).toUpperCase()
      : (cleanWords[0] || 'DC').slice(0, 2).toUpperCase();

  const h = hashString(name);
  const variant = h % 3;
  const gradId = `se-bg-${h.toString(36)}`;

  return (
    <svg viewBox="0 0 240 240" className={`server-emblem-svg ${size}`} aria-label={name}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={variant === 0 ? '#093440' : variant === 1 ? '#072a38' : '#0a3a3d'} />
          <stop offset="100%" stopColor="#031217" />
        </linearGradient>
      </defs>
      <rect width="240" height="240" fill={`url(#${gradId})`} />

      {variant === 0 && (
        <>
          <polygon
            points="120,24 214,186 26,186"
            fill="none"
            stroke="rgba(61,240,255,0.22)"
            strokeWidth="3"
          />
          <rect
            x="20"
            y="20"
            width="200"
            height="200"
            fill="none"
            stroke="rgba(61,240,255,0.34)"
            strokeWidth="2.5"
            strokeDasharray="10 6"
          />
        </>
      )}

      {variant === 1 && (
        <>
          <circle cx="120" cy="120" r="88" fill="none" stroke="rgba(61,240,255,0.24)" strokeWidth="3" />
          <circle
            cx="120"
            cy="120"
            r="68"
            fill="none"
            stroke="rgba(61,240,255,0.38)"
            strokeWidth="2"
            strokeDasharray="6 6"
          />
        </>
      )}

      {variant === 2 && (
        <>
          <polygon
            points="120,24 204,72 204,168 120,216 36,168 36,72"
            fill="none"
            stroke="rgba(61,240,255,0.34)"
            strokeWidth="3"
          />
          <line x1="36" y1="72" x2="204" y2="168" stroke="rgba(61,240,255,0.14)" strokeWidth="2" />
          <line x1="204" y1="72" x2="36" y2="168" stroke="rgba(61,240,255,0.14)" strokeWidth="2" />
        </>
      )}

      <text
        x="120"
        y="138"
        textAnchor="middle"
        fill="#3df0ff"
        fontFamily="Unbounded, sans-serif"
        fontWeight="900"
        fontSize="66"
      >
        {initials}
      </text>
    </svg>
  );
};
