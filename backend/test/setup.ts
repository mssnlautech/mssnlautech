// Tests run against an in-process Postgres (PGlite) and must never reach a real database.
// Remove the connection strings from the environment so nothing can pick them up by accident.
for (const name of ["DATABASE_URL", "DATABASE_URL_UNPOOLED", "TEST_DATABASE_URL"]) {
  delete process.env[name];
}
