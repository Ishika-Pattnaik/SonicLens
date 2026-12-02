"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { getColor, type PaletteId } from "~/lib/colors";

interface HoverInfo {
  row: number;
  col: number;
  value: number;
}

const FeatureMap = ({
  data,
  title,
  internal,
  spectrogram,
  palette = "magma",
  onInspect,
}: {
  data: number[][];
  title: string;
  internal?: boolean;
  spectrogram?: boolean;
  palette?: PaletteId;
  onInspect?: () => void;
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hover, setHover] = useState<HoverInfo | null>(null);

  const mapHeight = data.length;
  const mapWidth = data[0]?.length ?? 0;

  const absMax = useMemo(() => {
    let max = 0;
    for (const row of data) {
      for (const val of row) {
        const abs = Math.abs(val ?? 0);
        if (abs > max) max = abs;
      }
    }
    return max;
  }, [data]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || mapHeight === 0 || mapWidth === 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imgData = ctx.createImageData(mapWidth, mapHeight);
    const pixels = imgData.data;

    let offset = 0;
    for (let i = 0; i < mapHeight; i++) {
      const row = data[i];
      for (let j = 0; j < mapWidth; j++) {
        const value = row?.[j] ?? 0;
        const normalized = absMax === 0 ? 0 : value / absMax;
        const [r, g, b] = getColor(normalized, palette);
        pixels[offset] = r;
        pixels[offset + 1] = g;
        pixels[offset + 2] = b;
        pixels[offset + 3] = 255;
        offset += 4;
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }, [data, mapHeight, mapWidth, absMax, palette]);

  if (!data || mapHeight === 0 || mapWidth === 0) return null;

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const col = Math.min(
      mapWidth - 1,
      Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * mapWidth)),
    );
    const row = Math.min(
      mapHeight - 1,
      Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * mapHeight)),
    );
    const value = data[row]?.[col] ?? 0;
    setHover({ row, col, value });
  };

  return (
    <div className="group w-full text-center">
      <div
        onClick={onInspect}
        className={`relative overflow-hidden rounded-lg border border-white/10 bg-slate-950/80 transition-all duration-200 ${
          onInspect
            ? "cursor-pointer hover:border-cyan-400/50 hover:shadow-[0_0_20px_-4px_rgba(34,211,238,0.35)]"
            : ""
        } ${
          internal
            ? "mx-auto w-full max-w-36"
            : spectrogram
              ? "w-full"
              : "mx-auto w-full max-w-[500px]"
        }`}
      >
        <canvas
          ref={canvasRef}
          width={mapWidth}
          height={mapHeight}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHover(null)}
          style={{ imageRendering: spectrogram ? "auto" : "pixelated" }}
          className={`block w-full ${
            spectrogram
              ? "h-48 sm:h-56"
              : internal
                ? "h-16"
                : "h-28 sm:h-32"
          }`}
        />

        {onInspect && !internal && (
          <span className="pointer-events-none absolute top-2 right-2 flex items-center gap-1 rounded-md bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-medium text-slate-300 opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100">
            <Maximize2 className="h-3 w-3 text-cyan-400" />
            Inspect
          </span>
        )}

        {hover && !internal && (
          <div className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-slate-950/80 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200 backdrop-blur-sm">
            [{hover.row}, {hover.col}] = {hover.value.toFixed(2)}
          </div>
        )}
      </div>
      <p className="mt-1.5 font-mono text-[11px] text-slate-400">{title}</p>
    </div>
  );
};

export default FeatureMap;
