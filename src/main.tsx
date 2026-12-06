import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { routeTree } from "./routeTree.gen";
import "./styles.css";
import { initI18n } from "./lib/i18n";

const queryClient = new QueryClient();

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  // Restore the exact scroll position on Back and after the PWA is reloaded from
  // Recents (Android kills backgrounded PWAs; positions are kept in sessionStorage).
  scrollRestoration: true,
  scrollRestorationBehavior: "instant",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// A tapped notification asks the open app (via the service worker) to show its page.
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (event) => {
    const msg = event.data as { type?: string; url?: string } | null;
    if (msg?.type === "dp-navigate" && typeof msg.url === "string" && msg.url.startsWith("/")) {
      void router.navigate({ to: msg.url });
    }
  });
}

// After an app update, a page that stayed open may ask for code files that have new names now.
// Reload once into the new version instead of showing a broken screen.
if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    try {
      if (sessionStorage.getItem("dp-chunk-reload")) return;
      sessionStorage.setItem("dp-chunk-reload", "1");
    } catch {
      return;
    }
    event.preventDefault();
    window.location.reload();
  });
}

const rootElement = document.getElementById("root")!;
// Load the chosen language file first, so the first screen is already translated.
void initI18n().finally(() => {
  if (!rootElement.innerHTML) {
    const root = createRoot(rootElement);
    root.render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </StrictMode>
    );
  }
});
