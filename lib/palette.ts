/**
 * Categorical colours for stops (in route order). Mid-luminance, low-chroma
 * earth and steel tones so they read on warm off-white and on graphite.
 */
export const STOP_COLORS = [
  "#3d6f8e", // steel blue
  "#8c6d1f", // ochre
  "#4e7b4c", // moss
  "#a14a43", // brick
  "#2f7d78", // teal
  "#7b5a3d", // umber
  "#6a7a2c", // olive
  "#5b6680", // slate
  "#9a6b4f", // clay
  "#3f5a4a", // forest grey
];

export const stopColor = (routeIndex: number) => STOP_COLORS[((routeIndex % STOP_COLORS.length) + STOP_COLORS.length) % STOP_COLORS.length];

export const INK = "#23272b";
export const PAPER = "#f1eee7";
export const ACCENT = "#a8501e";

/** Route line colours for truck 1 and truck 2. */
export const TRUCK_COLORS = [INK, ACCENT];

/** Dunnage in the 3D trailer: airbags pale kraft, void fill (blocking, foam) warm grey. */
export const AIRBAG = "#e6dfcf";
export const VOID_FILL = "#9d978a";
