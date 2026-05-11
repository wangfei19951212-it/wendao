import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { hostname, homedir } from "node:os";

/**
 * 本地加密文件存储 API Key。
 *
 * M0 降级方案：keytar 需要 native 编译，改用 AES-256-GCM 加密存储。
 * 加密密钥由机器级种子（hostname + homedir）派生，保证同机解密。
 * 后续桌面化时可切换为 OS keychain（keytar / Electron safeStorage）。
 */

const ALGORITHM = "aes-256-gcm";
const SECRETS_PATH = process.env.WENDAO_SECRETS_PATH || "./data/secrets.enc";

function deriveKey(): Buffer {
  return scryptSync(hostname() + homedir(), "wendao-salt", 32);
}

function loadStore(): Record<string, string> {
  if (!existsSync(SECRETS_PATH)) return {};
  try {
    const raw = readFileSync(SECRETS_PATH, "utf-8");
    const { iv, tag, data } = JSON.parse(raw);
    const key = deriveKey();
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, "hex"));
    decipher.setAuthTag(Buffer.from(tag, "hex"));
    const decrypted = decipher.update(data, "hex", "utf-8") + decipher.final("utf-8");
    return JSON.parse(decrypted);
  } catch {
    return {};
  }
}

function saveStore(store: Record<string, string>): void {
  const dir = dirname(SECRETS_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const key = deriveKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = cipher.update(JSON.stringify(store), "utf-8", "hex") + cipher.final("hex");
  const tag = cipher.getAuthTag().toString("hex");

  writeFileSync(
    SECRETS_PATH,
    JSON.stringify({ iv: iv.toString("hex"), tag, data: encrypted }),
    "utf-8",
  );
}

export const secretStore = {
  get(key: string): string | null {
    const store = loadStore();
    return store[key] ?? null;
  },

  set(key: string, value: string): void {
    const store = loadStore();
    store[key] = value;
    saveStore(store);
  },

  delete(key: string): void {
    const store = loadStore();
    delete store[key];
    saveStore(store);
  },
};
