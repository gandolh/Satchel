import closeWithGrace from "close-with-grace";
import { createAccounts, createSqliteStore, createWardClient, type WardClient } from "../vendor/ward/ward-auth.js";
import { buildApp } from "./app.js";
import { linkExistingAccounts } from "./plugins/auth/migrate.js";
import { systemClock } from "./lib/clock.js";
import {
  ConfigError,
  loadConfig,
  loadEnvFile,
  loadWardOptions,
  pushOffMessage,
  resolveDataDir,
  type Config,
} from "./config.js";
import { databasePath, openDb } from "./db/open.js";
import { createStore } from "./db/store.js";
import { withPushSubscriptions } from "./features/push/index.js";

const envFile = loadEnvFile();

let config: Config;
try {
  config = loadConfig();
} catch (err) {
  if (!(err instanceof ConfigError)) throw err;
  console.error(`Satchel cannot start:\n${err.message}`);
  process.exit(1);
}

const db = openDb(databasePath(resolveDataDir(config.dataDir)));
const store = createStore(db, systemClock);

const accounts = createAccounts({ store: withPushSubscriptions(createSqliteStore(db), store) });

const linked = await linkExistingAccounts(db, accounts);
if (linked.created.length > 0 || linked.failed.length > 0) {
  const note = `${linked.created.length} existing account(s) became local users linked to their Ward subject`;
  console.log(
    `${note}${linked.placeholders.length > 0 ? `; ${linked.placeholders.length} named user-<subject> because their name could not be kept` : ""}.`,
  );
  for (const { subject, reason } of linked.failed) console.error(`Account ${subject} was not migrated: ${reason}.`);
}

let ward: WardClient | undefined;
try {
  const wardOptions = loadWardOptions();
  ward = wardOptions === undefined ? undefined : await createWardClient(wardOptions);
} catch (err) {
  console.error(`Satchel cannot start: ${err instanceof Error ? err.message : String(err)}`);
  db.close();
  process.exit(1);
}

const app = await buildApp({
  store,
  accounts,
  db,
  ...(ward ? { ward } : {}),
  publicOrigin: config.publicOrigin,
  apiPrefix: config.apiPrefix,
  webBase: config.webBase,
  trustedProxies: config.trustedProxies,
  clock: systemClock,
  ...(config.push.enabled ? { push: { vapid: config.push.vapid } } : {}),
  server: {
    trustProxy: ["loopback", ...config.trustedProxies],
    connectionTimeout: 10_000,
    requestTimeout: 30_000,
    keepAliveTimeout: 125_000,
  },
});
app.log.info(envFile === undefined ? "no .env: settings from the environment" : `settings from ${envFile}`);
if (ward === undefined) app.log.info("WARD_OIDC_ISSUER is not set: local accounts only, no Sign in with Ward.");
if (!config.push.enabled) {
  const { missing } = config.push;
  const someKey = !(missing.includes("VAPID_PUBLIC_KEY") && missing.includes("VAPID_PRIVATE_KEY"));
  app.log[someKey ? "warn" : "info"](pushOffMessage(missing));
}

closeWithGrace({ delay: 5_000, logger: app.log }, async ({ signal, err }) => {
  if (err) app.log.error({ err }, "closing after an uncaught error");
  else app.log.info(`closing on ${signal ?? "exit"}`);
  await app.close();
});

try {
  await app.listen({ host: config.host, port: config.port });
} catch (err) {
  app.log.error({ err }, `Satchel cannot listen on ${config.host}:${config.port}`);
  db.close();
  process.exit(1);
}
