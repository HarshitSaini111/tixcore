import { pool } from "../config/db.js";

// Columns that are safe to send to the client. password_hash is never in this list.
const PUBLIC_COLUMNS = "id, name, email, role, created_at";

export async function findById(id) {
  const [rows] = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`, [id]);
  return rows[0] ?? null;
}

// The only query that reads password_hash; used by login and nowhere else.
export async function findByEmailWithHash(email) {
  const [rows] = await pool.query(`SELECT ${PUBLIC_COLUMNS}, password_hash, token_version FROM users WHERE email = ?`, [email]);
  return rows[0] ?? null;
}

// For checking a login token: the public user plus the session version the token must match.
export async function findForAuth(id) {
  const [rows] = await pool.query(`SELECT ${PUBLIC_COLUMNS}, token_version FROM users WHERE id = ?`, [id]);
  return rows[0] ?? null;
}

export async function create({ name, email, passwordHash, role }) {
  const [result] = await pool.query(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
    [name, email, passwordHash, role]
  );
  return findById(result.insertId);
}
