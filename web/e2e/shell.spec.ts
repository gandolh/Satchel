import { expect, test } from "@playwright/test";
import { stubApi } from "./fixtures";

for (const width of [899, 900, 901]) {
  test(`${width} px shows the ${width < 900 ? "tab bar" : "rail"}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await stubApi(page);
    await page.goto("/satchel/");
    await page.getByRole("heading", { name: "Chats", level: 1 }).waitFor();
    const main = page.getByRole("navigation", { name: "Main" });
    await expect(main).toHaveCount(1);
    const box = await main.boundingBox();
    const newChat = page.getByRole("link", { name: "New chat" });
    await expect(newChat).toHaveCount(1);
    const pencil = await newChat.boundingBox();
    if (width < 900) {
      expect(box?.width).toBe(width);
      expect(box?.y ?? 0).toBeGreaterThan(600);
      expect(pencil?.width).toBe(56);
      expect(pencil?.height).toBe(56);
      expect((pencil?.y ?? 0) + 56 + 16).toBeLessThanOrEqual(box?.y ?? 0);
      expect((pencil?.x ?? 0) + 56 + 16).toBeCloseTo(width, 0);
    } else {
      expect(box?.x).toBe(0);
      expect(box?.width).toBe(72);
      expect(box?.height).toBe(800);
      expect(pencil?.y ?? 999).toBeLessThan(80);
      expect(pencil?.width).toBeLessThan(56);
    }
  });
}
