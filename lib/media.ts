import * as MediaLibrary from "expo-media-library/legacy";
import * as ImageManipulator from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";

export type CompressionQuality = "high" | "medium" | "low";

export interface CompressionPreset {
  key: CompressionQuality;
  label: string;
  description: string;
  quality: number;
  maxDimension: number;
  estimatedRatio: number;
}

export const COMPRESSION_PRESETS: CompressionPreset[] = [
  { key: "high",   label: "High quality",   description: "Smaller — visually identical",  quality: 0.8, maxDimension: 3000, estimatedRatio: 0.5 },
  { key: "medium", label: "Medium quality", description: "Much smaller — barely noticeable", quality: 0.6, maxDimension: 2000, estimatedRatio: 0.25 },
  { key: "low",    label: "Low quality",    description: "Smallest — visible compression", quality: 0.4, maxDimension: 1280, estimatedRatio: 0.12 },
];

export type MediaFilter = "all" | "photo" | "video";
export type SortOption = "newest" | "oldest" | "largest" | "smallest";

export interface MediaAssetInfo {
  id: string;
  uri: string;
  filename: string;
  mediaType: MediaLibrary.MediaTypeValue;
  width: number;
  height: number;
  duration: number;
  creationTime: number;
  modificationTime: number;
  fileSize: number;
}

