import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { projectDirName, backupScript, restoreScript, sessionFrom, canResume, resumeArgv } from "./transcripts.js";

const ID = "0b6e1f4c-5d2a-4c7e-9f3b-2a1d8e7c6b5a";
const OTHER = "1c7f2a5d-6e3b-4d8f-8a4c-3b2e9f8d7c6b";

// The scripts run here with machine null, in a home folder of their own.
function sandbox() {
  const home = mkdtempSync(join(tmpdir(), "lq-transcripts-"));
  const sh = (script) => execFileSync("bash", ["-c", script], { env: { ...process.env, HOME: home }, encoding: "utf8" });
  return { home, sh, projects: join(home, ".claude", "projects") };
}

function transcript(projects, folder, id, text) {
  const dir = join(projects, projectDirName(folder));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${id}.jsonl`), text);
  return join(dir, `${id}.jsonl`);
}

test("projectDirName changes each character that is not a letter or digit to -", () => {
  assert.equal(projectDirName("/home/ec2-user/Code/calendar"), "-home-ec2-user-Code-calendar");
  assert.equal(projectDirName("/Users/a/.herdr/worktrees/x"), "-Users-a--herdr-worktrees-x");
});

test("a backup copies the transcript in chunks, then only the new bytes", () => {
  const { home, sh, projects } = sandbox();
  const dest = join(home, "backup");
  const file = transcript(projects, "/w/calendar", ID, "line one\nline two\n");
  assert.equal(sh(backupScript({ project: "*", dest, chunk: 5 })).trim(), `${ID} 18`);
  assert.equal(readFileSync(join(dest, `${ID}.jsonl`), "utf8"), "line one\nline two\n");
  appendFileSync(file, "line three\n");
  assert.equal(sh(backupScript({ project: "*", dest, chunk: 5 })).trim(), `${ID} 29`);
  assert.equal(readFileSync(join(dest, `${ID}.jsonl`), "utf8"), "line one\nline two\nline three\n");
  assert.equal(existsSync(join(dest, ".part")), false);
});

test("a backup starts again when the source is smaller than the backup", () => {
  const { home, sh, projects } = sandbox();
  const dest = join(home, "backup");
  const file = transcript(projects, "/w/calendar", ID, "a long first version\n");
  sh(backupScript({ project: "*", dest }));
  writeFileSync(file, "short\n");
  sh(backupScript({ project: "*", dest }));
  assert.equal(readFileSync(join(dest, `${ID}.jsonl`), "utf8"), "short\n");
});

test("a backup takes the newest transcript, in the given project folder only", () => {
  const { home, sh, projects } = sandbox();
  const dest = join(home, "backup");
  const old = transcript(projects, "/w/calendar", ID, "old\n");
  utimesSync(old, new Date(1000), new Date(1000));
  transcript(projects, "/w/calendar", OTHER, "new\n");
  transcript(projects, "/w/other", "2d8a3b6e-7f4c-4e9a-9b5d-4c3f0a9e8d7c", "elsewhere\n");
  assert.equal(sh(backupScript({ project: projectDirName("/w/calendar"), dest })).trim(), `${OTHER} 4`);
});

test("a backup with no transcript prints none", () => {
  const { home, sh } = sandbox();
  assert.equal(sh(backupScript({ project: "*", dest: join(home, "backup") })).trim(), "none");
});

test("a restore puts the newest backup in the new folder's project folder", () => {
  const { home, sh, projects } = sandbox();
  const source = join(home, "backup");
  mkdirSync(source);
  writeFileSync(join(source, `${OTHER}.jsonl`), "older session\n");
  utimesSync(join(source, `${OTHER}.jsonl`), new Date(1000), new Date(1000));
  writeFileSync(join(source, `${ID}.jsonl`), "0123456789abcdef\n");
  const out = sh(restoreScript({ source, folder: "/home/ec2-user/Code/calendar", chunk: 4 }));
  assert.equal(sessionFrom(out), ID);
  assert.equal(readFileSync(join(projects, "-home-ec2-user-Code-calendar", `${ID}.jsonl`), "utf8"), "0123456789abcdef\n");
});

test("a restore keeps a copy there that is as large or larger", () => {
  const { home, sh, projects } = sandbox();
  const source = join(home, "backup");
  mkdirSync(source);
  writeFileSync(join(source, `${ID}.jsonl`), "short\n");
  const there = transcript(projects, "/w/calendar", ID, "short\nand more\n");
  assert.equal(sessionFrom(sh(restoreScript({ source, folder: "/w/calendar" }))), ID);
  assert.equal(readFileSync(there, "utf8"), "short\nand more\n");
});

test("a restore with no backup prints no session", () => {
  const { home, sh } = sandbox();
  assert.equal(sessionFrom(sh(restoreScript({ source: join(home, "none"), folder: "/w/calendar" }))), null);
});

test("sessionFrom refuses an ID that is not a session ID", () => {
  assert.throws(() => sessionFrom("LINEAR_QUEUES_SESSION=../../etc\n"), /unexpected session ID/);
});

test("only claude resumes", () => {
  assert.equal(canResume(["claude", "--model", "opus"]), true);
  assert.equal(canResume(["/opt/bin/claude"]), true);
  assert.equal(canResume(["codex"]), false);
  assert.deepEqual(resumeArgv(["claude", "--model", "opus"], ID), ["claude", "--model", "opus", "--resume", ID]);
});
