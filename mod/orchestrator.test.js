import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, chmodSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readyIssues, repoOfFolder, ALL_PRODUCTS, isAllProducts, repoLabel, parseWorktrees, sweepCandidates, worktreeSlug, issueSpaces, issuesWithSpaces, colorFor, SPACE_COLORS, direnvLaunchArgv } from "./orchestrator.js";

const ME = "me";
const issue = (identifier, fields = {}) => ({
  identifier, title: identifier, stateType: "unstarted", assigneeId: ME, blockedBy: [], priority: 0, sortOrder: 0,
  milestone: null, ...fields,
});
const milestone = (name, sortOrder = 0) => ({ id: name, name, sortOrder });

test("ready issues are the issues the filter found that have no space yet", () => {
  const issues = [issue("CAL-1"), issue("CAL-5"), issue("CAL-6", { assigneeId: null })];
  const ready = readyIssues(issues, { withSpaces: new Set(["CAL-5"]), viewerId: ME });
  assert.deepEqual(ready.map((i) => i.identifier), ["CAL-1", "CAL-6"]);
});

test("my issues start before unassigned ones, and those before other people's", () => {
  const issues = [
    issue("theirs", { assigneeId: "ann", priority: 1 }),
    issue("unassigned-urgent", { assigneeId: null, priority: 1 }),
    issue("mine-low", { priority: 4 }),
    issue("mine-urgent", { priority: 1 }),
  ];
  assert.deepEqual(readyIssues(issues, { withSpaces: new Set(), viewerId: ME }).map((i) => i.identifier),
    ["mine-urgent", "mine-low", "unassigned-urgent", "theirs"]);
});

test("order: numbered milestones, unnumbered, none; then priority; then Linear order", () => {
  const issues = [
    issue("none"),
    issue("unnumbered", { milestone: milestone("Polish", 1) }),
    issue("m10", { milestone: milestone("10. Later") }),
    issue("m2-low", { milestone: milestone("2. Feed"), priority: 4 }),
    issue("m2-nopriority", { milestone: milestone("2. Feed"), priority: 0 }),
    issue("m2-urgent-second", { milestone: milestone("2. Feed"), priority: 1, sortOrder: 5 }),
    issue("m2-urgent-first", { milestone: milestone("2. Feed"), priority: 1, sortOrder: -5 }),
  ];
  assert.deepEqual(readyIssues(issues, { withSpaces: new Set() }).map((i) => i.identifier),
    ["m2-urgent-first", "m2-urgent-second", "m2-low", "m2-nopriority", "m10", "unnumbered", "none"]);
});

test("parses git worktree list", () => {
  const porcelain = "worktree /code/calendar\nHEAD abc\nbranch refs/heads/main\n\nworktree /w/calendar/x\nHEAD def\nbranch refs/heads/dev/cal-1-x\n\nworktree /w/calendar/home\nHEAD 123\ndetached\n";
  assert.deepEqual(parseWorktrees(porcelain), [
    { path: "/code/calendar", branch: "main" },
    { path: "/w/calendar/x", branch: "dev/cal-1-x" },
    { path: "/w/calendar/home", branch: null },
  ]);
});

test("worktree slug follows Herdr's convention", () => {
  assert.equal(worktreeSlug("dev/cal-123-fix feed!"), "dev-cal-123-fix-feed");
});

// The space a start opened, after its agent exited and closed the issue tab, with a shell tab left open.
const afterAgentExited = { name: "CAL-1 Fix the feed", named: true, tabs: [{ name: "1", named: false }] };

test("issue spaces are named spaces that start with an issue ID", () => {
  const spaces = [
    { name: "CAL-1 Fix the feed", named: true, tabs: [{ name: "CAL-1", named: true }] },
    { name: "calendar", named: false, tabs: [{ name: "CAL-2", named: true }] },
    { name: "CAL-3", named: false, tabs: [] },
  ];
  assert.deepEqual(issueSpaces(spaces).map((s) => s.ident), ["CAL-1"]);
});

test("an issue space holds its slot after its issue tab closes", () => {
  assert.deepEqual(issueSpaces([afterAgentExited]).map((s) => s.ident), ["CAL-1"]);
});

test("an issue has a space when a space or a tab in any space is named after it", () => {
  const spaces = [afterAgentExited, { name: "calendar", named: false, tabs: [{ name: "CAL-2", named: true }, { name: "CAL-9", named: false }] }];
  assert.deepEqual([...issuesWithSpaces(spaces)].sort(), ["CAL-1", "CAL-2"]);
});

