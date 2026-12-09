/**
 * Cloudflare Worker: Tavily Web Search Proxy for Stair Interval Diet Analyzer
 *
 * Setup in Cloudflare Dashboard:
 * 1. Create a Worker and paste this entire file.
 * 2. Go to Settings > Variables and Secrets > Add Secret:
 *    - Name: TAVILY_API_KEY
 *    - Value: tvly-... (from https://app.tavily.com)
 * 3. Deploy and copy your Worker URL (https://<name>.<subdomain>.workers.dev).
 */

const ALLOWED_ORIGINS = new Set([
  "https://forstkr.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173"
]);

function buildCorsHeaders(origin) {
  const allowOrigin = origin && ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://forstkr.github.io";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}

function jsonResponse(body, status, corsHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders
    }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const corsHeaders = buildCorsHeaders(origin);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return jsonResponse({ error: "Origin not allowed" }, 403, corsHeaders);
    }

    // Health check endpoint (used by the app's "연결 테스트" button)
    if (request.method === "GET") {
      const configured = Boolean(env.TAVILY_API_KEY && env.TAVILY_API_KEY.trim());
      return jsonResponse(
        { ok: true, service: "stair-interval-tavily-proxy", configured },
        200,
        corsHeaders
      );
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
    }

    const apiKey = env.TAVILY_API_KEY ? env.TAVILY_API_KEY.trim() : "";
    if (!apiKey) {
      return jsonResponse(
        { error: "TAVILY_API_KEY secret is not configured in Cloudflare Worker." },
        500,
        corsHeaders
      );
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400, corsHeaders);
    }

    const query = typeof payload?.query === "string" ? payload.query.trim() : "";
    if (!query || query.length > 200) {
      return jsonResponse(
        { error: "query must be a non-empty string (max 200 chars)" },
        400,
        corsHeaders
      );
    }

    try {
      const tavilyRes = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          query,
          search_depth: "basic",
          max_results: 4,
          include_answer: true
        })
      });

      const data = await tavilyRes.json().catch(() => ({}));
      if (!tavilyRes.ok) {
        return jsonResponse(
          {
            error: data?.detail?.error || data?.error || `Tavily error (${tavilyRes.status})`
          },
          tavilyRes.status,
          corsHeaders
        );
      }

      const results = Array.isArray(data.results)
        ? data.results
            .slice(0, 4)
            .map((r) => ({
              title: typeof r?.title === "string" ? r.title.trim().slice(0, 120) : "",
              url: typeof r?.url === "string" ? r.url.trim() : "",
              content: typeof r?.content === "string" ? r.content.trim().slice(0, 800) : ""
            }))
            .filter((r) => r.url)
        : [];

      return jsonResponse(
        {
          query,
          answer: typeof data.answer === "string" ? data.answer.trim().slice(0, 800) : "",
          results
        },
        200,
        corsHeaders
      );
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Failed to reach Tavily API" },
        502,
        corsHeaders
      );
    }
  }
};
