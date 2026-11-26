import { useEffect, useState } from "react";

const useLocalStorageState = <T>(key: string, defaultValue: T, debounceMs = 500) => {
  const [state, setState] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : defaultValue;
    } catch {
      return defaultValue;
    }
  });

  useEffect(() => {
    const timeout = setTimeout(() => {
      localStorage.setItem(key, JSON.stringify(state));
    }, debounceMs);

    return () => clearTimeout(timeout);
  }, [state, key, debounceMs]);

  return [state, setState] as const;
};

export default useLocalStorageState;