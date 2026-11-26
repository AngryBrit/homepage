import classNames from "classnames";
import ErrorBoundary from "components/errorboundry";

import cards from "./cards";
import FallbackCard from "./cards/fallback";
import useServiceHealth from "./use-service-health";

export function cardId(groupName, serviceName) {
  const slug = `${groupName ?? ""}-${serviceName ?? ""}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `dash-${slug}`;
}

// The first widget that has a dashboard design decides the card.
export function pickCard(service) {
  const widget = (service.widgets ?? []).find((w) => cards[w.type]);
  return widget ? { widget, entry: cards[widget.type] } : { widget: null, entry: null };
}

export function isHeroService(service) {
  if (service.dashboard === "hero") return true;
  if (service.dashboard === "card" || service.dashboard === "hide") return false;
  return Boolean(pickCard(service).entry?.hero);
}

export default function DashboardService({ service, groupName, className }) {
  const id = cardId(groupName, service.name);
  const health = useServiceHealth(service, groupName);
  const { widget, entry } = pickCard(service);
  const Card = entry?.component;

  return (
    <div id={id} className={classNames("dash-slot min-w-0 rounded-2xl", className)}>
      <ErrorBoundary>
        {Card ? (
          <Card service={service} widget={widget} id={id} health={health} groupName={groupName} />
        ) : (
          <FallbackCard service={service} id={id} health={health} groupName={groupName} />
        )}
      </ErrorBoundary>
    </div>
  );
}
