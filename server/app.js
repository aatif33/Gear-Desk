import express from "express";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const hash = promisify(scrypt);
const token = () => randomBytes(32).toString("hex");
const clean = (v) => (typeof v === "string" ? v.trim() : "");
const fail = (res, status, error) => res.status(status).json({ error });
export async function createApp(gear, members, password) {
  await gear.createIndex({ tag: 1 }, { unique: true });
  await members.createIndex({ email: 1 }, { unique: true });
  const app = express(),
    sessions = new Map(),
    attempts = new Map();
  app.use(express.json({ limit: "8kb" }));
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    req.sid = req.headers.cookie?.match(/(?:^|; *)gd=([a-f0-9]{64})/)?.[1];
    req.user = sessions.get(req.sid);
    if (req.user?.expires < Date.now()) req.user = null;
    req.admin = req.user?.role === "admin";
    if (req.method !== "GET" && !req.is("application/json"))
      return fail(res, 415, "JSON required");
    if (req.headers["sec-fetch-site"] === "cross-site")
      return fail(res, 403, "Cross-site request blocked");
    next();
  });
  app.post("/api/auth", async (req, res) => {
    const { mode, password: pass } = req.body || {};
    const email = clean(req.body?.email).toLowerCase(),
      name = clean(req.body?.name);
    const now = Date.now();
    const recent = (attempts.get(req.ip) || []).filter((t) => now - t < 60000);
    if (recent.length >= 20) return fail(res, 429, "Try again in a minute.");
    attempts.set(req.ip, [...recent, now]);
    if (typeof pass !== "string" || pass.length < 8 || pass.length > 128)
      return fail(res, 400, "Use 8–128 password characters.");
    let user;
    if (mode === "admin") {
      if (!password)
        return fail(res, 503, "Set ADMIN_PASSWORD in .env and restart.");
      if (pass === password) user = { role: "admin", name: "Master admin" };
    } else {
      if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 160)
        return fail(res, 400, "Enter a valid email.");
      if (mode === "register") {
        if (!name || name.length > 50)
          return fail(res, 400, "Enter a name up to 50 characters.");
        const salt = token();
        await members.insertOne({
          email,
          name,
          salt,
          digest: (await hash(pass, salt, 64)).toString("hex"),
        });
        user = { role: "member", email, name };
      } else {
        const m = await members.findOne({ email });
        const digest = await hash(pass, m?.salt || token(), 64);
        if (m && timingSafeEqual(digest, Buffer.from(m.digest, "hex")))
          user = { role: "member", email, name: m.name };
      }
    }
    if (!user) return fail(res, 401, "Incorrect login details.");
    for (const [id, u] of sessions) if (u.expires < now) sessions.delete(id);
    sessions.delete(req.sid);
    const id = token(),
      maxAge = 12 * 3600000;
    sessions.set(id, { ...user, expires: now + maxAge });
    res
      .cookie("gd", id, { httpOnly: true, sameSite: "strict", maxAge })
      .json(user);
  });
  app.post("/api/logout", (req, res) => {
    sessions.delete(req.sid);
    res.clearCookie("gd").json({});
  });
  app.get("/api/gear", async (req, res) => {
    const list = await gear.find().sort({ tag: 1 }).toArray();
    const items = req.admin
      ? list
      : list
          .filter((i) => !i.removed)
          .map((i) => {
            const own = (b) => !!req.user && b.email === req.user.email;
            return {
              tag: i.tag,
              name: i.name,
              version: i.version,
              loan: i.loan
                ? { due: i.loan.due, mine: own(i.loan), out: i.loan.out }
                : null,
              bookings: (i.bookings || [])
                .filter((b) => b.due > new Date())
                .map((b) => ({
                  start: b.start,
                  due: b.due,
                  mine: own(b),
                  id: own(b) ? b.id : undefined,
                })),
            };
          });
    res.json({ items, user: req.user || null });
  });
  app.post("/api/gear", async (req, res) => {
    if (!req.admin) return fail(res, 403, "Admin required");
    const tag = clean(req.body?.tag).toUpperCase(),
      name = clean(req.body?.name);
    if (!/^[A-Z0-9][A-Z0-9-]{1,15}$/.test(tag) || !name || name.length > 60)
      return fail(
        res,
        400,
        "Use a 2–16 character ID (letters, digits, hyphens) and a name up to 60 characters.",
      );
    await gear.insertOne({
      tag,
      name,
      version: 0,
      loan: null,
      bookings: [],
      history: [],
    });
    res.status(201).json({ tag });
  });
  app.patch("/api/gear/:tag", async (req, res) => {
    const { action, version, id } = req.body || {};
    if (!req.user || (!req.admin && !["book", "cancel"].includes(action)))
      return fail(res, 403, "Sign in with the appropriate role.");
    const item = await gear.findOne({ tag: req.params.tag });
    const conflict = () =>
      fail(res, 409, "Equipment changed. Refresh and retry.");
    if (!item || item.removed || item.version !== version) return conflict();
    const now = new Date(),
      bookings = (item.bookings || []).filter((b) => b.due > now);
    const active = (b) => b.start <= now && now < b.due;
    const booking = bookings.find((b) => b.id === id);
    const changes = { bookings, version: version + 1 };
    if (action === "book") {
      const start = new Date(clean(req.body.start)),
        due = new Date(clean(req.body.due));
      if (
        req.admin ||
        !(start.getTime() >= Date.now() - 60000 && due > start && due > now)
      )
        return fail(
          res,
          400,
          "Choose a current or future start and a later return time.",
        );
      if (
        (item.loan && (item.loan.due <= now || item.loan.due > start)) ||
        bookings.some((b) => start < b.due && due > b.start)
      )
        return fail(res, 409, "This time is unavailable.");
      bookings.push({
        id: token(),
        start,
        due,
        email: req.user.email,
        borrower: req.user.name,
      });
    } else if (action === "cancel") {
      if (!booking || (!req.admin && booking.email !== req.user.email))
        return fail(res, 403, "Cannot cancel this booking.");
      changes.bookings = bookings.filter((b) => b !== booking);
    } else if (action === "checkout") {
      if (item.loan) return conflict();
      if (id) {
        if (!booking || !active(booking))
          return fail(res, 409, "Pickup must be within the booked time.");
        changes.loan = { ...booking, out: now };
        changes.bookings = bookings.filter((b) => b !== booking);
      } else {
        const borrower = clean(req.body.borrower),
          due = new Date(clean(req.body.due));
        if (
          !borrower ||
          borrower.length > 50 ||
          !(due > now) ||
          bookings.some((b) => b.start < due)
        )
          return fail(
            res,
            400,
            "Check borrower, due time and existing bookings.",
          );
        changes.loan = { borrower, due, out: now };
      }
    } else if (action === "return") {
      if (!item.loan) return conflict();
      changes.history = [
        { ...item.loan, returned: now },
        ...(item.history || []),
      ].slice(0, 100);
      changes.loan = null;
    } else if (action === "remove") {
      if (item.loan || bookings.length)
        return fail(res, 409, "Return the item and clear bookings first.");
      changes.removed = true;
    } else return fail(res, 400, "Unknown action");
    // A concurrent booking or checkout invalidates this snapshot.
    const result = await gear.updateOne(
      { _id: item._id, version },
      { $set: changes },
    );
    if (!result.matchedCount) return conflict();
    res.json({ ok: true });
  });
  app.use("/api", (_, res) => fail(res, 404, "Unknown route"));
  app.get("/admin", (_, res) =>
    res.sendFile("dist/index.html", { root: process.cwd() }),
  );
  app.use(express.static("dist"));
  app.use((err, req, res, next) => {
    if (err.code === 11000)
      return fail(res, 409, "Email or asset ID already registered.");
    fail(
      res,
      err.status || 500,
      "Request failed. Check input and database connection.",
    );
  });
  return app;
}
