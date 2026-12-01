import { createECDH } from "node:crypto";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseTrustedProxies, wardClientOptionsFromEnv, type WardClientOptions } from "../vendor/ward/ward-auth.js";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

export const ENV_FILE = resolve(REPO_ROOT, ".env");

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export type PushSettings = { enabled: true; vapid: VapidKeys } | { enabled: false; missing: string[] };

export interface Config {
  host: string;
  port: number;
  dataDir: string;
  publicOrigin: string;
  apiPrefix: string;
  webBase: string;
  push: PushSettings;
  trustedProxies: string[];
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export const VAPID_KEYS = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"] as const;

const base64urlOf = (bytes: number) => (value: string) =>
  /^[A-Za-z0-9_-]+$/.test(value) && Buffer.from(value, "base64url").length === bytes;

function isVapidSubject(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.protocol === "mailto:") return /^[^@\s]+@[^@\s]+$/.test(url.pathname);
  return url.protocol === "https:" && url.hostname !== "";
}

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const dataDirSchema = optional(z.string()).transform((value) => value ?? "./data");

function trustedProxiesValid(value: string, context: z.RefinementCtx): void {
  try {
    parseTrustedProxies(value);
  } catch (error) {
    context.addIssue({
      code: "custom",
      message: `AUTH_TRUSTED_PROXIES must be comma-separated addresses or CIDR ranges: ${error instanceof Error ? error.message : String(error)}.`,
    });
  }
}

const envSchema = z.object({
  HOST: optional(z.string()).transform((value) => value ?? "127.0.0.1"),
  PORT: optional(
    z.coerce.number<string>().int().min(1).max(65535, { message: "PORT must be a port number (1-65535)." }),
  ).transform((value) => value ?? 8807),
  DATA_DIR: dataDirSchema,
  PUBLIC_ORIGIN: optional(
    z.string().refine((value) => URL.canParse(value) && new URL(value).origin === value, {
      message: "PUBLIC_ORIGIN must be a bare origin such as https://example.com: no path and no trailing slash.",
    }),
  ),
  SATCHEL_API_PREFIX: optional(
    z.string().regex(/^\/[^\s?#]*[^/\s?#]$/, {
      message: "SATCHEL_API_PREFIX must be a path such as /satchel-api: a leading slash and no trailing slash.",
    }),
  ).transform((value) => value ?? "/satchel-api"),
  SATCHEL_BASE: optional(
    z.string().regex(/^\/([^\s?#]*\/)?$/, {
      message: "SATCHEL_BASE must be a path such as /satchel/: a leading and a trailing slash.",
    }),
  ).transform((value) => value ?? "/satchel/"),
  VAPID_PUBLIC_KEY: optional(
    z.string().refine(base64urlOf(65), {
      message:
        "VAPID_PUBLIC_KEY must be the publicKey from `npx web-push generate-vapid-keys` (87 base64url characters).",
    }),
  ),
  VAPID_PRIVATE_KEY: optional(
    z.string().refine(base64urlOf(32), {
      message:
        "VAPID_PRIVATE_KEY must be the privateKey from `npx web-push generate-vapid-keys` (43 base64url characters).",
    }),
  ),
  VAPID_SUBJECT: optional(
    z.string().refine(isVapidSubject, {
      message:
        "VAPID_SUBJECT must be a mailto: URL with an address, such as mailto:johndoe@example.com, or an https: URL with a host name.",
    }),
  ),
  AUTH_TRUSTED_PROXIES: optional(z.string().superRefine(trustedProxiesValid)).transform((value) =>
    (value ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry !== ""),
  ),
});

function isVapidPair(publicKey: string, privateKey: string): boolean {
  const ecdh = createECDH("prime256v1");
  try {
    ecdh.setPrivateKey(Buffer.from(privateKey, "base64url"));
  } catch {
    return false;
  }
  return ecdh.getPublicKey().equals(Buffer.from(publicKey, "base64url"));
}

function describe(issue: z.core.$ZodIssue): string {
  const key = String(issue.path[0] ?? "");
  return issue.message.startsWith(key) ? issue.message : `${key}: ${issue.message}`;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map(describe).join("\n"));
  }
  const values = parsed.data;
  const redirectUri = env.WARD_OIDC_REDIRECT_URI;
  const publicOrigin =
    values.PUBLIC_ORIGIN ??
    (redirectUri !== undefined && URL.canParse(redirectUri) ? new URL(redirectUri).origin : undefined);
  if (publicOrigin === undefined) {
    throw new ConfigError(
      "PUBLIC_ORIGIN is not set. It is the app's own origin as the browser sees it, such as https://example.com (http://localhost:5175 in development).",
    );
  }
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = values;
  let push: PushSettings;
  if (publicKey !== undefined && privateKey !== undefined && subject !== undefined) {
    if (!isVapidPair(publicKey, privateKey)) {
      throw new ConfigError(
        "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not one pair. Copy both from the same `npx web-push generate-vapid-keys` run.",
      );
    }
    push = { enabled: true, vapid: { publicKey, privateKey, subject } };
  } else {
    push = { enabled: false, missing: VAPID_KEYS.filter((key) => values[key] === undefined) };
  }
  return {
    host: values.HOST,
    port: values.PORT,
    dataDir: values.DATA_DIR,
    publicOrigin,
    apiPrefix: values.SATCHEL_API_PREFIX,
    webBase: values.SATCHEL_BASE,
    push,
    trustedProxies: values.AUTH_TRUSTED_PROXIES,
  };
}

export function resolveDataDir(dataDir: string): string {
  return isAbsolute(dataDir) ? dataDir : resolve(REPO_ROOT, dataDir);
}

export function loadEnvFile(path: string = ENV_FILE): string | undefined {
  try {
    process.loadEnvFile(path);
    return path;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}

export function loadWardOptions(env: NodeJS.ProcessEnv = process.env): WardClientOptions | undefined {
  return wardClientOptionsFromEnv(env);
}

export interface SeedConfig {
  username: string;
  password: string;
  role: string;
  dataDir: string;
}

export function loadSeedConfig(env: NodeJS.ProcessEnv = process.env): SeedConfig {
  return {
    username: env.SEED_USERNAME?.trim() ?? "",
    password: env.SEED_PASSWORD ?? "",
    role: env.SEED_ROLE?.trim() ?? "",
    dataDir: dataDirSchema.parse(env.DATA_DIR),
  };
}

export function pushOffMessage(missing: readonly string[]): string {
  const some = missing.length < VAPID_KEYS.length;
  return (
    `Push notifications are off: ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not set` +
    `${some ? " (all three VAPID settings are needed)" : ""}. See "Push notifications" in the README.`
  );
}
