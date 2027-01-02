/** The longest way to scroll, in heights of the scrolled area. */
export const GLIDE_HEIGHTS = 2.5;
const MIN_MS = 350;
const MAX_MS = 800;

const easeInOut = (part: number) => (part < 0.5 ? 2 * part * part : 1 - 2 * (1 - part) * (1 - part));

/**
 * Calls `move` in every frame with the part of the way done, from 0 to 1, and then `done`. Half the way takes half the
 * time. `share` is the length of the way compared with the longest one. Gives a function that stops it.
 */
export function glide(share: number, move: (part: number) => void, done: () => void): () => void {
  const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : MIN_MS + (MAX_MS - MIN_MS) * Math.min(1, share);
  const start = performance.now();
  const step = () => {
    const part = duration ? Math.min(1, (performance.now() - start) / duration) : 1;
    move(easeInOut(part));
    if (part < 1) frame = requestAnimationFrame(step);
    else done();
  };
  let frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}
