import mysql from "mysql2/promise";

// A pool reuses a few open connections instead of opening one per request.
export const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  connectionLimit: 10,
  dateStrings: true, // return DATETIME as "2027-01-10 11:00:00", not a JS Date in the server's timezone
  // MySQL 8.4 password auth needs the server's key. Fetching it without TLS is only safe
  // on your own machine, so allow it for localhost only; production must use `ssl`.
  allowPublicKeyRetrieval: ["127.0.0.1", "localhost"].includes(process.env.DB_HOST),
});
