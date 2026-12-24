import { generateKeyPairSync } from "node:crypto";

export const FAKE_ISSUER = "http://127.0.0.1:9/ward-api/oidc";
export const FAKE_WARD_API = "http://127.0.0.1:9/ward-api";

export function newClientKey(): string {
  const { privateKey } = generateKeyPairSync("ed25519");
  const jwk = { ...privateKey.export({ format: "jwk" }), kid: "test-key" };
  return Buffer.from(JSON.stringify(jwk)).toString("base64url");
}

export interface FakeWard {
  fetch: typeof fetch;
  setSession(wardSid: string, active: boolean): void;
  down: boolean;
  refuseClient: boolean;
  /** Runs while a question about a session waits for its answer. */
  beforeStatusAnswer: (() => Promise<void>) | undefined;
  readonly statusCalls: number;
  readonly requests: string[];
}

export function createFakeWard(): FakeWard {
  const live = new Set<string>();
  const requests: string[] = [];
  let statusCalls = 0;

  const fake: FakeWard = {
    down: false,
    refuseClient: false,
    beforeStatusAnswer: undefined,
    get statusCalls() {
      return statusCalls;
    },
    requests,
    setSession(wardSid, active) {
      if (active) live.add(wardSid);
      else live.delete(wardSid);
    },
    async fetch(input, init) {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      requests.push(`${init?.method ?? "GET"} ${url.pathname}`);
      if (fake.down) throw new TypeError("fetch failed");

      if (url.pathname === "/ward-api/oidc/.well-known/openid-configuration") {
        return Response.json({
          issuer: FAKE_ISSUER,
          authorization_endpoint: `${FAKE_ISSUER}/auth`,
          token_endpoint: `${FAKE_ISSUER}/token`,
          jwks_uri: `${FAKE_ISSUER}/jwks`,
          end_session_endpoint: `${FAKE_ISSUER}/session/end`,
          response_types_supported: ["code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["EdDSA"],
          token_endpoint_auth_methods_supported: ["private_key_jwt"],
          token_endpoint_auth_signing_alg_values_supported: ["EdDSA"],
          code_challenge_methods_supported: ["S256"],
        });
      }
      if (url.pathname === "/ward-api/session-status" && init?.method === "POST") {
        statusCalls += 1;
        if (fake.refuseClient) return Response.json({ error: "invalid_client" }, { status: 401 });
        await fake.beforeStatusAnswer?.();
        const body = JSON.parse(String(init.body)) as { wardSid: string };
        return Response.json(live.has(body.wardSid) ? { active: true, role: "member" } : { active: false });
      }
      return new Response("not found", { status: 404 });
    },
  };
  return fake;
}
