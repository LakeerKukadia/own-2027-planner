// App icons are stored as base64 text so the repo stays text-only and
// reviewable. This regenerates the PNGs Vercel serves. Runs automatically
// on install and as the Vercel build command (see vercel.json).
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const iconsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "icons");
for (const name of readdirSync(iconsDir)) {
  if (!name.endsWith(".png.b64")) continue;
  const out = join(iconsDir, name.slice(0, -4));
  writeFileSync(out, Buffer.from(readFileSync(join(iconsDir, name), "utf8"), "base64"));
  console.log("generated", out);
}
