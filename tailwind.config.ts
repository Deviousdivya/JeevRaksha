import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // "leaf" = brand green, "paw" = warm action orange (names kept so existing classes keep working)
        leaf: { 50: "#effaf4", 100: "#d8f1e3", 200: "#b3e3cb", 300: "#80cfa9", 400: "#4bb584", 500: "#229b67", 600: "#157c52", 700: "#126343", 800: "#104e37", 900: "#0d3f2d" },
        paw: { 50: "#fff6ec", 100: "#ffe9d0", 400: "#f59f4a", 500: "#ea8a2e", 600: "#cf7019", 700: "#a85816" },
        ink: { 900: "#0f1a2b", 700: "#33415a", 500: "#64748b" },
      },
      fontFamily: { sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "Segoe UI", "Roboto", "sans-serif"] },
      boxShadow: {
        card: "0 1px 2px rgba(16,24,40,.04), 0 2px 8px rgba(16,24,40,.05)",
        lift: "0 10px 30px -10px rgba(16,24,40,.22)",
      },
      borderRadius: { "2xl": "1rem" },
    },
  },
  plugins: [],
};
export default config;
