import { describe, expect, it } from "vitest";
import {
  collectWebSources,
  formatSearchContextForPrompt,
  normalizeWorkerUrl
} from "./webSearch";

describe("webSearch helpers", () => {
  it("normalizes valid Cloudflare Worker HTTPS URLs and rejects invalid ones", () => {
    expect(normalizeWorkerUrl("https://stair-search.user.workers.dev/")).toBe(
      "https://stair-search.user.workers.dev"
    );
    expect(normalizeWorkerUrl("  http://localhost:8787/  ")).toBe(
      "http://localhost:8787"
    );
    expect(normalizeWorkerUrl("")).toBe("");
    expect(() => normalizeWorkerUrl("http://example.com")).toThrow();
    expect(() => normalizeWorkerUrl("not-a-url")).toThrow();
  });

  it("collects deduplicated http(s) sources and formats concise prompt context", () => {
    const searches = [
      {
        query: "마이프로틴 임팩트 웨이 영양성분",
        answer: "1스쿱(25g) 기준 103kcal, 단백질 21g, 탄수화물 1g, 지방 1.9g",
        results: [
          {
            title: "마이프로틴 공식 페이지",
            url: "https://www.myprotein.co.kr/impact-whey",
            content: "1회 제공량 25g 당 열량 103kcal, 단백질 21g"
          },
          {
            title: "중복 링크",
            url: "https://www.myprotein.co.kr/impact-whey",
            content: "중복 내용"
          },
          {
            title: "잘못된 스킴",
            url: "javascript:alert(1)",
            content: "무시되어야 함"
          }
        ]
      }
    ];

    const sources = collectWebSources(searches);
    expect(sources).toEqual([
      {
        title: "마이프로틴 공식 페이지",
        uri: "https://www.myprotein.co.kr/impact-whey"
      }
    ]);

    const promptBlock = formatSearchContextForPrompt(searches);
    expect(promptBlock).toContain("[검색어: 마이프로틴 임팩트 웨이 영양성분]");
    expect(promptBlock).toContain("103kcal");
    expect(promptBlock).toContain("마이프로틴 공식 페이지");
  });
});
