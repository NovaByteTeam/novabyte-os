'use strict';

// os.arithmetic — sandboxed arithmetic expression evaluation.
//
// Extracted verbatim from js/core/utils/base-utils.js. Evaluates a string
// containing + - * / % and parentheses without ever calling eval or
// new Function. Throws ArithmeticError on any parse or runtime failure.

// Structured error type for the arithmetic evaluator. Callers can use
// `err instanceof ArithmeticError` (or the cross-realm-safe `Error.isError`
// plus name check) to distinguish parse failures from other thrown errors.
class ArithmeticError extends Error {
  constructor(message, { position, input } = {}) {
    super(message);
    this.name = 'ArithmeticError';
    if (position !== undefined) this.position = position;
    if (input !== undefined) this.input = input;
  }
}

// Evaluate a string containing + - * / % and parentheses without ever
// calling eval or new Function. Throws ArithmeticError on any parse or
// runtime failure (unbalanced parens, divide-by-zero producing Infinity,
// input too long, nesting too deep).
function safeEvaluateArithmetic(input) {
  if (input == null) {
    throw new ArithmeticError('Input is required');
  }
  const source = String(input).replace(/\s+/g, '');
  if (source.length === 0) {
    throw new ArithmeticError('Empty expression', { input: String(input) });
  }
  if (source.length > 10000) {
    throw new ArithmeticError('Expression too long (max 10000 chars)', { input: String(input) });
  }

  let pos = 0;
  let depth = 0;
  const MAX_DEPTH = 200;

  function consume(ch) {
    if (source[pos] === ch) {
      pos += 1;
      return true;
    }
    return false;
  }

  function parseNumber() {
    const start = pos;
    let sawDigit = false;
    let sawDot = false;
    while (pos < source.length) {
      const ch = source[pos];
      if (ch >= '0' && ch <= '9') {
        sawDigit = true;
        pos += 1;
      } else if (ch === '.' && !sawDot) {
        sawDot = true;
        pos += 1;
      } else {
        break;
      }
    }
    if (!sawDigit) {
      throw new ArithmeticError('Expected number', { position: pos, input: source });
    }
    return Number(source.slice(start, pos));
  }

  function parsePrimary() {
    depth += 1;
    if (depth > MAX_DEPTH) {
      throw new ArithmeticError('Expression nested too deeply', { position: pos, input: source });
    }
    try {
      // Iterate unary +/- instead of recursing so that arbitrarily long
      // chains like "+++++++1" do not blow the stack.
      let sign = 1;
      for (;;) {
        if (consume('+')) continue;
        if (consume('-')) { sign = -sign; continue; }
        break;
      }
      if (consume('(')) {
        const value = parseAddSub();
        if (!consume(')')) {
          throw new ArithmeticError('Expected )', { position: pos, input: source });
        }
        return sign * value;
      }
      return sign * parseNumber();
    } finally {
      depth -= 1;
    }
  }

  function parseMulDiv() {
    let left = parsePrimary();
    while (pos < source.length) {
      if (consume('*')) {
        left *= parsePrimary();
      } else if (consume('/')) {
        left /= parsePrimary();
      } else if (consume('%')) {
        left %= parsePrimary();
      } else {
        break;
      }
    }
    return left;
  }

  function parseAddSub() {
    let left = parseMulDiv();
    while (pos < source.length) {
      if (consume('+')) {
        left += parseMulDiv();
      } else if (consume('-')) {
        left -= parseMulDiv();
      } else {
        break;
      }
    }
    return left;
  }

  const value = parseAddSub();
  if (pos !== source.length) {
    throw new ArithmeticError('Unexpected trailing token', { position: pos, input: source });
  }
  if (!Number.isFinite(value)) {
    throw new ArithmeticError('Result is not finite (divide by zero?)', { input: source });
  }
  return value;
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.ArithmeticError = ArithmeticError;
  window.safeEvaluateArithmetic = safeEvaluateArithmetic;
} else if (typeof globalThis !== 'undefined') {
  globalThis.ArithmeticError = ArithmeticError;
  globalThis.safeEvaluateArithmetic = safeEvaluateArithmetic;
}

export { ArithmeticError, safeEvaluateArithmetic };
