// Pure logistics rules throw this; server code maps it to an API error (409 unless stated).
export class LogisticsRuleError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}
export function rule(condition: unknown, code: string, message: string): asserts condition {
  if (!condition) throw new LogisticsRuleError(code, message);
}
