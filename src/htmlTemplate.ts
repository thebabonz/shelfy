/**
 * Fills `{{NAME}}` placeholders in one pass, inserting values literally: "$&" has
 * no special meaning and placeholders inside a value are not expanded.
 */
export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/{{(\w+)}}/g, (placeholder, name: string) => values[name] ?? placeholder);
}

/** JSON that is safe inside a script element, where "</script>" would end it. */
export function toScriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
