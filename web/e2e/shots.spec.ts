import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "@playwright/test";
import { stubApi } from "./fixtures";
import { SCREENS } from "./screens";

const DIR = process.env["SHOTS_DIR"] ?? "";
const SIZES = [
  { name: "1280", width: 1280, height: 800 },
  { name: "390", width: 390, height: 844 },
] as const;

test.skip(!DIR, "set SHOTS_DIR to take the screenshots");

for (const theme of ["light", "dark"] as const) {
  for (const size of SIZES) {
    for (const screen of SCREENS) {
      test(`${screen.name} ${theme} ${size.name}`, async ({ page }) => {
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.addInitScript((value) => localStorage.setItem("satchel.theme", value), theme);
        await stubApi(page, screen.stubs);
        await page.goto(screen.path);
        await page.waitForTimeout(500);
        await screen.act?.(page);
        await page.waitForTimeout(300);
        mkdirSync(DIR, { recursive: true });
        await page.screenshot({ path: join(DIR, `${screen.name}-${theme}-${size.name}.png`) });
      });
    }
  }
}

for (const width of [899, 900, 901]) {
  test(`shell ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await stubApi(page);
    await page.goto("/satchel/");
    await page.waitForTimeout(600);
    mkdirSync(DIR, { recursive: true });
    await page.screenshot({ path: join(DIR, `shell-light-${width}.png`) });
  });
}
