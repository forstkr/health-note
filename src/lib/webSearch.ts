import type { GroundingSource } from "../types/diet";

const WORKER_URL_STORAGE_KEY = "stair_tavily_worker_url_v1";
const DEFAULT_WORKER_URL = (
  import.meta.env?.VITE_TAVILY_WORKER_URL ||
  "https://stair-search.forstkr.workers.dev"
).trim();

export interface TavilySearchHit {
  title: string;
  url: string;
  content: string;
}

export interface WebSearchResult {
  query: string;
  answer: string;
  results: TavilySearchHit[];
}

export function normalizeWorkerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("올바른 주소(https://...) 형식으로 입력해 주세요.");
  }

  const isLocal =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(isLocal && parsed.protocol === "http:")) {
    throw new Error("https:// 로 시작하는 Cloudflare Worker 주소를 입력해 주세요.");
  }

  // Strip trailing slash for consistent fetch URLs
  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
}

export function getSearchWorkerUrl(): string {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const saved = window.localStorage.getItem(WORKER_URL_STORAGE_KEY);
      if (saved && saved.trim()) {
        return saved.trim();
      }
    } catch {
      // Ignore storage read errors in restricted environments
    }
  }
  return DEFAULT_WORKER_URL;
}

export function saveSearchWorkerUrl(rawUrl: string): string {
  const normalized = normalizeWorkerUrl(rawUrl);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      if (normalized) {
        window.localStorage.setItem(WORKER_URL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(WORKER_URL_STORAGE_KEY);
      }
    } catch {
      // Ignore storage write errors
    }
  }
  return normalized;
}

export async function testSearchWorker(rawUrl: string): Promise<{
  ok: boolean;
  configured: boolean;
  normalizedUrl: string;
  message: string;
}> {
  const normalizedUrl = normalizeWorkerUrl(rawUrl);
  if (!normalizedUrl) {
    return {
      ok: false,
      configured: false,
      normalizedUrl: "",
      message: "Worker 주소를 입력해 주세요."
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(normalizedUrl, {
      method: "GET",
      signal: controller.signal
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      configured?: boolean;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        configured: false,
        normalizedUrl,
        message: data.error || `Worker 응답 오류 (HTTP ${res.status})`
      };
    }
    if (!data.configured) {
      return {
        ok: false,
        configured: false,
        normalizedUrl,
        message:
          "Worker는 연결됐지만 Cloudflare 설정에 TAVILY_API_KEY 시크릿이 아직 등록되지 않았어요."
      };
    }
    return {
      ok: true,
      configured: true,
      normalizedUrl,
      message: "웹 검색 서버 연결 성공! 이제 시중 제품도 실제 검색으로 분석해요."
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return {
        ok: false,
        configured: false,
        normalizedUrl,
        message: "응답 시간이 초과되었어요. Worker 주소를 다시 확인해 주세요."
      };
    }
    return {
      ok: false,
      configured: false,
      normalizedUrl,
      message:
        "Worker에 연결하지 못했어요. 주소가 정확한지, Cloudflare에 배포(Deploy)되었는지 확인해 주세요."
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function buildDirectProductSearchQuery(inputText: string): string {
  const cleaned = inputText
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  if (!cleaned) return "";
  if (/영양성분|칼로리|kcal|탄단지/i.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned} 영양성분 칼로리 탄단지`;
}

export async function searchProductNutritionViaWorker(
  workerUrl: string,
  query: string
): Promise<WebSearchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);

  try {
    const res = await fetch(workerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
      signal: controller.signal
    });
    const data = (await res.json().catch(() => ({}))) as {
      query?: string;
      answer?: string;
      results?: Array<{ title?: string; url?: string; content?: string }>;
      error?: string;
    };

    if (!res.ok) {
      throw new Error(data.error || `Search proxy failed (${res.status})`);
    }

    const hits: TavilySearchHit[] = Array.isArray(data.results)
      ? data.results
          .map((item) => ({
            title: String(item?.title || "").trim().slice(0, 120),
            url: String(item?.url || "").trim(),
            content: String(item?.content || "").trim().slice(0, 800)
          }))
          .filter((item) => {
            if (!item.url) return false;
            try {
              const u = new URL(item.url);
              return u.protocol === "http:" || u.protocol === "https:";
            } catch {
              return false;
            }
          })
      : [];

    return {
      query: data.query || query,
      answer: typeof data.answer === "string" ? data.answer.trim().slice(0, 800) : "",
      results: hits
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function collectWebSources(searches: WebSearchResult[]): GroundingSource[] {
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const s of searches) {
    for (const hit of s.results) {
      if (!hit.url || seen.has(hit.url)) continue;
      let hostname = "";
      try {
        const parsed = new URL(hit.url);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
        hostname = parsed.hostname;
      } catch {
        continue;
      }
      seen.add(hit.url);
      sources.push({
        title: (hit.title || hostname).slice(0, 80),
        uri: hit.url
      });
      if (sources.length >= 8) return sources;
    }
  }
  return sources;
}

export function formatSearchContextForPrompt(searches: WebSearchResult[]): string {
  const blocks: string[] = [];
  for (const s of searches) {
    if (!s.answer && s.results.length === 0) continue;
    const lines: string[] = [`[검색어: ${s.query}]`];
    if (s.answer) {
      lines.push(`요약 답변: ${s.answer}`);
    }
    s.results.slice(0, 3).forEach((hit, idx) => {
      const snippet = hit.content.replace(/\s+/g, " ").slice(0, 500);
      lines.push(`${idx + 1}. (${hit.title || hit.url}) ${snippet}`);
    });
    blocks.push(lines.join("\n"));
  }
  return blocks.join("\n\n");
}
