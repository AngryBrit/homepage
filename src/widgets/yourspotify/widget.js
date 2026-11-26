import { asJson } from "utils/proxy/api-helpers";
import genericProxyHandler from "utils/proxy/handlers/generic";

function pickImage(images) {
  if (!Array.isArray(images) || images.length === 0) return null;
  // Spotify lists images largest first; take the smallest that is still >= 64px wide
  const sorted = [...images].filter((i) => i?.url).sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return (sorted.find((i) => (i.width ?? 0) >= 64) ?? sorted[sorted.length - 1])?.url ?? null;
}

// Trim your_spotify's history entries (info + track/album/artist lookups) to what the card shows.
export function mapHistory(data) {
  let json;
  try {
    json = asJson(data);
  } catch {
    return [];
  }
  const items = Array.isArray(json) ? json : (json?.items ?? json?.history ?? []);
  if (!Array.isArray(items)) return [];

  return items.map((item) => {
    const track = item?.track ?? {};
    const album = item?.album ?? track.album ?? {};
    const artist = item?.artist ?? (Array.isArray(item?.artists) ? item.artists[0] : undefined) ?? {};
    return {
      id: item?._id ?? `${item?.id ?? track.id ?? ""}-${item?.played_at ?? ""}`,
      name: track.name ?? item?.name ?? null,
      artist: (typeof artist === "string" ? null : artist.name) ?? null,
      image: pickImage(album?.images),
      playedAt: item?.played_at ?? null,
    };
  });
}

const widget = {
  api: "{url}/spotify/{endpoint}?token={key}",
  proxyHandler: genericProxyHandler,

  mappings: {
    songs: {
      endpoint: "songs_per",
      params: ["start", "timeSplit"],
      map: (data) => asJson(data)[0]?.count || 0,
    },
    time: {
      endpoint: "time_per",
      params: ["start", "timeSplit"],
      map: (data) => asJson(data)[0]?.count || 0,
    },
    artists: {
      endpoint: "different_artists_per",
      params: ["start", "timeSplit"],
      map: (data) => asJson(data)[0]?.artists?.length || 0,
    },
    // used by the dashboard card: the 3 most recently played tracks
    recent: {
      endpoint: "gethistory?number=3&offset=0",
      map: (data) => mapHistory(data),
    },
  },
};

export default widget;
