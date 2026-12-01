import { describe, expect, it } from "vitest";
import { hostRoutes, parseHost, siteOrigin, subdomainOrigin } from "../../src/lib/instl";

/** Whether the route for a host redirects a path, and where to. */
function redirect(host: string, path: string): string | undefined {
  const route = hostRoutes().find((r) => r.has[0]?.value === host);
  if (!route) return undefined;
  const match = new RegExp(route.src).exec(path);
  return match ? route.headers.Location.replace("$1", match[1] ?? "") : undefined;
}

describe("hosts", () => {
  it("splits production hosts into domain and script subdomain", () => {
    expect(parseHost("installer.dev")).toEqual({ domain: "installer.dev" });
    expect(parseHost("www.instl.sh")).toEqual({ domain: "instl.sh" });
    expect(parseHost("UNINSTALL.installer.dev")).toEqual({ domain: "installer.dev", subdomain: "uninstall" });
    expect(parseHost("update.instl.sh")).toEqual({ domain: "instl.sh", subdomain: "update" });
    expect(parseHost("remove.installer.dev")).toEqual({ domain: "installer.dev", subdomain: "remove" });
    expect(parseHost("un.instl.sh")).toEqual({ domain: "instl.sh", subdomain: "un" });
    expect(parseHost("un.installer.dev")).toBeUndefined();
    expect(parseHost("localhost")).toBeUndefined();
  });

  it("uses the primary domain as the site origin on every production host", () => {
    expect(siteOrigin(new URL("https://uninstall.instl.sh/a/b/linux"))).toBe("https://installer.dev");
    expect(siteOrigin(new URL("https://instl.sh/a/b/linux"))).toBe("https://installer.dev");
    expect(siteOrigin(new URL("http://localhost:4321/a/b/linux"))).toBe("http://localhost:4321");
  });

  it("builds subdomain origins only for production origins", () => {
    expect(subdomainOrigin("https://instl.sh", "uninstall")).toBe("https://uninstall.instl.sh");
    expect(subdomainOrigin("http://localhost:4321", "uninstall")).toBeUndefined();
  });
});

describe("host routes", () => {
  it("lets both script forms through on the uninstall subdomain", () => {
    expect(redirect("uninstall.installer.dev", "/installer/demo/linux")).toBeUndefined();
    expect(redirect("uninstall.installer.dev", "/linux")).toBeUndefined();
    expect(redirect("uninstall.installer.dev", "/")).toBe("https://installer.dev/docs/uninstall");
    expect(redirect("uninstall.instl.sh", "/installer/demo")).toBe("https://installer.dev/docs/uninstall");
  });

  it("lets only the platform through on the update and remove subdomains", () => {
    expect(redirect("update.instl.sh", "/windows")).toBeUndefined();
    expect(redirect("update.instl.sh", "/installer/demo/linux")).toBe("https://installer.dev/docs/update");
    expect(redirect("remove.installer.dev", "/linux")).toBeUndefined();
    expect(redirect("remove.installer.dev", "/")).toBe("https://installer.dev/docs/uninstall");
  });

  it("keeps un.instl.sh for repository scripts", () => {
    expect(redirect("un.instl.sh", "/installer/demo/linux")).toBeUndefined();
    expect(redirect("un.instl.sh", "/linux")).toBe("https://installer.dev/docs/uninstall");
    expect(hostRoutes().some((r) => r.has[0]?.value === "un.installer.dev")).toBe(false);
  });

  it("moves short domain pages to the primary domain and answers scripts itself", () => {
    expect(redirect("instl.sh", "/")).toBe("https://installer.dev/");
    expect(redirect("instl.sh", "/docs/security")).toBe("https://installer.dev/docs/security");
    expect(redirect("www.instl.sh", "/installer/demo")).toBe("https://installer.dev/installer/demo");
    for (const path of ["/installer/demo/linux", "/installer/demo/linux/verbose", "/installer/demo/windows/uninstall", "/installer/demo/badge.svg", "/badge.svg", "/api/stats"]) {
      expect(redirect("instl.sh", path), path).toBeUndefined();
    }
  });

  it("leaves the primary domain alone", () => {
    expect(hostRoutes().some((r) => r.has[0]?.value === "installer.dev")).toBe(false);
  });
});
