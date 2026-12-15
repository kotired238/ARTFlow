import { useCallback, useEffect, useState } from "react";

export interface Selection {
  team: number | null;
  sprint: number | null;
  item: number | null;
}

const KEYS = ["team", "sprint", "item"] as const;

function readInt(params: URLSearchParams, key: string): number | null {
  const value = Number(params.get(key));
  return Number.isInteger(value) && value > 0 ? value : null;
}

export function readSelection(search: string = window.location.search): Selection {
  const params = new URLSearchParams(search);
  return { team: readInt(params, "team"), sprint: readInt(params, "sprint"), item: readInt(params, "item") };
}

/** Team / sprint / open item, mirrored to the query string so reloads keep context. */
export function useSelection(): [Selection, (patch: Partial<Selection>) => void] {
  const [selection, setSelection] = useState<Selection>(() => readSelection());

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    for (const key of KEYS) {
      const value = selection[key];
      if (value === null) params.delete(key);
      else params.set(key, String(value));
    }
    const search = params.toString();
    const url = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", url);
  }, [selection]);

  const update = useCallback((patch: Partial<Selection>) => {
    setSelection((current) => ({ ...current, ...patch }));
  }, []);

  return [selection, update];
}
