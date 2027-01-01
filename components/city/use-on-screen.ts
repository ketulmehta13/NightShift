import { useEffect, useState, type RefObject } from "react";

/** False while the element is scrolled away or the tab is hidden, so motion can pause. */
export function useOnScreen(ref: RefObject<Element | null>): boolean {
  const [isOnScreen, setIsOnScreen] = useState(true);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let intersects = true;
    const update = () => setIsOnScreen(intersects && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      intersects = entry?.isIntersecting ?? true;
      update();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [ref]);
  return isOnScreen;
}
