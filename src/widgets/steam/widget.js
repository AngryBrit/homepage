import genericProxyHandler from "utils/proxy/handlers/generic";

// Steam Web API (https://steamcommunity.com/dev/apikey). `key` and `steamid`
// stay server-side; both endpoints ignore the parameter they don't use.
const widget = {
  api: "https://api.steampowered.com/{endpoint}?key={key}&steamids={steamid}&steamid={steamid}&format=json",
  proxyHandler: genericProxyHandler,

  mappings: {
    summary: {
      endpoint: "ISteamUser/GetPlayerSummaries/v2/",
    },
    recent: {
      endpoint: "IPlayerService/GetRecentlyPlayedGames/v1/",
    },
  },
};

export default widget;
