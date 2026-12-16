import { test } from "node:test";
import assert from "node:assert/strict";
import { timeLabel, parseSchedule, scheduleToConfig, inSchedule, nextStart, daysLabel, scheduleLabel, startLabel, stepTime, toggleDay } from "./schedule.js";

// 2026-12-14 is a Monday. Dates are local, as the schedule is.
const at = (day, hh, mm = 0) => new Date(2026, 11, 14 + day, hh, mm);
const weekdays = parseSchedule({ days: ["mon", "tue", "wed", "thu", "fri"], start: "08:00", end: "18:00" });

test("no schedule means always", () => {
  assert.equal(parseSchedule(undefined), null);
  assert.equal(parseSchedule([]), null);
  assert.equal(inSchedule(null, at(5, 3)), true);
  assert.equal(nextStart(null), null);
  assert.equal(scheduleLabel(null), "Always");
});

test("parses and writes back the file's form", () => {
  assert.deepEqual(weekdays, { days: [1, 2, 3, 4, 5], start: 480, end: 1080 });
  assert.deepEqual(scheduleToConfig(weekdays), { days: ["mon", "tue", "wed", "thu", "fri"], start: "08:00", end: "18:00" });
  assert.deepEqual(parseSchedule({ days: ["Sunday", "bad", "SAT"], start: "7:30", end: "25:00" }), { days: [0, 6], start: 450, end: 1080 });
  assert.deepEqual(parseSchedule({}).days, [1, 2, 3, 4, 5]);
});

test("a daytime window holds its days and hours only", () => {
  assert.equal(inSchedule(weekdays, at(0, 8)), true);
  assert.equal(inSchedule(weekdays, at(0, 17, 59)), true);
  assert.equal(inSchedule(weekdays, at(0, 18)), false);
  assert.equal(inSchedule(weekdays, at(0, 7, 59)), false);
  assert.equal(inSchedule(weekdays, at(5, 12)), false); // Saturday
});

test("a window past midnight belongs to the day it starts on", () => {
  const nights = parseSchedule({ days: ["fri"], start: "22:00", end: "06:00" });
  assert.equal(inSchedule(nights, at(4, 23)), true); // Friday night
  assert.equal(inSchedule(nights, at(5, 5)), true); // Saturday morning
  assert.equal(inSchedule(nights, at(5, 6)), false);
  assert.equal(inSchedule(nights, at(3, 23)), false); // Thursday night
  assert.equal(inSchedule(nights, at(4, 5)), false); // Friday morning
});

test("the same start and end is the whole day", () => {
  const allDay = parseSchedule({ days: ["sat"], start: "00:00", end: "00:00" });
  assert.equal(inSchedule(allDay, at(5, 0)), true);
  assert.equal(inSchedule(allDay, at(5, 23, 59)), true);
  assert.equal(inSchedule(allDay, at(6, 0)), false);
  assert.equal(scheduleLabel(allDay), "Sat, all day");
});

test("no days never polls", () => {
  const none = parseSchedule({ days: [] });
  assert.equal(inSchedule(none, at(0, 12)), false);
  assert.equal(nextStart(none, at(0, 12)), null);
});

test("the next start", () => {
  assert.deepEqual(nextStart(weekdays, at(0, 7)), at(0, 8));
  assert.deepEqual(nextStart(weekdays, at(0, 9)), at(1, 8));
  assert.deepEqual(nextStart(weekdays, at(4, 19)), at(7, 8)); // Friday evening to Monday
  assert.equal(startLabel(at(0, 8), at(0, 7)), "8 AM");
  assert.equal(startLabel(at(7, 8), at(4, 19)), "Mon 8 AM");
});

test("labels", () => {
  assert.equal(scheduleLabel(weekdays), "Mon–Fri, 8 AM–6 PM");
  assert.equal(daysLabel([1, 3, 5]), "Mon, Wed, Fri");
  assert.equal(daysLabel([0, 1, 2, 3, 4, 5, 6]), "Every day");
  assert.equal(daysLabel([6, 0]), "Sat, Sun");
  assert.equal(daysLabel([]), "No days");
});

test("steps and toggles", () => {
  assert.equal(stepTime(480, 1), 510);
  assert.equal(stepTime(0, -1), 1410);
  assert.equal(stepTime(1410, 1), 0);
  assert.deepEqual(toggleDay([1, 5], 3), [1, 3, 5]);
  assert.deepEqual(toggleDay([1, 3, 5], 3), [1, 5]);
});

test("times read in 12 hours", () => {
  assert.equal(timeLabel(0), "12 AM");
  assert.equal(timeLabel(8 * 60 + 30), "8:30 AM");
  assert.equal(timeLabel(12 * 60), "12 PM");
  assert.equal(timeLabel(18 * 60), "6 PM");
  assert.equal(timeLabel(23 * 60 + 30), "11:30 PM");
});
