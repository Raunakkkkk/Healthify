import { z } from "zod";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/**
 * Query parameters for every list endpoint. Requirement D3 of the assignment is
 * "support pagination in all list APIs", so this schema is shared rather than
 * re-declared per route — a route that forgets pagination becomes visible.
 *
 * `z.coerce.number()` turns `?page=abc` into NaN, which then fails `.int()` and
 * surfaces as a 400. The original implementation ran `parseInt` with no guard,
 * so NaN flowed into the skip calculation and silently returned nonsense.
 */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

/** The one envelope every list endpoint returns. */
export interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export function buildPage<T>(items: T[], total: number, query: PaginationQuery): Page<T> {
  return {
    items,
    page: query.page,
    page_size: query.page_size,
    total,
    // A zero-row result is one empty page, not zero pages — otherwise a client
    // paging through results sees `page 1 of 0` and has to special-case it.
    total_pages: total === 0 ? 1 : Math.ceil(total / query.page_size),
  };
}

export function pageOffset(query: PaginationQuery): number {
  return (query.page - 1) * query.page_size;
}
