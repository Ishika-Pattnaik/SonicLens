"use client";

import { useEffect, useMemo } from "react";
import { X } from "lucide-react";
import ColorScale from "~/components/ColorScale";
import FeatureMap from "~/components/FeatureMap";
import { type PaletteId } from "~/lib/colors";

export interface InspectedLayer {
  name: string;
  shape: number[];
  values: number[][];
  spectrogram?: boolean;
}

export default function LayerModal({
  layer,
  palette,
  onClose,
}: {
  layer: InspectedLayer | null;
  palette: PaletteId;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!layer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [layer, onClose]);

  const stats = useMemo(() => {
    if (!layer) return null;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let count = 0;

    for (const row of layer.values) {
      for (const val of row) {
        if (val < min) min = val;
        if (val > max) max = val;
        sum += val;
        count++;
      }
    }

    return {
      min: count > 0 ? min : 0,
      max: count > 0 ? max : 0,
      mean: count > 0 ? sum / count : 0,
    };
  }, [layer]);

  if (!layer || !stats) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="animate-fade-up w-full max-w-3xl rounded-2xl border border-white/15 bg-slate-900/95 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-cyan-400">
              Layer Inspector
            </p>
            <h3 className="text-xl font-semibold text-white">{layer.name}</h3>
            <p className="mt-0.5 font-mono text-xs text-slate-400">
              Tensor dimensions: {layer.shape.join(" × ")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="[&_canvas]:!h-72 sm:[&_canvas]:!h-80">
          <FeatureMap
            data={layer.values}
            title={`${layer.name} (${layer.shape.join(" × ")})`}
            spectrogram={layer.spectrogram}
            palette={palette}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4">
          <div className="flex flex-wrap gap-3 font-mono text-xs">
            <span className="rounded-md border border-white/10 bg-slate-950/70 px-2.5 py-1 text-slate-300">
              min: <strong className="text-cyan-300">{stats.min.toFixed(3)}</strong>
            </span>
            <span className="rounded-md border border-white/10 bg-slate-950/70 px-2.5 py-1 text-slate-300">
              mean: <strong className="text-indigo-300">{stats.mean.toFixed(3)}</strong>
            </span>
            <span className="rounded-md border border-white/10 bg-slate-950/70 px-2.5 py-1 text-slate-300">
              max: <strong className="text-amber-300">{stats.max.toFixed(3)}</strong>
            </span>
          </div>
          <ColorScale width={180} height={10} palette={palette} />
        </div>
      </div>
    </div>
  );
}
