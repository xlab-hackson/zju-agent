import { createApp } from "./app.js";
import { loadServerConfig } from "./config.js";

const config = loadServerConfig();
const app = await createApp(config);

try {
  await app.listen({ host: config.host, port: config.port });
  app.log.info(
    {
      host: config.host,
      port: config.port,
      tokenSource: process.env.ZJU_AGENT_TOKEN ? "env" : "generated"
    },
    "Local API server started"
  );
  if (!process.env.ZJU_AGENT_TOKEN) {
    app.log.info({ accessToken: config.accessToken }, "Generated local API token for this process");
  }
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
