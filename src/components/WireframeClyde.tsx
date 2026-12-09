import React from 'react';

interface WireframeClydeProps {
  onClick?: () => void;
}

/**
 * Top-left spinning cyan wireframe Discord Clyde emblem matching Discord Checkpoint chrome.
 * Uses CSS 3D rotateY with front/back/rim depth layers so it spins crisply like screenshot 6.
 */
export const WireframeClyde: React.FC<WireframeClydeProps> = ({ onClick }) => {
  const clydeSvg = (
    <svg width="34" height="28" viewBox="0 0 127.14 96.36" fill="none">
      <path
        d="M107.7 8.07A105.15 105.15 0 0 0 81.47 0a72.06 72.06 0 0 0-3.36 6.83 97.68 97.68 0 0 0-29.11 0A72.37 72.37 0 0 0 45.64 0a105.89 105.89 0 0 0-26.25 8.09C2.79 32.65-1.71 56.6.54 80.21a105.73 105.73 0 0 0 32.17 16.15 77.7 77.7 0 0 0 6.89-11.11 68.42 68.42 0 0 1-10.85-5.18c.91-.66 1.8-1.34 2.66-2a75.57 75.57 0 0 0 64.32 0c.87.71 1.76 1.39 2.66 2a68.68 68.68 0 0 1-10.87 5.19 77 77 0 0 0 6.89 11.1 105.25 105.25 0 0 0 32.19-16.14c2.64-27.38-4.51-51.11-18.9-72.15Z"
        stroke="#3df0ff"
        strokeWidth="3.8"
        fill="rgba(2, 16, 20, 0.75)"
      />
      <ellipse cx="42.45" cy="54.2" rx="9.2" ry="10.2" stroke="#3df0ff" strokeWidth="3.6" fill="none" />
      <ellipse cx="84.69" cy="54.2" rx="9.2" ry="10.2" stroke="#3df0ff" strokeWidth="3.6" fill="none" />
    </svg>
  );

  return (
    <button
      type="button"
      className="clyde-btn"
      onClick={onClick}
      title="Back to start"
      aria-label="Discord Checkpoint home"
    >
      <div className="clyde-3d">
        <div className="clyde-face clyde-front">{clydeSvg}</div>
        <div className="clyde-face clyde-mid">{clydeSvg}</div>
        <div className="clyde-face clyde-back">{clydeSvg}</div>
      </div>
    </button>
  );
};
