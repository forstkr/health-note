export interface ExtractedYouTubeVideo {
  videoId: string;
  matchedUrl: string;
  canonicalUrl: string;
  thumbnailUrl: string;
  isShorts: boolean;
  remainingText: string;
}

const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

const URL_CANDIDATE_REGEX =
  /(?:https?:\/\/)?(?:(?:www|m|music)\.)?(?:youtube\.com\/(?:watch\?[^\s]+|shorts\/[a-zA-Z0-9_-]{11}(?:[?&#][^\s]*)?|live\/[a-zA-Z0-9_-]{11}(?:[?&#][^\s]*)?|embed\/[a-zA-Z0-9_-]{11}(?:[?&#][^\s]*)?)|youtu\.be\/[a-zA-Z0-9_-]{11}(?:[?&#][^\s]*)?)/i;

function trimTrailingPunctuation(raw: string): string {
  return raw.replace(/[),.;!?'"\]]+$/, "");
}

function parseVideoIdFromUrl(rawUrl: string): {
  videoId: string;
  isShorts: boolean;
} | null {
  const withScheme = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const isYoutubeHost =
    host === "youtu.be" ||
    host === "youtube.com" ||
    host.endsWith(".youtube.com");
  if (!isYoutubeHost) return null;

  let videoId = "";
  let isShorts = false;

  if (host === "youtu.be") {
    videoId = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
  } else {
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts[0] === "watch") {
      videoId = parsed.searchParams.get("v") ?? "";
    } else if (parts[0] === "shorts") {
      videoId = parts[1] ?? "";
      isShorts = true;
    } else if (parts[0] === "live" || parts[0] === "embed") {
      videoId = parts[1] ?? "";
    }
  }

  if (!YOUTUBE_ID_PATTERN.test(videoId)) return null;
  return { videoId, isShorts };
}

/**
 * Extracts the first valid YouTube video URL (standard watch, Shorts, youtu.be, live, embed)
 * from free-form meal input text.
 */
export function extractYouTubeVideo(text: string): ExtractedYouTubeVideo | null {
  if (!text) return null;
  const match = text.match(URL_CANDIDATE_REGEX);
  if (!match) return null;

  const matchedUrl = trimTrailingPunctuation(match[0]);
  const parsed = parseVideoIdFromUrl(matchedUrl);
  if (!parsed) return null;

  const remainingText = text
    .replace(matchedUrl, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    videoId: parsed.videoId,
    matchedUrl,
    canonicalUrl: `https://www.youtube.com/watch?v=${parsed.videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${parsed.videoId}/mqdefault.jpg`,
    isShorts: parsed.isShorts,
    remainingText
  };
}

export function removeYouTubeUrlFromText(text: string): string {
  const extracted = extractYouTubeVideo(text);
  if (!extracted) return text;
  return extracted.remainingText;
}