export function formatFileSize(bytes: number): string {
  if (bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const size = bytes / Math.pow(1024, i);
  return `${size.toFixed(i >= 3 ? 1 : 0)} ${units[i]}`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function getMediaTypeFilter(filter: MediaFilter): MediaLibrary.MediaTypeValue | MediaLibrary.MediaTypeValue[] {
  switch (filter) {
    case "photo":
      return MediaLibrary.MediaType.photo;
    case "video":
      return MediaLibrary.MediaType.video;
    default:
      return [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video];
  }
}

export function estimateFileSize(asset: { mediaType: string; width: number; height: number; duration: number }): number {
  if (asset.mediaType === "video") {
    const durationSec = asset.duration || 1;
    const pixels = (asset.width || 1920) * (asset.height || 1080);
    let bitrateMbps = 8;
    if (pixels >= 3840 * 2160) bitrateMbps = 40;
    else if (pixels >= 1920 * 1080) bitrateMbps = 12;
    else if (pixels >= 1280 * 720) bitrateMbps = 8;
    else bitrateMbps = 4;
    return Math.round(durationSec * bitrateMbps * 1000000 / 8);
  } else {
    const pixels = (asset.width || 4000) * (asset.height || 3000);
    const bytesPerPixel = 0.5;
    return Math.round(pixels * bytesPerPixel);
  }
}

async function getFileSizeForAsset(asset: MediaLibrary.Asset): Promise<number> {
  try {
    const info = await MediaLibrary.getAssetInfoAsync(asset, { shouldDownloadFromNetwork: false });
    const assetInfo = info as any;

    if (typeof assetInfo.fileSize === "number" && assetInfo.fileSize > 0) {
      return assetInfo.fileSize;
    }
  } catch {}

  return estimateFileSize(asset);
}

export async function enrichAssetsOneByOne(
  assets: MediaLibrary.Asset[],
  onProgress: (enrichedId: string, fileSize: number, index: number) => void,
  abortSignal?: { aborted: boolean },
): Promise<void> {
  for (let i = 0; i < assets.length; i++) {
    if (abortSignal?.aborted) return;
    try {
      const fileSize = await getFileSizeForAsset(assets[i]);
      onProgress(assets[i].id, fileSize, i);
    } catch {}
  }
}

export async function fetchMediaPage(
  filter: MediaFilter,
  after?: string,
  pageSize: number = 100,
  oldestFirst = false,
): Promise<{ assets: MediaLibrary.Asset[]; endCursor: string; hasNextPage: boolean; totalCount: number }> {
  const result = await MediaLibrary.getAssetsAsync({
    first: pageSize,
    after,
    mediaType: getMediaTypeFilter(filter),
    sortBy: [[MediaLibrary.SortBy.modificationTime, oldestFirst]],
  });

  return {
    assets: result.assets,
    endCursor: result.endCursor,
    hasNextPage: result.hasNextPage,
    totalCount: result.totalCount,
  };
}

export function sortAssets(assets: MediaAssetInfo[], sortBy: SortOption): MediaAssetInfo[] {
  const sorted = [...assets];
  switch (sortBy) {
    case "newest":
      return sorted.sort((a, b) => b.modificationTime - a.modificationTime);
    case "oldest":
      return sorted.sort((a, b) => a.modificationTime - b.modificationTime);
    case "largest":
      return sorted.sort((a, b) => b.fileSize - a.fileSize);
    case "smallest":
      return sorted.sort((a, b) => a.fileSize - b.fileSize);
    default:
      return sorted;
  }
}

export interface DuplicateGroup {
  id: string;
  assets: MediaAssetInfo[];
  recommendedKeepId: string;
  potentialSavings: number;
  reason: "burst" | "exact-copy" | "similar";
}

const BURST_WINDOW_MS = 5000;
// Re-saved or shared copies of the same image can differ in compression,
// colour conversion, or orientation metadata. A 16-bit dHash tolerance catches
// those visually identical copies while the review UI lets users validate them.
const DEFAULT_PHASH_THRESHOLD = 16;

const HASH_BITS = 64;
// Six non-empty bands keep each bucket reasonably selective for a 64-bit hash.
// Nearby buckets are probed below so the index remains exact for the supported
// Hamming threshold instead of relying on a lossy single-bucket lookup.
const LSH_BAND_WIDTHS = [11, 11, 11, 11, 10, 10] as const;
const LSH_BANDS = LSH_BAND_WIDTHS.length;
const LSH_BUCKETS_PER_BAND = 1 << Math.max(...LSH_BAND_WIDTHS);
const LSH_BAND_OFFSETS = LSH_BAND_WIDTHS.reduce<number[]>((offsets, width, index) => {
  offsets[index] = (offsets[index - 1] ?? 0) + (index === 0 ? 0 : LSH_BAND_WIDTHS[index - 1]);
  return offsets;
}, []);

function hexToBytesLocal(hex: string): Uint8Array {
  const len = hex.length >> 1;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}

function bandValue(bytes: Uint8Array, bandIndex: number): number {
  const startBit = LSH_BAND_OFFSETS[bandIndex];
  const numBits = LSH_BAND_WIDTHS[bandIndex];
  let val = 0;
  for (let i = 0; i < numBits; i++) {
    const bit = startBit + i;
    const byte = bytes[bit >> 3] ?? 0;
    const bitInByte = 7 - (bit & 7);
    val = (val << 1) | ((byte >> bitInByte) & 1);
  }
  return val;
}

function bitCount(value: number): number {
  let count = 0;
  while (value) {
    count += value & 1;
    value >>>= 1;
  }
  return count;
}

function makeProbeMasks(width: number, maxDistance: number): number[] {
  const masks: number[] = [];
  const limit = 1 << width;
  for (let mask = 0; mask < limit; mask++) {
    if (bitCount(mask) <= maxDistance) masks.push(mask);
  }
  return masks;
}

function pickRecommendedByQuality(assets: MediaAssetInfo[]): MediaAssetInfo {
  return assets.reduce((best, cur) => {
    const bestPixels = (best.width || 0) * (best.height || 0);
    const curPixels = (cur.width || 0) * (cur.height || 0);
    if (curPixels !== bestPixels) return curPixels > bestPixels ? cur : best;
    return cur.fileSize > best.fileSize ? cur : best;
  }, assets[0]);
}

/**
 * Burst detection within a single dimension bucket. Marks every grouped asset
 * in `assigned` so later visual matching can skip them.
 */
function findGroupsInBucket(bucket: MediaAssetInfo[], assigned: Set<string>): DuplicateGroup[] {
  if (bucket.length < 2) return [];

  const groups: DuplicateGroup[] = [];

  const remaining = bucket
    .filter((a) => !assigned.has(a.id))
    .sort((a, b) => a.creationTime - b.creationTime);

  let i = 0;
  while (i < remaining.length) {
    const cluster: MediaAssetInfo[] = [remaining[i]];
    let j = i + 1;
    while (
      j < remaining.length &&
      remaining[j].creationTime - cluster[cluster.length - 1].creationTime <= BURST_WINDOW_MS
    ) {
      cluster.push(remaining[j]);
      j++;
    }
    if (cluster.length >= 2) {
      for (const a of cluster) assigned.add(a.id);
      const recommended = pickRecommendedByQuality(cluster);
      const totalSize = cluster.reduce((s, a) => s + a.fileSize, 0);
      groups.push({
        id: `burst-${cluster[0].id}`,
        assets: cluster,
        recommendedKeepId: recommended.id,
        potentialSavings: Math.max(0, totalSize - recommended.fileSize),
        reason: "burst",
      });
    }
    i = j;
  }

  return groups;
}

/**
 * Groups photos whose visual fingerprints are identical. Asset IDs, filenames,
 * file sizes, and encoded metadata are deliberately ignored.
 */
function appendExactVisualGroups(
  photos: MediaAssetInfo[],
  hashes: Map<string, string>,
  assigned: Set<string>,
  groups: DuplicateGroup[],
): void {
  const byHash = new Map<string, MediaAssetInfo[]>();
  for (const photo of photos) {
    const hash = hashes.get(photo.id);
    if (!hash) continue;
    const matches = byHash.get(hash);
    if (matches) matches.push(photo);
    else byHash.set(hash, [photo]);
  }

  for (const matches of byHash.values()) {
    if (matches.length < 2) continue;
    for (const asset of matches) assigned.add(asset.id);
    const recommended = pickRecommendedByQuality(matches);
    const totalSize = matches.reduce((sum, asset) => sum + asset.fileSize, 0);
    groups.push({
      id: `exact-${matches[0].id}`,
      assets: matches,
      recommendedKeepId: recommended.id,
      potentialSavings: Math.max(0, totalSize - recommended.fileSize),
      reason: "exact-copy",
    });
  }
}

/**
 * Perceptual (visually-similar) grouping over precomputed dHash fingerprints.
 * Uses LSH band bucketing + union-find so we never do a full O(n^2) Hamming
 * comparison across the whole library. Appends new "similar" groups to `groups`
 * and marks their members in `assigned`.
 */
function appendPerceptualGroups(
  photos: MediaAssetInfo[],
  hashes: Map<string, string>,
  phashThreshold: number,
  assigned: Set<string>,
  groups: DuplicateGroup[],
): void {
  const hashable = photos.filter((p) => hashes.has(p.id));
  const n = hashable.length;
  if (n < 2) return;

  const parent = new Map<string, string>();
  for (const p of hashable) parent.set(p.id, p.id);
  const find = (id: string): string => {
    let cur = id;
    while (parent.get(cur) !== cur) {
      const par = parent.get(cur)!;
      parent.set(cur, parent.get(par)!);
      cur = parent.get(cur)!;
    }
    return cur;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const bytesByIndex: Uint8Array[] = new Array(n);
  for (let i = 0; i < n; i++) {
    bytesByIndex[i] = hexToBytesLocal(hashes.get(hashable[i].id)!);
  }

  const popTable = new Uint8Array(256);
  for (let k = 0; k < 256; k++) {
    let v = k;
    let c = 0;
    while (v) {
      c += v & 1;
      v >>>= 1;
    }
    popTable[k] = c;
  }
  const hammingBytes = (a: Uint8Array, b: Uint8Array): number => {
    let d = 0;
    for (let k = 0; k < a.length; k++) d += popTable[(a[k] ^ b[k]) & 0xff];
    return d;
  };

  const effectiveThreshold = Math.max(
    0,
    Math.min(HASH_BITS, Math.floor(phashThreshold)),
  );
  const probeRadius = Math.floor(effectiveThreshold / LSH_BANDS);

  // Small libraries and very broad search radii are faster with a direct
  // pass than with the bookkeeping needed to probe many neighboring buckets.
  if (n < 256 || probeRadius >= 3) {
    for (let i = 0; i < n; i++) {
      for (let candidate = i + 1; candidate < n; candidate++) {
        if (hammingBytes(bytesByIndex[i], bytesByIndex[candidate]) <= effectiveThreshold) {
          union(hashable[i].id, hashable[candidate].id);
        }
      }
    }
  } else {
    // Split the 64-bit hash into non-empty bands. A pair at distance d has at
    // least one band with no more than floor(d / LSH_BANDS) changed bits, so
    // probing nearby values gives an exact candidate set for the threshold.
    const lshBuckets: (number[] | undefined)[] = new Array(
      LSH_BANDS * LSH_BUCKETS_PER_BAND,
    );
    const bandValuesByBand = LSH_BAND_WIDTHS.map(() => new Uint16Array(n));
    for (let i = 0; i < n; i++) {
      for (let b = 0; b < LSH_BANDS; b++) {
        const value = bandValue(bytesByIndex[i], b);
        bandValuesByBand[b][i] = value;
        const key = b * LSH_BUCKETS_PER_BAND + value;
        const arr = lshBuckets[key];
        if (arr) arr.push(i);
        else lshBuckets[key] = [i];
      }
    }

    const probeMasksByBand = LSH_BAND_WIDTHS.map((width) =>
      makeProbeMasks(width, Math.min(probeRadius, width)),
    );

    // A per-photo marker removes candidates repeated across bands without
    // retaining a potentially large global pair set.
    const candidateMarks = new Int32Array(n);
    const candidateIndices: number[] = [];
    for (let i = 0; i < n; i++) {
      candidateIndices.length = 0;
      const marker = i + 1;
      for (let b = 0; b < LSH_BANDS; b++) {
        const value = bandValuesByBand[b][i];
        for (const mask of probeMasksByBand[b]) {
          const key = b * LSH_BUCKETS_PER_BAND + (value ^ mask);
          const indices = lshBuckets[key];
          if (!indices) continue;
          for (const candidate of indices) {
            if (candidate > i && candidateMarks[candidate] !== marker) {
              candidateMarks[candidate] = marker;
              candidateIndices.push(candidate);
            }
          }
        }
      }

      for (const candidate of candidateIndices) {
        if (hammingBytes(bytesByIndex[i], bytesByIndex[candidate]) <= effectiveThreshold) {
          union(hashable[i].id, hashable[candidate].id);
        }
      }
    }
  }

  const clusters = new Map<string, MediaAssetInfo[]>();
  for (const p of hashable) {
    const root = find(p.id);
    const arr = clusters.get(root);
    if (arr) arr.push(p);
    else clusters.set(root, [p]);
  }

  for (const [root, cluster] of clusters) {
    if (cluster.length < 2) continue;
    const alreadyAssignedCount = cluster.filter((a) => assigned.has(a.id)).length;
    if (alreadyAssignedCount === cluster.length) continue;
    const newMembers = cluster.filter((a) => !assigned.has(a.id));
    if (newMembers.length < 2 && alreadyAssignedCount === 0) continue;
    const finalMembers = alreadyAssignedCount > 0 ? newMembers : cluster;
    if (finalMembers.length < 2) continue;
    for (const a of finalMembers) assigned.add(a.id);
    const recommended = pickRecommendedByQuality(finalMembers);
    const totalSize = finalMembers.reduce((s, a) => s + a.fileSize, 0);
    groups.push({
      id: `similar-${root}`,
      assets: finalMembers,
      recommendedKeepId: recommended.id,
      potentialSavings: Math.max(0, totalSize - recommended.fileSize),
      reason: "similar",
    });
  }
}

export function findDuplicateGroups(
  assets: MediaAssetInfo[],
  hashes?: Map<string, string>,
  phashThreshold: number = DEFAULT_PHASH_THRESHOLD,
): DuplicateGroup[] {
  const photos = assets.filter((a) => a.mediaType === "photo" && a.width > 0 && a.height > 0);
  if (photos.length < 2) return [];

  const buckets = new Map<string, MediaAssetInfo[]>();
  for (const p of photos) {
    const key = `${p.width}x${p.height}`;
    const arr = buckets.get(key);
    if (arr) arr.push(p);
    else buckets.set(key, [p]);
  }

  const groups: DuplicateGroup[] = [];
  const assigned = new Set<string>();
  if (hashes && hashes.size >= 2) {
    appendExactVisualGroups(photos, hashes, assigned, groups);
  }
  for (const bucket of buckets.values()) {
    const found = findGroupsInBucket(bucket, assigned);
    if (found.length) groups.push(...found);
  }

  if (hashes && hashes.size >= 2) {
    appendPerceptualGroups(photos, hashes, phashThreshold, assigned, groups);
  }

  groups.sort((a, b) => b.potentialSavings - a.potentialSavings);
  return groups;
}

/**
 * Streaming duplicate detection that processes the library in dimension buckets,
 * yielding to the JS thread periodically and emitting groups as they are found.
 * Avoids the long synchronous block (and resulting OS crash) on very large
 * libraries, and lets the UI show groups progressively. When perceptual hashes
 * are provided, a final visually-similar pass runs after the heuristic buckets.
 */
export async function findDuplicateGroupsStreaming(
  assets: MediaAssetInfo[],
  onProgress: (groups: DuplicateGroup[]) => void,
  shouldAbort?: () => boolean,
  hashes?: Map<string, string>,
  phashThreshold: number = DEFAULT_PHASH_THRESHOLD,
): Promise<DuplicateGroup[]> {
  const photos = assets.filter((a) => a.mediaType === "photo" && a.width > 0 && a.height > 0);
  if (photos.length < 2) {
    onProgress([]);
    return [];
  }

  const buckets = new Map<string, MediaAssetInfo[]>();
  for (const p of photos) {
    const key = `${p.width}x${p.height}`;
    const arr = buckets.get(key);
    if (arr) arr.push(p);
    else buckets.set(key, [p]);
  }

  const groups: DuplicateGroup[] = [];
  const assigned = new Set<string>();
  if (hashes && hashes.size >= 2) {
    appendExactVisualGroups(photos, hashes, assigned, groups);
  }
  let processedBuckets = 0;
  let lastEmitCount = 0;

  for (const bucket of buckets.values()) {
    if (shouldAbort?.()) return groups;

    const found = findGroupsInBucket(bucket, assigned);
    if (found.length) groups.push(...found);

    processedBuckets++;
    if (processedBuckets % 20 === 0 && groups.length !== lastEmitCount) {
      lastEmitCount = groups.length;
      const sorted = [...groups].sort((a, b) => b.potentialSavings - a.potentialSavings);
      onProgress(sorted);
      await new Promise<void>((r) => setTimeout(r, 0));
    }
  }

  if (hashes && hashes.size >= 2 && !shouldAbort?.()) {
    appendPerceptualGroups(photos, hashes, phashThreshold, assigned, groups);
  }

  groups.sort((a, b) => b.potentialSavings - a.potentialSavings);
  onProgress(groups);
  return groups;
}

export async function deleteAssets(assetIds: string[]): Promise<boolean> {
  try {
    const result = await MediaLibrary.deleteAssetsAsync(assetIds);
    return result;
  } catch {
    return false;
  }
}

export interface CompressionResult {
  newAssetId: string;
  newUri: string;
  newFileSize: number;
  originalFileSize: number;
  bytesSaved: number;
}

export async function compressPhoto(
  asset: MediaAssetInfo,
  preset: CompressionPreset,
): Promise<CompressionResult> {
  if (asset.mediaType !== "photo") {
    throw new Error("Only photos can be compressed");
  }

  const info = await MediaLibrary.getAssetInfoAsync(asset.id, { shouldDownloadFromNetwork: false });
  const sourceUri = (info as any).localUri || (info as any).uri || asset.uri;

  const longestSide = Math.max(asset.width || 0, asset.height || 0);
  const actions: ImageManipulator.Action[] = [];
  if (longestSide > preset.maxDimension && longestSide > 0) {
    if ((asset.width || 0) >= (asset.height || 0)) {
      actions.push({ resize: { width: preset.maxDimension } });
    } else {
      actions.push({ resize: { height: preset.maxDimension } });
    }
  }

  const result = await ImageManipulator.manipulateAsync(sourceUri, actions, {
    compress: preset.quality,
    format: ImageManipulator.SaveFormat.JPEG,
  });

  let measuredNewSize = 0;
  try {
    const fi = await FileSystem.getInfoAsync(result.uri, { size: true } as any);
    measuredNewSize = (fi as any).size || 0;
  } catch {}

  const originalFileSize = asset.fileSize;

  let newAsset: MediaLibrary.Asset;
  try {
    newAsset = await MediaLibrary.createAssetAsync(result.uri);
  } catch (err) {
    try {
      if (result.uri.startsWith("file://") || result.uri.startsWith("/")) {
        await FileSystem.deleteAsync(result.uri, { idempotent: true });
      }
    } catch {}
    throw err;
  }

  let oldAssetDeleted = false;
  try {
    oldAssetDeleted = await MediaLibrary.deleteAssetsAsync([asset.id]);
  } catch {
    oldAssetDeleted = false;
  }

  try {
    if (result.uri.startsWith("file://") || result.uri.startsWith("/")) {
      await FileSystem.deleteAsync(result.uri, { idempotent: true });
    }
  } catch {}

  if (!oldAssetDeleted) {
    try {
      await MediaLibrary.deleteAssetsAsync([newAsset.id]);
    } catch {}
    throw new Error("Could not replace the original photo. It may be protected or sync-locked.");
  }

  const finalNewSize = measuredNewSize || Math.round(originalFileSize * preset.estimatedRatio);

  return {
    newAssetId: newAsset.id,
    newUri: newAsset.uri,
    newFileSize: finalNewSize,
    originalFileSize,
    bytesSaved: Math.max(0, originalFileSize - finalNewSize),
  };
}
