/**
 * Safe recursive-descent mathematical expression evaluator (zero eval / zero Function).
 * Supports +, -, *, /, ^, unary -, parentheses, variable x, constants pi/e,
 * and functions: sin, cos, tan, sqrt, abs, log, ln, exp.
 */

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'lparen' }
  | { kind: 'rparen' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = expr.replace(/\s+/g, '').toLowerCase();
  while (i < s.length) {
    const ch = s[i];
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let j = i;
      while (j < s.length && ((s[j] >= '0' && s[j] <= '9') || s[j] === '.')) j++;
      const num = Number(s.slice(i, j));
      if (!Number.isFinite(num)) throw new Error('Invalid number');
      tokens.push({ kind: 'num', value: num });
      i = j;
    } else if (ch >= 'a' && ch <= 'z') {
      let j = i;
      while (j < s.length && s[j] >= 'a' && s[j] <= 'z') j++;
      tokens.push({ kind: 'ident', value: s.slice(i, j) });
      i = j;
    } else if ('+-*/^'.includes(ch)) {
      tokens.push({ kind: 'op', value: ch });
      i++;
    } else if (ch === '(') {
      tokens.push({ kind: 'lparen' });
      i++;
    } else if (ch === ')') {
      tokens.push({ kind: 'rparen' });
      i++;
    } else {
      throw new Error(`Unsupported character "${ch}"`);
    }
  }
  return tokens;
}

export function evaluateSafeMath(expression: string, xVal: number): number {
  const tokens = tokenize(expression);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpr(): number {
    let left = parseTerm();
    while (peek()?.kind === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek()?.kind === 'op' && (peek() as { value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parsePower();
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (peek()?.kind === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.kind === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      return -parseUnary();
    }
    if (peek()?.kind === 'op' && (peek() as { value: string }).value === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const t = peek();
    if (!t) throw new Error('Unexpected end of expression');
    if (t.kind === 'num') {
      consume();
      return t.value;
    }
    if (t.kind === 'lparen') {
      consume();
      const val = parseExpr();
      if (peek()?.kind !== 'rparen') throw new Error('Missing closing parenthesis');
      consume();
      return val;
    }
    if (t.kind === 'ident') {
      consume();
      if (t.value === 'x') return xVal;
      if (t.value === 'pi') return Math.PI;
      if (t.value === 'e') return Math.E;
      if (peek()?.kind === 'lparen') {
        consume();
        const arg = parseExpr();
        if (peek()?.kind !== 'rparen') throw new Error('Missing closing parenthesis');
        consume();
        switch (t.value) {
          case 'sin':
            return Math.sin(arg);
          case 'cos':
            return Math.cos(arg);
          case 'tan':
            return Math.tan(arg);
          case 'sqrt':
            return Math.sqrt(arg);
          case 'abs':
            return Math.abs(arg);
          case 'log':
            return Math.log10(arg);
          case 'ln':
            return Math.log(arg);
          case 'exp':
            return Math.exp(arg);
          default:
            throw new Error(`Unknown function "${t.value}"`);
        }
      }
      throw new Error(`Unknown symbol "${t.value}"`);
    }
    throw new Error('Syntax error');
  }

  const result = parseExpr();
  if (pos < tokens.length) throw new Error('Unexpected trailing token');
  return result;
}
