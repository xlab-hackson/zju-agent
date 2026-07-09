import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { AuditLog } from "@zju-agent/core";

type AuditStoreData = {
  logs: AuditLog[];
};

const emptyStore: AuditStoreData = {
  logs: []
};

export class AuditStore {
  private readonly filePath: string;

  constructor(dataDir: string) {
    this.filePath = join(dataDir, "audit-logs.json");
  }

  async list(): Promise<AuditLog[]> {
    const data = await this.read();
    return [...data.logs].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async add(log: AuditLog): Promise<void> {
    const data = await this.read();
    data.logs = [log, ...data.logs].slice(0, 2000);
    await this.write(data);
  }

  private async read(): Promise<AuditStoreData> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      return { ...emptyStore, ...(JSON.parse(raw) as AuditStoreData) };
    } catch (error) {
      if (isNodeError(error) && error.code === "ENOENT") {
        return structuredClone(emptyStore);
      }
      throw error;
    }
  }

  private async write(data: AuditStoreData): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
    await rename(tempPath, this.filePath);
  }
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
