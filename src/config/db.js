import mysql from "mysql2/promise";

// A pool reuses a few open connections instead of opening one per request.
export const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // Level 13 load test: 10 → 25 connections took bookings from 1,481 to 2,340 per second, because
  // each booking keeps a connection for its whole transaction. MySQL allows 151 connections in
  // total by default, so with several servers keep (servers × pool size) below that.
  connectionLimit: Number(process.env.DB_POOL_SIZE) || 20,
  dateStrings: true, // return DATETIME as "2027-01-10 11:00:00", not a JS Date in the server's timezone
  // MySQL 8.4 password auth needs the server's key. Fetching it without TLS is only safe on your
  // own machine or Docker's private network ("mysql" in docker-compose); anywhere else use DB_SSL.
  allowPublicKeyRetrieval: ["127.0.0.1", "localhost", "mysql"].includes(process.env.DB_HOST),
  // DB_SSL=true: encrypted connection whose certificate is checked (managed cloud databases).
  ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: true } : undefined,
});

// Runs fn(conn) inside one transaction: COMMIT if it returns, ROLLBACK if it throws.
// READ COMMITTED for the same reason as booking (see booking.model.js): after waiting for a lock,
// a query must see what the other transaction just committed.
export async function transaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
