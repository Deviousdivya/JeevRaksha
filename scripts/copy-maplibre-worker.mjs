// MapLibre v6 runs tile decoding in a module web worker. Bundlers (Turbopack) don't emit that worker
// reliably, so we serve it as a plain static file and point MapLibre at it with setWorkerUrl().
import { cpSync, mkdirSync, existsSync } from "node:fs";

const src = new URL("../node_modules/maplibre-gl/dist/", import.meta.url);
const dst = new URL("../public/maplibre/", import.meta.url);
if (!existsSync(src)) process.exit(0);
mkdirSync(dst, { recursive: true });
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) cpSync(new URL(f, src), new URL(f, dst));
