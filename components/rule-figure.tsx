import type { RuleId } from "@/lib/reasons";
import { ACCENT, AIRBAG, INK, stopColor, VOID_FILL } from "@/lib/palette";

const BOX = "#c9b89a";

/** A small schematic for each packing rule. Side views have the nose at the left and the door at the right. */
export function RuleFigure({ rule }: { rule: RuleId }) {
  return (
    <svg width="112" height="64" viewBox="0 0 112 64" aria-hidden="true" className="shrink-0">
      {rule === "stop-order" ? (
        <g>
          <rect x="4" y="10" width="100" height="40" fill="none" stroke={INK} />
          {[2, 1, 0].map((s, k) => (
            <g key={s}>
              <rect x={6 + k * 32} y={22} width={30} height={27} fill={stopColor(s)} />
              <text x={21 + k * 32} y={39} textAnchor="middle" fontSize="11" fill="#f1eee7" fontFamily="var(--font-plex-mono)">
                {s + 1}
              </text>
            </g>
          ))}
          <rect x="103" y="10" width="3" height="40" fill={ACCENT} />
          <text x="4" y="62" fontSize="8.5" fill={INK} fontFamily="var(--font-plex-mono)">nose</text>
          <text x="106" y="62" textAnchor="end" fontSize="8.5" fill={INK} fontFamily="var(--font-plex-mono)">door</text>
        </g>
      ) : rule === "heavy-low" ? (
        <g>
          <line x1="10" y1="56" x2="102" y2="56" stroke={INK} />
          <rect x="30" y="30" width="52" height="26" fill="#8f7d5e" stroke={INK} />
          <rect x="36" y="14" width="22" height="16" fill={BOX} stroke={INK} />
          <rect x="58" y="18" width="18" height="12" fill={BOX} stroke={INK} />
          <text x="56" y="47" textAnchor="middle" fontSize="9" fill="#f1eee7" fontFamily="var(--font-plex-mono)">heavy</text>
        </g>
      ) : rule === "stacked" ? (
        <g>
          <line x1="10" y1="56" x2="102" y2="56" stroke={INK} />
          <rect x="22" y="34" width="34" height="22" fill={BOX} stroke={INK} />
          <rect x="56" y="34" width="34" height="22" fill={BOX} stroke={INK} />
          <rect x="22" y="12" width="68" height="22" fill={BOX} stroke={ACCENT} strokeWidth="2" />
          <path d="M22 34h68" stroke={INK} strokeWidth="3" />
          <text x="96" y="9" textAnchor="end" fontSize="8.5" fill={INK} fontFamily="var(--font-plex-mono)">flat</text>
        </g>
      ) : rule === "delicate-top" ? (
        <g>
          <line x1="10" y1="56" x2="102" y2="56" stroke={INK} />
          <rect x="28" y="32" width="56" height="24" fill={BOX} stroke={INK} />
          <rect x="36" y="14" width="40" height="18" fill={BOX} stroke={INK} />
          <rect x="53" y="14" width="6" height="18" fill="#efe9dc" />
          <rect x="36" y="14" width="40" height="18" fill="none" stroke={INK} />
          <path d="M48 3l16 8M64 3L48 11" stroke={ACCENT} strokeWidth="1.6" />
        </g>
      ) : rule === "braced" ? (
        <g>
          {/* top view: sidewalls, boxes tight on lanes, an airbag, void fill, the load bar across the face */}
          <path d="M4 8h100M4 56h100" stroke={INK} strokeWidth="1.5" />
          <rect x="8" y="9" width="30" height="23" fill={BOX} stroke={INK} />
          <rect x="8" y="32" width="30" height="23" fill={BOX} stroke={INK} />
          <rect x="38" y="9" width="30" height="16" fill={BOX} stroke={INK} />
          <rect x="38" y="25" width="30" height="6" fill={AIRBAG} stroke={INK} strokeOpacity="0.4" />
          <rect x="38" y="31" width="30" height="24" fill={VOID_FILL} stroke={INK} strokeOpacity="0.4" />
          <rect x="70" y="8" width="3" height="48" fill={INK} />
          <text x="77" y="35" fontSize="8.5" fill={INK} fontFamily="var(--font-plex-mono)">bar</text>
        </g>
      ) : (
        <g>
          <rect x="4" y="10" width="100" height="30" fill="none" stroke={INK} />
          <rect x="44" y="10" width="20" height="30" fill={INK} fillOpacity="0.1" />
          <circle cx="12" cy="46" r="3" fill="none" stroke={INK} />
          <circle cx="88" cy="46" r="4" fill="none" stroke={INK} />
          <circle cx="97" cy="46" r="4" fill="none" stroke={INK} />
          <path d="M55 4v42" stroke={ACCENT} strokeWidth="1.6" />
          <text x="54" y="60" textAnchor="middle" fontSize="8.5" fill={INK} fontFamily="var(--font-plex-mono)">40 to 60%</text>
        </g>
      )}
    </svg>
  );
}
