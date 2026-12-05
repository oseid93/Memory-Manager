type VideoStatus = "idle" | "loading" | "readyToPlay" | "error";
export type GalleryVideoState = "loading" | "ready" | "failed";

interface GalleryPlayer {
  replaceAsync(source: { uri: string }): Promise<void>;
  play(): void;
  addListener(
    event: "statusChange",
    listener: (event: { status: VideoStatus }) => void,
  ): { remove(): void };
}

// Preserve the Photos URI rather than extracting a file path. Register first
// so local videos that are ready immediately still start playing.
export function openGalleryVideo(
  player: GalleryPlayer,
  uri: string | undefined,
  onState: (state: GalleryVideoState) => void,
): () => void {
  if (!uri) {
    onState("failed");
    return () => {};
  }

  let active = true;
  let started = false;
  let failed = false;
  const fail = () => {
    if (!active || failed) return;
    failed = true;
    onState("failed");
  };
  const subscription = player.addListener("statusChange", ({ status }) => {
    if (!active || failed) return;
    if (status === "error") fail();
    if (status === "readyToPlay" && !started) {
      started = true;
      try {
        player.play();
        onState("ready");
      } catch {
        fail();
      }
    }
  });

  void player.replaceAsync({ uri }).catch(fail);
  return () => {
    active = false;
    subscription.remove();
  };
}
