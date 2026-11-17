import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("resolves the sign-in page", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/auth").at(-1)?.routeId).toBe("/auth");
  });

  it("keeps guest screening public", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/app").map((match) => match.routeId)).toEqual([rootRouteId, "/app"]);
  });

  it.each([
    ["/dashboard", "/_authenticated/dashboard"],
    ["/doctor", "/_authenticated/doctor"],
    ["/admin", "/_authenticated/admin"],
  ])("protects the %s dashboard", (path, routeId) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes(path).map((match) => match.routeId)).toEqual([rootRouteId, "/_authenticated", routeId]);
  });
});
