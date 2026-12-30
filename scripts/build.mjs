import { cp, mkdir, rm } from "node:fs/promises";
import { build } from "esbuild";

const out = "dist/iina-stream-chat.iinaplugin";

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp("static", out, { recursive: true });
// IINA looks for updates in the Info.json at the top of the main branch, so it is not in static/.
await cp("Info.json", `${out}/Info.json`);
await cp("LICENSE", `${out}/LICENSE`);
await cp("THIRD_PARTY.md", `${out}/THIRD_PARTY.md`);

await build({
  entryPoints: { main: "src/main/index.ts", sidebar: "src/sidebar/index.ts", theme: "src/theme/index.ts" },
  outdir: out,
  bundle: true,
  format: "iife",
  target: "safari16",
  charset: "utf8",
});
