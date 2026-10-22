import { describe, expect, it } from 'vitest';
import { createHeaderScrollTracker } from '../src/components/headerScroll';

describe('direction-aware header', () => {
  it('collapses on downward travel and expands on upward travel far from the top', () => {
    const track = createHeaderScrollTracker();
    expect(track(400, 2000)).toBe(true);
    expect(track(800, 2000)).toBe(true);
    expect(track(780, 2000)).toBe(false);
    expect(track(820, 2000)).toBe(true);
  });

  it('accumulates small scroll events without reacting to tiny reversals', () => {
    const track = createHeaderScrollTracker();
    track(400, 2000);
    for (const y of [398, 401, 397, 400, 395, 391]) expect(track(y, 2000)).toBe(true);
    expect(track(389, 2000)).toBe(false);
    for (const y of [391, 389, 394, 400, 410, 420]) expect(track(y, 2000)).toBe(false);
    expect(track(421, 2000)).toBe(true);
  });

  it('always expands near the top, including after route navigation', () => {
    const track = createHeaderScrollTracker();
    track(400, 2000);
    expect(track(0, 2000)).toBe(false);
    expect(track(20, 2000)).toBe(false);
    expect(track(30, 2000)).toBe(false);
    expect(track(55, 2000)).toBe(true);
  });

  it('does not interpret bottom bounce as an upward gesture', () => {
    const track = createHeaderScrollTracker();
    expect(track(1000, 1000)).toBe(true);
    expect(track(1080, 1000)).toBe(true);
    expect(track(1000, 1000)).toBe(true);
    expect(track(985, 1000)).toBe(false);
  });

  it('keeps short pages and top overscroll expanded', () => {
    const track = createHeaderScrollTracker();
    expect(track(100, 0)).toBe(false);
    expect(track(-80, 1000)).toBe(false);
    expect(track(0, 1000)).toBe(false);
  });
});
