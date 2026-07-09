import { createWriteStream } from "node:fs";
import { access, mkdir } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import type { DownloadMaterialInput, DownloadedFile } from "@zju-agent/core";
import { nanoid } from "nanoid";
import type { DownloadStore } from "../storage/download-store.js";

export class DownloadManager {
  constructor(
    private readonly downloadDir: string,
    private readonly store: DownloadStore
  ) {}

  async saveCourseMaterial(input: DownloadMaterialInput, response: Response): Promise<DownloadedFile> {
    if (!response.ok) {
      throw new Error(`Download failed with status ${response.status}`);
    }
    if (!response.body) {
      throw new Error("Download response did not contain a body");
    }

    const targetDir = input.courseName ? join(this.downloadDir, sanitizePathPart(input.courseName)) : this.downloadDir;
    await mkdir(targetDir, { recursive: true });
    const fileName = await uniqueFileName(targetDir, sanitizeFileName(input.fileName));
    const filePath = join(targetDir, fileName);

    await pipeline(Readable.fromWeb(response.body as unknown as NodeReadableStream<Uint8Array>), createWriteStream(filePath, { flags: "wx" }));

    const now = new Date().toISOString();
    const record: DownloadedFile = {
      id: nanoid(),
      source: "courses",
      fileName,
      filePath,
      status: "completed",
      metadata: {
        uploadId: input.uploadId,
        courseName: input.courseName,
        materialTitle: input.materialTitle,
        preferPdf: input.preferPdf === true
      },
      createdAt: now,
      updatedAt: now
    };
    await this.store.add(record);
    return record;
  }
}

async function uniqueFileName(directory: string, requestedName: string): Promise<string> {
  const extension = extname(requestedName);
  const stem = basename(requestedName, extension);
  for (let index = 0; index < 1000; index += 1) {
    const candidate = index === 0 ? requestedName : `${stem} (${index + 1})${extension}`;
    try {
      await access(join(directory, candidate));
    } catch (error) {
      if (isNodeError(error) && error.code === "ENOENT") {
        return candidate;
      }
      throw error;
    }
  }
  throw new Error(`Unable to choose a unique file name for ${requestedName}`);
}

function sanitizeFileName(name: string): string {
  const sanitized = sanitizePathPart(name);
  return sanitized === "" ? "download" : sanitized;
}

function sanitizePathPart(value: string): string {
  return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim();
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
