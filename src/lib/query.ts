import type { PostgrestError } from '@supabase/supabase-js';
// Rebuild the ordered query per page so Supabase's row cap never truncates totals.
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: PostgrestError | null }>): Promise<T[]> {
  const result: T[] = [];
  for (let from = 0; ;) {
    const { data, error } = await page(from, from + 499);
    if (error) throw new Error(error.message);
    result.push(...(data ?? []) as T[]);
    if (!data?.length) return result;
    from += data.length;
  }
}
