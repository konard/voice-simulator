function licenceTokens(expression) {
  return expression
    .replace(/[()]/g, ' $& ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Evaluates an SPDX licence expression against the allow list: `A OR B`
 * passes when one side passes, `A AND B` when both pass, and `AND` binds
 * tighter than `OR`. `A WITH exception` is judged by `A`; a trailing `+`
 * ("or later") is ignored.
 *
 * @param {unknown} expression
 * @param {string[]} allowed
 * @returns {{ok: boolean, reason?: string}}
 */
export function evaluateLicence(expression, allowed) {
  const text = licenceText(expression);
  if (!text) {
    return { ok: false, reason: 'has no licence' };
  }
  const tokens = licenceTokens(text);
  let position = 0;
  const peek = () => tokens[position];
  const isOperator = (token, operator) => token?.toUpperCase() === operator;
  const fail = (why) => {
    throw new Error(why);
  };

  const parsePrimary = () => {
    const token = tokens[position];
    position += 1;
    if (token === undefined) {
      return fail('ends early');
    }
    if (token === '(') {
      const value = parseOr();
      if (tokens[position] !== ')') {
        fail('has an unclosed parenthesis');
      }
      position += 1;
      return value;
    }
    if (token === ')' || ['AND', 'OR', 'WITH'].includes(token.toUpperCase())) {
      return fail(`has "${token}" where a licence was expected`);
    }
    if (isOperator(peek(), 'WITH')) {
      position += 2;
    }
    return allowed.includes(token.replace(/\+$/, ''));
  };
  const parseAnd = () => {
    let value = parsePrimary();
    while (isOperator(peek(), 'AND')) {
      position += 1;
      value = parsePrimary() && value;
    }
    return value;
  };
  const parseOr = () => {
    let value = parseAnd();
    while (isOperator(peek(), 'OR')) {
      position += 1;
      value = parseAnd() || value;
    }
    return value;
  };

  try {
    const ok = parseOr();
    if (position !== tokens.length) {
      fail(`has "${tokens[position]}" after the end of the expression`);
    }
    return ok
      ? { ok: true }
      : { ok: false, reason: `licence "${text}" is not permissive` };
  } catch (error) {
    return {
      ok: false,
      reason: `licence "${text}" is not an SPDX expression: it ${error.message}`,
    };
  }
}

/** Accepts the old `{type}` object and `licenses` array forms as well. */
function licenceText(value) {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (Array.isArray(value)) {
    const parts = value.map(licenceText).filter(Boolean);
    return parts.length > 1
      ? parts.map((part) => `(${part})`).join(' OR ')
      : (parts[0] ?? '');
  }
  if (value && typeof value === 'object' && typeof value.type === 'string') {
    return value.type.trim();
  }
  return '';
}
