---
title: Dashboard layout
description: Opt-in card-based dashboard layout with status counters, hero cards and a running apps table
---

The dashboard layout is an alternative look for homepage. It shows a header with a clock and service status counters, large "hero" cards for your server and network, a card for each service, and an optional table of running Docker containers.

It's off by default. Your existing `services.yaml`, `widgets.yaml`, `bookmarks.yaml` and `docker.yaml` keep working unchanged.

## Turning it on

Add a `dashboard` block to `settings.yaml`:

```yaml
title: HomeLab

dashboard:
  enabled: true
```

All the options:

```yaml
dashboard:
  enabled: true
  title: HomeLab # defaults to the top-level `title`
  hour12: true # clock format; leave out to follow your language setting
  counters: true # the online / needs attention / offline counters and the attention button
  infoWidgets: true # show widgets.yaml (resources, search, weather...) under the header
  apps: # the "Running apps" table; leave out to hide it
    server: my-docker # a server name from docker.yaml (leave out for the local socket)
    unraid: unRAID # name of the service with the unraid widget, for update status (optional)
    title: Running apps
    showStopped: false # also list stopped containers
    hide: # container names to leave out
      - some-sidecar
    docker: true # set to false to use only the Unraid API (no CPU, memory or network columns)
```

`apps: true` turns the table on with every default.

## Cards

Each service becomes a card. These widget types have their own card design:

| Widget                                           | Card shows                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| `unraid`                                         | Hero card: array and pool usage, alerts, app updates, CPU, memory, uptime      |
| `unifi`                                          | Hero card: WAN traffic chart (24 hours or 7 days), live rate, peak, WAN uptime, clients, top clients |
| `plex`                                           | Streams, movies, TV shows, albums and what's playing                           |
| `jellyfin`, `emby`                               | Streams, movies, series, episodes and what's playing                           |
| `deluge`, `qbittorrent`                          | Download and upload rates, downloading and seeding counts, active downloads    |
| `sonarr`, `radarr`                               | Library, wanted and queued counts, health warnings and import problems         |
| `prowlarr`                                       | Indexers, enabled, failing                                                     |
| `seerr`, `jellyseerr`, `overseerr`               | Pending, processing, available, requests waiting for approval                  |
| `authentik`                                      | Users, outposts, failed logins, version and available updates                  |
| `cloudflared`                                    | Edge connections, data centres, origin IP and tunnel health                    |
| `homeassistant`                                  | Your widget fields, plus latency, HTTP status and uptime if `siteMonitor` is set |
| `yourspotify`                                    | Songs, hours listened, artists and recent tracks                               |
| [`steam`](../widgets/services/steam.md)          | Online status, current game and playtime over the last 2 weeks                 |

Any other widget still gets a card, showing its usual stat blocks. A service with no widget but a `siteMonitor` or `ping` shows latency, status and uptime.

### Hero cards

`unraid` and `unifi` services are lifted out of their group into a wide row at the top. You can change that per service in `services.yaml`:

```yaml
- unRAID:
    icon: unraid.png
    dashboard: hero # hero | card | hide
    dashboardSpan: 1 # columns (of 4) in the hero row
    widget:
      type: unraid
      url: http://unraid.local
      key: your-api-key
```

`dashboard: hide` leaves a service out of the dashboard layout but keeps it in quick launch search.

### Columns

Groups use five columns on wide screens. Set `columns` in the group's `layout` entry in `settings.yaml` to change that:

```yaml
layout:
  Media & Apps:
    columns: 5
  Network & Security:
    columns: 3
```

Groups appear in `layout` order, then any others. Tabs aren't used in this layout.

## Status counters

Each card works out a status:

- **Offline**: the service's API returns an error, a `ping` fails, a `siteMonitor` check returns an HTTP error, or its `container` isn't running.
- **Needs attention**: the service works but reports a problem, for example *arr health warnings, failing indexers, errored torrents, requests waiting for approval, an available Authentik update, unread Unraid warnings or alerts, Docker updates, a pool over 90% full, or a container set to autostart that isn't running.
- **Online**: everything else that responded.

Cards that have nothing to check aren't counted. Select **Needs attention** in the header to list the problems, then select one to jump to its card.

## Unraid

The hero card uses the same API key as the classic [Unraid widget](../widgets/services/unraid.md). App update status needs an Unraid API version that provides `isUpdateAvailable` (Unraid 7.2 or later). On older versions the App updates row is hidden, and the card falls back to the fields the classic widget uses.

## UniFi

The traffic chart reads the controller's hourly and daily site reports. Top clients come from the hourly client report for the last 24 hours. If the controller doesn't provide that report, the card shows usage since each client connected and labels it that way.

## Running apps

CPU, memory and network come from Docker, using a server in `docker.yaml`. CPU is shown as a share of the whole host. Network rates appear from the second refresh, because they're worked out from the change since the previous sample.

If you name an Unraid service in `apps.unraid`, or have only one, the table also shows whether each container has an update available.
