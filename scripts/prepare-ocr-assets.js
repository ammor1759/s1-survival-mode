import { cp, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicOcr = path.join(root, "..", "public", "ocr");
const coreSource = path.join(root, "..", "node_modules", "tesseract.js-core");
const workerSource = path.join(root, "..", "node_modules", "tesseract.js", "dist", "worker.min.js");
const languageFiles = [
  ["fra", path.join(root, "..", "node_modules", "@tesseract.js-data", "fra", "4.0.0", "fra.traineddata.gz")],
  ["ara", path.join(root, "..", "node_modules", "@tesseract.js-data", "ara", "4.0.0", "ara.traineddata.gz")],
];
const coreFiles = [
  "tesseract-core.wasm.js",
  "tesseract-core.wasm",
  "tesseract-core-simd.wasm.js",
  "tesseract-core-simd.wasm",
  "tesseract-core-lstm.wasm.js",
  "tesseract-core-lstm.wasm",
  "tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm",
  "tesseract-core-relaxedsimd.wasm.js",
  "tesseract-core-relaxedsimd.wasm",
  "tesseract-core-relaxedsimd-lstm.wasm.js",
  "tesseract-core-relaxedsimd-lstm.wasm",
];

await mkdir(path.join(publicOcr, "core"), { recursive: true });
await mkdir(path.join(publicOcr, "lang"), { recursive: true });
await cp(workerSource, path.join(publicOcr, "worker.min.js"));
await Promise.all(coreFiles.map((file) => cp(path.join(coreSource, file), path.join(publicOcr, "core", file))));
await Promise.all(languageFiles.map(([language, file]) => cp(file, path.join(publicOcr, "lang", `${language}.traineddata.gz`))));
console.log("Prepared local Tesseract worker, WebAssembly cores, and French/Arabic language data.");
