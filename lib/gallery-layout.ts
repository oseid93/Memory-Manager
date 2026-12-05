export type GallerySort = "newest" | "oldest" | "largest" | "smallest";

// Fetch date-sorted pages from the photo library; otherwise an older page can
// contain a larger file than any already on screen. Never insert it above the user.
export function appendGalleryPage<T extends { fileSize: number }>(
  current: T[],
  incoming: T[],
  sort: GallerySort,
): T[] {
  if (!incoming.length) return current;
  const page = sort === "largest" || sort === "smallest"
    ? [...incoming].sort((a, b) => sort === "largest" ? b.fileSize - a.fileSize : a.fileSize - b.fileSize)
    : incoming;
  return [...current, ...page];
}

export function galleryRowLayout(index: number, stride: number, headerHeight: number) {
  return { index, length: stride, offset: headerHeight + index * stride };
}
