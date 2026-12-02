// Backups of agents' Claude conversations, so that a new agent for an issue can resume the old one. A
// cloud instance keeps its transcript only on its own disk, which goes with the instance. No Herdr
// imports, so `node --test` can load this file.

export const TRANSCRIPTS_DIR = "linear-queues-transcripts"; // in the app's folder, one folder for each issue

// hc exec takes and gives at most 8 MiB, and a transcript can be much larger. Transcripts only grow at
// their end, so a backup copies the new bytes in chunks under that limit.
export const CHUNK_BYTES = 7 * 1024 * 1024;

const SESSION_MARK = "LINEAR_QUEUES_SESSION=";
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

// Claude keeps a folder's sessions in ~/.claude/projects/<the folder's path with each other character
// changed to ->.
export const projectDirName = (folder) => folder.replace(/[^A-Za-z0-9]/g, "-");

// The words that run a command on the machine: through hc on a cloud machine, else here.
const runOn = (machine, { stdin = false } = {}) => (machine ? `hc exec${stdin ? " -i" : ""} --on ${shq(machine)} --` : "");

// A local bash script that copies the newest transcript on `machine` (null: this computer) into
// `dest`, as <session id>.jsonl. `project` is a ~/.claude/projects folder name, or "*" for any: an
// instance holds one issue, so its newest transcript is the issue's. It copies only the bytes that the
// backup does not have yet. Prints "<session id> <bytes>", or "none".
export function backupScript({ machine = null, project, dest, chunk = CHUNK_BYTES }) {
  const run = runOn(machine);
  return [
    "set -e",
    `dest=${shq(dest)}`,
    `info=$(${run} bash -c 'f=$(ls -t "$HOME"/.claude/projects/$1/*.jsonl 2>/dev/null | head -1); [ -z "$f" ] || printf "%s\\t%s\\n" "$f" "$(wc -c < "$f")"' sh ${shq(project)})`,
    `if [ -z "$info" ]; then echo none; exit 0; fi`,
    `src=$(printf '%s' "$info" | cut -f1); size=$(( $(printf '%s' "$info" | cut -f2) ))`,
    `id=$(basename "$src" .jsonl)`,
    `mkdir -p "$dest"`,
    `out="$dest/$id.jsonl" part="$dest/.part"`,
    `have=0; [ -f "$out" ] && have=$(( $(wc -c < "$out") ))`,
    // A smaller source is not the file that the backup started from, so the copy starts again.
    `if [ "$have" -gt "$size" ]; then rm -f "$out"; have=0; fi`,
    `while [ "$have" -lt "$size" ]; do`,
    `  ${run} sh -c 'tail -c +"$1" "$2" | head -c "$3"' sh "$((have + 1))" "$src" ${chunk} > "$part"`,
    `  got=$(( $(wc -c < "$part") ))`,
    `  if [ "$got" -eq 0 ]; then echo "the copy of $src stopped at $have of $size bytes" >&2; exit 1; fi`,
    `  cat "$part" >> "$out"; have=$((have + got))`,
    "done",
    `rm -f "$part"`,
    // The restore takes the newest file, so the session that the agent uses now must be the newest.
    `[ -f "$out" ] && touch "$out"`,
    `echo "$id $have"`,
  ].join("\n");
}

// A local bash script that puts the newest backup in `source` into the Claude projects folder for
// `folder` on `machine` (null: this computer), so that `claude --resume <id>` in that folder finds it.
// A copy there that is as large or larger is kept: it is the same session, with more in it. Prints the
// session ID after SESSION_MARK, or nothing when there is no backup.
export function restoreScript({ machine = null, source, folder, chunk = CHUNK_BYTES }) {
  const run = runOn(machine), runIn = runOn(machine, { stdin: true });
  return [
    "set -e",
    `src=$(ls -t ${shq(source)}/*.jsonl 2>/dev/null | head -1)`,
    `if [ -z "$src" ]; then exit 0; fi`,
    `id=$(basename "$src" .jsonl); size=$(( $(wc -c < "$src") ))`,
    `rel=${shq(projectDirName(folder))}/"$id.jsonl"`,
    `there=$(${run} sh -c 'f="$HOME/.claude/projects/$1"; if [ -f "$f" ]; then wc -c < "$f"; else echo 0; fi' sh "$rel")`,
    `if [ "$((there))" -lt "$size" ]; then`,
    `  ${run} sh -c 'f="$HOME/.claude/projects/$1"; mkdir -p "$(dirname "$f")" && : > "$f"' sh "$rel"`,
    "  off=0",
    `  while [ "$off" -lt "$size" ]; do`,
    `    tail -c +"$((off + 1))" "$src" | head -c ${chunk} | ${runIn} sh -c 'cat >> "$HOME/.claude/projects/$1"' sh "$rel"`,
    `    off=$((off + ${chunk}))`,
    "  done",
    `  there=$(${run} sh -c 'wc -c < "$HOME/.claude/projects/$1"' sh "$rel")`,
    `  if [ "$((there))" -ne "$size" ]; then echo "the restored transcript has $((there)) of $size bytes" >&2; exit 1; fi`,
    "fi",
    `echo "${SESSION_MARK}$id"`,
  ].join("\n");
}

// The session ID that restoreScript printed, or null when there was no backup.
export function sessionFrom(output) {
  const line = output.split("\n").find((l) => l.startsWith(SESSION_MARK));
  if (!line) return null;
  const id = line.slice(SESSION_MARK.length).trim();
  if (!SESSION_ID.test(id)) throw new Error(`the backup has an unexpected session ID: ${id}`);
  return id;
}

// Only Claude takes --resume, so another agent command starts a new conversation.
export const canResume = (argv) => argv[0]?.split("/").pop() === "claude";

export const resumeArgv = (argv, sessionId) => [...argv, "--resume", sessionId];
