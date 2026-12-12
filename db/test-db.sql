-- A separate database for `npm test`, so tests never touch your dev data.
-- Runs as root on the first start, after 01-schema.sql. Tables are created by scripts/reset-test-db.js.
CREATE DATABASE IF NOT EXISTS tixcore_test;
GRANT ALL PRIVILEGES ON tixcore_test.* TO 'tixcore'@'%';
