export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

export function isValidHexRgb(value: string): boolean {
  return HEX_RE.test(value.trim());
}

export function normalizeHexRgb(value: string): string | null {
  const trimmed = value.trim();
  if (!HEX_RE.test(trimmed)) return null;
  return trimmed.toUpperCase();
}

export function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(255, Math.max(0, Math.round(n)));
}

export function hexToRgb(hex: string): RgbColor | null {
  const norm = normalizeHexRgb(hex);
  if (!norm) return null;
  const parsed = Number.parseInt(norm.slice(1), 16);
  return {
    r: (parsed >> 16) & 0xff,
    g: (parsed >> 8) & 0xff,
    b: parsed & 0xff,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const cr = clampByte(r).toString(16).padStart(2, "0");
  const cg = clampByte(g).toString(16).padStart(2, "0");
  const cb = clampByte(b).toString(16).padStart(2, "0");
  return `#${cr}${cg}${cb}`.toUpperCase();
}

export function hsvToRgb(hDeg: number, s: number, v: number): RgbColor {
  const h = ((hDeg % 360) + 360) % 360;
  const sat = Math.min(1, Math.max(0, s));
  const val = Math.min(1, Math.max(0, v));
  const c = val * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = val - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: clampByte((r1 + m) * 255),
    g: clampByte((g1 + m) * 255),
    b: clampByte((b1 + m) * 255),
  };
}

export function scaleRgbBrightness(color: RgbColor, brightnessPct: number): RgbColor {
  const factor = Math.min(100, Math.max(0, brightnessPct)) / 100;
  return {
    r: clampByte(color.r * factor),
    g: clampByte(color.g * factor),
    b: clampByte(color.b * factor),
  };
}

export const DEFAULT_RGB_PRESETS = [
  "#FF6326",
  "#EF4444",
  "#22C55E",
  "#3B82F6",
  "#A855F7",
  "#FFFFFF",
] as const;
