import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { FC, ReactNode } from "react";

type ThemeName = "light" | "dark";

type ThemeContextType = {
  theme: ThemeName;
  toggleTheme: (e?: React.MouseEvent | MouseEvent) => void;
  setTheme: (theme: ThemeName, e?: React.MouseEvent | MouseEvent) => void;
};

const STORAGE_KEY = "gb-theme";

const ThemeContext = createContext<ThemeContextType>({
  theme: "light",
  toggleTheme: () => {},
  setTheme: () => {},
});

function readStoredTheme(): ThemeName {
  if (typeof window === "undefined") return "light";
  const stored = window.localStorage.getItem(STORAGE_KEY);
  return stored === "dark" ? "dark" : "light";
}

type Props = { children: ReactNode };

export const ThemeProvider: FC<Props> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeName>(readStoredTheme);

  // Set initial theme without transition
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, []);

  const handleThemeChange = useCallback((next: ThemeName, e?: React.MouseEvent | MouseEvent) => {
    if (next === theme) return;

    const updateTheme = () => {
      document.documentElement.setAttribute("data-theme", next);
      window.localStorage.setItem(STORAGE_KEY, next);
      setThemeState(next);
    };

    if (
      typeof document !== "undefined" &&
      "startViewTransition" in document &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      let cx: number | null = null;
      let cy: number | null = null;

      if (e) {
        const ne = (e as any).nativeEvent || e;
        if (ne.changedTouches && ne.changedTouches.length > 0) {
          cx = ne.changedTouches[0].clientX;
          cy = ne.changedTouches[0].clientY;
        } else if (ne.touches && ne.touches.length > 0) {
          cx = ne.touches[0].clientX;
          cy = ne.touches[0].clientY;
        } else if (typeof ne.clientX === 'number') {
          cx = ne.clientX;
          cy = ne.clientY;
        }
      }

      if (cx !== null && cy !== null) {
        document.documentElement.style.setProperty('--click-x', `${cx}px`);
        document.documentElement.style.setProperty('--click-y', `${cy}px`);
      } else {
        document.documentElement.style.setProperty('--click-x', `50%`);
        document.documentElement.style.setProperty('--click-y', `50%`);
      }

      // @ts-ignore
      document.startViewTransition(() => {
        // We use flushSync to ensure React updates the DOM synchronously
        import('react-dom').then(({ flushSync }) => {
          flushSync(updateTheme);
        });
      });
    } else {
      updateTheme();
    }
  }, [theme]);

  const setTheme = useCallback(
    (next: ThemeName, e?: React.MouseEvent | MouseEvent) => handleThemeChange(next, e),
    [handleThemeChange],
  );
  const toggleTheme = useCallback(
    (e?: React.MouseEvent | MouseEvent) => handleThemeChange(theme === "dark" ? "light" : "dark", e),
    [handleThemeChange, theme],
  );

  const contextValue = useMemo<ThemeContextType>(
    () => ({ theme, toggleTheme, setTheme }),
    [theme, toggleTheme, setTheme],
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
