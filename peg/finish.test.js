const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { shortBridges } = require("./finish");
test("short bridges reserve holes and leave source untouched", () => {
  const manual = [
    [
      [0, 2],
      [5, 2],
    ],
    [
      [2, 0],
      [2, 4],
    ],
    [
      [0, 1],
      [4, 1],
    ],
    [
      [0, 0],
      [6, 0],
    ],
    [
      [4, 4],
      [5, 5],
    ],
  ].map((points) => ({ points, jump: true }));
  const b = { manual, auto: [], parts: [{ x: 1, y: 1, pins: [[0, 0]] }] };
  assert.deepEqual(shortBridges(b), [0]);
  assert.ok(manual.every((w) => w.jump));
  b.auto.push({
    points: [
      [3, 0],
      [3, 4],
    ],
    jump: false,
  });
  assert.deepEqual(shortBridges(b), [1]);
});
