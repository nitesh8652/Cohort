import { tool } from "langchain";
import { all, create } from "mathjs";
import { z } from "zod";

/** Digits used while calculating. Decimal, so 0.1 + 0.2 is exactly 0.3. */
const PRECISION = 64;

/** Digits shown for results that are not whole numbers; hides rounding in the last ones. */
const SHOWN_DIGITS = 40;

const MAX_LENGTH = 500;

/** Counting functions loop up to their input, so a huge one would block the server. */
const MAX_COUNT = 1000;

/** Largest power of ten a number may reach; exponentials far beyond this take minutes. */
const MAX_EXPONENT = 10_000;

const OPERATORS = new Set([
  "add", "subtract", "multiply", "divide", "pow", "mod", "unaryMinus", "unaryPlus", "unaryPercentage", "factorial",
]);

const COUNTING_FUNCTIONS = ["factorial", "combinations", "permutations"];

const FUNCTIONS = new Set([
  ...COUNTING_FUNCTIONS,
  "sqrt", "cbrt", "nthRoot", "abs", "round", "floor", "ceil", "exp", "log", "log10", "log2",
  "sin", "cos", "tan", "asin", "acos", "atan", "min", "max", "sum", "mean", "median", "gcd", "lcm", "mod", "pow",
]);

const CONSTANTS = new Set(["pi", "e"]);

const math = create(all, { number: "BigNumber", precision: PRECISION });

math.BigNumber.config({ maxE: MAX_EXPONENT, minE: -MAX_EXPONENT });

/** Reject base^exponent when the result would be too large (or small) to compute quickly. */
function assertPowerInRange(base, exponent) {
  const approx = Math.abs(Number(base));
  const digits = approx > 0 && Number.isFinite(approx) ? Math.log10(approx) : math.bignumber(base).e;
  if (Math.abs(digits * Number(exponent)) > MAX_EXPONENT) throw new Error("The result is too large or too small");
}

/** Checks run before the mathjs function (or operator) of the same name. */
const LIMITS = {
  pow: assertPowerInRange,
  exp: (x) => assertPowerInRange(Math.E, x),
  nthRoot: (x, root = 2) => assertPowerInRange(x, 1 / Number(root)),
  ...Object.fromEntries(
    COUNTING_FUNCTIONS.map((name) => [
      name,
      (...args) => {
        if (args.some((arg) => Math.abs(Number(arg)) > MAX_COUNT)) {
          throw new Error(`${name} only supports numbers up to ${MAX_COUNT}`);
        }
      },
    ]),
  ),
};

math.import(
  Object.fromEntries(
    Object.entries(LIMITS).map(([name, check]) => {
      const original = math[name];
      const limited = (...args) => {
        check(...args);
        return original(...args);
      };
      return [name, limited];
    }),
  ),
  { override: true },
);

/** Allow plain arithmetic only: mathjs can also define functions, build huge matrices, and more. */
function assertAllowed(node) {
  const allowed =
    node.isConstantNode ||
    node.isParenthesisNode ||
    (node.isOperatorNode && OPERATORS.has(node.fn)) ||
    (node.isSymbolNode && CONSTANTS.has(node.name)) ||
    (node.isFunctionNode && node.fn.isSymbolNode && FUNCTIONS.has(node.fn.name));
  if (!allowed) throw new Error(`Not supported: ${node.toString()}`);

  // A function's name is a child node too, but was checked above.
  const children = node.isFunctionNode ? node.args : [];
  if (!node.isFunctionNode) node.forEach((child) => children.push(child));
  children.forEach(assertAllowed);
}

function formatResult(value) {
  const isExact = value.isInteger() && value.e < PRECISION;
  const shown = isExact ? value : value.toSignificantDigits(SHOWN_DIGITS);
  return shown.isZero() || (shown.e >= -10 && shown.e < PRECISION) ? shown.toFixed() : shown.toExponential();
}

/**
 * Evaluate an arithmetic expression.
 * @param {string} expression For example `(1200 * 18%) + 50`.
 * @returns {string} The result as a decimal number.
 * @throws {Error} When the expression is invalid, unsupported, or has no finite real result.
 */
export function evaluateExpression(expression) {
  const node = math.parse(expression);
  assertAllowed(node);
  const result = node.evaluate();
  if (!math.isBigNumber(result) || !result.isFinite()) {
    throw new Error("The result is not a finite real number (for example, division by zero)");
  }
  return formatResult(result);
}

export const calculator = tool(({ expression }) => evaluateExpression(expression), {
  name: "calculator",
  description: `Evaluate an arithmetic expression exactly.

Use this for EVERY calculation instead of working it out yourself, even simple
ones: sums, percentages, interest, averages, unit conversions, word problems.
Put the whole calculation in one expression when you can, and never round
numbers before passing them in.

SYNTAX
- Operators: + - * / ^ ! and parentheses. % after a number is a percentage
  (1200 * 18%); use mod(a, b) for remainders.
- 100 + 10% means 110, and 100 - 10% means 90.
- Functions: ${[...FUNCTIONS].join(", ")}
- log(x) is the natural log; log(x, base) and log10(x) are also available.
- Angles are in radians. For degrees write sin(30 * pi / 180).
- Constants: pi, e
- No thousands separators, currency symbols, units, or variables: 120000, not 1,20,000.

RETURNS
The result as a number. If it fails, fix the expression and call it again.`,
  schema: z.object({
    expression: z.string().min(1).max(MAX_LENGTH).describe("The expression, e.g. 50000 * (1 + 8% / 12)^(12 * 5)"),
  }),
});
