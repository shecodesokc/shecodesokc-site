# Use the harness with your agent

The shared source of truth is the root `AGENTS.md`, plus the procedures in `.agents/skills/`. Keep provider-specific files thin so rules do not drift.

| Tool | How to use this repository |
| --- | --- |
| Codex | Open the repository root. Codex discovers `AGENTS.md` and `.agents/skills/`. Explicitly mention `shecodes-content` or `shecodes-qa` if needed. |
| GitHub Copilot | Current supported agent surfaces can read `AGENTS.md` and `.agents/skills/`. Confirm the instructions and relevant skill are loaded in your particular client. |
| Claude Code | The root `CLAUDE.md` imports `AGENTS.md` and points to the portable procedures. Open the skill file explicitly when relevant; this repo does not install slash commands under `.claude/skills/`. |
| Another coding agent | Ask it to read `AGENTS.md`, `CONTRIBUTING.md`, `docs/agents/maintainer-prompt.md` and the applicable `SKILL.md` path. Automatic skill discovery is optional, not assumed. |

The **SheCodes maintainer** role is [`maintainer-prompt.md`](maintainer-prompt.md). You can paste it into a saved agent role or ask your agent to read it. No agent account, model subscription or credentials are bundled with the repository. Provider-specific custom-agent profiles can be added later for the team's actual tools without replacing these portable instructions.

Before a real edit, try a read-only request: “Explain where a new speaker entry belongs, the checks you would run, and which actions require separate approval.” Confirm it identifies the content schema, `scripts/check.mjs`, and the no-deployment boundary. This is an onboarding smoke test, not proof that instructions will always be followed.

Keep workspace sandboxing and approval prompts enabled. A skill file describes a procedure; it does not enforce file permissions or confer GitHub/Cloudflare/Supabase access. Review changes to instructions and scripts like code.

## Current documentation

Checked October 30, 2026. Providers can change discovery paths and feature availability; recheck before adding provider-specific configuration.

- [AGENTS.md format](https://agents.md/)
- [Agent Skills specification](https://agentskills.io/specification)
- [OpenAI skill discovery](https://learn.chatgpt.com/docs/build-skills)
- [OpenAI sandbox and approvals](https://learn.chatgpt.com/docs/agent-approvals-security)
- [Copilot skill locations](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills)
- [Claude instruction loading and imports](https://code.claude.com/docs/en/memory)
- [Claude skill locations](https://code.claude.com/docs/en/skills)

Claude Code's native `AGENTS.md` support depends on version and instruction settings. The import bridge is intentional: it also works when a project `CLAUDE.md` would otherwise suppress automatic `AGENTS.md` loading. It changes no permission settings. Skill format portability does not mean every client automatically discovers the same directory.
