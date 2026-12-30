import { describe, expect, it } from "vitest";
import { isFurtherAlong } from "~/lib/position-compare";

describe("isFurtherAlong", () => {
  it.each(["0", "-2", "+2", "2.5", "2e3", "0x10", " 2", "2 ", "9007199254740992", "2:3"])(
    "never syncs an invalid page %j in either direction",
    (page) => {
      expect(isFurtherAlong("page:" + page, "page:1")).toBe(false);
      expect(isFurtherAlong("page:9", "page:" + page)).toBe(false);
    },
  );
  it.each([
    ["002", "1"],
    ["9007199254740991", "9007199254740990"],
  ])("orders page %s after %s", (later, earlier) => {
    expect(isFurtherAlong("page:" + later, "page:" + earlier)).toBe(true);
  });
  it.each([
    ["/6/10!/4/2", "/6/2!/4/10"],
    ["/6/2!/4/10", "/6/2!/4/2"],
    ["/6/2!/4/2/1:10", "/6/2!/4/2/1:2"],
    ["/6/2!/4/2/1:1", "/6/2!/4/2/1"],
    ["/6/2!/4/2", "/6/2!/4"],
    ["/6/2!/4/2,/1:3,/1:5", "/6/2!/4/2/1:2"],
    ["/6/2!/4/2/1:4", "/6/2!/4/2,/1:3,/1:5"],
    ["/6/2!/4/4,/1:1,/1:2", "/6/2!/4/2,/1:9,/1:10"],
  ])("orders EPUB start %s after %s", (later, earlier) => {
    const a = "epubcfi(" + later + ")";
    const b = "epubcfi(" + earlier + ")";
    expect(isFurtherAlong(a, b)).toBe(true);
    expect(isFurtherAlong(b, a)).toBe(false);
  });

  it("orders EPUB CFIs by package and content paths", () => {
    expect(isFurtherAlong("epubcfi(/6/4!/4/4/2)", "epubcfi(/6/4!/4/2/2)")).toBe(true);
    expect(isFurtherAlong("epubcfi(/6/4!/4/2/2)", "epubcfi(/6/4!/4/4/2)")).toBe(false);
    expect(isFurtherAlong("epubcfi(/6/4!/4/2/2)", "epubcfi(/6/4!/4/2/2)")).toBe(false);
  });

  it("orders PDF page pseudo-CFIs numerically", () => {
    expect(isFurtherAlong("page:12", "page:2")).toBe(true);
    expect(isFurtherAlong("page:2", "page:12")).toBe(false);
    expect(isFurtherAlong("page:2", "page:2")).toBe(false);
  });

  it("rejects mismatched or malformed positions", () => {
    expect(isFurtherAlong("page:3", "epubcfi(/6/4!/4/2/2)")).toBe(false);
    expect(isFurtherAlong("not-a-cfi", "epubcfi(/6/4!/4/2/2)")).toBe(false);
    expect(isFurtherAlong("page:0", "page:1")).toBe(false);
    expect(isFurtherAlong("page:abc", "page:1")).toBe(false);
  });
});
