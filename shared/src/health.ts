/**
 * `GET /api/v1/health` always responds 200, even when the database is down.
 *
 * That is deliberate. A liveness probe that 503s when a dependency fails cannot
 * be distinguished by the client from the API being unreachable, and those two
 * failures need different messages: "the server is down" vs "the server is up
 * but cannot reach its database". Reporting dependency state in the body keeps
 * both facts available.
 */
export type HealthState = "ok" | "degraded";
export type DependencyState = "ok" | "error";

export interface HealthResponse {
  status: HealthState;
  database: DependencyState;
  version: string;
  timestamp: string;
}
