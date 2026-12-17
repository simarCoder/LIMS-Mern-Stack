/**
 * Format a Date to 'YYYY-MM-DD'
 */
export function toISODate(d) {
  if (!d) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isSameMonth(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

const RANGE_MATCHERS = {
  today: (itemDate, now) => toISODate(itemDate) === toISODate(now),
  yesterday: (itemDate, now) => {
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    return toISODate(itemDate) === toISODate(yesterday);
  },
  this_month: (itemDate, now) => isSameMonth(itemDate, now),
  last_month: (itemDate, now) =>
    isSameMonth(itemDate, new Date(now.getFullYear(), now.getMonth() - 1, 1)),
  custom: (itemDate, _now, range) => {
    const itemISO = toISODate(itemDate);
    if (range.fromDate && itemISO < range.fromDate) return false;
    if (range.toDate && itemISO > range.toDate) return false;
    return true;
  },
};

/**
 * Helper to check if a date string falls inside the chosen filter range.
 */
export function isDateWithinRange(dateStr, range) {
  if (!range || range.type === "all") return true;
  if (!dateStr) return false;

  const itemDate = new Date(dateStr);
  if (Number.isNaN(itemDate.getTime())) return false;

  const matcher = RANGE_MATCHERS[range.type];
  return matcher ? matcher(itemDate, new Date(), range) : true;
}
