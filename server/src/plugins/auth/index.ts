import { routes } from "@satchel/shared";
import type { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";
import { wardAuth, type WardClient } from "../../../vendor/ward/ward-auth.js";
import type { Store } from "../../db/store.js";
import { registerAccountGuard, registerSessionRoutesGuard, type LocalAccounts } from "./guard.js";
import { registerUpgradeChecks } from "./origin.js";

export interface AuthOptions {
  store: Store;
  accounts: LocalAccounts;
  ward?: WardClient;
  publicOrigin: string;
  apiPrefix: string;
  webBase: string;
  trustedProxies: readonly string[];
  cookieName: string;
  routePrefix: string;
}

const auth: FastifyPluginAsync<AuthOptions> = async (app, options) => {
  const { store, accounts, ward, publicOrigin, apiPrefix, webBase, trustedProxies, cookieName, routePrefix } = options;
  registerUpgradeChecks(app, publicOrigin);
  await app.register(wardAuth, {
    accounts,
    cookieName,
    cookiePath: apiPrefix,
    publicOrigin,
    routePrefix,
    trustedProxies,
    publicRoutes: [`GET ${routes.health.path}`],
    isPublic: (request) => (request.routeOptions.url ?? "").startsWith("/claude/"),
    ...(ward && {
      ward: {
        client: ward,
        loginPath: webBase,
        settingsPath: `${webBase}settings`,
        afterSignInPath: webBase,
      },
    }),
  });
  registerAccountGuard(app, { store, accounts, publicOrigin });
  registerSessionRoutesGuard(app, { accounts, cookieName, publicOrigin, routePrefix });
};

export const authPlugin = fp(auth, { name: "satchel-auth" });
