import { createInterface } from "node:readline/promises";
import { createAccounts, createSqliteStore, seedUsers } from "../vendor/ward/ward-auth.js";
import { OWNER_ROLE } from "./plugins/auth/guard.js";
import { loadEnvFile, loadSeedConfig, resolveDataDir } from "./config.js";
import { databasePath, openDb } from "./db/open.js";

const ROLES = [OWNER_ROLE, "member"];

loadEnvFile();

async function ask(question: string, secret = false): Promise<string> {
  if (!process.stdin.isTTY) return "";
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (secret) {
    const rlWithWrite = rl as unknown as { _writeToOutput: (text: string) => void };
    const original = rlWithWrite._writeToOutput.bind(rl);
    rlWithWrite._writeToOutput = (text) => {
      if (text.startsWith(question)) original(text);
    };
  }
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
    if (secret) process.stdout.write("\n");
  }
}

async function main(): Promise<void> {
  const seed = loadSeedConfig();
  const username = seed.username || (await ask("Username: "));
  const password = seed.password || (await ask("Password: ", true));
  const role = seed.role || (await ask(`Role (${ROLES.join(" or ")}): `));
  if (username === "" || password === "" || role === "") {
    throw new Error("Set SEED_USERNAME, SEED_PASSWORD and SEED_ROLE in the environment, or run this in a terminal.");
  }
  if (!ROLES.includes(role)) throw new Error(`SEED_ROLE must be ${ROLES.join(" or ")}.`);

  const db = openDb(databasePath(resolveDataDir(seed.dataDir)));
  try {
    const accounts = createAccounts({ store: createSqliteStore(db) });
    const result = await seedUsers(accounts, [{ username, password, role }]);
    console.log(
      result.created.length > 0
        ? `Created ${role} ${result.created.join(", ")}.`
        : `${result.existing.join(", ")} already exists; left as it was.`,
    );
  } finally {
    db.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
