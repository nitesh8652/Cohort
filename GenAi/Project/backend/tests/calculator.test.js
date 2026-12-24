import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateExpression } from "../src/services/ai/calculator.tool.js";

describe("calculator", () => {
  const correct = {
    "0.1 + 0.2": "0.3",
    "2 + 3 * 4": "14",
    "2^3^2": "512",
    "-2^2": "-4",
    "1/3*3": "1",
    "1200 * 18%": "216",
    "100 + 10%": "110",
    "100 - 10%": "90",
    "mod(17, 5)": "2",
    "round(2.345, 2)": "2.35",
    "sin(30 * pi / 180)": "0.5",
    "log(8, 2)": "3",
    "20!": "2432902008176640000",
    "combinations(52, 5)": "2598960",
    "987654321987 * 123456789123": String(987654321987n * 123456789123n),
  };
  for (const [expression, expected] of Object.entries(correct)) {
    it(`${expression} = ${expected}`, () => assert.equal(evaluateExpression(expression), expected));
  }

  for (const expression of ["1/0", "0/0", "sqrt(-1)", "1,200 * 3", "5 kg", "2 +"]) {
    it(`gives an error, not a wrong answer, for ${expression}`, () => assert.throws(() => evaluateExpression(expression)));
  }

  // The model can be influenced by web pages, so only arithmetic may run.
  for (const expression of ["f(x) = x", "a = 1", "import({})", "ones(9999, 9999)", "1:1e9", "[1, 2]", "1; 2", '"x"']) {
    it(`refuses anything but arithmetic: ${expression}`, () => assert.throws(() => evaluateExpression(expression)));
  }

  // Each of these would otherwise block the server for a long time.
  for (const expression of ["exp(1e15)", "1.000001^1e15", "9^9^9^9^9", "1e9!", "combinations(1e9, 5e8)", "nthRoot(5, 1e-15)"]) {
    it(`refuses calculations that are too large: ${expression}`, () =>
      assert.throws(() => evaluateExpression(expression), /too large|only supports numbers up to/));
  }
});
