import { defineConfig } from "vite";

export default defineConfig({
  root: "web",
  base: "./", // GitHub Pages의 /저장소이름/ 아래에서도 동작하게 상대 경로 사용
  build: { outDir: "../dist", emptyOutDir: true, target: "es2022" },
  worker: { format: "es" },
  optimizeDeps: { include: ["@techstark/opencv-js"], exclude: ["homr-web", "onnxruntime-web"] },
});
