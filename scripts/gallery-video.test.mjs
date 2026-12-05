import { test } from "node:test";
import assert from "node:assert/strict";
import { openGalleryVideo } from "../lib/gallery-video.ts";

const fixture = () => {
  let statusListener;
  const calls = [];
  const states = [];
  const player = {
    addListener(event, listener) {
      calls.push(event);
      statusListener = listener;
      return { remove: () => calls.push("remove") };
    },
    async replaceAsync(source) { calls.push(source); },
    play() { calls.push("play"); },
  };
  return { player, calls, states, emit: (status) => statusListener?.({ status }), set: (state) => states.push(state) };
};

test("opens the Photos asset itself and starts playback only once", () => {
  const f = fixture();
  const close = openGalleryVideo(f.player, "ph://test/L0/001", f.set);
  f.emit("readyToPlay");
  f.emit("readyToPlay");
  close();
  assert.deepEqual(f.calls, ["statusChange", { uri: "ph://test/L0/001" }, "play", "remove"]);
  assert.deepEqual(f.states, ["ready"]);
});

test("preserves Android content URIs and reports player failures", () => {
  const f = fixture();
  const close = openGalleryVideo(f.player, "content://media/external/video/media/123", f.set);
  f.emit("error");
  f.emit("readyToPlay");
  close();
  assert.deepEqual(f.calls, ["statusChange", { uri: "content://media/external/video/media/123" }, "remove"]);
  assert.deepEqual(f.states, ["failed"]);
});

test("Photos access rejection shows a retryable failure; dismissal ignores late callbacks", async () => {
  const first = fixture();
  first.player.replaceAsync = async () => { throw new Error("Asset is unavailable"); };
  const close = openGalleryVideo(first.player, "ph://missing", first.set);
  await Promise.resolve();
  assert.deepEqual(first.states, ["failed"]);
  close();

  const second = fixture();
  second.player.replaceAsync = first.player.replaceAsync;
  openGalleryVideo(second.player, "ph://missing", second.set)();
  second.emit("readyToPlay");
  await Promise.resolve();
  assert.deepEqual(second.states, []);
  assert.ok(!second.calls.includes("play"));
});

test("missing URIs do not mount a source or try playback", () => {
  const f = fixture();
  openGalleryVideo(f.player, undefined, f.set)();
  assert.deepEqual(f.states, ["failed"]);
  assert.deepEqual(f.calls, []);
});
