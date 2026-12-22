// Pointer-sequence tracking adapted from Human Atlas (app/pointer-tap.ts).
// Source: https://github.com/ashemag/human-atlas/blob/1c38bf35c254a891200d3cedecfd57abebe83d8d/app/pointer-tap.ts
/*
MIT License

Copyright (c) 2026 ashemag

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Preserve the whole gesture, not just its final distance: a drag that returns
// to its origin, a pinch, or a canceled capture must never select anatomy.
export function createAtlasTapTracker(threshold = 6) {
  if (!Number.isFinite(threshold) || threshold < 0) throw new RangeError('Invalid tap threshold');
  const pointers = new Map();
  let blocked = false;
  const track = (event) => {
    const start = pointers.get(event.pointerId);
    if (!start) return;
    const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (!Number.isFinite(distance) || distance > threshold) blocked = true;
  };
  const move = (event) => {
    // Browsers may combine several pointer moves into one event.
    for (const sample of event.getCoalescedEvents?.() || []) track(sample);
    track(event);
  };
  return {
    get active() { return pointers.size > 0; },
    down(event) {
      if (!pointers.size) blocked = false;
      if (pointers.size || !event.isPrimary || event.button !== 0 ||
          !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) blocked = true;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    },
    move,
    cancel(event) {
      if (event == null) {
        pointers.clear();
        blocked = true;
      } else if (pointers.delete(event.pointerId)) {
        blocked = true;
      }
    },
    up(event) {
      move(event);
      const tap = pointers.has(event.pointerId) && pointers.size === 1 &&
        !blocked && event.isPrimary === true && event.button === 0;
      pointers.delete(event.pointerId);
      return tap;
    }
  };
}
