import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL(
    "../../supabase/migrations/0003_playlists_lessons_read_grants.sql",
    import.meta.url,
  ),
);
const initialSchemaPath = fileURLToPath(
  new URL(
    "../../supabase/migrations/0001_initial_schema.sql",
    import.meta.url,
  ),
);
const migrationExists = existsSync(migrationPath);
const migrationSql = migrationExists
  ? readFileSync(migrationPath, "utf8")
  : "";
const initialSchemaSql = readFileSync(initialSchemaPath, "utf8");

function getStatements(sql: string, prefix: "GRANT" | "REVOKE"): string[] {
  return sql
    .split(";")
    .map((statement) =>
      statement
        .replace(/--.*$/gm, "")
        .trim()
        .replace(/\s+/g, " ")
        .toUpperCase(),
    )
    .filter((statement) => statement.startsWith(`${prefix} `));
}

function normalizeSql(sql: string): string {
  return sql
    .replace(/--.*$/gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

describe("Supabase playlist and lesson read permissions", () => {
  it("has a forward-only read permissions migration", () => {
    expect(migrationExists).toBe(true);
  });

  it("grants service_role only schema usage and SELECT on playlists and lessons", () => {
    const grantStatements = getStatements(migrationSql, "GRANT").sort();

    expect(grantStatements).toEqual(
      [
        "GRANT USAGE ON SCHEMA PUBLIC TO SERVICE_ROLE",
        "GRANT SELECT ON TABLE PUBLIC.PLAYLISTS TO SERVICE_ROLE",
        "GRANT SELECT ON TABLE PUBLIC.LESSONS TO SERVICE_ROLE",
      ].sort(),
    );
    expect(migrationSql).not.toMatch(/\bGRANT\s+ALL\b/i);
    expect(migrationSql).not.toMatch(/\bGRANT\b[^;]*\bUPDATE\b/i);
    expect(migrationSql).not.toMatch(/\bGRANT\b[^;]*\bDELETE\b/i);
    expect(grantStatements.join(" ")).not.toContain("STUDY_SESSIONS");
  });

  it("explicitly revokes PUBLIC, anon, and authenticated on both tables", () => {
    const revokeStatements = getStatements(migrationSql, "REVOKE").sort();

    expect(revokeStatements).toEqual(
      [
        "REVOKE ALL ON TABLE PUBLIC.PLAYLISTS FROM PUBLIC, ANON, AUTHENTICATED",
        "REVOKE ALL ON TABLE PUBLIC.LESSONS FROM PUBLIC, ANON, AUTHENTICATED",
      ].sort(),
    );
  });

  it("keeps RLS enabled and creates no client-side policies", () => {
    const baseline = normalizeSql(initialSchemaSql);
    const migration = normalizeSql(migrationSql);

    expect(baseline).toContain(
      "ALTER TABLE PUBLIC.PLAYLISTS ENABLE ROW LEVEL SECURITY",
    );
    expect(baseline).toContain(
      "ALTER TABLE PUBLIC.LESSONS ENABLE ROW LEVEL SECURITY",
    );
    expect(migration).not.toMatch(
      /ALTER TABLE PUBLIC\.(PLAYLISTS|LESSONS) DISABLE ROW LEVEL SECURITY/,
    );
    expect(migration).not.toMatch(/\bCREATE\s+POLICY\b/);
  });
});
