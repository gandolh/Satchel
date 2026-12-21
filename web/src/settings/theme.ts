import { createThemeStore } from "../../vendor/theme/theme.js";
import { THEME_OPTIONS } from "./theme-options";

export type { Theme } from "../../vendor/theme/theme.js";
export { THEME_COLOR } from "./theme-options";

export const { setTheme, useTheme } = createThemeStore(THEME_OPTIONS);
