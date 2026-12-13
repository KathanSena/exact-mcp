import { writeFileSync, mkdirSync } from "node:fs";
import { PAGE } from "../dist/playground.js";
mkdirSync("public", { recursive: true });
writeFileSync("public/index.html", PAGE);
console.log("wrote public/index.html");
