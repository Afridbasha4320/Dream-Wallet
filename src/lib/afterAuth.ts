import type { useNavigate } from "@tanstack/react-router";

/** Same key as join.$code.tsx PENDING_JOIN_KEY (kept literal to avoid a route import cycle). */
const JOIN_KEY = "dp-join-code";

/** Pages that send the person on after sign-in. */
const AUTH_PAGES = ["/login", "/signup", "/verify-email"];

function pendingJoinCode(): string | null {
  try {
    const code = localStorage.getItem(JOIN_KEY);
    return code && /^[A-Za-z0-9]{6,32}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/**
 * After login / sign-up / verification: verify first, then a waiting family invite, else Home.
 * Only moves when the person is still on an auth page: the page's own effect and its submit
 * handler can both get here, and the second call must not undo the first (that sent people who
 * opened an invite link back to Home and lost the invite).
 */
export function goAfterAuth(navigate: ReturnType<typeof useNavigate>, needsVerify: boolean) {
  if (typeof window !== "undefined" && !AUTH_PAGES.some((p) => window.location.pathname.startsWith(p))) return;
  if (needsVerify) {
    if (!window.location.pathname.startsWith("/verify-email")) navigate({ to: "/verify-email", replace: true });
    return;
  }
  const code = pendingJoinCode();
  if (code) navigate({ to: "/join/$code", params: { code }, replace: true });
  else navigate({ to: "/", replace: true });
}
