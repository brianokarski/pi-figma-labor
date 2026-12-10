// The extension only needs StringEnum from pi-ai: a string schema with an enum.
import { Type } from "@sinclair/typebox";
export function StringEnum<T extends readonly string[]>(values: T, options: Record<string, unknown> = {}) {
  return Type.Unsafe<T[number]>({ type: "string", enum: [...values], ...options });
}
