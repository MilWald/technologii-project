require("dotenv").config();

const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const { Pool } = require("pg");

const app = express();
app.use(cors());
app.use(express.json({ limit: "32kb" }));

const PORT = process.env.PORT || 3000;
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || null;
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error("ERROR: DATABASE_URL is not set");
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  // Для Supabase SSL обычно нужен. Если у тебя connection string уже с sslmode=require — тоже ок.
  ssl: { rejectUnauthorized: false },
});

function getBaseUrl(req) {
  return PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`;
}

function validateUrl(raw) {
  if (typeof raw !== "string") return { ok: false, reason: "url must be a string" };
  const url = raw.trim();
  if (!url) return { ok: false, reason: "url is required" };
  if (url.length > 2048) return { ok: false, reason: "url too long" };

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: "invalid url" };
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    return { ok: false, reason: "only http/https allowed" };
  }
  return { ok: true, normalized: parsed.toString() };
}

function makeCode(len = 7) {
  return crypto.randomBytes(Math.ceil(len)).toString("base64url").slice(0, len);
}

function isUniqueViolation(err) {
  return err && err.code === "23505"; // Postgres unique_violation
}

app.get("/health", async (_req, res) => {
  try {
    await pool.query("select 1 as ok");
    res.json({ ok: true, db: true });
  } catch (e) {
    res.status(500).json({ ok: false, db: false });
  }
});

app.post("/shorten", async (req, res) => {
  const check = validateUrl(req.body?.url);
  if (!check.ok) return res.status(400).json({ error: check.reason });

  const originalUrl = check.normalized;

  // Идемпотентно: один URL -> один code
  // Реализуем через UPSERT по original_url:
  // - если URL уже есть, "обновляем" original_url самим же значением и возвращаем существующий code
  // - если нет, вставляем новую запись с новым code
  const maxAttempts = 8;
  const baseUrl = getBaseUrl(req);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const code = makeCode(7);

    try {
      const q = `
        insert into links (code, original_url)
        values ($1, $2)
        on conflict (original_url)
        do update set original_url = excluded.original_url
        returning code, original_url, created_at
      `;
      const { rows } = await pool.query(q, [code, originalUrl]);
      const row = rows[0];

      const shortUrl = `${baseUrl}/${row.code}`;
      return res.json({ code: row.code, shortUrl, originalUrl: row.original_url });
    } catch (e) {
      // Возможна коллизия по code (unique). Тогда просто пробуем другой.
      if (isUniqueViolation(e)) continue;
      console.error("DB error:", e);
      return res.status(500).json({ error: "db error" });
    }
  }

  return res.status(500).json({ error: "failed to generate unique code" });
});

app.get("/:code", async (req, res) => {
  const code = req.params.code;

  try {
    const { rows } = await pool.query(
      "select original_url from links where code = $1 limit 1",
      [code]
    );

    if (rows.length === 0) return res.status(404).send("Not found");
    return res.redirect(302, rows[0].original_url);
  } catch (e) {
    console.error("DB error:", e);
    return res.status(500).send("db error");
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Backend: http://0.0.0.0:${PORT}`);
});
