# Linear Queues

A Herdr panel that runs Claude Code agents on your Linear issues. A queue is a Linear issue filter plus the settings for its agents. On a timer, the mod starts one agent for each ready issue, in its own space and git worktree, on this computer or on a cloud instance. It also cleans up finished issues. The timer is plain code, so it spends no tokens.

The panel is for settings only. To read and change issues in Herdr, use the `linear` mod from planningcenter/herdr-mods.

## How it works

- **Queues.** "+ New queue" starts from a Linear project or team, or from scratch. A queue's page edits its conditions (Project, Team, Label, Project label, Assignee, Status, Priority, Milestone, SLA, Blocked) and shows the issues they match now, with each issue's SLA if it has one. New queues start with "Assignee is No one, Me", "Status is To Do" and "Blocked is not".
- **Polls.** Each poll closes the spaces of Done and Canceled issues, then starts ready issues in the free slots. Ready means the queue matches the issue and the issue has no space yet. Your issues start first, then unassigned ones. A start assigns the issue to you and sets it In Progress. Pause stops the polls. With "Cleanup while paused" on in Settings, each paused queue still polls on its timer, but its polls only clean up and start no issue.
- **Polling schedule.** Settings → Polling can limit the polls on each queue's timer to some days and hours, such as Mon–Fri, 8 AM–6 PM, in this computer's time zone. Outside them, every queue polls as if paused. When the schedule opens, each queue polls at once. Poll now works at any time.
- **All products.** For issues that can touch any repo, pick "All products" as the queue's Repo (or as the default repo in Settings). Its agents start in the code folder (`~/Code`), with no worktree, and the first message tells them to find the repos the work belongs in and make a worktree for the issue's branch in each. On a cloud instance, they check out the branch in each repo's main checkout instead. Cleanup already looks for the issue's branch in every repo. In `linear-queues-settings.json`, All products is `"defaultRepo": "*"`.
- **Moves.** "Move ▾" on a running issue starts it again on the other host, in another repo, or both, from its pushed branch. It refuses while any work is not pushed.
- **Settings.** The gear opens the agent command, the skill and its `SKILL.md`, the first-message template, and the cloud setup.

Queues are saved in `~/.config/herdr-app/linear-queues.json`. For a filter the conditions cannot express, edit its `filter` there: it takes any Linear [IssueFilter](https://studio.apollographql.com/public/Linear-API/variant/current/schema/reference/inputs/IssueFilter).

## Install

You need Herdr and Claude Code.

1. Clone the repo and run the install script. It installs the mod, the `project-spaces` sidebar, and the `start-issue` skill (it saves an existing skill as `SKILL.md.bak`).
   ```sh
   git clone git@github.com:nicholaskillin/linear-projects.git
   cd linear-projects && ./install.sh
   ```
2. Put your Linear API key in `~/.config/herdr-app/linear.json`, or set `LINEAR_API_KEY`. The `linear` mod uses the same file.
   ```json
   { "apiKey": "lin_api_..." }
   ```
3. Add the panel to a column of your layout in `~/.config/herdr-app/layouts/`:
   ```json
   { "id": "linear-queues", "type": "block", "size": { "weight": 1 }, "min": 160, "content": { "mod": "linear-queues" } }
   ```
4. Optional: run `./migrate.sh` while Herdr is open to switch your layouts to the `project-spaces` sidebar, which groups issue spaces by queue.
5. Optional: copy `linear-queues-settings.example.json` to `~/.config/herdr-app/linear-queues-settings.json` to set `codeDir`, `defaultRepo`, `agentHost`, `cleanUpWhilePaused` or `pollSchedule`.

To update, run `git pull && ./install.sh`. Coming from 1.x, the install script switches your layouts, and the mod turns your projects into queues the first time it runs. See the [2.0.0 notes](CHANGELOG.md).

## Cloud agents

Set a queue's "Run on" to Cloud to give each issue its own Planning Center cloud instance. You need the [cloud-agent CLI](https://github.com/planningcenter/cloud-agent-cli) and a current `pco aws-login`. The agent works on the issue's branch in the instance's main checkout. When the issue is done, the poll ends the instance, unless a checkout on it has work that is not pushed.

An instance costs money while it runs. If you close a cloud issue's space by hand, end its instance with `cloud-agent hc delete -s <issue ID in lower case>`.

### Conversation backups

An instance keeps the agent's conversation only on its own disk. So each poll copies the new part of each cloud agent's conversation to `~/.config/herdr-app/linear-queues-transcripts/<issue ID>/`. A move also backs up the conversation first, on either host.

- **Resume.** When an issue with a backup starts again, the new agent runs `claude --resume` on the backup. Its next message is the resume note from Settings, not the first message. This applies to polls, moves and Restart. With an agent command other than `claude`, the agent starts a new conversation.
- **Lost agents.** A queue's page lists under "Lost" each cloud agent whose space or instance is gone while its issue is open. An instance can end while its space stays open, and the mod then also shows a notification. Restart starts a new agent on an instance named after the issue. If AWS no longer has the old instance, Restart first closes its space and removes its machine.
- **Limits.** A backup is only as new as the last poll. Work that was not pushed is lost with the instance. When the issue closes, the poll deletes its backups.

### AWS login

Herdr reaches each instance through your AWS login, so when the login expires, all cloud machines become unreachable. The instances and their agents keep running. The mod then shows a notification and a "Log in to AWS" banner at the top of the panel. The button runs `pco aws-login --profile planningcenter-cloud-agents`, which opens your browser. After you approve the login, Herdr connects to the machines again by itself. Until then, polls do not start or end cloud agents. Local agents are not affected.

## Notes

- Polls run only while Herdr is open.
- The mod writes each notification, poll report line, and move or Restart step to `~/.config/herdr-app/linear-queues.log`. The file keeps the last 5,000 lines. The "Log" button at the bottom of the panel opens it.
- Cleanup runs `git worktree remove --force`, so changes that are not committed in a finished issue's worktree are lost.
- The `/start-issue` skill reads the acceptance criteria, makes the change, runs the tests and reports. It does not commit, push or change Linear. You can also run it by hand.
- Tests: `node --test mod/*.test.js`.
- `api.js`, `env.js`, `open.js` and `urls.js` come from the `linear` mod (MIT, `LICENSE.linear-mod`). `sidebar/project-spaces` is a changed copy of Herdr's `spaces` mod (Apache 2.0, `sidebar/project-spaces/LICENSE.herdr`).

## Contributing

Send changes as a pull request from a branch. Run `./install.sh` to try them in Herdr. If you changed your installed copy instead, `./sync-from-local.sh` copies it back into your clone. Do not change `VERSION` or `CHANGELOG.md`: the owner sets them at release time, with a `v<version>` tag and a GitHub release.
