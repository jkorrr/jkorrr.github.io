import assert from "node:assert/strict";
import test from "node:test";
import { decide } from "../src/backpressure.ts";

const snapshot = {
  ready: 4, ages: [], period: 50, untilRequest: 10, state: "training",
  p90: 55, median: 33, rejected: 0,
};

test("the safety margin changes the worked example", () => {
  const now = decide(snapshot);
  assert.equal(now.due, 60);
  assert.equal(now.slots, 4);
  assert.equal(now.slack.toFixed(1), "-0.5");
  const fast = decide({...snapshot, p90: 15, median: 9});
  assert.equal(fast.wake, 43.5);
  assert.equal(fast.slots, 0);
});

test("in-flight work can cover a batch but cannot count twice", () => {
  const full = decide({...snapshot, ages: [4, 3, 2, 1]});
  assert.equal(full.due, 110);
  assert.equal(full.needed, 4);
  const early = decide({...snapshot, ages: [60, 3, 2, 1]});
  assert.equal(early.wake.toFixed(1), "0.5");
  const late = decide({...snapshot, ages: [61, 3, 2, 1]});
  assert.equal(late.due, 60);
  assert.equal(late.overdue, 1);
  assert.equal(late.slots, 1);
});

test("rejections add a retry allowance and increase the number of starts", () => {
  const result = decide({...snapshot, ages: [2, 1], rejected: 4});
  assert.equal(result.p, 29/33);
  assert.equal(result.lead, 93.5);
  assert.equal(result.slots, 3);
  assert.equal(decide({...snapshot, ages: [2, 1], rejected: 32}).slots, 4);
});

test("cold starts and blocked trainers use free slots within both limits", () => {
  assert.equal(decide({...snapshot, state: "cold", ready: 3, ages: [3, 2]}).slots, 4);
  assert.equal(decide({...snapshot, state: "cold"}).slots, 0);
  assert.equal(decide({...snapshot, state: "collecting", ready: 2, ages: [3, 2]}).slots, 4);
  assert.equal(decide({...snapshot, ages: [6, 5, 4, 3, 2, 1]}).reason, "full");
  assert.equal(decide({...snapshot, ready: 8, ages: [4, 3, 2, 1]}).reason, "full");
});
