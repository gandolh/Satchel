import { RadioGroup } from "../components/ui/RadioGroup";
import { Card } from "../layout/Card";
import { setTheme, useTheme, type Theme } from "./theme";

const THEMES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

export function ThemeSwitch() {
  return (
    <Card title="Appearance" titleId="settings-appearance">
      <RadioGroup<Theme> label="Theme" options={THEMES} value={useTheme()} onValueChange={setTheme} />
    </Card>
  );
}
