import dotenv from "dotenv";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getRuntimeSecurityConfig } from "./runtimeSecurity.js";

const currentFile = fileURLToPath(import.meta.url);
const serverDirectory = join(dirname(currentFile), "..");
dotenv.config({ path: join(serverDirectory, ".env") });

export const runtimeSecurityConfig = getRuntimeSecurityConfig(process.env);
