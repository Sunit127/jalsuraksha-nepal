"use client";

import { useEffect } from "react";

export function OpenApp({ href }: { href: string }) {
  useEffect(() => {
    window.location.href = href;
  }, [href]);
  return null;
}
