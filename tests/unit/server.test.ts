import { describe, expect, it } from "vitest";
import { runInstant } from "@/nodes/run/instant";
import { momentOf } from "@/nodes/run/frames";
import { sniff } from "@/server/assets";
import { fetchPublic, isPublicAddress, pageText } from "@/server/net";

describe("web fetching", () => {
  it("blocks private and special addresses in every spelling", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::a00:1"]) expect(isPublicAddress(ip), ip).toBe(false);
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) expect(isPublicAddress(ip), ip).toBe(true);
  });
  it.each(["http://localhost/", "http://127.0.0.1/", "http://2130706433/", "http://[::1]/", "http://0x7f.1/", "file:///etc/passwd", "http://user@example.com/", "http://example.com:22/"])("refuses %s", async (u) => { await expect(fetchPublic(u, { timeout: 3000 })).rejects.toThrow(/public|find|address/); });
  it("keeps the article and drops the page furniture", () => {
    const t = pageText("<title>Hi</title><body><nav>Menu</nav><script>bad()</script><main><h1>Head</h1><p>One &amp; two</p></main><footer>Foot</footer></body>");
    expect(t).toContain("One & two"); expect(t).not.toMatch(/Menu|bad|Foot/);
  });
});
it("recognises files by content, not by name", () => {
  expect(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(12).fill(0)]))).toBe("image");
  expect(sniff(Buffer.from("<svg onload=alert(1)>........"))).toBeNull();
  expect(sniff(Buffer.from("\0\0\0\x20ftypisom........", "latin1"))).toBe("video");
});
describe("small nodes", () => {
  const t = (s: string) => [{ t: "text" as const, text: s }];
  it("If sends text one way", () => { expect(runInstant("logic.router", { test: "contains", value: "yes" }, { text: t("Oh YES") }).outputs).toMatchObject({ yes: t("Oh YES"), no: [] }); });
  it("If refuses patterns that could hang", () => { expect(runInstant("logic.router", { test: "matches", value: "(a+)+$" }, { text: t("aaaa") }).status).toBe("failed"); });
  it("Split removes bullets and numbers", () => { expect(runInstant("logic.split", { by: "line", limit: 6 }, { text: t("1. One\n- Two\n\nThree") }).outputs.items!.map((v) => (v as { text: string }).text)).toEqual(["One", "Two", "Three"]); });
  it("reads moments in three forms", () => { expect([momentOf("50%", 20), momentOf("1:05", 100), momentOf("7.5", 20), momentOf("99", 20)]).toEqual([10, 65, 7.5, 19.95]); });
});
