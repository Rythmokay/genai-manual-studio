import anime from "animejs";

/**
 * Checks whether the user prefers reduced motion so JS animations can
 * bypass continuous motion and settle immediately.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Safely cancels an Anime.js instance and removes all active targets
 * on component unmount to prevent retained DOM references / memory leaks.
 */
export function cleanupAnime(
  instance: anime.AnimeInstance | null | undefined,
  targets: Parameters<typeof anime.remove>[0]
): void {
  if (instance) {
    instance.pause();
  }
  anime.remove(targets);
}
