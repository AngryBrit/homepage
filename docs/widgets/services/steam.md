---
title: Steam
description: Steam Widget Configuration
---

Learn more about [Steam](https://store.steampowered.com/).

Shows a Steam account's online status, the game being played and playtime over the last 2 weeks.

You'll need:

- a Steam Web API key from [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey)
- the account's 64-bit Steam ID (a 17-digit number starting with `7656`). You can find it on your profile page URL, or with a Steam ID lookup site.

If no games or playtime show up, check that the profile's **Game details** privacy setting is **Public**.

**Allowed fields:** `["status", "playing", "games", "hours"]`.

```yaml
widget:
  type: steam
  key: your-steam-web-api-key
  steamid: "76561198000000000"
```
