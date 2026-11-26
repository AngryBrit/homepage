import { withAuth } from "utils/auth";
import { getDockerApps } from "utils/docker/apps";
import createLogger from "utils/logger";

const logger = createLogger("dashboardApps");

async function handler(req, res) {
  try {
    const server = typeof req.query.server === "string" ? req.query.server : undefined;
    const result = await getDockerApps(server);

    if (result.error) {
      return res.status(500).send({ error: result.error });
    }

    return res.status(200).json(result);
  } catch (e) {
    if (e) logger.error(e);
    return res.status(500).send({ error: { message: e?.message ?? "Unknown error" } });
  }
}

export default withAuth(handler);
