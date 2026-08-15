import type { EntryListParams } from "@/api/entries";

/**
 * Query keys in one place.
 *
 * Invalidation is the part that goes wrong when keys are written inline: a
 * mutation invalidates `["entries"]` while a hook subscribed to `["entry-list"]`
 * and the screen silently stops updating. Building every key from this object
 * means a typo is a compile error, and `all` gives mutations one prefix that
 * reliably matches every list variant.
 */
export const queryKeys = {
  entries: {
    all: ["entries"] as const,
    list: (params: EntryListParams) => ["entries", "list", params] as const,
    detail: (id: string) => ["entries", "detail", id] as const,
  },
  goals: {
    all: ["goals"] as const,
    list: (page: number, pageSize: number) => ["goals", "list", page, pageSize] as const,
    active: (date?: string) => ["goals", "active", date ?? "today"] as const,
  },
  reports: {
    all: ["reports"] as const,
    summary: (date?: string) => ["reports", "summary", date ?? "today"] as const,
    calories: (from: string, to: string) => ["reports", "calories", from, to] as const,
    macros: (from: string, to: string) => ["reports", "macros", from, to] as const,
    micros: (from: string, to: string) => ["reports", "micros", from, to] as const,
    goalComparison: (from: string, to: string) => ["reports", "goals", from, to] as const,
  },
  chat: {
    all: ["chat"] as const,
    history: ["chat", "history"] as const,
  },
  auth: {
    me: ["auth", "me"] as const,
  },
} as const;
