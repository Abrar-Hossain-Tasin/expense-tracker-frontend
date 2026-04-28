import { format } from "date-fns";

export function toMonthKey(value: Date) {
  return format(value, "yyyy-MM");
}
