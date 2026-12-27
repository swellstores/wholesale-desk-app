// What the dashboard shows, as public/dashboard-theme.js keeps it. `time_zone` is the store's.
interface DashboardTheme { scheme: "light" | "dark"; time_zone?: string; ui?: { config: object } }

declare global {
  interface Window { swellTheme?: DashboardTheme }
}

export const timeZone = () => window.swellTheme?.time_zone;

// Calls back each time the dashboard's theme comes or changes
export function onTheme(callback: () => void) {
  addEventListener("swell-theme", callback);
  return () => removeEventListener("swell-theme", callback);
}
