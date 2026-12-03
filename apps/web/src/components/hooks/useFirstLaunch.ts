import { useState, useCallback } from "react";

const STORAGE_KEY = "hikaya_onboarding_seen";

export function useFirstLaunch() {
  const [seen, setSeen] = useState(() => localStorage.getItem(STORAGE_KEY) === "true");

  const markSeen = useCallback(() => {
    localStorage.setItem(STORAGE_KEY, "true");
    setSeen(true);
  }, []);

  return { isFirstLaunch: !seen, markSeen };
}
