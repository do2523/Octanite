const INK = '#103a4c';
const CREAM = '#fbfeff';
const BUTTER = '#ffd85e';
const PERI = '#8fd2ee';
const CORAL = '#ff9d8a';
const SEA = '#178c96';
const line = { stroke: INK, strokeWidth: 3, strokeLinejoin: 'round', strokeLinecap: 'round' };

const Frame = ({ children }) => (
  <svg className="art" viewBox="0 0 140 100" aria-hidden="true">{children}</svg>
);

/** A snapshot with a small landscape, reused across the tool drawings. */
const Photo = ({ x, y, w = 56, h = 64, sky = PERI, tilt = 0 }) => (
  <g transform={`rotate(${tilt} ${x + w / 2} ${y + h / 2})`}>
    <rect x={x} y={y} width={w} height={h} rx="6" fill={CREAM} {...line} />
    <rect x={x + 6} y={y + 6} width={w - 12} height={h - 20} rx="3" fill={sky} />
    <circle cx={x + w - 17} cy={y + 18} r="6" fill={BUTTER} />
    <path d={`M${x + 6} ${y + h - 14}l${(w - 12) * 0.36} -${h * 0.3} ${(w - 12) * 0.24} ${h * 0.18} ${(w - 12) * 0.16} -${h * 0.1} ${(w - 12) * 0.24} ${h * 0.22}z`} fill="#3f93a3" />
  </g>
);

export const HeicArt = () => (
  <Frame>
    <Photo x={10} y={16} tilt={-9} sky={CORAL} />
    <Photo x={74} y={20} tilt={8} />
    <path d="M52 18c10-12 28-12 38-1" fill="none" stroke={SEA} strokeWidth="4" strokeLinecap="round" />
    <path d="M91 7v12l-12-1" fill="none" stroke={SEA} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
  </Frame>
);

export const ResizeArt = () => (
  <Frame>
    <Photo x={30} y={14} w={80} h={70} />
    <g fill={BUTTER} {...line}>
      {[[30, 14], [110, 14], [30, 84], [110, 84]].map(([x, y]) => <rect key={`${x}-${y}`} x={x - 7} y={y - 7} width="14" height="14" rx="3" />)}
    </g>
    <path d="M118 92l14 6M132 98l-3-10M132 98l-10 1" fill="none" stroke={SEA} strokeWidth="3.5" strokeLinecap="round" />
    <path d="M22 8L8 2M8 2l3 10M8 2l10-1" fill="none" stroke={SEA} strokeWidth="3.5" strokeLinecap="round" />
  </Frame>
);

export const QrArt = () => (
  <Frame>
    <g fill="none" strokeLinecap="round">
      <path d="M32 50l-12 12a13 13 0 0018 18l12-12" stroke={PERI} strokeWidth="9" />
      <path d="M38 62l14-14a13 13 0 00-2-19" stroke={SEA} strokeWidth="9" />
    </g>
    <g transform="rotate(5 98 50)">
      <rect x="68" y="20" width="60" height="60" rx="7" fill={CREAM} {...line} />
      <g fill={INK}>
        {[[75, 27], [105, 27], [75, 57]].map(([x, y]) => (
          <path key={`${x}-${y}`} d={`M${x} ${y}h16v16h-16zM${x + 4} ${y + 4}v8h8v-8z`} fillRule="evenodd" />
        ))}
        <path d="M96 29h5v10h-5zM96 47h10v5H96zM110 47h11v5h-11zM76 47h6v5h-6zM86 47h5v5h-5zM97 58h6v6h-6zM107 56h5v12h-5zM116 60h6v6h-6zM96 69h12v5H96zM116 70h6v5h-6z" />
      </g>
    </g>
  </Frame>
);

export const CalendarArt = () => (
  <Frame>
    <rect x="30" y="18" width="80" height="72" rx="10" fill={CREAM} {...line} />
    <path d="M30 38V28c0-6 4-10 10-10h60c6 0 10 4 10 10v10z" fill={CORAL} {...line} />
    <path d="M50 10v16M90 10v16" stroke={PERI} strokeWidth="6" strokeLinecap="round" />
    <g fill={PERI}>
      {[48, 66, 84].flatMap((x) => [50, 68].map((y) => <rect key={`${x}${y}`} x={x - 5} y={y - 4} width="13" height="11" rx="3" />))}
    </g>
    <rect x="79" y="64" width="13" height="11" rx="3" fill={BUTTER} {...line} strokeWidth="2" />
  </Frame>
);

export const Sparkle = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 1c1 7 4 10 11 11-7 1-10 4-11 11-1-7-4-10-11-11 7-1 10-4 11-11z" fill="currentColor" />
  </svg>
);
