"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { apiRequest } from "@/lib/api/client";

/**
 * One browser call to /api/me per portal visit. The portal's pages ask the backend from the
 * server, where a refreshed session cookie cannot be passed on; this call goes through the /api
 * proxy, so the backend's sliding refresh (at most daily) reaches the browser. If the session
 * has ended meanwhile, it sends the member to sign in. Renders nothing.
 */
export function SessionRefresh() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest("/api/me", { signal: controller.signal }).then((result) => {
      if (!result.ok && result.error.status === 401) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    });
    return () => controller.abort();
    // Once per visit: the layout stays mounted while the member moves between portal pages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
