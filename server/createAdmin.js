import mongoose from "mongoose";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Admin from "./models/Admin.js";
import {
  bootstrapFirstAdmin,
  readAdminBootstrapConfig,
} from "./utils/adminBootstrap.js";

const currentFile = fileURLToPath(import.meta.url);
const serverDirectory = dirname(currentFile);

export async function runAdminBootstrap({ env = process.env } = {}) {
  dotenv.config({ path: join(serverDirectory, ".env") });

  let connected = false;
  try {
    const config = readAdminBootstrapConfig(env);
    await mongoose.connect(config.mongoUri);
    connected = true;

    return await bootstrapFirstAdmin({
      config,
      AdminModel: Admin,
      lockCollection: mongoose.connection.collection("adminBootstrapLocks"),
      hashPassword: (password) => bcrypt.hash(password, 12),
      logger: (message) => console.log(message),
    });
  } finally {
    if (connected) {
      await mongoose.disconnect().catch(() => {
        console.error("Admin bootstrap database disconnect failed.");
      });
    }
  }
}

const invokedPath = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;

if (invokedPath === import.meta.url) {
  runAdminBootstrap().catch((error) => {
    const safeMessage = error?.safeMessage || "Admin bootstrap failed. Check configuration and database state.";
    console.error(safeMessage);
    process.exitCode = 1;
  });
}
