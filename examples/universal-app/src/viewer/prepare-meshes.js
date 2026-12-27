/** Yield between parts on slow devices. The first head is needed synchronously
 * by the animation loop. Later edits can supersede a pending rebuild. */
export function prepareMeshes(parts, apply, initial = false) {
  let timer;
  const build = () => {
    const start = performance.now();
    do {
      const part = parts.next();
      if (part.done) {
        apply(part.value);
        return;
      }
    } while (initial || performance.now() - start < 5);
    timer = globalThis.setTimeout(build, 0);
  };
  if (initial) {
    build();
  } else {
    timer = globalThis.setTimeout(build, 0);
  }
  return () => globalThis.clearTimeout(timer);
}
