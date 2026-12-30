import { cp, mkdir, rm } from "node:fs/promises";
import { build } from "esbuild";

const out = "dist/preview";

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp("src/preview/index.html", `${out}/index.html`);
await cp("static/sidebar.css", `${out}/sidebar.css`);
await cp("static/kick", `${out}/kick`, { recursive: true });
await build({ entryPoints: ["src/preview/page.ts"], outdir: out, bundle: true, format: "iife", target: "safari16", charset: "utf8" });
