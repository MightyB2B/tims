import { sql, type AnyColumn, type SQL } from "drizzle-orm";
import { containsPattern } from "@/lib/search-query";

/** `col LIKE '%text%'`, with %, _ and ! in the text matched literally. Always a bound parameter. */
export function contains(col: AnyColumn | SQL, text: string): SQL {
  return sql`${col} like ${containsPattern(text)} escape '!'`;
}
