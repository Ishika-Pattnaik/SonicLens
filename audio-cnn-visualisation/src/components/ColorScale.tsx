import { PALETTES, type PaletteId } from "~/lib/colors";

const ColorScale = ({
  width = 200,
  height = 12,
  palette = "magma",
  minLabel,
  maxLabel,
}: {
  width?: number;
  height?: number;
  palette?: PaletteId;
  minLabel?: string;
  maxLabel?: string;
}) => {
  const meta = PALETTES[palette];

  return (
    <div className="flex items-center gap-2.5">
      <span className="font-mono text-[11px] text-slate-400">
        {minLabel ?? meta.minLabel}
      </span>
      <div
        className="rounded-full border border-white/15 shadow-inner"
        style={{
          width: `${width}px`,
          height: `${height}px`,
          background: meta.gradient,
        }}
      />
      <span className="font-mono text-[11px] text-slate-400">
        {maxLabel ?? meta.maxLabel}
      </span>
    </div>
  );
};

export default ColorScale;
