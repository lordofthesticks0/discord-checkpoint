import React, { useEffect, useState } from 'react';

interface AvatarImgProps {
  src?: string | null;
  name: string;
  className?: string;
}

function getInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return '??';
}

export const AvatarImg: React.FC<AvatarImgProps> = ({ src, name, className = 'avatar-circle' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        className={className}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div className={`${className} avatar-fallback`} aria-label={name}>
      <span>{getInitials(name)}</span>
    </div>
  );
};
