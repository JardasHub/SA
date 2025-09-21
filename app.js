const express = require("express");
const fs = require("fs").promises;
const path = require("path");
const crypto = require("crypto");

const app = express();

app.use(express.json({ limit: "1mb" }));

app.use((req, res, next) => {
  const safeBody = { ...req.body };
  delete safeBody.password;
  delete safeBody.token;
  delete safeBody.authorization;

  console.log(
    "[REQ]",
    new Date().toISOString(),
    req.method,
    req.url,
    "body=",
    JSON.stringify(safeBody)
  );
  next();
});

const DB_FILE = path.join(__dirname, "tickets.json");

let writeLock = Promise.resolve();

async function readDb() {
  try {
    const txt = await fs.readFile(DB_FILE, "utf8");
    return JSON.parse(txt);
  } catch (err) {
    return [];
  }
}

async function writeDb(data) {
  await writeLock;
  let release;
  writeLock = new Promise((resolve) => (release = resolve));
  try {
    const tmpPath = DB_FILE + ".tmp";
    await fs.writeFile(tmpPath, JSON.stringify(data, null, 2));
    await fs.rename(tmpPath, DB_FILE);
  } finally {
    release();
  }
}

function normalizeTicket(input) {
  if (!input.title || !input.customer) {
    return null;
  }
  return {
    title: String(input.title),
    customer: String(input.customer),
    status: input.status ? String(input.status) : "open",
    createdAt: new Date().toISOString(),
  };
}

app.get("/tickets", async (req, res) => {
  let list = await readDb();

  if (req.query.filter) {
    const [key, value] = req.query.filter.split("=");
    list = list.filter((t) => String(t[key]) === value);
  }

  res.json(list);
});

app.post("/tickets", async (req, res) => {
  const db = await readDb();
  const normalized = normalizeTicket(req.body);

  if (!normalized) {
    return res.status(400).json({ error: "Campos obrigatórios ausentes" });
  }

  const newTicket = {
    id: crypto.randomUUID(),
    ...normalized,
  };

  db.push(newTicket);
  await writeDb(db);
  res.status(201).json({ ok: true, id: newTicket.id });
});

app.put("/tickets/:id/status", async (req, res) => {
  const db = await readDb();
  const t = db.find((x) => x.id === req.params.id);

  if (!t) return res.status(404).send("Ticket não encontrado");
  if (!req.body.status) return res.status(400).send("Status obrigatório");

  t.status = req.body.status;
  await writeDb(db);

  res.json({ ok: true });
});

app.listen(3000, () => console.log("HelpDesk+ rodando na porta 3000"));
