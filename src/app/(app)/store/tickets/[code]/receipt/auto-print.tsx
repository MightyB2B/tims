"use client";

import { useEffect } from "react";

/** Opens the print dialog once, right after a device is checked in. */
export function AutoPrint() {
  useEffect(() => {
    const id = setTimeout(() => window.print(), 400);
    return () => clearTimeout(id);
  }, []);
  return null;
}
