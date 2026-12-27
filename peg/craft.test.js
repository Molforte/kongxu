const { test } = require("node:test"),
  assert = require("node:assert/strict");
require("./route");
const { planCraft, checkRules, stats } = require("./craft");
const board = () => ({
  w: 11,
  h: 8,
  rules: { board: 0, side: 0, goal: 0, tin: true },
  manual: [],
  auto: [],
  parts: [
    [1, 1],
    [2, 1],
    [8, 1],
    [2, 4],
    [3, 4],
    [4, 4],
  ].map(([x, y], i) => ({
    id: "P" + i,
    x,
    y,
    pins: [[0, 0]],
    nets: [i === 4 ? "other" : "A"],
  })),
});
test("easy routing limits exposed spans and connects pins", () => {
  const q = board();
  q.auto = planCraft(q);
  assert.equal(stats(q).long, 0);
  assert.ok(stats(q).tin);
  assert.deepEqual(routeBoard({ ...q, manual: q.auto }), []);
  q.rules.tin = false;
  assert.equal(stats(q).tin, 0);
});
test("only plated boards permit electrical layer changes", () => {
  const q = board();
  q.rules.side = 2;
  assert.throws(() => checkRules(q));
  q.rules.board = 2;
  assert.throws(() => checkRules(q));
  q.rules.board = 1;
  checkRules(q);
  q.rules.side = 0;
  q.auto = [
    {
      top: [
        [1, 2],
        [1, 5],
      ],
    },
  ];
  assert.throws(() => checkRules(q));
});
