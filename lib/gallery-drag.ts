export type GalleryPoint = { x: number; y: number };
export type GalleryGrid = { columns: number; stride: number; inset: number; headerHeight: number; itemCount: number };

export function galleryIndexAt(point: GalleryPoint, grid: GalleryGrid): number | undefined {
  const { columns, stride, inset, headerHeight, itemCount } = grid;
  const y = point.y - headerHeight;
  if (!Number.isFinite(point.x) || !Number.isFinite(y) || stride <= 0 ||
      point.x < 0 || point.x >= stride * columns || y < 0) return;
  const column = Math.floor(point.x / stride);
  const row = Math.floor(y / stride);
  const inside = (position: number) => {
    const local = position % stride;
    return local >= inset && local < stride - inset;
  };
  const index = row * columns + column;
  if (index < itemCount && inside(point.x) && inside(y)) return index;
}

export function galleryIndicesAlong(start: GalleryPoint, end: GalleryPoint, grid: GalleryGrid): number[] {
  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  if (!Number.isFinite(distance) || grid.stride <= 0) return [];
  const steps = Math.max(1, Math.min(120, Math.ceil(distance / (grid.stride / 6))));
  const crossed = new Set<number>();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const index = galleryIndexAt({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t }, grid);
    if (index !== undefined) crossed.add(index);
  }
  return [...crossed];
}

export function galleryEdgeSpeed(y: number, height: number): number {
  if (height < 80 || !Number.isFinite(y)) return 0;
  const zone = Math.min(64, height / 4);
  const amount = (depth: number) => 680 * (Math.min(1, Math.max(0, depth / zone)) ** 1.5);
  if (y < zone) return -amount(zone - y);
  if (y > height - zone) return amount(y - (height - zone));
  return 0;
}
