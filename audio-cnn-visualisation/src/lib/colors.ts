export type PaletteId = "magma" | "ice-ember" | "viridis" | "cyber";

export interface PaletteMeta {
  id: PaletteId;
  label: string;
  gradient: string;
  minLabel: string;
  maxLabel: string;
}

export const PALETTES: Record<PaletteId, PaletteMeta> = {
  magma: {
    id: "magma",
    label: "Magma",
    gradient:
      "linear-gradient(to right, rgb(12, 10, 34), rgb(120, 30, 118), rgb(232, 86, 62), rgb(252, 244, 184))",
    minLabel: "Low",
    maxLabel: "Peak",
  },
  "ice-ember": {
    id: "ice-ember",
    label: "Ice & Ember",
    gradient:
      "linear-gradient(to right, rgb(255, 112, 54), rgb(248, 250, 252), rgb(56, 152, 255))",
    minLabel: "-1",
    maxLabel: "+1",
  },
  viridis: {
    id: "viridis",
    label: "Viridis",
    gradient:
      "linear-gradient(to right, rgb(68, 1, 84), rgb(49, 104, 142), rgb(53, 183, 121), rgb(253, 231, 37))",
    minLabel: "Low",
    maxLabel: "Peak",
  },
  cyber: {
    id: "cyber",
    label: "Neon",
    gradient:
      "linear-gradient(to right, rgb(10, 14, 28), rgb(30, 64, 175), rgb(6, 182, 212), rgb(167, 243, 208))",
    minLabel: "Low",
    maxLabel: "Peak",
  },
};

function lerpStop(
  t: number,
  stops: [number, number, number][],
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(Math.floor(scaled), stops.length - 2);
  const frac = scaled - idx;
  const a = stops[idx]!;
  const b = stops[idx + 1]!;
  return [
    Math.round(a[0] + (b[0] - a[0]) * frac),
    Math.round(a[1] + (b[1] - a[1]) * frac),
    Math.round(a[2] + (b[2] - a[2]) * frac),
  ];
}

const MAGMA_STOPS: [number, number, number][] = [
  [10, 8, 28],
  [74, 18, 98],
  [168, 44, 106],
  [237, 105, 60],
  [253, 232, 158],
];

const VIRIDIS_STOPS: [number, number, number][] = [
  [68, 1, 84],
  [59, 82, 139],
  [33, 145, 140],
  [94, 201, 98],
  [253, 231, 37],
];

const CYBER_STOPS: [number, number, number][] = [
  [9, 13, 26],
  [30, 58, 138],
  [6, 182, 212],
  [165, 243, 252],
];

export const getColor = (
  value: number,
  palette: PaletteId = "magma",
): [number, number, number] => {
  const v = Math.max(-1, Math.min(1, value));

  if (palette === "ice-ember") {
    if (v > 0) {
      return [
        Math.round(248 * (1 - v * 0.77)),
        Math.round(250 * (1 - v * 0.39)),
        255,
      ];
    }
    return [
      255,
      Math.round(250 * (1 + v * 0.55)),
      Math.round(248 * (1 + v * 0.78)),
    ];
  }

  const normalized = (v + 1) / 2;
  if (palette === "viridis") return lerpStop(normalized, VIRIDIS_STOPS);
  if (palette === "cyber") return lerpStop(normalized, CYBER_STOPS);
  return lerpStop(normalized, MAGMA_STOPS);
};
