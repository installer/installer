import { describe, expect, it } from "vitest";
import { scriptHostRoutes, scriptOfHost, siteOrigin } from "../../src/lib/instl";

describe("script hosts", () => {
  it("maps a subdomain to its script", () => {
    expect(scriptOfHost("un.instl.sh")).toBe("uninstall");
    expect(scriptOfHost("UN.INSTL.SH")).toBe("uninstall");
    expect(scriptOfHost("update.instl.sh")).toBe("update");
    expect(scriptOfHost("remove.instl.sh")).toBe("remove");
    expect(scriptOfHost("instl.sh")).toBeUndefined();
    expect(scriptOfHost("localhost")).toBeUndefined();
  });

  it("keeps the site origin for requests to a subdomain", () => {
    expect(siteOrigin(new URL("https://un.instl.sh/a/b/linux"))).toBe("https://instl.sh");
    expect(siteOrigin(new URL("http://localhost:4321/a/b/linux"))).toBe("http://localhost:4321");
  });

  it("redirects everything but the script paths to the docs", () => {
    const route = scriptHostRoutes().find((r) => r.has[0]?.value === "un.instl.sh");
    expect(route?.headers.Location).toBe("https://instl.sh/docs/uninstall");
    const redirects = (path: string) => new RegExp(route!.src).test(path);
    expect(redirects("/")).toBe(true);
    expect(redirects("/docs")).toBe(true);
    expect(redirects("/installer/demo")).toBe(true);
    expect(redirects("/installer/demo/linux/verbose")).toBe(true);
    expect(redirects("/installer/demo/linux")).toBe(false);
    expect(redirects("/installer/demo/windows/")).toBe(false);
  });

  it("keeps only the platform path on update.instl.sh", () => {
    const route = scriptHostRoutes().find((r) => r.has[0]?.value === "update.instl.sh");
    expect(route?.headers.Location).toBe("https://instl.sh/docs/update");
    const redirects = (path: string) => new RegExp(route!.src).test(path);
    expect(redirects("/")).toBe(true);
    expect(redirects("/installer/demo")).toBe(true);
    expect(redirects("/linux")).toBe(false);
  });
});
