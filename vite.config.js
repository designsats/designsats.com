import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import { GROUPS, assignPaths, classify, mergeShots } from "./src/categories.js";

// The site routes in the browser; give every route its own index.html so
// /<path> and the group pages also load directly on a static host.
let dist;
const staticRoutes = {
  name: "static-routes",
  apply: "build",
  configResolved(config) {
    dist = path.resolve(config.root, config.build.outDir);
  },
  closeBundle() {
    const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
    const shots = assignPaths(mergeShots(JSON.parse(fs.readFileSync("public/shots.json", "utf8"))).map(classify));
    const routes = [...shots.map((s) => s.path), ...GROUPS.map((g) => g.slug)];
    for (const route of routes) {
      fs.mkdirSync(path.join(dist, route), { recursive: true });
      fs.writeFileSync(path.join(dist, route, "index.html"), html);
    }
    fs.writeFileSync(path.join(dist, "404.html"), html);
  },
};

export default defineConfig({
  plugins: [staticRoutes],
  server: { watch: { ignored: ["**/.cache/**"] } },
});
