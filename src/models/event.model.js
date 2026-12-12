import { pool } from "../config/db.js";

// Model = the only place that talks SQL. Controllers never write queries.
// Always use ? placeholders: mysql2 escapes the values, which blocks SQL injection.

export const EVENT_FIELDS = ["title", "description", "venue", "city", "starts_at", "total_seats", "price"];

export async function findAll() {
  const [rows] = await pool.query("SELECT * FROM events ORDER BY starts_at ASC");
  return rows;
}

export async function findById(id) {
  const [rows] = await pool.query("SELECT * FROM events WHERE id = ?", [id]);
  return rows[0] ?? null;
}

export async function create(data) {
  const [result] = await pool.query(
    `INSERT INTO events (title, description, venue, city, starts_at, total_seats, price)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [data.title, data.description ?? null, data.venue, data.city, data.starts_at, data.total_seats, data.price ?? 0]
  );
  return findById(result.insertId);
}

export async function update(id, data) {
  // Only whitelisted columns end up in the SQL, so the client can't set id or created_at.
  const fields = EVENT_FIELDS.filter((f) => data[f] !== undefined);
  if (fields.length === 0) return findById(id);
  const setClause = fields.map((f) => `${f} = ?`).join(", ");
  const [result] = await pool.query(`UPDATE events SET ${setClause} WHERE id = ?`, [
    ...fields.map((f) => data[f]),
    id,
  ]);
  return result.affectedRows ? findById(id) : null;
}

export async function remove(id) {
  const [result] = await pool.query("DELETE FROM events WHERE id = ?", [id]);
  return result.affectedRows > 0;
}
