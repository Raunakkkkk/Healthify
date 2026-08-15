import { describe, expect, it } from "vitest";
import {
  InvalidDatabaseUrlError,
  buildPostgresOptions,
  isTransactionPoolerUrl,
} from "../../src/config/database-url.js";

/**
 * These cover the exact strings Supabase hands you, because the failure mode of
 * getting this wrong is a driver error that never mentions the real cause.
 */
describe("buildPostgresOptions", () => {
  it("disables prepared statements for the transaction pooler on port 6543", () => {
    const options = buildPostgresOptions(
      "postgresql://postgres.abcdefg:pw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres",
    );

    expect(options.prepare).toBe(false);
    expect(options.ssl).toBe("require");
  });

  it("keeps prepared statements for the session pooler on port 5432", () => {
    const options = buildPostgresOptions(
      "postgresql://postgres.abcdefg:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres",
    );

    expect(options.prepare).toBe(true);
  });

  it("strips libpq-only parameters that postgres.js does not understand", () => {
    const options = buildPostgresOptions(
      "postgresql://u:p@db.example.com:5432/postgres?sslmode=require&channel_binding=require&application_name=healthify",
    );

    expect(options.url).not.toContain("sslmode");
    expect(options.url).not.toContain("channel_binding");
    // Unrelated parameters must survive.
    expect(options.url).toContain("application_name=healthify");
  });

  it("requires TLS for remote hosts even when sslmode is absent", () => {
    const options = buildPostgresOptions("postgresql://u:p@db.example.com:5432/postgres");
    expect(options.ssl).toBe("require");
  });

  it("does not require TLS for localhost", () => {
    const options = buildPostgresOptions("postgresql://u:p@localhost:5432/healthify");
    expect(options.ssl).toBe(false);
  });

  it("honours an explicit sslmode=disable", () => {
    const options = buildPostgresOptions("postgresql://u:p@db.example.com:5432/db?sslmode=disable");
    expect(options.ssl).toBe(false);
  });

  it("accepts the postgres:// scheme as well as postgresql://", () => {
    expect(() => buildPostgresOptions("postgres://u:p@localhost:5432/db")).not.toThrow();
  });

  it("treats a missing port as 5432, never as the transaction pooler", () => {
    const options = buildPostgresOptions("postgresql://u:p@db.example.com/postgres");
    expect(options.prepare).toBe(true);
  });

  it("rejects a non-postgres scheme", () => {
    expect(() => buildPostgresOptions("mysql://u:p@localhost:3306/db")).toThrow(
      InvalidDatabaseUrlError,
    );
  });

  it("rejects an empty or unparseable value", () => {
    expect(() => buildPostgresOptions("   ")).toThrow(InvalidDatabaseUrlError);
    expect(() => buildPostgresOptions("not-a-url")).toThrow(InvalidDatabaseUrlError);
  });
});

describe("isTransactionPoolerUrl", () => {
  it("identifies port 6543", () => {
    expect(isTransactionPoolerUrl("postgresql://u:p@host.com:6543/postgres")).toBe(true);
    expect(isTransactionPoolerUrl("postgresql://u:p@host.com:5432/postgres")).toBe(false);
  });

  it("returns false rather than throwing on a malformed url", () => {
    expect(isTransactionPoolerUrl("garbage")).toBe(false);
  });
});
