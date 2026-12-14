import React from 'react';

interface DominoMotifProps {
  accentColor?: string;
  className?: string;
}

/**
 * Small decorative inline SVG domino motif placed beside main Simulator headings.
 */
export const DominoMotif: React.FC<DominoMotifProps> = ({
  accentColor = 'var(--primary)',
  className = 'w-5 h-5 shrink-0',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <rect
      x="2.5"
      y="4"
      width="8"
      height="16"
      rx="2"
      fill="#FFFFFF"
      stroke={accentColor}
      strokeWidth="1.6"
    />
    <line x1="4" y1="12" x2="9" y2="12" stroke="#D3C9BC" strokeWidth="1.2" />
    <circle cx="6.5" cy="8" r="1.1" fill={accentColor} />
    <circle cx="6.5" cy="16" r="1.1" fill="#1B2540" />

    <g transform="rotate(14 17 16)">
      <rect
        x="13"
        y="4"
        width="8"
        height="16"
        rx="2"
        fill="#FAF7F2"
        stroke="#1B2540"
        strokeWidth="1.5"
      />
      <line x1="14.5" y1="12" x2="19.5" y2="12" stroke="#D3C9BC" strokeWidth="1.2" />
      <circle cx="17" cy="8" r="1.1" fill="#1B2540" />
      <circle cx="17" cy="16" r="1.1" fill={accentColor} />
    </g>
  </svg>
);
