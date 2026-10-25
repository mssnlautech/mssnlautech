"use client";

import { useCallback, useRef, useState } from "react";
import { initialFormState, type FormState } from "@/lib/auth/form-state";

/**
 * Form state plus a `run` that ignores a second submit while the first is in flight (a ref, so
 * even two clicks within one render are caught) and keeps `pending` for the button.
 */
export function useFormSubmit(initial: FormState = initialFormState) {
  const [state, setState] = useState<FormState>(initial);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  const run = useCallback(async (work: () => Promise<FormState | void>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const next = await work();
      if (next) setState(next);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);

  return { state, setState, pending, run };
}
