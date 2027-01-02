import { ID_PATTERN } from "./address.ts";

/** Checks for values that any peer may have written. */
export const whole = (value: unknown, min: number, max: number): value is number => Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
export const isId = (value: unknown): value is string => typeof value === "string" && ID_PATTERN.test(value);
export const fieldsOf = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});
/** The values of a list, or nothing when it is no list or too long. */
export const listOf = (value: unknown, most: number): unknown[] => (Array.isArray(value) && value.length <= most ? value : []);
