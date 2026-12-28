import { ServiceOrderPanel } from "./ServiceOrderPanel";
import { ServiceRibbon } from "./ribbon/ServiceRibbon";
import { Stage } from "./Stage";
import { useSelectedItem } from "./useSelectedItem";

/** «Culto»: the service as a line of time, what is on screen and what comes next, and under them
    the whole song as a ribbon. */
export function ServicePage() {
  const sel = useSelectedItem();
  return (
    <div className="service-page">
      <ServiceOrderPanel />
      <Stage sel={sel} />
      <ServiceRibbon sel={sel} />
    </div>
  );
}
