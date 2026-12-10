import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

// Compare each screen with the helper modules from the same revision.
export function previewSource(root, output) {
  if (!process.env.WEATHERON_CLOUD_BASELINE) return root;
  const dir = fs.mkdtempSync(path.join(output, "baseline-"));
  process.on("exit", () => fs.rmSync(dir, {recursive: true, force: true}));
  const archive = path.join(dir, "sources.tar");
  execFileSync("git", ["archive", "--output", archive, "02f68c1b5d7240b3e2b62728610c893715334edb", "apps/mobile/src", "packages/shared"], { cwd: root });
  execFileSync("tar", ["-xf", archive, "-C", dir]);
  fs.unlinkSync(archive);
  for (const name of ["assets", "apps/mobile/assets"]) {
    fs.symlinkSync(path.join(root, name), path.join(dir, name));
  }
  return dir;
}
