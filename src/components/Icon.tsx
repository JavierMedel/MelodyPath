/**
 * Original line icons drawn for MelodyPath on a 24 × 24 grid.
 * Decorative by default (aria-hidden); pass `title` to expose a label.
 */
import type { ReactNode } from 'react';

const filled = { fill: 'currentColor', stroke: 'none' } as const;

const ICONS = {
  logo: (
    <>
      <rect x="2.5" y="12.5" width="5.5" height="9" rx="1.2" />
      <rect x="9.25" y="8" width="5.5" height="13.5" rx="1.2" />
      <rect x="16" y="3.5" width="5.5" height="18" rx="1.2" />
      <rect x="6.6" y="12.5" width="3.6" height="4.6" rx="0.8" {...filled} />
      <rect x="13.35" y="8" width="3.6" height="5.6" rx="0.8" {...filled} />
    </>
  ),
  home: (
    <>
      <path d="M3 10.5 12 3.2l9 7.3" />
      <path d="M5.2 9v11.3h4.9v-6.1h3.8v6.1h4.9V9" />
    </>
  ),
  learn: (
    <>
      <path d="M12 6.6C10 5.1 7 4.6 3.4 5.1v13.3c3.6-.5 6.6 0 8.6 1.5 2-1.5 5-2 8.6-1.5V5.1C17 4.6 14 5.1 12 6.6Z" />
      <path d="M12 6.6v13.3" />
    </>
  ),
  songs: (
    <>
      <path d="M9 17.8V5.6l11-2.2v12.1" />
      <ellipse cx="6.4" cy="17.9" rx="2.7" ry="2.3" />
      <ellipse cx="17.4" cy="15.6" rx="2.7" ry="2.3" />
    </>
  ),
  piano: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2" />
      <path d="M7.25 19.5V13M12 19.5V13M16.75 19.5V13" />
      <rect x="5.6" y="4.5" width="3.2" height="8.5" rx="0.6" {...filled} />
      <rect x="10.4" y="4.5" width="3.2" height="8.5" rx="0.6" {...filled} />
      <rect x="15.2" y="4.5" width="3.2" height="8.5" rx="0.6" {...filled} />
    </>
  ),
  progress: (
    <>
      <path d="M3 20.5h18" />
      <rect x="5" y="11" width="3.4" height="6.5" rx="0.8" />
      <rect x="10.3" y="5.5" width="3.4" height="12" rx="0.8" />
      <rect x="15.6" y="13.5" width="3.4" height="4" rx="0.8" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 6.5h9.5M17.5 6.5H20M4 12h3.5M11.5 12H20M4 17.5h11M19 17.5h1" />
      <circle cx="15.5" cy="6.5" r="2" />
      <circle cx="9.5" cy="12" r="2" />
      <circle cx="17" cy="17.5" r="2" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.2" />
      <path d="M12 7.6h.01" strokeWidth="2.6" />
    </>
  ),
  chevronLeft: <path d="m14.5 18-6-6 6-6" />,
  chevronRight: <path d="m9.5 18 6-6-6-6" />,
  chevronDown: <path d="m6 9.5 6 6 6-6" />,
  chevronUp: <path d="m6 14.5 6-6 6 6" />,
  arrowRight: <path d="M4.5 12h15M13.5 6l6 6-6 6" />,
  play: <path d="M7.5 4.8v14.4L19 12 7.5 4.8Z" {...filled} />,
  pause: (
    <>
      <rect x="6" y="4.8" width="4" height="14.4" rx="1" {...filled} />
      <rect x="14" y="4.8" width="4" height="14.4" rx="1" {...filled} />
    </>
  ),
  stop: <rect x="5.8" y="5.8" width="12.4" height="12.4" rx="2" {...filled} />,
  restart: (
    <>
      <path d="M4.2 12.5a7.9 7.9 0 1 0 2.4-6.2" />
      <path d="M4.2 3.8v4.6h4.6" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  volume: (
    <>
      <path d="M4 9.4h3.4L12 5.4v13.2l-4.6-4H4Z" />
      <path d="M15.4 9.2a4 4 0 0 1 0 5.6M18 6.6a7.6 7.6 0 0 1 0 10.8" />
    </>
  ),
  mute: (
    <>
      <path d="M4 9.4h3.4L12 5.4v13.2l-4.6-4H4Z" />
      <path d="m15.8 9.6 4.8 4.8M20.6 9.6l-4.8 4.8" />
    </>
  ),
  check: <path d="m5 12.6 4.4 4.4L19 7.4" />,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  star: <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" />,
  starFilled: <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" fill="currentColor" />,
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m20 20-4.3-4.3" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3.8 2.6 20.2h18.8Z" />
      <path d="M12 10v4.4" />
      <path d="M12 17.2h.01" strokeWidth="2.6" />
    </>
  ),
  error: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.4v5.6" />
      <path d="M12 16.4h.01" strokeWidth="2.6" />
    </>
  ),
  success: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.3 2.8 2.8 5.3-5.6" />
    </>
  ),
  metronome: (
    <>
      <path d="M9.2 3.2h5.6l3.6 17.6H5.6Z" />
      <path d="m12 15.2 5.2-9.2" />
      <path d="M7.1 16.6h9.8" />
    </>
  ),
  listen: (
    <>
      <path d="M4 15.5v-3.3a8 8 0 0 1 16 0v3.3" />
      <rect x="3" y="14" width="4.4" height="6.4" rx="1.6" />
      <rect x="16.6" y="14" width="4.4" height="6.4" rx="1.6" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12.5" rx="2" />
      <path d="M6.2 10h.01M9.4 10h.01M12.6 10h.01M15.8 10h.01M17.8 14.4h.01M6.2 14.4h.01" strokeWidth="2.2" />
      <path d="M9.2 14.4h5.6" />
    </>
  ),
  midi: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <path d="M7.6 12.4h.01M16.4 12.4h.01M9 8.9h.01M15 8.9h.01M12 7.6h.01" strokeWidth="2.4" />
      <path d="M10.4 16.6h3.2" />
    </>
  ),
  touch: (
    <>
      <path d="M9.2 11.4V5.4a1.6 1.6 0 0 1 3.2 0v5.2" />
      <path d="M12.4 10V8.9a1.6 1.6 0 0 1 3.2 0v1.8" />
      <path d="M15.6 10.4a1.6 1.6 0 0 1 3.2 0v4.3a6.3 6.3 0 0 1-6.3 6.3h-.8a6 6 0 0 1-5-2.6L4.4 15.6a1.6 1.6 0 0 1 2.6-1.9l2.2 2.4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.2V12l3.2 2.1" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  download: <path d="M12 4v11M7.2 10.4 12 15.2l4.8-4.8M5 20h14" />,
  upload: <path d="M12 15.6V4.6M7.2 9.4 12 4.6l4.8 4.8M5 20h14" />,
  trash: <path d="M4.5 7h15M9.6 7V4.4h4.8V7M6.4 7l1 13.2h9.2l1-13.2" />,
  repeat: (
    <>
      <path d="m16.8 3.6 3 3-3 3" />
      <path d="M4.2 11.4V10a3.4 3.4 0 0 1 3.4-3.4h12.2" />
      <path d="m7.2 20.4-3-3 3-3" />
      <path d="M19.8 12.6V14a3.4 3.4 0 0 1-3.4 3.4H4.2" />
    </>
  ),
  range: (
    <>
      <path d="M7.4 4.4H4.4v15.2h3M16.6 4.4h3v15.2h-3" />
      <path d="M9.4 12h5.2" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <circle cx="12" cy="12" r="4.6" />
      <circle cx="12" cy="12" r="1.1" {...filled} />
    </>
  ),
  bulb: (
    <>
      <path d="M9.2 18h5.6M10.2 21h3.6" />
      <path d="M12 3.2a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1v.4h5v-.4c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3.2Z" />
    </>
  ),
  flag: <path d="M5.4 21V4M5.4 4.6h11.4l-2.2 4 2.2 4H5.4" />,
  external: (
    <>
      <path d="M14 4h6v6M20 4l-8.6 8.6" />
      <path d="M18 14v5.2a.8.8 0 0 1-.8.8H4.8a.8.8 0 0 1-.8-.8V6.8a.8.8 0 0 1 .8-.8H10" />
    </>
  ),
  hands: (
    <>
      <path d="M8.4 20.6c-2.6 0-4.4-2-4.4-4.6V9.4a1.3 1.3 0 0 1 2.6 0v3M6.6 12.2V6.4a1.3 1.3 0 0 1 2.6 0v5.4M9.2 11.6V5.2a1.3 1.3 0 0 1 2.6 0V12" />
      <path d="M15.6 20.6c2.6 0 4.4-2 4.4-4.6V9.4a1.3 1.3 0 0 0-2.6 0v3M17.4 12.2V6.4a1.3 1.3 0 0 0-2.6 0v5.4M14.8 11.6V5.2a1.3 1.3 0 0 0-2.6 0V12" />
    </>
  ),
  score: (
    <>
      <path d="M3 6.5h18M3 9.5h18M3 12.5h18M3 15.5h18M3 18.5h18" strokeWidth="1.2" />
      <ellipse cx="9" cy="15.5" rx="2" ry="1.5" {...filled} />
      <path d="M10.9 15.2V6" />
    </>
  ),
  offline: (
    <>
      <path d="M3.5 3.5 20.5 20.5" />
      <path d="M8.6 9.2A8 8 0 0 0 4 11.6M12 8.4a10.4 10.4 0 0 1 8 3.3M7.4 14.6a6.4 6.4 0 0 1 3.3-1.7M15.3 13.3a6.4 6.4 0 0 1 1.3 1.1" />
      <path d="M12 18.6h.01" strokeWidth="2.6" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  className?: string;
  title?: string;
  size?: number;
}

export function Icon({ name, className, title, size }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      width={size}
      height={size}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {ICONS[name]}
    </svg>
  );
}
