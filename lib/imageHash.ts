import * as ImageManipulator from "expo-image-manipulator";
import * as MediaLibrary from "expo-media-library/legacy";
import * as FileSystem from "expo-file-system/legacy";
import AsyncStorage from "@react-native-async-storage/async-storage";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const UPNG = require("upng-js");

const HASH_WIDTH = 9;
const HASH_HEIGHT = 8;

export type ImageHash = string;

export const PHASH_THRESHOLD = 10;

const CACHE_KEY = "phash:v1:cache";
const CACHE_VERSION = 1;
const MAX_CACHE_ENTRIES = 2_000;
const MAX_CACHE_INPUT_LENGTH = 600_000;

interface CacheEntry {
  h: string;
  m: number;
  v: number;
}

type HashCache = Record<string, CacheEntry>;

let cacheMemory: HashCache | null = null;
let cacheDirty = false;
let fingerprintWarningCount = 0;

export async function loadHashCache(): Promise<HashCache> {
  if (cacheMemory) return cacheMemory;
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw && raw.length <= MAX_CACHE_INPUT_LENGTH) {
      const parsed = JSON.parse(raw) as HashCache;
      cacheMemory = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
      trimHashCache(cacheMemory);
    } else {
      cacheMemory = {};
    }
  } catch {
    cacheMemory = {};
  }
  return cacheMemory;
}

function trimHashCache(cache: HashCache): void {
  const ids = Object.keys(cache);
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX_CACHE_ENTRIES))) {
    delete cache[id];
    cacheDirty = true;
  }
}

export async function persistHashCache(): Promise<void> {
  if (!cacheMemory) return;
  trimHashCache(cacheMemory);
  if (!cacheDirty) return;
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cacheMemory));
    cacheDirty = false;
  } catch {}
}

export async function pruneHashCache(validAssetIds: Set<string>): Promise<void> {
  const cache = await loadHashCache();
  let changed = false;
  for (const id of Object.keys(cache)) {
    if (!validAssetIds.has(id)) {
      delete cache[id];
      changed = true;
    }
  }
  if (changed) {
    cacheDirty = true;
    await persistHashCache();
  }
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = globalThis.atob(b64);
  const len = bin.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) {
    const v = bytes[i];
    s += (v < 16 ? "0" : "") + v.toString(16);
  }
  return s;
}

function hexToBytes(hex: string): Uint8Array {
  const len = hex.length / 2;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}

const POPCOUNT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let v = i;
  let c = 0;
  while (v) {
    c += v & 1;
    v >>>= 1;
  }
  POPCOUNT[i] = c;
}

export function hammingDistance(a: ImageHash, b: ImageHash): number {
  if (a.length !== b.length) return Number.MAX_SAFE_INTEGER;
  const bytesA = hexToBytes(a);
  const bytesB = hexToBytes(b);
  let d = 0;
  for (let i = 0; i < bytesA.length; i++) {
    d += POPCOUNT[(bytesA[i] ^ bytesB[i]) & 0xff];
  }
  return d;
}

async function resolveLocalUri(assetId: string, fallbackUri: string): Promise<string | null> {
  const usableUri = (uri: string | undefined) => uri && !uri.startsWith("ph://") ? uri : null;
  try {
    const info = await MediaLibrary.getAssetInfoAsync(assetId, {
      // A bulk scan should not pull originals from iCloud. Missing image
      // content is reported as unchecked to the user.
      shouldDownloadFromNetwork: false,
    });
    return usableUri(info.localUri) ?? usableUri(info.uri) ?? usableUri(fallbackUri);
  } catch {
    return usableUri(fallbackUri);
  }
}

export async function computeImageHash(
  assetId: string,
  uri: string,
): Promise<ImageHash | null> {
  let outputUri: string | undefined;
  try {
    const sourceUri = await resolveLocalUri(assetId, uri);
    if (!sourceUri) return null;
    const result = await ImageManipulator.manipulateAsync(
      sourceUri,
      [{ resize: { width: HASH_WIDTH, height: HASH_HEIGHT } }],
      {
        base64: true,
        compress: 1,
        format: ImageManipulator.SaveFormat.PNG,
      },
    );
    const cacheDir = FileSystem.cacheDirectory;
    if (
      cacheDir &&
      result.uri !== sourceUri &&
      result.uri.startsWith(`${cacheDir}ImageManipulator/`) &&
      result.uri.endsWith(".png")
    ) {
      outputUri = result.uri;
    }
    if (!result.base64) return null;

    const bytes = base64ToUint8Array(result.base64);
    const img = UPNG.decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const rgba = new Uint8Array(UPNG.toRGBA8(img)[0]);
    const w = img.width;
    const h = img.height;
    if (w < HASH_WIDTH || h < HASH_HEIGHT) return null;

    const gray = new Uint8Array(HASH_WIDTH * HASH_HEIGHT);
    for (let y = 0; y < HASH_HEIGHT; y++) {
      for (let x = 0; x < HASH_WIDTH; x++) {
        const sx = Math.floor((x * w) / HASH_WIDTH);
        const sy = Math.floor((y * h) / HASH_HEIGHT);
        const idx = (sy * w + sx) * 4;
        const r = rgba[idx];
        const g = rgba[idx + 1];
        const b = rgba[idx + 2];
        gray[y * HASH_WIDTH + x] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      }
    }

    const out = new Uint8Array(8);
    for (let y = 0; y < 8; y++) {
      let byte = 0;
      for (let x = 0; x < 8; x++) {
        const left = gray[y * HASH_WIDTH + x];
        const right = gray[y * HASH_WIDTH + x + 1];
        if (left > right) byte |= 1 << (7 - x);
      }
      out[y] = byte;
    }
    return bytesToHex(out);
  } catch {
    if (fingerprintWarningCount < 3) {
      console.warn("Could not fingerprint photo");
      fingerprintWarningCount++;
    }
    return null;
  } finally {
    // Only remove this call's newly generated cache file, never an original.
    if (outputUri) await FileSystem.deleteAsync(outputUri, { idempotent: true }).catch(() => {});
  }
}

export interface HashProgress {
  processed: number;
  total: number;
  fromCache: number;
  computed: number;
}

export async function computeHashesForAssets(
  assets: { id: string; uri: string; modificationTime: number; mediaType: string }[],
  onProgress?: (progress: HashProgress) => void,
  abortSignal?: { aborted: boolean },
): Promise<Map<string, ImageHash>> {
  const cache = await loadHashCache();
  const hashes = new Map<string, ImageHash>();
  let fromCache = 0;
  let computed = 0;
  const total = assets.length;

  for (let i = 0; i < assets.length; i++) {
    if (abortSignal?.aborted) break;
    const a = assets[i];
    if (a.mediaType !== "photo") {
      onProgress?.({ processed: i + 1, total, fromCache, computed });
      continue;
    }

    const cached = cache[a.id];
    if (cached && cached.v === CACHE_VERSION && cached.m === a.modificationTime && cached.h) {
      hashes.set(a.id, cached.h);
      fromCache++;
    } else {
      const hash = await computeImageHash(a.id, a.uri);
      if (abortSignal?.aborted) break;
      if (hash) {
        hashes.set(a.id, hash);
        cache[a.id] = { h: hash, m: a.modificationTime, v: CACHE_VERSION };
        cacheDirty = true;
        computed++;
        if (computed % 25 === 0) {
          await persistHashCache();
        }
      }
    }
    onProgress?.({ processed: i + 1, total, fromCache, computed });
  }

  await persistHashCache();
  return hashes;
}
