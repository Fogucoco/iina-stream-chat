import { cp, mkdir, rm } from "node:fs/promises";
import { build } from "esbuild";

const out = "dist/preview";

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const file of ["index.html", "frame.html"]) await cp(`src/preview/${file}`, `${out}/${file}`);
await cp("static/sidebar.css", `${out}/sidebar.css`);
await cp("static/kick", `${out}/kick`, { recursive: true });
await build({ entryPoints: ["src/preview/frame.ts"], outdir: out, bundle: true, format: "iife", target: "safari16", charset: "utf8" });
