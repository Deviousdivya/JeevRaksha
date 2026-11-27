import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        leaf: { 50: "#f0f9f4", 100: "#d9f0e3", 500: "#2f9e6b", 600: "#238356", 700: "#1d6a47", 900: "#123d2a" },
        paw: { 500: "#e8863a", 600: "#cf6f24" },
      },
      fontFamily: { sans: ["system-ui", "Segoe UI", "Roboto", "sans-serif"] },
    },
  },
  plugins: [],
};
export default config;
