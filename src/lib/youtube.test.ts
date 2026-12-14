import { describe, expect, it } from "vitest";
import { extractYouTubeVideo, removeYouTubeUrlFromText } from "./youtube";

describe("YouTube URL extraction", () => {
  it("extracts standard watch, mobile, shorts, and youtu.be links", () => {
    const watch = extractYouTubeVideo(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s"
    );
    expect(watch?.videoId).toBe("dQw4w9WgXcQ");
    expect(watch?.canonicalUrl).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(watch?.isShorts).toBe(false);

    const shorts = extractYouTubeVideo(
      "오늘 저녁 https://youtube.com/shorts/aB12_cD34Ef?feature=share 반만 먹음"
    );
    expect(shorts?.videoId).toBe("aB12_cD34Ef");
    expect(shorts?.canonicalUrl).toBe("https://www.youtube.com/watch?v=aB12_cD34Ef");
    expect(shorts?.isShorts).toBe(true);
    expect(shorts?.remainingText).toBe("오늘 저녁 반만 먹음");

    const shortLink = extractYouTubeVideo("youtu.be/xYz98765432?si=abc123");
    expect(shortLink?.videoId).toBe("xYz98765432");
    expect(shortLink?.remainingText).toBe("");

    const mobile = extractYouTubeVideo(
      "https://m.youtube.com/watch?si=test&v=AbCdEfGhIjK"
    );
    expect(mobile?.videoId).toBe("AbCdEfGhIjK");
  });

  it("returns null for non-YouTube URLs or invalid IDs", () => {
    expect(extractYouTubeVideo("닭가슴살 100g, 현미밥 반공기")).toBeNull();
    expect(extractYouTubeVideo("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(extractYouTubeVideo("https://youtube.com/shorts/short")).toBeNull();
  });

  it("removes only the matched URL while keeping user memo text", () => {
    expect(
      removeYouTubeUrlFromText("https://youtu.be/dQw4w9WgXcQ 소스 빼고 절반만")
    ).toBe("소스 빼고 절반만");
  });
});
