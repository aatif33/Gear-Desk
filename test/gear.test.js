import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { MongoClient } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { createApp } from "../server/app.js";
import { collection } from "./collection.js";

test("Equipment lifecycle", async (t) => {
  let gear = collection(),
    members = collection();
  if (process.argv.includes("--mongo")) {
    const db = await MongoMemoryServer.create();
    const client = new MongoClient(db.getUri());
    t.after(async () => {
      await client.close();
      await db.stop();
    });
    gear = client.db("test").collection("gear");
    members = client.db("test").collection("members");
  }
  const app = await createApp(gear, members, "test-only-secret");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  async function call(path, cookie = "", data, status = 200) {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        method: data ? (path.startsWith("gear/") ? "PATCH" : "POST") : "GET",
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    );
    const out = await res.json();
    assert.equal(res.status, status, JSON.stringify(out));
    return path === "auth" ? res.headers.get("set-cookie")?.split(";")[0] : out;
  }
  const admin = await call("auth", "", {
    mode: "admin",
    password: "test-only-secret",
  });
  const account = {
    mode: "register",
    email: "demo@example.com",
    name: "Demo",
    password: "secret123",
  };
  const member = await call("auth", "", account);
  await call("auth", "", { ...account, mode: "login" });
  const item = { name: "Sony", tag: "CAM" };
  await call("gear", member, item, 403);
  await call("gear", admin, item, 201);
  await call("gear", admin, item, 409);
  const book = {
    action: "book",
    start: new Date(),
    due: new Date(Date.now() + 1200000),
    version: 0,
  };
  const path = "gear/CAM";
  await call(path, member, book);
  await call(path, member, { ...book, version: 1 }, 409);
  const read = async (cookie) => (await call("gear", cookie)).items[0];
  const id = (await read(admin)).bookings[0].id;
  await call(path, admin, { action: "checkout", id, version: 1 });
  assert.equal((await read(member)).loan.mine, true);
  assert.equal((await read("")).loan.email, undefined);
  await call(path, admin, { action: "remove", version: 2 }, 409);
  await call(path, member, { action: "return", version: 2 }, 403);
  await call(path, admin, { action: "return", version: 2 });
  await call(path, admin, { action: "remove", version: 3 });
  assert.equal(await read(member), undefined);
  assert.equal((await read(admin)).history[0].email, account.email);
});
