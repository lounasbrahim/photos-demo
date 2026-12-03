import { useMemo } from "react";
import { useLocation } from "react-router-dom";

/**
 * Detects if the app is running inside a mobile webview.
 * Checks for the `mobile=true` query parameter.
 */
export const useWebview = (): boolean => {
  const location = useLocation();

  return useMemo(() => {
    const params = new URLSearchParams(location.search);
    const flag = params.get("mobile");
    return flag === "true" || flag === "1";
  }, [location.search]);
};
