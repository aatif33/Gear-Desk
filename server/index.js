import "dotenv/config";
import { MongoClient } from "mongodb";
import { createApp } from "./app.js";
import { mkdir } from "node:fs/promises";

let uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/geardesk";
let local;
if (process.argv.includes("--demo")) {
  const { MongoMemoryServer } = await import("mongodb-memory-server-core");
  await mkdir(".data", { recursive: true });
  local = await MongoMemoryServer.create({
    instance: { dbPath: process.cwd() + "/.data", storageEngine: "wiredTiger" },
  });
  uri = local.getUri("geardesk");
}
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  const gear = client.db().collection("gear");
  const app = await createApp(
    gear,
    client.db().collection("members"),
    process.env.ADMIN_PASSWORD,
  );
  
  app.listen(3000, "127.0.0.1", () => console.log("http://127.0.0.1:3000"));
} catch (error) {
  console.error(error.name, "Check MONGODB_URI and MongoDB availability.");
  await client.close();
  await local?.stop();
  process.exitCode = 1;
}
