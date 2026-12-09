import React, { useEffect, useState } from 'react';

interface GameCoverProps {
  src?: string | null;
  name: string;
}

export const GameCover: React.FC<GameCoverProps> = ({ src, name }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return <img src={src} alt={name} onError={() => setFailed(true)} />;
  }

  const initials = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="game-cover-fallback" aria-label={name}>
      <div className="game-cover-grid" />
      <span className="game-cover-mono">{initials || 'GM'}</span>
      <span className="game-cover-label">{name}</span>
    </div>
  );
};
