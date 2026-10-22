/** Track deliberate scroll direction, ignoring small reversals and elastic overscroll. */
export function createHeaderScrollTracker() {
  let collapsed = false;
  let anchor = 0;

  return (scrollY: number, maxScrollY: number): boolean => {
    const y = Math.max(0, Math.min(scrollY, Math.max(0, maxScrollY)));
    if (y <= 24) {
      collapsed = false;
      anchor = y;
    } else if (collapsed) {
      anchor = Math.max(anchor, y);
      if (anchor - y >= 12) {
        collapsed = false;
        anchor = y;
      }
    } else {
      anchor = Math.min(anchor, y);
      if (y - anchor >= 32) {
        collapsed = true;
        anchor = y;
      }
    }
    return collapsed;
  };
}
