"use client";

import { cx } from "./ui";

// Numbered lines match the measurement field numbers (1–12) from the API catalog.
const LINES: Record<number, { d: string; label: [number, number] }> = {
  1: { d: "M176 14 L176 404", label: [186, 210] },
  2: { d: "M89 64 Q100 70 111 64", label: [100, 56] },
  3: { d: "M60 82 L140 82", label: [150, 80] },
  4: { d: "M64 112 Q100 120 136 112", label: [150, 116] },
  5: { d: "M71 160 Q100 166 129 160", label: [144, 162] },
  6: { d: "M66 202 Q100 210 134 202", label: [148, 206] },
  7: { d: "M58 84 L36 214", label: [30, 146] },
  8: { d: "M28 220 Q38 226 48 220", label: [18, 234] },
  9: { d: "M86 70 L86 286", label: [78, 296] },
  10: { d: "M138 162 L134 398", label: [148, 330] },
  11: { d: "M104 230 L108 398", label: [118, 380] },
  12: { d: "M68 252 Q84 258 99 252", label: [56, 262] },
};

export function BodyGuide({
  active,
  highlight,
  className,
}: {
  active?: number | null;
  highlight?: number[];
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 200 420"
      className={cx("h-auto w-full", className)}
      role="img"
      aria-label="Measurement guide"
    >
      {/* figure */}
      <g
        fill="#efe8dc"
        stroke="#c9bda8"
        strokeWidth="1.5"
        strokeLinejoin="round"
      >
        <circle cx="100" cy="34" r="20" />
        <path d="M92 52 L92 66 L108 66 L108 52" />
        <path d="M62 80 Q100 70 138 80 L134 140 L130 160 L134 210 L124 400 L106 400 L101 236 L99 236 L94 400 L76 400 L66 210 L70 160 L66 140 Z" />
        <path d="M62 80 L52 92 L34 214 L46 218 L66 120 Z" />
        <path d="M138 80 L148 92 L166 214 L154 218 L134 120 Z" />
      </g>
      {Object.entries(LINES).map(([no, l]) => {
        const n = Number(no);
        const on = active === n;
        const visible = !highlight || highlight.includes(n);
        return (
          <g
            key={n}
            opacity={visible ? 1 : 0.15}
            className="transition-opacity"
          >
            <path
              d={l.d}
              fill="none"
              stroke={on ? "#e08a1e" : "#1d2a44"}
              strokeWidth={on ? 3 : 1.4}
              strokeDasharray={
                n === 1 || n === 9 || n === 10 || n === 11 ? "4 3" : undefined
              }
              strokeLinecap="round"
            />
            <circle
              cx={l.label[0]}
              cy={l.label[1]}
              r="8"
              fill={on ? "#e08a1e" : "#1d2a44"}
            />
            <text
              x={l.label[0]}
              y={l.label[1] + 3.5}
              textAnchor="middle"
              fontSize="9"
              fontWeight="700"
              fill="#fff"
            >
              {n}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
