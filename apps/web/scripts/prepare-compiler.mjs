import { copyFileSync, cpSync, mkdirSync } from "node:fs";
const src = "node_modules/@live-codes/clang-wasm";
const dst = "public/clang-0.3.0";
mkdirSync(dst, { recursive: true });
cpSync(src + "/assets", dst, { recursive: true });
for (const file of ["LICENSE", "THIRD-PARTY-NOTICES.md", "dist/clang-wasm-toolchain.global.js"]) {
  copyFileSync(src + "/" + file, dst + "/" + file.split("/").pop());
}
