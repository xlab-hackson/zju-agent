import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { DownloadedFile } from "@zju-agent/core";

type DownloadStoreData = {
  downloads: DownloadedFile[];
};

const emptyStore: DownloadStoreData = {
  downloads: []
};

export class DownloadStore {
  private readonly filePath: string;

  constructor(dataDir: string) {
    this.filePath = join(dataDir, "downloads.json");
  }

  async list(): Promise<DownloadedFile[]> {
    const data = await this.read();
    return [...data.downloads].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async add(download: DownloadedFile): Promise<void> {
    const data = await this.read();
    data.downloads = [download, ...data.downloads].slice(0, 1000);
    await this.write(data);
  }

  private async read(): Promise<DownloadStoreData> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      return { ...emptyStore, ...(JSON.parse(raw) as DownloadStoreData) };
    } catch (error) {
      if (isNodeError(error) && error.code === "ENOENT") {
        return structuredClone(emptyStore);
      }
      throw error;
    }
  }

  private async write(data: DownloadStoreData): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
    await rename(tempPath, this.filePath);
  }
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
