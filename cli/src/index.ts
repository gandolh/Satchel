#!/usr/bin/env node
import { homedir } from "node:os";
import { environment } from "./config.js";
import { main } from "./main.js";

async function readStdin(): Promise<string | undefined> {
  if (process.stdin.isTTY) return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin)
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer));
  return Buffer.concat(chunks).toString("utf8");
}

process.exitCode = await main(
  process.argv.slice(2),
  {
    env: environment(),
    home: homedir(),
    out: (line) => console.log(line),
    err: (line) => console.error(line),
    stdin: readStdin,
  },
  new URL("../", import.meta.url),
);
