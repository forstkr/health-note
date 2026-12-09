import type { GroundingMetadata } from "firebase/ai";
import type { GroundingSource } from "../types/diet";

export interface ExtractedGroundingInfo {
  groundingSources: GroundingSource[];
  webSearchQueries: string[];
  searchEntryPointHtml?: string;
}

/**
 * Extracts a JSON object from a Gemini text response, handling plain JSON,
 * markdown code fences (```json ... ```), or extra leading/trailing text.
 */
export function extractJsonObject<T>(rawText: string): T {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("Empty AI response");
  }

  // 1. Direct JSON parse
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Continue to fallback extractors
  }

  // 2. Markdown code fence extraction (```json ... ``` or ``` ... ```)
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim()) as T;
    } catch {
      // Continue to outermost braces extraction
    }
  }

  // 3. Outermost JSON object braces extraction
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const slice = trimmed.slice(firstBrace, lastBrace + 1);
    return JSON.parse(slice) as T;
  }

  throw new Error("Could not parse JSON object from AI response");
}

/**
 * Extracts valid, deduplicated web sources, search queries, and the required
 * Google Search entry point HTML snippet from Firebase AI groundingMetadata.
 */
export function extractGroundingInfo(
  metadata?: GroundingMetadata
): ExtractedGroundingInfo {
  if (!metadata) {
    return {
      groundingSources: [],
      webSearchQueries: []
    };
  }

  const seenUris = new Set<string>();
  const groundingSources: GroundingSource[] = [];

  if (Array.isArray(metadata.groundingChunks)) {
    for (const chunk of metadata.groundingChunks) {
      const rawUri = chunk?.web?.uri?.trim();
      if (!rawUri || seenUris.has(rawUri)) continue;

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(rawUri);
      } catch {
        continue;
      }

      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        continue;
      }

      seenUris.add(rawUri);
      const rawTitle = chunk?.web?.title?.trim();
      const title = (rawTitle || parsedUrl.hostname).slice(0, 80);

      groundingSources.push({ title, uri: rawUri });
      if (groundingSources.length >= 8) break;
    }
  }

  const seenQueries = new Set<string>();
  const webSearchQueries: string[] = [];
  if (Array.isArray(metadata.webSearchQueries)) {
    for (const q of metadata.webSearchQueries) {
      const clean = typeof q === "string" ? q.trim() : "";
      if (!clean || seenQueries.has(clean)) continue;
      seenQueries.add(clean);
      webSearchQueries.push(clean.slice(0, 100));
      if (webSearchQueries.length >= 6) break;
    }
  }

  const rawRendered = metadata.searchEntryPoint?.renderedContent?.trim();
  const searchEntryPointHtml = rawRendered
    ? sanitizeSearchEntryPointHtml(rawRendered)
    : undefined;

  return {
    groundingSources,
    webSearchQueries,
    ...(searchEntryPointHtml ? { searchEntryPointHtml } : {})
  };
}

/**
 * Removes any <script> tags or javascript: URLs defensively while preserving
 * Google's rendered Search Suggestions HTML/CSS snippet for Shadow DOM rendering.
 */
export function sanitizeSearchEntryPointHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}
