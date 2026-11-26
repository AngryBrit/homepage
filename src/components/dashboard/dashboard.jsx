import classNames from "classnames";
import BookmarksGroup from "components/bookmarks/group";
import Revalidate from "components/toggles/revalidate";
import InfoWidget from "components/widgets/widget";
import dynamic from "next/dynamic";
import { useMemo } from "react";
import { SWRConfig } from "swr";

import { markUpdated } from "./clock";
import DashboardHeader from "./header";
import RunningApps from "./running-apps";
import DashboardService, { isHeroService, pickCard } from "./service";
import { DashboardStatusProvider } from "./status-context";

const SignOut = dynamic(() => import("components/toggles/signout"), { ssr: false });
const Version = dynamic(() => import("components/version"), { ssr: false });

const COLUMN_CLASSES = {
  1: "xl:grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
  5: "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5",
  6: "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6",
};

// nested config merges with the page's (fetcher, fallback); this only adds the hook
const SWR_CONFIG = { onSuccess: markUpdated };

const HERO_SPANS = { 1: "lg:col-span-1", 2: "lg:col-span-2", 3: "lg:col-span-3", 4: "lg:col-span-4" };

// Order groups like the classic layout: settings.layout order first, then the rest.
export function orderGroups(services = [], layout = {}) {
  const named = Object.keys(layout ?? {})
    .map((name) => services.find((g) => g.name === name))
    .filter(Boolean);
  const rest = services.filter((g) => !named.includes(g));
  return [...named, ...rest];
}

// Pull hero services out of every group (including subgroups), keep the rest in place.
export function splitServices(groups) {
  const hero = [];

  function walk(group) {
    const services = [];
    (group.services ?? []).forEach((service) => {
      if (service.dashboard === "hide") return;
      if (isHeroService(service)) hero.push({ service, groupName: group.name });
      else services.push(service);
    });
    const subgroups = (group.groups ?? []).map(walk).filter((g) => g.services.length || g.groups.length);
    return { ...group, services, groups: subgroups };
  }

  const remaining = groups.map(walk).filter((g) => g.services.length || g.groups.length);
  return { hero, groups: remaining };
}

function ServiceSection({ group, layout, depth = 0 }) {
  const columns = Number(layout?.columns) || (depth > 0 ? 3 : 5);
  const showHeader = layout?.header !== false;

  return (
    <section className="dash-group" data-group={group.name}>
      {showHeader && (
        <h2
          className={classNames(
            "mb-3 font-semibold text-(--dash-text)",
            depth === 0 ? "text-xl" : "text-base text-(--dash-muted)",
          )}
        >
          {group.name}
        </h2>
      )}
      {group.services.length > 0 && (
        <div className={classNames("grid grid-cols-1 gap-4", COLUMN_CLASSES[columns] ?? COLUMN_CLASSES[5])}>
          {group.services.map((service) => (
            <DashboardService key={service.name} service={service} groupName={group.name} />
          ))}
        </div>
      )}
      {group.groups.length > 0 && (
        <div className="mt-6 space-y-6">
          {group.groups.map((sub) => (
            <ServiceSection key={sub.name} group={sub} layout={layout?.[sub.name]} depth={depth + 1} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function Dashboard({ settings, services, bookmarks, widgets, language }) {
  const options = settings.dashboard ?? {};

  const { hero, groups } = useMemo(
    () => splitServices(orderGroups(services ?? [], settings.layout)),
    [services, settings.layout],
  );

  const bookmarkGroups = useMemo(() => {
    const order = Object.keys(settings.layout ?? {});
    return [...(bookmarks ?? [])].sort((a, b) => {
      const ai = order.indexOf(a.name);
      const bi = order.indexOf(b.name);
      return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
    });
  }, [bookmarks, settings.layout]);

  const title = options.title ?? settings.title ?? "Homepage";

  return (
    <SWRConfig value={SWR_CONFIG}>
      <DashboardStatusProvider>
        <div className="dash relative z-10 min-h-screen">
          <div
            className={classNames(
              "mx-auto flex flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8 lg:py-8",
              settings.fullWidth ? "" : "max-w-[1800px]",
            )}
          >
            <DashboardHeader title={title} options={options} language={language} showThemeToggle={!settings.theme} />

            {widgets?.length > 0 && options.infoWidgets !== false && (
              <div id="information-widgets" className="flex flex-row flex-wrap items-center gap-x-4 gap-y-2">
                {widgets.map((widget, i) => (
                  <InfoWidget key={i} widget={widget} style={{ header: "clean", isRightAligned: false }} />
                ))}
              </div>
            )}

            {hero.length > 0 && (
              <div className="dash-hero grid grid-cols-1 gap-4 lg:grid-cols-4">
                {hero.map(({ service, groupName }) => {
                  const span = pickCard(service).entry?.heroSpan ?? 2;
                  return (
                    <DashboardService
                      key={`${groupName}-${service.name}`}
                      service={service}
                      groupName={groupName}
                      className={HERO_SPANS[service.dashboardSpan ?? span]}
                    />
                  );
                })}
              </div>
            )}

            {groups.map((group) => (
              <ServiceSection key={group.name} group={group} layout={settings.layout?.[group.name]} />
            ))}

            {options.apps && <RunningApps options={options.apps === true ? {} : options.apps} services={services} />}

            {bookmarkGroups.length > 0 && (
              <div id="bookmarks" className="dash-bookmarks -mx-1 flex flex-wrap items-start">
                {bookmarkGroups.map((group) => (
                  <BookmarksGroup
                    key={group.name}
                    bookmarks={group}
                    layout={settings.layout?.[group.name]}
                    disableCollapse={settings.disableCollapse}
                    maxGroupColumns={settings.maxBookmarkGroupColumns ?? settings.maxGroupColumns}
                    groupsInitiallyCollapsed={settings.groupsInitiallyCollapsed}
                    bookmarksStyle={settings.bookmarksStyle}
                  />
                ))}
              </div>
            )}

            <footer className="mt-auto flex items-center justify-end gap-2 pt-4 text-(--dash-muted)">
              <Revalidate />
              <SignOut />
              {!settings.hideVersion && <Version disableUpdateCheck={settings.disableUpdateCheck} />}
            </footer>
          </div>
        </div>
      </DashboardStatusProvider>
    </SWRConfig>
  );
}
