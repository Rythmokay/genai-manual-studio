"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Manages an AbortController tied to component lifetime so in-flight network
 * requests are cancelled cleanly on unmount or when superseded.
 */
export function useAbortableRequest() {
  const controllerRef = useRef<AbortController | null>(null);

  const abort = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  const createSignal = useCallback((): AbortSignal => {
    abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    return controller.signal;
  }, [abort]);

  useEffect(() => {
    return () => {
      abort();
    };
  }, [abort]);

  return { createSignal, abort };
}
