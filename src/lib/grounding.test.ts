import { describe, expect, it } from "vitest";
import {
  extractGroundingInfo,
  extractJsonObject,
  sanitizeSearchEntryPointHtml
} from "./grounding";

describe("grounding helpers", () => {
  it("parses plain, fenced, and prose-wrapped JSON objects", () => {
    expect(extractJsonObject<{ calories: number }>('{"calories": 420}')).toEqual({
      calories: 420
    });

    expect(
      extractJsonObject<{ title: string }>(
        '```json\n{"title": "마이프로틴 쉐이크"}\n```'
      )
    ).toEqual({ title: "마이프로틴 쉐이크" });

    expect(
      extractJsonObject<{ calories: number }>(
        '검색 결과를 정리했어요:\n{"calories": 103}\n참고해 주세요.'
      )
    ).toEqual({ calories: 103 });
  });

  it("extracts valid deduplicated web sources and search entry point", () => {
    const info = extractGroundingInfo({
      webSearchQueries: ["마이프로틴 임팩트 웨이 영양성분", "마이프로틴 임팩트 웨이 영양성분"],
      groundingChunks: [
        { web: { uri: "https://www.myprotein.co.kr/impact-whey", title: "마이프로틴 공식" } },
        { web: { uri: "https://www.myprotein.co.kr/impact-whey", title: "중복 링크" } },
        { web: { uri: "javascript:alert(1)", title: "악성 링크" } },
        { web: { uri: "https://example.com/nutrition" } }
      ],
      searchEntryPoint: {
        renderedContent: '<style>.chip{}</style><a href="https://google.com">Google</a><script>alert(1)</script>'
      }
    });

    expect(info.webSearchQueries).toEqual(["마이프로틴 임팩트 웨이 영양성분"]);
    expect(info.groundingSources).toEqual([
      { title: "마이프로틴 공식", uri: "https://www.myprotein.co.kr/impact-whey" },
      { title: "example.com", uri: "https://example.com/nutrition" }
    ]);
    expect(info.searchEntryPointHtml).toContain("Google");
    expect(info.searchEntryPointHtml).not.toContain("<script>");
  });

  it("strips inline event handlers and javascript: schemes from entry point HTML", () => {
    const clean = sanitizeSearchEntryPointHtml(
      '<a href="javascript:void(0)" onclick="evil()">chip</a>'
    );
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("onclick");
  });
});
