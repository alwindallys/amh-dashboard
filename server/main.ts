import { readFileSync } from "node:fs";
import pg from "pg";
import { createApp } from "./app.ts";

const url = process.env.DASHBOARD_DATABASE_URL;
if (!url) throw new Error("Set DASHBOARD_DATABASE_URL to the dashboard's own PostgreSQL database");
const pool = new pg.Pool({ connectionString: url });
await pool.query(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));

// The nightly load's database; every connection is read only, whatever the role may do. Without it Trace says it could not load
const dataUrl = process.env.DASHBOARD_DATA_URL;
const data = dataUrl ? new pg.Pool({ connectionString: dataUrl, options: "-c default_transaction_read_only=on -c work_mem=64MB" }) : undefined;

const list = (v?: string) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const port = Number(process.env.PORT ?? 3101);
createApp(pool, {
  data,
  origins: list(process.env.DASHBOARD_ORIGINS ?? "http://127.0.0.1:3100"),
  admins: list(process.env.DASHBOARD_ADMINS),
  devAuth: process.env.DASHBOARD_DEV_AUTH === "1",
  secure: process.env.DASHBOARD_SECURE_COOKIES === "1",
}).listen(port, "127.0.0.1", () => console.log(`dashboard server on http://127.0.0.1:${port}`));
