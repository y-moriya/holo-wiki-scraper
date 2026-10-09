import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEvents, parseDateFromTitle, app } from "../main.js";

describe("Holo Wiki Scraper Equivalence and Contract Tests", () => {
  it("parses top_page.html identically to the Deno baseline golden data", () => {
    const htmlText = readFileSync(join(process.cwd(), "top_page.html"), "utf-8");
    const goldenPath = join(process.cwd(), "test/fixtures/expected_events.json");
    const expected = JSON.parse(readFileSync(goldenPath, "utf-8"));

    const referenceDate = new Date("2026-08-01T00:00:00+09:00");
    const actual = parseEvents(htmlText, referenceDate);

    assert.equal(actual.length, expected.length);
    assert.deepEqual(actual, expected);
  });

  describe("parseDateFromTitle", () => {
    const referenceDate = new Date("2026-10-10T12:00:00+09:00");

    it("parses standard date and time with default JST offset", () => {
      const result = parseDateFromTitle("10/10 20:00- テスト配信", "", referenceDate);
      assert.equal(result.date, "2026-10-10T20:00:00+09:00");
      assert.equal(result.title, "テスト配信");
    });

    it("parses date and time with explicit timezone offset converted to local ISO", () => {
      const result = parseDateFromTitle("10/10 21:00-(EDT) 英語枠", "", referenceDate);
      assert.equal(result.date, "2026-10-11T10:00:00+09:00");
      assert.equal(result.title, "英語枠");
    });

    it("parses date-only titles", () => {
      const result = parseDateFromTitle("10/15 ホロフェス告知", "", referenceDate);
      assert.equal(result.date, "2026-10-15T00:00:00+09:00");
      assert.equal(result.title, "ホロフェス告知");
    });

    it("falls back to table header date when title lacks date", () => {
      const result = parseDateFromTitle("特番タイトル", "10/20", referenceDate);
      assert.equal(result.date, "2026-10-20T00:00:00+09:00");
      assert.equal(result.title, "特番タイトル");
    });
  });

  describe("HTTP App Endpoints", () => {
    it("GET / returns 200 with cache control headers and description", async () => {
      const res = await app.request("/");
      assert.equal(res.status, 200);
      assert.equal(
        res.headers.get("Cache-Control"),
        "no-store, no-cache, must-revalidate"
      );
      const text = await res.text();
      assert.equal(text, "Holo Wiki Scraper API. Go to /api/events");
    });
  });
});
