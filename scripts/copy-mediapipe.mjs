// Copies MediaPipe's WebAssembly files from node_modules to public/mediapipe/wasm, so the
// Online Darzi head cut-out is served from our own site. Runs after npm install.
import { cpSync, existsSync, mkdirSync } from "fs";

const from = "node_modules/@mediapipe/tasks-vision/wasm";
const to = "public/mediapipe/wasm";
if (existsSync(from)) {
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
  console.log(`mediapipe: copied ${from} → ${to}`);
}
