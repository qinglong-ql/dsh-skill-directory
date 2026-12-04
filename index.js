/**
 * Skill Directory: categorized skill directory for DeepSeek Harness.
 *
 * The model sees a compact directory (category -> skill name + one-line purpose)
 * in the system prompt. It picks the category that matches the task, then calls
 * `skill_load_category`, which returns the full instructions of every skill in
 * that category. The built-in skill catalog message is filtered out, so the
 * full list never reaches the model.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SHORT = JSON.parse(
  fs.readFileSync(new URL("./short.json", import.meta.url), "utf8"),
);
const SHORT_ZH = JSON.parse(
  fs.readFileSync(new URL("./short-zh.json", import.meta.url), "utf8"),
);
const SETTINGS_FILE = path.join(
  process.env.DSH_HOME || path.join(os.homedir(), ".dsh"),
  "skill-directory.json",
);
function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
  } catch {
    return {};
  }
}
function writeSettings(value) {
  fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(value, null, 2), "utf8");
}

const ROUTE = "/api/skill-directory";
const DEFAULT_CATEGORY_CONFIG = JSON.parse(
  fs.readFileSync(new URL("./categories.json", import.meta.url), "utf8"),
);
const CATEGORY_FILE = path.join(path.dirname(SETTINGS_FILE), "skill-directory-categories.json");

function loadCategoryConfig() {
  let data = DEFAULT_CATEGORY_CONFIG;
  try {
    const user = JSON.parse(fs.readFileSync(CATEGORY_FILE, "utf8"));
    if (Array.isArray(user.categories) && user.categories.length > 0) data = user;
  } catch {
    // no user override: use the bundled defaults
  }
  const raw = Array.isArray(data.categories) ? data.categories : [];
  const categories = raw
    .filter((c) => c && typeof c.name === "string" && c.name)
    .map((c, index) => ({
      name: c.name,
      label: c.label || c.name,
      order: Number.isFinite(c.order) ? c.order : index * 10,
      hint: c.hint || "",
      special: Boolean(c.special),
      fallback: Boolean(c.fallback),
      match: {
        prefixes: Array.isArray(c.match?.prefixes) ? c.match.prefixes : [],
        names: new Set(Array.isArray(c.match?.names) ? c.match.names : []),
        patterns: (Array.isArray(c.match?.patterns) ? c.match.patterns : [])
          .map((pattern) => {
            try {
              return new RegExp(pattern);
            } catch {
              return undefined;
            }
          })
          .filter(Boolean),
      },
    }))
    .sort((a, b) => a.order - b.order);
  return {
    categories,
    fallback: data.fallback || categories.find((c) => c.fallback)?.name || "Other",
  };
}

let categoryConfig = loadCategoryConfig();

function categoryOf(name) {
  for (const category of categoryConfig.categories) {
    if (category.match.names.has(name)) return category.name;
    if (category.match.prefixes.some((prefix) => name.startsWith(prefix))) {
      return category.name;
    }
    if (category.match.patterns.some((pattern) => pattern.test(name))) {
      return category.name;
    }
  }
  return categoryConfig.fallback;
}

function categoryDef(name) {
  return categoryConfig.categories.find((category) => category.name === name);
}

function humanize(name) {
  return name.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}
function truncateText(value, max) {
  const text = cleanText(value);
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = Math.max(cut.lastIndexOf("。"), cut.lastIndexOf("."), cut.lastIndexOf("；"), cut.lastIndexOf(";"));
  return (stop > max * 0.5 ? cut.slice(0, stop) : cut).replace(/[,.;:，；。]$/, "") + "…";
}
function hasCJK(value) {
  return /[\u4e00-\u9fff]/.test(value);
}

function shortOf(skill) {
  const desc = cleanText(skill.description);
  if (desc) return truncateText(desc, 160);
  return SHORT[skill.name] || humanize(skill.name);
}

function shortZhOf(skill) {
  const desc = cleanText(skill.description);
  const hint = categoryDef(categoryOf(skill.name))?.hint || "通用辅助技能。";
  if (hasCJK(desc)) return truncateText(desc, 90);
  const base = SHORT_ZH[skill.name] || truncateText(desc, 80) || humanize(skill.name);
  return truncateText(base + "。" + hint, 110);
}

function renderDirectory(categories, disabled) {
  const enabled = categories.filter((c) => !disabled.has(c.name) && c.skills.length > 0);
  const total = enabled.reduce((n, c) => n + c.skills.length, 0);
  const lines = [
    "## Skill Directory",
    "",
    `This directory lists ${total} available skills in ${enabled.length} categories. It is the only skill list: the host's own full skill catalog is removed.`,
    "",
    "Rules:",
    "1. Read the user's message first, then choose one or more categories that best match the task.",
    "2. The choice is dynamic: a design task loads Design & Visual, a finance task loads Trading & Finance, a mixed design+engineering task loads both. Never default to one category.",
    "3. Call `skill_load_category` with `categories: [...]` (one or more exact category names). It returns the full instructions of every skill in those categories.",
    "4. Read those instructions before acting. Do not load categories unrelated to the task.",
    "5. If the task is unclear, call `skill_catalog` to inspect categories first.",
    "",
  ];
  for (const c of enabled) {
    lines.push(`### ${c.name} (${c.skills.length})`);
    for (const s of c.skills) lines.push(`- \`${s.name}\` — ${s.short}`);
    lines.push("");
  }
  return lines.join("\n");
}

export const inject = ["tools", "skills", "systemPrompt", "workingDirectory"];

export function apply(ctx, config = {}) {
  const saved = readSettings();
  const disabled = new Set(
    Array.isArray(saved.disabledCategories)
      ? saved.disabledCategories
      : Array.isArray(config.disabledCategories)
        ? config.disabledCategories
        : [],
  );
  const state = {
    text: "Skill directory is initializing. Call `skill_catalog` to list categories.",
    all: [],
    categories: [],
    total: 0,
    chars: 0,
    tokens: 0,
    builtAt: 0,
    disabled,
  };

  function snapshot() {
    return {
      categories: state.all.map((c) => ({
        name: c.name,
        label: c.label,
        order: c.order,
        hint: c.hint,
        special: c.special,
        count: c.skills.length,
        enabled: !disabled.has(c.name),
        skills: c.skills.map((s) => ({ name: s.name, short: s.short, shortZh: s.zh })),
      })),
      total: state.total,
      chars: state.chars,
      tokens: state.tokens,
      disabledCategories: [...disabled],
      builtAt: state.builtAt,
      version: "2.4.0",
    };
  }

  async function refresh(scope, cwd, signal) {
    try {
      categoryConfig = loadCategoryConfig();
      const list = await ctx.skills.list({ scope, cwd, signal });
      const groups = new Map();
      for (const skill of list) {
        const cat = categoryOf(skill.name);
        if (!groups.has(cat)) groups.set(cat, []);
        groups.get(cat).push({
          name: skill.name,
          short: shortOf(skill),
          zh: shortZhOf(skill),
        });
      }
      const all = [];
      for (const category of categoryConfig.categories) {
        const skills = groups.get(category.name) || [];
        skills.sort((a, b) => a.name.localeCompare(b.name));
        all.push({
          name: category.name,
          label: category.label,
          order: category.order,
          hint: category.hint,
          special: category.special,
          skills,
        });
      }
      state.all = all;
      state.categories = all.filter((c) => !disabled.has(c.name));
      state.total = all.reduce((n, c) => n + c.skills.length, 0);
      state.text = renderDirectory(all, disabled);
      state.chars = state.text.length;
      state.tokens = Math.ceil(state.chars / 3.4);
      state.builtAt = Date.now();
    } catch (error) {
      ctx.logger?.warn?.("skill-directory refresh failed: " + String(error));
    }
  }

  void refresh();

  ctx.effect(() =>
    ctx.systemPrompt.section({
      name: "skill-directory-rules",
      order: 120,
      text: () => state.text,
    }),
  );

  // Belt and braces: even if the host catalog message slips through, the
  // model cannot execute the per-skill loader.
  ctx.effect(() =>
    ctx.tools.guard((exec) =>
      exec.name === "skill"
        ? "Use skill_load_category with the categories from the skill directory; the per-skill loader is disabled."
        : undefined,
    ),
  );

  // Remove the host's full catalog message after it is injected. This keeps
  // the compact directory the only skill list the model receives.
  let lastRefresh = 0;
  ctx.on("agent/pre-step", async (payload, next) => {
    if (Date.now() - lastRefresh > 5000) {
      lastRefresh = Date.now();
      try {
        const cwd = await ctx.workingDirectory.ensure(payload.agent, payload.signal);
        await refresh(payload.agent, cwd, payload.signal);
      } catch {
        // keep the last good directory
      }
    }
    const decision = await next();
    if (decision?.kind === "reject") return decision;
    const messages = decision.messages.filter((message) => {
      const blocks = Array.isArray(message.content) ? message.content : [];
      return !blocks.some(
        (block) => block.type === "text" && block.text.includes("<available_skills>"),
      );
    });
    if (messages.length === decision.messages.length) return decision;
    return { ...decision, messages };
  });

  ctx.effect(() =>
    ctx.tools.register({
      name: "skill_catalog",
      description:
        "List the skill directory: categories with skill counts. Use when the task's category is unclear or the directory needs a refresh.",
      parameters: { type: "object", additionalProperties: false, properties: {} },
      output: {
        schema: {
          type: "object",
          additionalProperties: false,
          properties: { text: { type: "string" } },
          required: ["text"],
        },
        render: (_args, value) => [{ type: "text", text: value.text }],
      },
      async execute(_args, exec) {
        const cwd = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
        await refresh(exec.agent, cwd, exec.signal);
        const summary = state.categories
          .map((c) => `- ${c.name} (${c.skills.length})`)
          .join("\n");
        return { text: `Skill categories:\n${summary}\n\n${state.text}` };
      },
      presentCall: () => ({ card: "generic", title: "List skill categories", kind: "read" }),
    }),
  );

  ctx.effect(() =>
    ctx.tools.register({
      name: "skill_load_category",
      description:
        "Load the full instructions of every skill in one or more categories. Choose the categories that match the current task from the skill directory, pass them together in one call, then follow the loaded instructions.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          categories: {
            type: "array",
            items: { type: "string" },
            description: "One or more exact category names from the skill directory.",
          },
        },
        required: ["categories"],
      },
      output: {
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            text: { type: "string" },
            categories: { type: "array", items: { type: "string" } },
            loaded: { type: "number" },
          },
          required: ["text", "categories", "loaded"],
        },
        render: (_args, value) => [{ type: "text", text: value.text }],
      },
      async execute(args, exec) {
        const requested = Array.isArray(args.categories)
          ? args.categories
          : args.category
            ? [args.category]
            : [];
        const categories = [...new Set(requested.filter((name) => typeof name === "string" && name))];
        if (categories.length === 0) throw new Error("Pass at least one category name.");
        for (const name of categories) {
          if (disabled.has(name)) {
            throw new Error(`Category "${name}" is disabled in settings.`);
          }
        }
        const cwd = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
        const lookup = { cwd, scope: exec.agent, signal: exec.signal };
        const list = await ctx.skills.list(lookup);
        const wanted = list.filter((s) => categories.includes(categoryOf(s.name)));
        if (wanted.length === 0) {
          const names = state.all.map((c) => c.name).join(", ");
          throw new Error(`Unknown categories: ${categories.join(", ")}. Available: ${names}`);
        }
        const parts = [];
        const seen = new Set();
        for (const summary of wanted) {
          if (seen.has(summary.name)) continue;
          seen.add(summary.name);
          const skill = await ctx.skills.get(summary.name, lookup);
          if (!skill) continue;
          const base = skill.resourceBase;
          const hint = base?.kind === "directory"
            ? `Base directory for this skill: ${base.path}`
            : base?.kind === "url"
              ? `Base URL for this skill: ${base.url}`
              : "";
          parts.push(
            [
              `<skill_content name="${skill.name}">`,
              "<skill_resources>",
              hint,
              "Resolve relative paths mentioned by this skill against the base above. Load referenced resources only as needed.",
              "</skill_resources>",
              "",
              "<skill_instructions>",
              skill.content,
              "</skill_instructions>",
              "</skill_content>",
            ].join("\n"),
          );
        }
        return {
          text:
            `Loaded ${parts.length} skills from ${categories.map((name) => `"${name}"`).join(", ")}. Follow their instructions.\n\n` +
            parts.join("\n\n"),
          categories,
          loaded: parts.length,
        };
      },
      presentCall: (args) => ({
        card: "generic",
        title: `Load ${(args.categories || []).join(" + ")}`,
        kind: "read",
        rawInput: (args.categories || []).join(", "),
      }),
    }),
  );

  // Settings route: state + category switches. Reuses the host WebServer, no
  // second port.
  ctx.inject(["webServer"], (webCtx) => {
    webCtx.effect(() =>
      webCtx.webServer.register({
        kind: "prefix",
        path: ROUTE,
        async handler(req, res) {
          const send = (status, body) => {
            res.writeHead(status, {
              "content-type": "application/json; charset=utf-8",
              "cache-control": "no-store",
              "x-content-type-options": "nosniff",
            });
            res.end(JSON.stringify(body));
          };
          try {
            const host = req.headers.host;
            if (!host || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host)) {
              return send(403, { error: "Settings are local-only." });
            }
            const url = new URL(req.url, `http://${host}`);
            if (req.method === "GET" && url.pathname === `${ROUTE}/state`) {
              return send(200, snapshot());
            }
            if (req.method !== "POST" || url.pathname !== `${ROUTE}/config`) {
              return send(404, { error: "Unknown settings route." });
            }
            if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) {
              return send(400, { error: "Expected JSON." });
            }
            let raw = "";
            for await (const chunk of req) {
              raw += chunk;
              if (raw.length > 65536) return send(413, { error: "Request too large." });
            }
            const input = JSON.parse(raw || "{}");
            const list = input?.disabledCategories;
            if (!Array.isArray(list) || list.some((v) => typeof v !== "string")) {
              return send(400, { error: "disabledCategories must be a string array." });
            }
            const known = new Set(state.all.map((c) => c.name));
            const unknown = list.filter((name) => !known.has(name));
            if (unknown.length) {
              return send(400, { error: `Unknown categories: ${unknown.join(", ")}` });
            }
            writeSettings({ ...readSettings(), disabledCategories: list });
            disabled.clear();
            for (const name of list) disabled.add(name);
            state.categories = state.all.filter((c) => !disabled.has(c.name));
            state.text = renderDirectory(state.all, disabled);
            state.chars = state.text.length;
            state.tokens = Math.ceil(state.chars / 3.4);
            return send(200, snapshot());
          } catch (error) {
            return send(500, { error: String(error?.message || error) });
          }
        },
      }),
    );
  });

  ctx.on("agent/created", async ({ agent }) => {
    const cwd = await ctx.workingDirectory.ensure(agent, undefined);
    await refresh(agent, cwd);
  });
}
