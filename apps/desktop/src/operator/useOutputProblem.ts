import { useEffect, useState } from "react";
import { outputProblem, watchOutput, type OutputWatch } from "../lib/outputHealth";
import { useNow } from "../hooks/useNow";
import { useOperator } from "./OperatorContext";

/** What is wrong with the projector right now; the top bar keeps it in view on every screen. */
export function useOutputProblem() {
  const { health } = useOperator();
  const now = useNow(5000);
  const [watch, setWatch] = useState<OutputWatch | null>(null);
  useEffect(() => setWatch((w) => watchOutput(w, health, Date.now())), [health]);
  return outputProblem(watch, health, now);
}
