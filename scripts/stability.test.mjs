import { test } from "node:test";
import assert from "node:assert/strict";
import { nextGalleryPage } from "../lib/gallery-pagination.ts";
import { createErrorReport } from "../lib/error-report.ts";

const page = (ids, endCursor, hasNextPage = true) => ({ assets: ids.map((id) => ({ id })), endCursor, hasNextPage });

test("accepts fresh pages and removes overlap", () => {
  const cursors = new Set();
  const ids = new Set();
  const first = nextGalleryPage(page(["1", "2"], "a"), undefined, cursors, ids);
  assert.equal(first.cursor, "a");
  assert.deepEqual(first.assets.map(({ id }) => id), ["1", "2"]);
  const second = nextGalleryPage(page(["2", "3"], "b"), "a", cursors, ids);
  assert.equal(second.cursor, "b");
  assert.deepEqual(second.assets.map(({ id }) => id), ["3"]);
  const third = nextGalleryPage(page(["4"], "", false), "b", cursors, ids);
  assert.equal(third.cursor, undefined);
  assert.equal(third.stalled, false);
});

test("halts empty, duplicate, missing and cyclic cursor pages", () => {
  for (const [incoming, requested, seen] of [
    [page([], "b"), "a", []],
    [page(["1"], "b"), "a", []],
    [page(["3"], ""), "a", []],
    [page(["3"], "a"), "a", []],
    [page(["3"], "a"), "b", ["a"]],
  ]) {
    const result = nextGalleryPage(incoming, requested, new Set(seen), new Set(["1"]));
    assert.equal(result.cursor, undefined);
    assert.equal(result.stalled, true);
  }
});

test("only whitelisted diagnostics can leave the report", () => {
  const report = createErrorReport(
    new TypeError("Private photo path file:///sensitive.jpeg"),
    { platform: "ios", osVersion: "18.7.8", appVersion: "1.0.0" },
    "at NativeGalleryScreen (private-path)",
  );
  assert.match(report, /Type: TypeError/);
  assert.match(report, /Area: Media gallery/);
  assert.match(report, /OS version: 18.7.8/);
  assert.doesNotMatch(report, /private|sensitive|file:/i);
  const untrusted = new Error("redact me");
  untrusted.name = "secret";
  assert.doesNotMatch(createErrorReport(untrusted, {
    platform: "secret", osVersion: "secret", appVersion: "secret",
  }, undefined, "gallery_load_failed"), /secret|redact/i);
});

test("photo and video counts request only one item per media type", async () => {
  const { readGalleryCounts } = await import("../lib/gallery-pagination.ts");
  const calls = [];
  const result = await readGalleryCounts(async (...args) => {
    calls.push(args);
    if (args[0] === "photo") return { totalCount: 29074 };
    throw new Error("access changed");
  });
  assert.deepEqual(calls, [["photo", undefined, 1], ["video", undefined, 1]]);
  assert.deepEqual(result, { photo: 29074, video: null });
  assert.deepEqual(await readGalleryCounts(async () => ({ totalCount: 0 })), { photo: 0, video: 0 });
});

test("drag selection follows tile positions and ignores the header and gutters", async () => {
  const { galleryIndexAt, galleryIndicesAlong } = await import("../lib/gallery-drag.ts");
  const grid = { columns: 3, stride: 100, inset: 1, headerHeight: 48, itemCount: 8 };
  assert.equal(galleryIndexAt({ x: 50, y: 45 }, grid), undefined);
  assert.equal(galleryIndexAt({ x: 100, y: 98 }, grid), undefined);
  assert.equal(galleryIndexAt({ x: 150, y: 198 }, grid), 4);
  assert.deepEqual(galleryIndicesAlong({ x: 50, y: 98 }, { x: 250, y: 98 }, grid), [0, 1, 2]);
  assert.deepEqual(galleryIndicesAlong({ x: 150, y: 98 }, { x: 150, y: 298 }, grid), [1, 4, 7]);
  assert.deepEqual(galleryIndicesAlong({ x: 250, y: 298 }, { x: 250, y: 98 }, grid), [5, 2]);
});

test("the gallery edge scrolls under the finger only near an edge", async () => {
  const { galleryEdgeSpeed } = await import("../lib/gallery-drag.ts");
  assert.equal(galleryEdgeSpeed(210, 420), 0);
  assert.ok(galleryEdgeSpeed(10, 420) < 0);
  assert.ok(galleryEdgeSpeed(399, 420) > 0);
  assert.ok(galleryEdgeSpeed(419, 420) > galleryEdgeSpeed(399, 420));
  assert.equal(galleryEdgeSpeed(500, 420), 680);
  assert.equal(galleryEdgeSpeed(10, 50), 0);
});

test("gallery pagination never moves earlier tiles, including in size sorts", async () => {
  const { appendGalleryPage } = await import("../lib/gallery-layout.ts");
  const loaded = [{ id: "a", fileSize: 40 }, { id: "b", fileSize: 60 }];
  const next = [{ id: "c", fileSize: 30 }, { id: "d", fileSize: 900 }];
  const ids = (items) => items.map(({ id }) => id);
  assert.deepEqual(ids(appendGalleryPage(loaded, next, "largest")), ["a", "b", "d", "c"]);
  assert.deepEqual(ids(appendGalleryPage(loaded, next, "smallest")), ["a", "b", "c", "d"]);
  for (const sort of ["newest", "oldest"]) {
    assert.deepEqual(ids(appendGalleryPage(loaded, next, sort)), ["a", "b", "c", "d"]);
  }
  assert.equal(appendGalleryPage(loaded, [], "largest"), loaded);
  assert.deepEqual(ids(next), ["c", "d"]);
});

test("fixed row coordinates are independent of thumbnail load state and page count", async () => {
  const { galleryRowLayout } = await import("../lib/gallery-layout.ts");
  assert.deepEqual(galleryRowLayout(0, 132, 38), { index: 0, length: 132, offset: 38 });
  assert.deepEqual(galleryRowLayout(29, 132, 38), { index: 29, length: 132, offset: 3866 });
  assert.equal(galleryRowLayout(1000, 130, 0).offset, 130000);
});
