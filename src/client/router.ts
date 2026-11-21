import { useEffect, useState } from "react";

/** Minimal history-based router; the Worker serves index.html for every path. */
export function usePathname() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return pathname;
}

export function navigate(to: string) {
  if (window.location.pathname === to) return;
  window.history.pushState(null, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export type Route =
  | { name: "home" }
  | { name: "login" }
  | { name: "announcements" }
  | { name: "groups" }
  | { name: "group"; id: string }
  | { name: "members" }
  | { name: "join"; code: string }
  | { name: "preview" }
  | { name: "terms" }
  | { name: "privacy" }
  | { name: "licenses" }
  | { name: "notfound" };

export function parseRoute(pathname: string): Route {
  if (pathname === "/" || pathname === "") return { name: "home" };
  if (pathname === "/login") return { name: "login" };
  if (pathname === "/home") return { name: "announcements" };
  if (pathname === "/members") return { name: "members" };
  if (pathname === "/preview") return { name: "preview" };
  if (pathname === "/join") return { name: "join", code: "" };
  const join = pathname.match(/^\/join\/([^/]+)\/?$/);
  if (join?.[1]) return { name: "join", code: decodeURIComponent(join[1]) };
  if (pathname === "/terms") return { name: "terms" };
  if (pathname === "/privacy") return { name: "privacy" };
  if (pathname === "/licenses") return { name: "licenses" };
  if (pathname === "/groups") return { name: "groups" };
  const match = pathname.match(/^\/groups\/([^/]+)\/?$/);
  if (match?.[1]) return { name: "group", id: decodeURIComponent(match[1]) };
  return { name: "notfound" };
}
