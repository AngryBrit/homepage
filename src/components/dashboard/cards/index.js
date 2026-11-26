import dynamic from "next/dynamic";

// Widget type -> dashboard card. `hero: true` cards go in the wide row at the top
// (override per service with `dashboard: card` / `dashboard: hero` in services.yaml);
// `heroSpan` is the number of columns (of 4) the card takes in that row.
// Types not listed here fall back to cards/fallback.jsx.
const plex = dynamic(() => import("./plex"));
const jellyfin = dynamic(() => import("./jellyfin"));
const torrent = dynamic(() => import("./torrent"));
const sonarr = dynamic(() => import("./sonarr"));
const radarr = dynamic(() => import("./radarr"));
const prowlarr = dynamic(() => import("./prowlarr"));
const seerr = dynamic(() => import("./seerr"));
const authentik = dynamic(() => import("./authentik"));
const cloudflared = dynamic(() => import("./cloudflared"));
const homeassistant = dynamic(() => import("./homeassistant"));
const yourspotify = dynamic(() => import("./yourspotify"));

const cards = {
  unraid: { component: dynamic(() => import("./unraid")), hero: true, heroSpan: 1 },
  unifi: { component: dynamic(() => import("./unifi")), hero: true, heroSpan: 3 },
  steam: { component: dynamic(() => import("./steam")) },

  plex: { component: plex },
  jellyfin: { component: jellyfin },
  emby: { component: jellyfin },
  deluge: { component: torrent },
  qbittorrent: { component: torrent },
  sonarr: { component: sonarr },
  radarr: { component: radarr },
  prowlarr: { component: prowlarr },
  seerr: { component: seerr },
  jellyseerr: { component: seerr },
  overseerr: { component: seerr },
  authentik: { component: authentik },
  cloudflared: { component: cloudflared },
  homeassistant: { component: homeassistant },
  yourspotify: { component: yourspotify },
};

export default cards;
