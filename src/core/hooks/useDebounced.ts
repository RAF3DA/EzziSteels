// src/core/hooks/useDebounced.ts
//
// Holds a value still until the typing stops.
//
// The Bills screen searches in SQL, and its loader depends on the search text —
// so with the raw value every keystroke of "Raju Kumar" fired its own query, ten
// of them, each scanning the bills table and rebuilding the section list, and
// nine of those answers were thrown away before they were drawn. On the shop's
// 100-bill table that was ~130ms of work per letter competing with the keyboard
// for the same JS thread.
//
// 250ms is chosen against typing speed, not against the query: it is longer than
// the gap between letters in a word and shorter than the pause before someone
// looks up at the screen expecting an answer.

import { useEffect, useState } from 'react';

export function useDebounced<T>(value: T, ms: number = 250): T {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);

  return settled;
}
