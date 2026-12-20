import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
const admin = location.pathname.startsWith("/admin");
const fmt = (d) =>
  new Date(d).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const active = (b) =>
  Date.parse(b.start) <= Date.now() && Date.parse(b.due) > Date.now();
const status = (i) =>
  i.loan
    ? Date.parse(i.loan.due) <= Date.now()
      ? "Overdue"
      : "Checked out"
    : (i.bookings || []).some(active)
      ? "Reserved"
      : "Available";
async function api(path, data, method = "POST") {
  const r = await fetch(
    "/api/" + path,
    data
      ? {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const value = await r.json();
  if (!r.ok) throw Error(value.error);
  return value;
}
function Login({ run }) {
  const [register, set] = useState(false);
  return (
    <form
      className="login"
      onSubmit={(e) => {
        e.preventDefault();
        run("auth", {
          ...Object.fromEntries(new FormData(e.target)),
          mode: admin ? "admin" : register ? "register" : "login",
        });
      }}
    >
      <code>NIGAL / {admin ? "MASTER ADMIN" : "MEMBER"}</code>
      <h1>{register ? "Create account" : "Sign in"}</h1>
      {register && (
        <label>
          Full name
          <input name="name" required maxLength={50} />
        </label>
      )}
      {!admin && (
        <label>
          Email
          <input name="email" type="email" required />
        </label>
      )}
      <label>
        Password
        <input
          name="password"
          type="password"
          required
          minLength={8}
          maxLength={128}
        />
      </label>
      <button className="primary">{register ? "Register" : "Sign in"}</button>
      {!admin && (
        <button type="button" onClick={() => set(!register)}>
          {register ? "Back to login" : "Create account"}
        </button>
      )}
    </form>
  );
}
function Editor({ item, action, run, close }) {
  const add = action === "Add gear",
    book = action === "Book";
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.target));
          for (const k of ["start", "due"])
            if (data[k]) data[k] = new Date(data[k]).toISOString();
          if (add) run("gear", data);
          else
            run(
              "gear/" + item.tag,
              {
                ...data,
                action: book ? "book" : "checkout",
                version: item.version,
              },
              "PATCH",
            );
        }}
      >
        <h2>
          {action} {item?.name}
        </h2>
        {add ? (
          <>
            <label>
              Asset ID
              <input required name="tag" maxLength={16} />
            </label>
            <label>
              Equipment name
              <input required name="name" maxLength={60} />
            </label>
          </>
        ) : (
          <>
            {book ? (
              <label>
                Pickup time
                <input type="datetime-local" required name="start" />
              </label>
            ) : (
              <label>
                Walk-in borrower
                <input required name="borrower" />
              </label>
            )}
            <label>
              Return time
              <input type="datetime-local" required name="due" />
            </label>
            <p>Times use your device’s local time zone.</p>
          </>
        )}
        <footer>
          <button type="button" onClick={close}>
            Close
          </button>
          <button className="primary">Confirm</button>
        </footer>
      </form>
    </dialog>
  );
}
function Desk() {
  const [data, set] = useState({ items: [], user: null }),
    [error, warn] = useState(""),
    [editor, edit] = useState(null),
    [query, search] = useState(""),
    [filter, select] = useState("All gear"),
    [notice, tell] = useState("");
  const { items, user } = data;
  const signed = user?.role === (admin ? "admin" : "member");
  async function refresh() {
    set(await api("gear"));
  }
  useEffect(() => {
    const load = () => refresh().catch((e) => warn(e.message));
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, []);
  async function run(path, body, method) {
    try {
      warn("");
      await api(path, body, method);
      edit(null);
      await refresh();
      select("All gear");
      search("");
    } catch (e) {
      if (editor) alert(e.message);
      else warn(e.message);
    }
  }
  const reminders = items.filter(
    (i) => i.loan?.mine && Date.parse(i.loan.due) - Date.now() <= 1800000,
  );
  useEffect(() => {
    if (
      !signed ||
      admin ||
      !("Notification" in window) ||
      Notification.permission !== "granted"
    )
      return;
    for (const i of reminders) {
      const id = i.tag + i.loan.out + status(i);
      if (!sessionStorage.getItem(id)) {
        try {
          new Notification("Return " + i.name, {
            body: "Due " + fmt(i.loan.due),
          });
          sessionStorage.setItem(id, "sent");
        } catch {}
      }
    }
  }, [data, notice]);
  const list = items.filter(
    (i) =>
      !i.removed &&
      [i.tag, i.name, i.loan?.borrower]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (filter === "All gear" ||
        filter === status(i) ||
        (filter === "My bookings" &&
          (i.loan?.mine || i.bookings.some((b) => b.mine))) ||
        (filter === "Unavailable" && status(i) !== "Available")),
  );
  function act(i, action, id) {
    if (
      ["remove", "cancel", "return", "checkout"].includes(action) &&
      !confirm("Confirm " + action + " for " + i.name + "?")
    )
      return;
    run("gear/" + i.tag, { action, id, version: i.version }, "PATCH");
  }
  return (
    <>
      <header>
        <b>◈</b> GearDesk <small>{admin ? "ADMIN" : "MEMBER"}</small>
        <a href={admin ? "/" : "/admin"}>{admin ? "Members" : "Admin"}</a>
        {user && <button onClick={() => run("logout", {})}>Sign out</button>}
      </header>
      <main>
        {error && (
          <p role="alert">
            {error} <button onClick={() => warn("")}>Dismiss</button>
          </p>
        )}
        {!signed ? (
          <Login run={run} />
        ) : (
          <>
            <section>
              <div>
                <h1>{admin ? "Equipment desk" : "Book equipment"}</h1>
                <p>{user.name} · NIGAL Media Club</p>
              </div>
              {admin ? (
                <button
                  className="primary"
                  onClick={() => edit({ action: "Add gear" })}
                >
                  Add gear
                </button>
              ) : (
                <button
                  onClick={async () =>
                    tell(
                      "Notification" in window
                        ? "Browser alerts: " +
                            (await Notification.requestPermission())
                        : "Use in-page reminders on this device.",
                    )
                  }
                >
                  Enable alerts
                </button>
              )}
            </section>
            {!admin && (
              <p>{notice} Keep this page open for return reminders.</p>
            )}
            {reminders.map((i) => (
              <p role="alert" key={i.tag}>
                Please return {i.name} ·{" "}
                {status(i) === "Overdue" ? "Overdue" : "Due soon"} ·{" "}
                {fmt(i.loan.due)}
              </p>
            ))}
            <section className="tools">
              <input
                type="search"
                placeholder="Search equipment"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {[
                "All gear",
                "Available",
                "Unavailable",
                admin ? "Overdue" : "My bookings",
              ].map((f) => (
                <button
                  key={f}
                  aria-pressed={filter === f}
                  onClick={() => select(f)}
                >
                  {f}
                </button>
              ))}
              <button onClick={() => refresh().catch((e) => warn(e.message))}>
                Refresh
              </button>
            </section>
            {!list.length && <p>No equipment to show.</p>}
            <div className="cards">
              {list.map((i) => (
                <article key={i.tag}>
                  <section>
                    <code>{i.tag}</code>
                    <span data-state={status(i)}>{status(i)}</span>
                  </section>
                  <h2>{i.name}</h2>
                  {i.loan && (
                    <p>
                      {admin
                        ? i.loan.borrower + " · " + (i.loan.email || "Walk-in")
                        : i.loan.mine
                          ? "Your loan"
                          : "Unavailable"}
                      <br />
                      Out {fmt(i.loan.out)} · Due {fmt(i.loan.due)}
                    </p>
                  )}
                  {(i.bookings || [])
                    .filter((b) => Date.parse(b.due) > Date.now())
                    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
                    .map((b) => (
                      <div className="slot" key={b.start}>
                        <strong>
                          {admin
                            ? b.borrower + " · " + b.email
                            : b.mine
                              ? "Your booking"
                              : "Reserved"}
                        </strong>
                        <p>
                          {fmt(b.start)} – {fmt(b.due)}
                        </p>
                        {admin && active(b) && !i.loan && (
                          <button
                            className="primary"
                            onClick={() => act(i, "checkout", b.id)}
                          >
                            Confirm pickup
                          </button>
                        )}
                        {(admin || b.mine) && (
                          <button onClick={() => act(i, "cancel", b.id)}>
                            Cancel booking
                          </button>
                        )}
                      </div>
                    ))}
                  <footer>
                    {admin ? (
                      <>
                        <button onClick={() => act(i, "remove")}>Remove</button>
                        {i.loan ? (
                          <button
                            className="primary"
                            onClick={() => act(i, "return")}
                          >
                            Confirm return
                          </button>
                        ) : (
                          <button
                            disabled={status(i) === "Reserved"}
                            onClick={() =>
                              edit({ item: i, action: "Check out" })
                            }
                          >
                            Walk-in
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        className="primary"
                        disabled={status(i) === "Overdue"}
                        onClick={() => edit({ item: i, action: "Book" })}
                      >
                        Book time
                      </button>
                    )}
                  </footer>
                </article>
              ))}
            </div>
            {admin && (
              <>
                <h2 className="log"> history</h2>
                {items
                  .flatMap((i) =>
                    [...(i.loan ? [i.loan] : []), ...i.history].map((l) => ({
                      ...l,
                      gear: i.tag + " · " + i.name,
                    })),
                  )
                  .sort((a, b) => Date.parse(b.out) - Date.parse(a.out))
                  .map((l) => (
                    <article key={l.gear + l.out}>
                      <p>
                        <strong>
                          {l.gear} · {l.borrower}
                        </strong>{" "}
                        {l.email}
                        <br />
                        Taken {fmt(l.out)} · Due {fmt(l.due)} ·{" "}
                        {l.returned
                          ? "Returned " + fmt(l.returned)
                          : Date.parse(l.due) < Date.now()
                            ? "Overdue"
                            : "Not returned"}
                      </p>
                    </article>
                  ))}
              </>
            )}
            {editor && (
              <Editor {...editor} run={run} close={() => edit(null)} />
            )}
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<Desk />);
