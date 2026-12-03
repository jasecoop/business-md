import { useCallback, useState } from "react";
import { restoreRoutes, type GridPoint } from "./geometry.mjs";

export function useRoutes(key: string) {
  const [routes, setRoutes] = useState(() => {
    try {
      return restoreRoutes(localStorage.getItem(key));
    } catch {
      return {};
    }
  });
  const [error, setError] = useState(false);
  const update = useCallback((id: string, bends?: GridPoint[]) => {
    setRoutes((current) => {
      const next = { ...current };
      if (bends) next[id] = bends;
      else delete next[id];
      return next;
    });
  }, []);
  // Persist after a completed edit, not every pointer movement.
  // The parent owns the scope; company switches remount the application.
  const save = useCallback(
    (id: string, bends?: GridPoint[]) => {
      const next = { ...routes };
      if (bends) next[id] = bends;
      else delete next[id];
      update(id, bends);
      try {
        localStorage.setItem(key, JSON.stringify({ version: 1, routes: next }));
        setError(false);
      } catch {
        setError(true);
      }
    },
    [key, routes, update],
  );
  return { routes, save, error };
}
