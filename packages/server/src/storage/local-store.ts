import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { CredentialStatus, ModelProviderConfig, ZjuCredential } from "@zju-agent/core";

type StoredSecret = {
  iv: string;
  tag: string;
  value: string;
};

type StoreData = {
  zjuCredential?: {
    username: string;
    password: StoredSecret;
  };
  modelProviders: Array<Omit<ModelProviderConfig, "apiKey"> & { apiKey: StoredSecret }>;
};

const emptyStore: StoreData = {
  modelProviders: []
};

export class LocalStore {
  private readonly filePath: string;
  private readonly key: Buffer;

  constructor(dataDir: string, secret: string) {
    this.filePath = join(dataDir, "settings.json");
    this.key = createHash("sha256").update(secret).digest();
  }

  async getCredentialStatus(): Promise<CredentialStatus> {
    const data = await this.read();
    const enabledProvider = data.modelProviders.find((provider) => provider.enabled);
    const status: CredentialStatus = {
      hasZjuCredential: Boolean(data.zjuCredential),
      hasModelApiKey: Boolean(enabledProvider)
    };
    if (data.zjuCredential) {
      status.zjuUsernameMasked = maskUsername(data.zjuCredential.username);
    }
    if (enabledProvider) {
      status.modelProviderName = enabledProvider.name;
    }
    return status;
  }

  async getZjuCredential(): Promise<ZjuCredential | null> {
    const data = await this.read();
    if (!data.zjuCredential) {
      return null;
    }
    return {
      username: data.zjuCredential.username,
      password: this.decrypt(data.zjuCredential.password)
    };
  }

  async setZjuCredential(credential: ZjuCredential): Promise<CredentialStatus> {
    const data = await this.read();
    data.zjuCredential = {
      username: credential.username,
      password: this.encrypt(credential.password)
    };
    await this.write(data);
    return this.getCredentialStatus();
  }

  async clearZjuCredential(): Promise<void> {
    const data = await this.read();
    delete data.zjuCredential;
    await this.write(data);
  }

  async getModelProviders(): Promise<ModelProviderConfig[]> {
    const data = await this.read();
    return data.modelProviders.map((provider) => ({
      ...provider,
      apiKey: this.decrypt(provider.apiKey)
    }));
  }

  async setModelProviders(providers: ModelProviderConfig[]): Promise<CredentialStatus> {
    const data = await this.read();
    data.modelProviders = providers.map((provider) => ({
      id: provider.id,
      name: provider.name,
      protocol: provider.protocol,
      baseUrl: provider.baseUrl,
      model: provider.model,
      enabled: provider.enabled,
      apiKey: this.encrypt(provider.apiKey)
    }));
    await this.write(data);
    return this.getCredentialStatus();
  }

  async getSafeSettings() {
    const data = await this.read();
    return {
      credentialStatus: await this.getCredentialStatus(),
      modelProviders: data.modelProviders.map((provider) => ({
        id: provider.id,
        name: provider.name,
        protocol: provider.protocol,
        baseUrl: provider.baseUrl,
        model: provider.model,
        enabled: provider.enabled,
        hasApiKey: true
      }))
    };
  }

  private async read(): Promise<StoreData> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      return { ...emptyStore, ...(JSON.parse(raw) as StoreData) };
    } catch (error) {
      if (isNodeError(error) && error.code === "ENOENT") {
        return structuredClone(emptyStore);
      }
      throw error;
    }
  }

  private async write(data: StoreData): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
    await rename(tempPath, this.filePath);
  }

  private encrypt(value: string): StoredSecret {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return {
      iv: iv.toString("base64url"),
      tag: cipher.getAuthTag().toString("base64url"),
      value: encrypted.toString("base64url")
    };
  }

  private decrypt(secret: StoredSecret): string {
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(secret.iv, "base64url"));
    decipher.setAuthTag(Buffer.from(secret.tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(secret.value, "base64url")), decipher.final()]).toString("utf8");
  }
}

function maskUsername(username: string): string {
  if (username.length <= 4) {
    return "****";
  }
  return `${username.slice(0, 2)}****${username.slice(-2)}`;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
