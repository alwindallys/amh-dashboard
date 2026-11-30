-- Local setup of the dashboard's own database, for DBeaver.
-- 1. Connected to the server's `postgres` database as a superuser, with auto-commit on (CREATE DATABASE cannot run in a transaction),
--    replace REPLACE with a password and run this file.
-- 2. Connect to the new `dashboard` database as `dashboard` and run server/schema.sql (the server also applies it on start).
-- 3. Start the server with DASHBOARD_DATABASE_URL=postgresql://dashboard:<password>@<host>:<port>/dashboard
create role dashboard login password 'REPLACE';
create database dashboard owner dashboard;
