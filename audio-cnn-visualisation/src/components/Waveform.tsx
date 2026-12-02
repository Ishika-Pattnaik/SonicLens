"use client";

import { useId } from "react";

const Waveform = ({
  data,
  title,
  progress = 0,
  isPlaying = false,
  onSeek,
}: {
  data: number[];
  title: string;
  progress?: number;
  isPlaying?: boolean;
  onSeek?: (ratio: number) => void;
}) => {
  const gradientId = useId();

  if (!data || data.length === 0) return null;

  const width = 640;
  const height = 220;
  const centerY = height / 2;

  const validData = data.filter((val) => !isNaN(val) && isFinite(val));
  if (validData.length === 0) return null;

  const min = Math.min(...validData);
  const max = Math.max(...validData);
  const absPeak = Math.max(Math.abs(min), Math.abs(max));
  const scaleY = height * 0.42;

  const points = validData.map((sample, i) => {
    const x =
      validData.length === 1 ? width / 2 : (i / (validData.length - 1)) * width;
    const normalized = absPeak > 0 ? sample / absPeak : 0;
    const y = centerY - normalized * scaleY;
    return { x, y };
  });

  const linePath = points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
    .join(" ");

  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const areaPath =
    firstPt && lastPt
      ? `${linePath} L ${lastPt.x.toFixed(2)} ${centerY} L ${firstPt.x.toFixed(2)} ${centerY} Z`
      : linePath;

  const clampedProgress = Math.max(0, Math.min(1, progress));
  const playheadX = clampedProgress * width;

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    onSeek(Math.max(0, Math.min(1, ratio)));
  };

  return (
    <div className="flex h-full w-full flex-col justify-between">
      <div className="relative overflow-hidden rounded-lg border border-white/10 bg-slate-950/80 p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          onClick={handleClick}
          className={`block h-44 w-full sm:h-52 ${onSeek ? "cursor-pointer" : ""}`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.4" />
              <stop offset="50%" stopColor="#818cf8" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.4" />
            </linearGradient>
          </defs>

          {/* Subtle center axis and quarter grid lines */}
          <line
            x1="0"
            y1={centerY * 0.5}
            x2={width}
            y2={centerY * 0.5}
            stroke="rgba(148,163,184,0.08)"
            strokeDasharray="4 4"
          />
          <line
            x1="0"
            y1={centerY}
            x2={width}
            y2={centerY}
            stroke="rgba(148,163,184,0.2)"
            strokeWidth="1"
          />
          <line
            x1="0"
            y1={centerY * 1.5}
            x2={width}
            y2={centerY * 1.5}
            stroke="rgba(148,163,184,0.08)"
            strokeDasharray="4 4"
          />

          <path d={areaPath} fill={`url(#${gradientId})`} />
          <path
            d={linePath}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="1.75"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {(isPlaying || clampedProgress > 0) && (
            <g>
              <line
                x1={playheadX}
                y1="0"
                x2={playheadX}
                y2={height}
                stroke="#f59e0b"
                strokeWidth="2"
              />
              <circle cx={playheadX} cy="10" r="4" fill="#f59e0b" />
            </g>
          )}
        </svg>
      </div>
      <p className="mt-2 text-center font-mono text-[11px] text-slate-400">
        {title}
      </p>
    </div>
  );
};

export default Waveform;
