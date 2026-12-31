export const PHARAOH_FLOOR_SPACING = 12.0;
export const PHARAOH_FLOOR_COUNT = 4;

/** Stairwell side per floor (+1 = East wing, -1 = West wing, null = bottom floor) */
export function getPharaohOutgoingStairSide(floorIdx: number): 1 | -1 | null {
  if (floorIdx === 0) return 1;
  if (floorIdx === 1) return -1;
  if (floorIdx === 2) return 1;
  return null;
}

export function getPharaohFloorIndexAtY(y: number): 0 | 1 | 2 | 3 {
  const idx = Math.min(
    PHARAOH_FLOOR_COUNT - 1,
    Math.max(0, Math.round(-y / PHARAOH_FLOOR_SPACING)),
  );
  return idx as 0 | 1 | 2 | 3;
}
