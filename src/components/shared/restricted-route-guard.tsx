"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getDefaultRoute } from "@/lib/permissions";
import { getPermissions } from "@/lib/auth";
import { FullPageLoader } from "@/components/shared/loader";

/** Shown in place of a page the user's role can't use: sends them to their home screen */
export function RestrictedRouteGuard() {
  const router = useRouter();

  useEffect(() => {
    router.replace(getDefaultRoute(getPermissions()));
  }, [router]);

  return <FullPageLoader />;
}
