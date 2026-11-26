import unraidProxyHandler from "./proxy";

const widget = {
  proxyHandler: unraidProxyHandler,

  // used by the dashboard layout; the classic widget calls without an endpoint
  mappings: {
    dashboard: { endpoint: "dashboard" },
    docker: { endpoint: "docker" },
  },
};

export default widget;
