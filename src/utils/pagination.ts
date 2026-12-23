export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  [key: string]: unknown;
}

export function normalizePagination(
  pageValue?: number,
  limitValue?: number,
  options: { defaultPage?: number; defaultLimit?: number; maxLimit?: number } = {}
): { page: number; limit: number; skip: number } {
  const defaultPage = options.defaultPage ?? 1;
  const defaultLimit = options.defaultLimit ?? 12;
  const maxLimit = options.maxLimit ?? 50;

  const parsedPage =
    typeof pageValue === "number" && Number.isFinite(pageValue)
      ? Math.floor(pageValue)
      : defaultPage;
  const parsedLimit =
    typeof limitValue === "number" && Number.isFinite(limitValue)
      ? Math.floor(limitValue)
      : defaultLimit;

  const page = Math.max(1, parsedPage);
  const limit = Math.min(maxLimit, Math.max(1, parsedLimit));

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

export function buildPaginationMeta(
  page: number,
  limit: number,
  total: number
): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
