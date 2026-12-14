// The forms, with the rules the C# DataAnnotations carried. The messages the
// reader sees come from I18n, so a failed form reads in the language of the page.
import { t } from "./i18n";
import type { Lang } from "./i18n";

export type FieldProblem = { field: string; missing: boolean };

export const REQUIRED = "err_required";
export const INVALID = "err_invalid";

export function requiredText(value: FormDataEntryValue | null): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export function trimmed(form: FormData, name: string): string {
  return text(form, name).trim();
}

export function optional(form: FormData, name: string): string | null {
  const value = text(form, name).trim();
  return value.length === 0 ? null : value;
}

export function requiredField(form: FormData, name: string, problems: FieldProblem[]): void {
  if (!requiredText(form.get(name))) problems.push({ field: name, missing: true });
}

export function maxLength(
  form: FormData,
  name: string,
  limit: number,
  problems: FieldProblem[],
): void {
  const value = text(form, name);
  if (value.length > limit) problems.push({ field: name, missing: false });
}

export function integerRange(
  form: FormData,
  name: string,
  min: number,
  max: number,
  problems: FieldProblem[],
): number | null {
  const raw = trimmed(form, name);
  if (raw.length === 0) {
    problems.push({ field: name, missing: true });
    return null;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    problems.push({ field: name, missing: false });
    return null;
  }
  return value;
}

/** A required date or timestamp from an input of type date / datetime-local. */
export function requiredMoment(form: FormData, name: string, problems: FieldProblem[]): string | null {
  const raw = trimmed(form, name);
  if (raw.length === 0) {
    problems.push({ field: name, missing: true });
    return null;
  }
  const normalised = raw.replace("T", " ");
  if (!/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(normalised)) {
    problems.push({ field: name, missing: false });
    return null;
  }
  return normalised;
}

/** "Not saved: Court: This field is required." - the shape the forms always gave. */
export function formErrors(lang: Lang, problems: FieldProblem[]): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const problem of problems) {
    const key = problem.field === "Days" ? "days_field" : problem.field;
    const name = `${problem.field}:${problem.missing}`;
    if (seen.has(name)) continue;
    seen.add(name);
    const label = t(lang, key) === key ? problem.field : t(lang, key);
    const message = t(lang, problem.missing ? REQUIRED : INVALID);
    parts.push(`${label}: ${message}`);
  }
  return parts.join("; ");
}
