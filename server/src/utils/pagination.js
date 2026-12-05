export function parsePagination(queryObj = {}, defaultLimit = 12, maxLimit = 48) {
  const rawPage = Number(queryObj.page);
  const rawLimit = Number(queryObj.limit);
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit =
    Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  const offset = (page - 1) * limit;

  return {
    page,
    limit,
    offset,
    meta(total, extra = {}) {
      const totalNum = Number(total) || 0;
      return {
        page,
        limit,
        total: totalNum,
        totalPages: Math.max(1, Math.ceil(totalNum / limit)),
        ...extra,
      };
    },
  };
}
