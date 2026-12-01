import { readFileSync } from "node:fs";

export function renderGuide(packageRoot: URL): string {
  return readFileSync(new URL("src/guide.md", packageRoot), "utf8").trimEnd();
}
