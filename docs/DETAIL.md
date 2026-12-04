# Skill Directory

Categorized skill loading for DeepSeek Harness.

## Behavior

- Builds an English directory from the skills visible to the session: category → `skill name — one-line purpose`.
- Injects the directory into the system prompt before every model request.
- The model chooses the category that matches the task (design, finance, engineering, …). The choice is dynamic, not fixed.
- `skill_load_category` returns the full `SKILL.md` contents of **every** skill in that category.
- The host's full `<available_skills>` catalog message is filtered out, and the built-in `skill` tool is blocked by a guard.

## Categories

Categories are data, not code: `categories.json` defines each category's English name, Chinese label, order, hint, special badge, and match rules (prefixes, exact names, regex). A user override at `~/.dsh/skill-directory-categories.json` replaces the bundled file. Unmatched skills fall into the fallback category. The directory reloads the file on every refresh, so adding a 10th or 20th category needs no code change.

## Auto-detection

The directory rescans the skill registry at most once every 5 seconds before a model step. A skill copied into `~/.dsh/skills`, or registered by another plugin, appears in the next directory without a manual refresh.

## Settings

Settings → 技能目录 (`settings.section`, id `skill-directory`, order 25):

- Enabled categories and skill counts
- Approximate directory token size
- Per-category enable/disable, saved to `~/.dsh/skill-directory.json`
- Changes apply to the next model request
- The settings navigation icon is a monochrome book drawn with `currentColor`

The settings page talks to the Host through the local route `/api/skill-directory` (GET `/state`, POST `/config`).

## Install

Requires DSH `0.2.2-rc.5` or a compatible release with the skill service and tool-skill.

```bash
git clone https://github.com/qinglong-ql/dsh-skill-directory.git
```

Install the repository directory with `plugin_manager` (`action: install_bundle`, absolute path) or Settings → Plugins → install from folder. Restart DSH, then start a new session.

## Limits

- Categories come from name-prefix rules and built-in sets; adjust `categoryOf` for special skills.
- The directory rebuilds when an agent is created or `skill_catalog` is called.
- Loading a category loads all of its skills, so a large category costs more than a single skill.
- The catalog filter depends on the host's `agent/pre-step` message shape; verify after a DSH upgrade.
