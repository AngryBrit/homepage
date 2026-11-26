import Head from "next/head";
import Script from "next/script";

import Dashboard from "./dashboard";

import themes from "utils/styles/themes";

// <head> for the dashboard layout; mirrors the classic page so favicons,
// title and custom.js behave the same.
export default function DashboardPage({ initialSettings, settings, quickLaunch, ...props }) {
  const themeColour = settings.theme === "light" ? "#f3f5fa" : "#0a1020";

  return (
    <>
      <Head>
        <title>{initialSettings.title || "Homepage"}</title>
        <meta
          name="description"
          content={
            initialSettings.description ||
            "A highly customizable homepage (or startpage / application dashboard) with Docker and service API integrations."
          }
        />
        {settings.disableIndexing && <meta name="robots" content="noindex, nofollow" />}
        {settings.base && <base href={settings.base} />}
        {initialSettings.favicon ? (
          <>
            <link rel="icon" href={initialSettings.favicon} />
            <link rel="apple-touch-icon" sizes="180x180" href={initialSettings.favicon} />
          </>
        ) : (
          <>
            <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=4" />
            <link rel="shortcut icon" href="/homepage.ico" />
            <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png?v=4" />
            <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png?v=4" />
          </>
        )}
        <meta name="msapplication-TileColor" content={themes[settings.color || "slate"]?.[settings.theme || "dark"]} />
        <meta name="theme-color" content={themeColour} />
        <meta name="color-scheme" content="dark light"></meta>
      </Head>

      <Script src="/api/config/custom.js" />

      {quickLaunch}
      <Dashboard settings={settings} {...props} />
    </>
  );
}
