import { loadEnvFile, loadSeedConfig, resolveDataDir } from "./config.js";
import { databasePath, openDb } from "./db/open.js";
import { removeAccount } from "./plugins/auth/remove.js";

loadEnvFile();

async function main(): Promise<void> {
  const db = openDb(databasePath(resolveDataDir(loadSeedConfig().dataDir)));
  try {
    const { removed, line } = await removeAccount(db, process.argv[2] ?? "");
    if (removed) {
      console.log(line);
    } else {
      console.error(line);
      process.exitCode = 1;
    }
  } finally {
    db.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