test("sweep candidates are unused linked worktrees on a branch under the root", () => {
  const root = "/h/.herdr/worktrees";
  const porcelain = [
    "worktree /code/cal\nHEAD a\nbranch refs/heads/main",
    `worktree ${root}/cal/done\nHEAD b\nbranch refs/heads/done`,
    `worktree ${root}/cal/open-tab\nHEAD c\nbranch refs/heads/open-tab`,
    `worktree ${root}/cal/project\nHEAD d\ndetached`,
    "worktree /elsewhere/cal-x\nHEAD e\nbranch refs/heads/x",
    `worktree ${root}/cal/done-2\nHEAD f\nbranch refs/heads/done-2`,
  ].join("\n\n");
  const openFolders = [`${root}/cal/open-tab/app/models`, `${root}/cal/done-2-other`];
  assert.deepEqual(sweepCandidates(porcelain, { root, openFolders }).map((w) => w.branch), ["done", "done-2"]);
});

test("a project keeps its color, and a new one gets the least used color", () => {
  const active = new Set(["a", "b"]);
  assert.equal(colorFor("a", { a: "ansi4" }, active), "ansi4");
  assert.equal(colorFor("c", { a: SPACE_COLORS[0], b: SPACE_COLORS[1] }, active), SPACE_COLORS[2]);
  assert.equal(colorFor("c", { a: SPACE_COLORS[0], old: SPACE_COLORS[1] }, active), SPACE_COLORS[1], "inactive projects free their color");
  const all = Object.fromEntries(SPACE_COLORS.map((c, i) => [`p${i}`, c]));
  const allActive = new Set(Object.keys(all));
  assert.equal(colorFor("new", { ...all, p0b: SPACE_COLORS[0] }, new Set([...allActive, "p0b"])), SPACE_COLORS[1]);
});

test("the repo of an issue space's folder", () => {
  assert.equal(repoOfFolder("/Users/n/.herdr/worktrees/calendar/killin-cal-1-fix"), "calendar");
  assert.equal(repoOfFolder("/home/ec2-user/Code/ChurchCenterApp"), "ChurchCenterApp");
  assert.equal(repoOfFolder("/home/ec2-user/Code/calendar/"), "calendar");
  assert.equal(repoOfFolder(null), null);
});

test("a space in the code folder runs on all products", () => {
  assert.equal(repoOfFolder("/Users/n/Code", ["Code"]), ALL_PRODUCTS);
  assert.equal(repoOfFolder("/home/ec2-user/Code/", ["Code"]), ALL_PRODUCTS);
  assert.equal(repoOfFolder("/Users/n/Code/calendar", ["Code"]), "calendar");
  assert.equal(repoOfFolder("/Users/n/.herdr/worktrees/calendar/b", ["Code"]), "calendar");
  assert.equal(repoOfFolder("/Users/n/Code"), "Code", "with no code folders given, the folder is a repo");
  assert.equal(repoLabel(ALL_PRODUCTS), "All products");
  assert.equal(repoLabel("calendar"), "calendar");
  assert.equal(isAllProducts("calendar"), false);
});


// A fake direnv that logs each call; `exec . true` is the allowed check, and FAKE_BLOCKED fails it.
function launchIn({ envrc = true, direnv = true, blocked = false, allow = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "direnv-launch-")), bin = join(dir, "bin"), log = join(dir, "log");
  mkdirSync(bin);
  if (envrc) writeFileSync(join(dir, ".envrc"), "");
  if (direnv) {
    writeFileSync(join(bin, "direnv"), [
      "#!/bin/sh",
      `echo "$*" >> ${JSON.stringify(log)}`,
      'if [ "$1" = exec ] && [ "$3" = true ]; then [ -z "$FAKE_BLOCKED" ]; exit; fi',
      'if [ "$1" = exec ]; then shift 2; LOADED=yes exec "$@"; fi',
    ].join("\n"));
    chmodSync(join(bin, "direnv"), 0o755);
  }
  const [cmd, ...args] = direnvLaunchArgv(["sh", "-c", 'echo "agent LOADED=${LOADED:-no}"'], { allow });
  const out = execFileSync(cmd, args, { cwd: dir, encoding: "utf8", env: { PATH: `${bin}:/usr/bin:/bin`, ...(blocked ? { FAKE_BLOCKED: "1" } : {}) } });
  return { out: out.trim(), calls: existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [] };
}

test("an agent in a folder with an allowed .envrc starts inside direnv exec", () => {
  assert.equal(launchIn().out, "agent LOADED=yes");
});

test("an agent starts without direnv when the .envrc is blocked, so the agent still runs", () => {
  assert.equal(launchIn({ blocked: true }).out, "agent LOADED=no");
});

test("an agent starts without direnv when the folder has no .envrc or direnv is not installed", () => {
  assert.deepEqual(launchIn({ envrc: false }), { out: "agent LOADED=no", calls: [] });
  assert.equal(launchIn({ direnv: false }).out, "agent LOADED=no");
});

test("a new worktree's .envrc is allowed before the agent starts", () => {
  assert.equal(launchIn({ allow: true }).calls[0], "allow .");
  assert.ok(!launchIn().calls.includes("allow ."));
});
