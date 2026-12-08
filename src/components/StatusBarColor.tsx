import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";

/**
 * The phone's status bar (time, battery) takes the page's `theme-color`. It was always white, so an
 * installed app showed a white strip above the purple Home hero (founder, 2026-12-08). Now it takes
 * the colour at the top of the page that is open: the hero photo on the phone Home and login pages,
 * the page background everywhere else, light or dark.
 */
const HOME_TOP = "#54589a"; // top row of /hero-mountains.jpg with its dark-blue overlay (phone Home)
const AUTH_TOP = { light: "#f1ebff", dark: "#1e1a2c" }; // top of the login photo (phone)
const AUTH_PATHS = new Set(["/login", "/signup", "/forgot-password"]);

export function statusBarColor(path: string, dark: boolean, phone: boolean): string {
  if (phone && path === "/") return HOME_TOP;
  if (phone && AUTH_PATHS.has(path)) return dark ? AUTH_TOP.dark : AUTH_TOP.light;
  return dark ? "#000000" : "#f5f5f7"; // --background
}

export function StatusBarColor() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    const root = document.documentElement;
    const phone = window.matchMedia("(max-width: 767px)");
    const apply = () => {
      const color = statusBarColor(path, root.classList.contains("dark"), phone.matches);
      let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "theme-color";
        document.head.appendChild(meta);
      }
      if (meta.content !== color) meta.content = color;
    };
    apply();
    const themeWatch = new MutationObserver(apply);
    themeWatch.observe(root, { attributes: true, attributeFilter: ["class"] });
    phone.addEventListener("change", apply);
    return () => {
      themeWatch.disconnect();
      phone.removeEventListener("change", apply);
    };
  }, [path]);
  return null;
}
