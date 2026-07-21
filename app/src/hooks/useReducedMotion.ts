import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/**
 * Honours the OS "Reduce Motion" setting. The app has almost no motion by
 * design, but the one thing that does move should stop when asked.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (!cancelled) setReduced(value);
    });

    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

  return reduced;
}
