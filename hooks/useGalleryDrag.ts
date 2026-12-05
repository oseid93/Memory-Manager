import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FlatList } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import type { MediaAssetInfo } from "@/lib/media";
import { galleryEdgeSpeed, galleryIndexAt, galleryIndicesAlong, type GalleryPoint } from "@/lib/gallery-drag";

interface Options {
  enabled: boolean;
  items: MediaAssetInfo[];
  columns: number;
  stride: number;
  inset: number;
  bottomOverlay: number;
  addSelection: (ids: string[]) => void;
}

type ActiveDrag = { point: GalleryPoint; last: GalleryPoint; offset: number; seen: Set<string>; lastFrame: number | null };

export function useGalleryDrag(options: Options) {
  const viewport = useRef(0);
  const contentHeight = useRef(0);
  const scrollY = useRef(0);
  const headerHeight = useRef(0);
  const list = useRef<FlatList<MediaAssetInfo>>(null);
  const raf = useRef<number | null>(null);
  const active = useRef<ActiveDrag | null>(null);
  const [frozen, setFrozen] = useState<{ items: MediaAssetInfo[]; ids: Set<string> } | null>(null);
  // Explicit sorting or media edits can change the grid. Keep existing
  // positions fixed until the finger lifts, and append any newly loaded tiles.
  const items = useMemo(() => {
    if (!frozen) return options.items;
    return [...frozen.items, ...options.items.filter((item) => !frozen.ids.has(item.id))];
  }, [frozen, options.items]);
  const latest = useRef({ ...options, items });
  useLayoutEffect(() => { latest.current = { ...options, items }; }, [options, items]);

  const stop = useCallback(() => {
    if (!active.current) return;
    active.current = null;
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
    setFrozen(null);
  }, []);
  useEffect(() => {
    if (!options.enabled) stop();
  }, [options.enabled, stop]);
  useEffect(() => () => {
    active.current = null;
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
  }, []);

  const position = useCallback((p: GalleryPoint, offset: number): GalleryPoint => {
    const height = Math.max(0, viewport.current - latest.current.bottomOverlay);
    return { x: p.x, y: Math.max(0, Math.min(height - 1, p.y)) + offset };
  }, []);

  const selectThrough = useCallback((drag: ActiveDrag) => {
    const o = latest.current;
    const to = position(drag.point, drag.offset);
    const ids: string[] = [];
    for (const index of galleryIndicesAlong(drag.last, to, {
      columns: o.columns, stride: o.stride, inset: o.inset,
      headerHeight: headerHeight.current, itemCount: o.items.length,
    })) {
      const id = o.items[index]?.id;
      if (id && !drag.seen.has(id)) {
        drag.seen.add(id);
        ids.push(id);
      }
    }
    drag.last = to;
    if (ids.length) o.addSelection(ids);
  }, [position]);

  const tick = useCallback(function tick(now: number) {
    const drag = active.current;
    if (!drag) return;
    const dt = drag.lastFrame === null ? 16 : Math.max(0, Math.min(34, now - drag.lastFrame));
    drag.lastFrame = now;
    const interactiveHeight = viewport.current - latest.current.bottomOverlay;
    const speed = galleryEdgeSpeed(drag.point.y, interactiveHeight);
    const max = Math.max(0, contentHeight.current - viewport.current);
    const next = Math.max(0, Math.min(max, drag.offset + speed * dt / 1000));
    if (Math.abs(next - drag.offset) > 0.25) {
      drag.offset = next;
      list.current?.scrollToOffset({ offset: next, animated: false });
      selectThrough(drag);
    }
    raf.current = requestAnimationFrame(tick);
  }, [selectThrough]);

  const nativeScroll = useMemo(() => Gesture.Native(), []);
  const selectDrag = useMemo(() => Gesture.Pan()
    .enabled(options.enabled)
    .maxPointers(1)
    .activateAfterLongPress(220)
    .blocksExternalGesture(nativeScroll)
    .runOnJS(true)
    .onStart(({ x, y }) => {
      const o = latest.current;
      const height = viewport.current - o.bottomOverlay;
      if (y < 0 || y >= height) return;
      const offset = Math.max(0, scrollY.current);
      const point = { x, y };
      const start = position(point, offset);
      if (galleryIndexAt(start, {
        columns: o.columns, stride: o.stride, inset: o.inset,
        headerHeight: headerHeight.current, itemCount: o.items.length,
      }) === undefined) return;
      const drag = { point, last: start, offset, seen: new Set<string>(), lastFrame: null };
      active.current = drag;
      setFrozen({ items: o.items, ids: new Set(o.items.map(({ id }) => id)) });
      selectThrough(drag);
      raf.current = requestAnimationFrame(tick);
    })
    .onUpdate(({ x, y, numberOfPointers }) => {
      if (numberOfPointers !== 1) { stop(); return; }
      const drag = active.current;
      if (!drag) return;
      drag.point = { x, y };
      selectThrough(drag);
    })
    .onFinalize(stop), [nativeScroll, options.enabled, position, selectThrough, stop, tick]);

  return { items, list, viewport, contentHeight, scrollY, headerHeight, selectDrag, nativeScroll };
}
