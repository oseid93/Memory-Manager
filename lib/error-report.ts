const kinds = new Set(["Error", "TypeError", "ReferenceError", "RangeError", "SyntaxError", "URIError"]);

function safeVersion(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return "unknown";
  const version = String(value);
  return /^\d{1,6}(?:\.\d{1,6}){0,3}$/.test(version) ? version : "unknown";
}

export function createErrorReport(
  error: unknown,
  environment: { platform: string; osVersion: string | number; appVersion: unknown },
  stack?: string | null,
  event: "interface_error" | "gallery_load_failed" = "interface_error",
): string {
  let type = "Unknown error";
  try {
    if (error instanceof Error && kinds.has(error.name)) type = error.name;
  } catch { /* never let report generation break recovery */ }
  const frames = (stack ?? "").slice(0, 4096);
  const area = event === "gallery_load_failed" || /^\s*at (?:NativeGalleryScreen|GalleryScreen)\b/m.test(frames)
    ? "Media gallery"
    : /^\s*at DuplicatesScreen\b/m.test(frames) ? "Duplicate scan" : "App interface";
  const platform = ["ios", "android", "web"].includes(environment.platform)
    ? environment.platform : "unknown";
  return [
    "Dlt diagnostic report (v1)",
    event === "gallery_load_failed" ? "Event: Media gallery load failed" : "Event: Caught JavaScript interface error",
    `Area: ${area}`,
    `Type: ${type}`,
    `App version: ${safeVersion(environment.appVersion)}`,
    `Platform: ${platform}`,
    `OS version: ${safeVersion(environment.osVersion)}`,
  ].join("\n");
}
