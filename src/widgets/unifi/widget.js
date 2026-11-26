import unifiProxyHandler from "./proxy";

const widget = {
  api: "{url}{prefix}/api/{endpoint}",
  proxyHandler: unifiProxyHandler,

  mappings: {
    "stat/sites": {
      endpoint: "stat/sites",
    },
    // dashboard layout
    "dashboard/traffic": {
      endpoint: "dashboard/traffic",
      optionalParams: ["range"],
    },
    "dashboard/clients": {
      endpoint: "dashboard/clients",
    },
  },
};

export default widget;
