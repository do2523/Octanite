const INK = '#172044';
const YELLOW = '#ffd85e';
const SHADE = '#f2b93b';
const BEAK = '#ff9a3d';
const CAP = '#6c8cf0';
const CAP_DARK = '#4a67cc';

const line = { stroke: INK, strokeWidth: 4, strokeLinejoin: 'round', strokeLinecap: 'round' };

/**
 * Ocanite's campus sidekick, drawn in profile facing left so the cap's brim
 * clearly points backward. Poses: "sit" (feet out front) and "wave".
 */
export function Duck({ pose = 'sit', className = '', title }) {
  return (
    <svg
      className={`duck ${className}`}
      viewBox="0 0 220 210"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {pose === 'wave' && (
        <g fill={BEAK} {...line}>
          <path d="M94 180v14l-18 8h30l3-8v-14z" />
          <path d="M134 180v14l-14 8h31l2-9-4-13z" />
        </g>
      )}
      {/* body and tail */}
      <path
        d="M62 128c-8 36 14 60 62 60 38 0 70-17 74-47l11-27c-14 8-25 9-36 5-15-12-38-17-58-13z"
        fill={YELLOW}
        {...line}
      />
      <path d="M70 160c12 18 33 25 58 25 24 0 45-7 57-21-9 17-31 24-61 24-27 0-45-9-54-28z" fill={SHADE} />
      {/* head */}
      <circle cx="99" cy="80" r="53" fill={YELLOW} {...line} />
      {/* beak */}
      <path d="M52 86c-19-2-37 3-37 12 0 6 8 8 17 8 3 9 22 12 38 1 5-8 2-18-18-21z" fill={BEAK} {...line} />
      <path d="M31 106c12 1 24-1 35-7" fill="none" {...line} strokeWidth="3" />
      {/* eye and cheek */}
      <ellipse cx="75" cy="76" rx="7" ry="9" fill={INK} />
      <circle cx="77.5" cy="72.5" r="2.6" fill="#fff" />
      <ellipse cx="94" cy="98" rx="10" ry="6" fill="#ff8f6b" opacity="0.5" />
      {/* backward cap: strap gap in front, brim behind */}
      <path d="M137 50c24-2 48 5 56 18-16 6-36 6-52 0z" fill={CAP_DARK} {...line} />
      <path d="M48 64c0-30 23-49 53-49 29 0 49 19 50 49-31-12-70-13-103 0z" fill={CAP} {...line} />
      <path d="M58 59c2-14 24-17 30-4-10 0-20 1-30 4z" fill={YELLOW} {...line} strokeWidth="3" />
      <path d="M56 56c10-5 23-6 33-4" fill="none" stroke={CAP_DARK} strokeWidth="5" strokeLinecap="round" />
      <path d="M104 16c14 9 22 24 22 39" fill="none" stroke={CAP_DARK} strokeWidth="3" strokeLinecap="round" />
      <circle cx="101" cy="14" r="5" fill={CAP_DARK} {...line} strokeWidth="3" />
      {/* a tuft of feathers poking through the gap */}
      <path d="M66 55c-1-8 2-12 7-15-1 5 1 7 4 8 1-4 4-6 8-6-3 4-3 8-2 12" fill={YELLOW} {...line} strokeWidth="3" />
      {pose === 'wave' ? (
        <g className="duck-wing">
          <path d="M152 138c4-24 19-45 40-53-1 9-3 12-7 17 7-2 11-1 15 1-5 5-8 8-13 9 4 1 6 3 8 6-9 18-24 28-43 20z" fill={YELLOW} {...line} />
        </g>
      ) : (
        <>
          <path d="M112 137c18-9 46-7 63 7-8 1-11 3-13 5 4 1 7 3 9 6-17 13-47 13-59-18z" fill={SHADE} {...line} />
          <g fill={BEAK} {...line}>
            <path d="M80 179c-12-1-31 5-35 16 12 5 20-1 24-3 0 6 8 8 14 5 3-5 8-9 15-11z" />
            <path d="M113 186c-9 2-24 10-24 19 12 3 17-3 21-5 2 6 11 6 15 2 2-5 5-9 10-12z" />
          </g>
        </>
      )}
    </svg>
  );
}

export function DuckHead({ className = '' }) {
  return (
    <svg className={className} viewBox="8 4 192 138" aria-hidden="true">
      <circle cx="99" cy="80" r="53" fill={YELLOW} {...line} />
      <path d="M52 86c-19-2-37 3-37 12 0 6 8 8 17 8 3 9 22 12 38 1 5-8 2-18-18-21z" fill={BEAK} {...line} />
      <ellipse cx="75" cy="76" rx="8" ry="10" fill={INK} />
      <path d="M137 50c24-2 48 5 56 18-16 6-36 6-52 0z" fill={CAP_DARK} {...line} />
      <path d="M48 64c0-30 23-49 53-49 29 0 49 19 50 49-31-12-70-13-103 0z" fill={CAP} {...line} />
      <path d="M58 59c2-14 24-17 30-4-10 0-20 1-30 4z" fill={YELLOW} {...line} />
    </svg>
  );
}
