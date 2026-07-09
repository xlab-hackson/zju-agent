import { randomBytes } from "node:crypto";
import { resolve } from "node:path";

export type ServerConfig = {
  host: string;
  port: number;
  accessToken: string;
  webOrigin: string;
  dataDir: string;
  downloadDir: string;
  credentialSecret: string;
};

export function loadServerConfig(): ServerConfig {
  return {
    host: process.env.ZJU_AGENT_HOST ?? "127.0.0.1",
    port: Number.parseInt(process.env.ZJU_AGENT_PORT ?? "4317", 10),
    accessToken: process.env.ZJU_AGENT_TOKEN ?? randomBytes(24).toString("base64url"),
    webOrigin: process.env.ZJU_AGENT_WEB_ORIGIN ?? "http://127.0.0.1:5173",
    dataDir: resolve(process.env.ZJU_AGENT_DATA_DIR ?? ".local-data"),
    downloadDir: resolve(process.env.ZJU_AGENT_DOWNLOAD_DIR ?? "downloads"),
    credentialSecret: process.env.ZJU_AGENT_CREDENTIAL_SECRET ?? "local-development-secret"
  };
}
