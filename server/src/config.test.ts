import { createECDH, randomBytes } from "node:crypto";
import { isAbsolute, join } from "node:path";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import {
  ConfigError,
  ENV_FILE,
  loadConfig,
  loadEnvFile,
  loadSeedConfig,
  loadWardOptions,
  pushOffMessage,
  resolveDataDir,
} from "./config.js";

const ENV = { PUBLIC_ORIGIN: "http://localhost:5175" };

function problems(env: NodeJS.ProcessEnv): string {
  try {
    loadConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return (error as ConfigError).message;
  }
  throw new Error("expected loadConfig to throw");
}

describe("loadConfig", () => {
  it("defaults HOST, PORT, DATA_DIR, the API prefix and the web base", () => {
    expect(loadConfig({ ...ENV })).toEqual({
      host: "127.0.0.1",
      port: 8807,
      dataDir: "./data",
      publicOrigin: "http://localhost:5175",
      apiPrefix: "/satchel-api",
      webBase: "/satchel/",
      push: { enabled: false, missing: ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"] },
      trustedProxies: [],
    });
  });

  it("reads HOST, PORT and DATA_DIR", () => {
    const config = loadConfig({ ...ENV, HOST: "0.0.0.0", PORT: "8795", DATA_DIR: "/data" });
    expect(config).toMatchObject({ host: "0.0.0.0", port: 8795, dataDir: "/data" });
  });

  it("takes the public origin from the Ward redirect URI when PUBLIC_ORIGIN is not set", () => {
    const config = loadConfig({ WARD_OIDC_REDIRECT_URI: "https://example.com/satchel-api/auth/ward/callback" });
    expect(config.publicOrigin).toBe("https://example.com");
    expect(loadConfig({ ...ENV, WARD_OIDC_REDIRECT_URI: "https://example.com/x" }).publicOrigin).toBe(
      "http://localhost:5175",
    );
  });

  it("names PUBLIC_ORIGIN when there is no way to know the origin", () => {
    expect(problems({})).toContain("PUBLIC_ORIGIN is not set");
    expect(problems({ PUBLIC_ORIGIN: "" })).toContain("PUBLIC_ORIGIN is not set");
  });

  it("does not read the old Ward variables", () => {
    const old = { WARD_PUBLIC_ORIGIN: "https://example.com", WARD_API_BASE_PATH: "/ward-api", WARD_APP_KEY: "x" };
    expect(problems(old)).toContain("PUBLIC_ORIGIN is not set");
    expect(loadConfig({ ...ENV, ...old }).publicOrigin).toBe("http://localhost:5175");
  });

  it("wants a bare origin, a prefix without a trailing slash and a base with both slashes", () => {
    expect(problems({ PUBLIC_ORIGIN: "https://example.com/" })).toContain("PUBLIC_ORIGIN");
    expect(problems({ ...ENV, SATCHEL_API_PREFIX: "/satchel-api/" })).toContain("SATCHEL_API_PREFIX");
    expect(problems({ ...ENV, SATCHEL_BASE: "/satchel" })).toContain("SATCHEL_BASE");
    expect(loadConfig({ ...ENV, SATCHEL_API_PREFIX: "/api", SATCHEL_BASE: "/" })).toMatchObject({
      apiPrefix: "/api",
      webBase: "/",
    });
  });

  it("refuses a PORT that is not a port", () => {
    expect(problems({ ...ENV, PORT: "eighty" })).toContain("PORT");
    expect(problems({ ...ENV, PORT: "70000" })).toContain("PORT");
  });
});

describe("the trusted proxies", () => {
  it("splits AUTH_TRUSTED_PROXIES, and an empty one trusts no proxy but loopback", () => {
    const list = " 172.16.0.0/12, ,10.0.0.5,::1, fd00::/8,::ffff:10.0.0.0/104 ";
    expect(loadConfig({ ...ENV, AUTH_TRUSTED_PROXIES: list }).trustedProxies).toEqual([
      "172.16.0.0/12",
      "10.0.0.5",
      "::1",
      "fd00::/8",
      "::ffff:10.0.0.0/104",
    ]);
    expect(loadConfig({ ...ENV, AUTH_TRUSTED_PROXIES: "" }).trustedProxies).toEqual([]);
  });

  it("stops the start on an entry the sign-in lockout couldn't read, naming the variable", () => {
    expect(problems({ ...ENV, AUTH_TRUSTED_PROXIES: "172.16.0.0/12, proxy" })).toContain("AUTH_TRUSTED_PROXIES");
    expect(problems({ ...ENV, AUTH_TRUSTED_PROXIES: "0.0.0.0/0" })).toContain("AUTH_TRUSTED_PROXIES");
  });

  it("is a list Fastify's trustProxy takes as it is", () => {
    const { trustedProxies } = loadConfig({
      ...ENV,
      AUTH_TRUSTED_PROXIES: "172.16.0.0/12,10.0.0.5,::1,fd00::/8,::ffff:10.0.0.0/104",
    });
    expect(() => Fastify({ trustProxy: ["loopback", ...trustedProxies] })).not.toThrow();
  });
});

describe("the other settings readers", () => {
  it("resolves a relative DATA_DIR from the repo root, and keeps an absolute one", () => {
    expect(resolveDataDir("/srv/satchel")).toBe("/srv/satchel");
    expect(resolveDataDir("./data")).toBe(join(ENV_FILE, "..", "data"));
    expect(isAbsolute(resolveDataDir("data"))).toBe(true);
  });

  it("reads the seed command's settings, trimmed, with the server's DATA_DIR default", () => {
    expect(loadSeedConfig({ SEED_USERNAME: " ana ", SEED_PASSWORD: " pass ", SEED_ROLE: " admin " })).toEqual({
      username: "ana",
      password: " pass ",
      role: "admin",
      dataDir: "./data",
    });
    expect(loadSeedConfig({ DATA_DIR: "" })).toEqual({ username: "", password: "", role: "", dataDir: "./data" });
    expect(loadSeedConfig({ DATA_DIR: "/data" }).dataDir).toBe("/data");
  });

  it("reads Sign in with Ward's settings only when WARD_OIDC_ISSUER is set, and all of them then", () => {
    expect(loadWardOptions({})).toBeUndefined();
    expect(() => loadWardOptions({ WARD_OIDC_ISSUER: "https://ward.example.com" })).toThrow(
      "WARD_OIDC_CLIENT_ID, WARD_OIDC_CLIENT_KEY, WARD_OIDC_REDIRECT_URI",
    );
    expect(
      loadWardOptions({
        WARD_OIDC_ISSUER: "https://ward.example.com",
        WARD_OIDC_CLIENT_ID: "satchel",
        WARD_OIDC_CLIENT_KEY: "key",
        WARD_OIDC_REDIRECT_URI: "https://example.com/satchel-api/auth/ward/callback",
      }),
    ).toEqual({
      issuer: "https://ward.example.com",
      clientId: "satchel",
      clientKey: "key",
      redirectUri: "https://example.com/satchel-api/auth/ward/callback",
    });
  });

  it("loads an .env file only when there is one", () => {
    expect(loadEnvFile(join(ENV_FILE, "..", "no-such-dir", ".env"))).toBeUndefined();
  });
});

function vapidPairOf(ecdh: ReturnType<typeof createECDH>): { publicKey: string; privateKey: string } {
  const key = ecdh.getPrivateKey();
  const padded = Buffer.concat([Buffer.alloc(32 - key.length), key]);
  return { publicKey: ecdh.getPublicKey("base64url"), privateKey: padded.toString("base64url") };
}

function vapidPair(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return vapidPairOf(ecdh);
}

describe("vapidPair", () => {
  it("encodes a private key with a leading zero byte as 43 characters that loadConfig accepts", () => {
    const ecdh = createECDH("prime256v1");
    for (;;) {
      try {
        ecdh.setPrivateKey(Buffer.concat([Buffer.alloc(1), randomBytes(31)]));
        break;
      } catch {
        continue;
      }
    }
    expect(ecdh.getPrivateKey().length).toBeLessThan(32);
    const pair = vapidPairOf(ecdh);
    expect(pair.privateKey).toHaveLength(43);
    expect(
      loadConfig({
        ...ENV,
        VAPID_PUBLIC_KEY: pair.publicKey,
        VAPID_PRIVATE_KEY: pair.privateKey,
        VAPID_SUBJECT: "mailto:johndoe@example.com",
      }).push,
    ).not.toBeNull();
  });
});

describe("loadConfig push settings", () => {
  const pair = vapidPair();
  const VAPID = {
    VAPID_PUBLIC_KEY: pair.publicKey,
    VAPID_PRIVATE_KEY: pair.privateKey,
    VAPID_SUBJECT: "mailto:johndoe@example.com",
  };

  it("turns push on with all three", () => {
    expect(loadConfig({ ...ENV, ...VAPID }).push).toEqual({
      enabled: true,
      vapid: { publicKey: pair.publicKey, privateKey: pair.privateKey, subject: "mailto:johndoe@example.com" },
    });
  });

  it("leaves push off, naming what is missing, with none or only some (empty counts as missing)", () => {
    expect(loadConfig({ ...ENV }).push).toEqual({
      enabled: false,
      missing: ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"],
    });
    expect(loadConfig({ ...ENV, ...VAPID, VAPID_PRIVATE_KEY: "" }).push).toEqual({
      enabled: false,
      missing: ["VAPID_PRIVATE_KEY"],
    });
    expect(loadConfig({ ...ENV, VAPID_SUBJECT: VAPID.VAPID_SUBJECT }).push).toEqual({
      enabled: false,
      missing: ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"],
    });
  });

  it("says why push is off in one line", () => {
    expect(pushOffMessage(["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"])).toBe(
      'Push notifications are off: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT are not set. See "Push notifications" in the README.',
    );
    expect(pushOffMessage(["VAPID_SUBJECT"])).toContain(
      "VAPID_SUBJECT is not set (all three VAPID settings are needed)",
    );
  });

  it("refuses malformed keys and subjects without echoing a key", () => {
    const bad = problems({ ...ENV, ...VAPID, VAPID_PRIVATE_KEY: `${pair.privateKey}x`, VAPID_PUBLIC_KEY: "short" });
    expect(bad).toContain("VAPID_PUBLIC_KEY must be");
    expect(bad).toContain("VAPID_PRIVATE_KEY must be");
    expect(bad).not.toContain(pair.privateKey);
    expect(problems({ ...ENV, ...VAPID, VAPID_SUBJECT: "johndoe@example.com" })).toContain("VAPID_SUBJECT must be");
    expect(problems({ ...ENV, ...VAPID, VAPID_SUBJECT: "http://example.com" })).toContain("VAPID_SUBJECT must be");
    expect(loadConfig({ ...ENV, ...VAPID, VAPID_SUBJECT: "https://example.org/satchel/" }).push.enabled).toBe(true);
  });

  it.each([
    ["an empty mailto: address", "mailto:"],
    ["a mailto: with only a query", "mailto:?subject=push"],
    ["a mailto: with no domain", "mailto:johndoe@"],
    ["a mailto: with no local part", "mailto:@example.com"],
    ["a mailto: with no @", "mailto:johndoe"],
    ["an https: URL with no host", "https://"],
  ])("refuses %s as VAPID_SUBJECT", (_label, subject) => {
    expect(problems({ ...ENV, ...VAPID, VAPID_SUBJECT: subject })).toContain("VAPID_SUBJECT must be");
  });

  it("refuses two keys that aren't one pair", () => {
    const other = vapidPair();
    const message = problems({ ...ENV, ...VAPID, VAPID_PUBLIC_KEY: other.publicKey });
    expect(message).toContain("not one pair");
    expect(message).not.toContain(pair.privateKey);
  });
});
