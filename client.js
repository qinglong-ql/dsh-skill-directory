window.__ModuleLoader__.load({
  id: "dsh-skill-directory",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const PANEL_ZH = (typeof navigator !== "undefined" ? navigator.language : "zh").toLowerCase().startsWith("zh");

    const LABELS = {
      "Design & Visual": "设计与视觉",

      "Trading & Finance": "交易与金融",
      "Games & 3D": "游戏与 3D",
      "Content & Writing": "内容与写作",
      "Memory & Knowledge": "记忆与知识",
      "Desktop Pet": "桌面宠物",
      Engineering: "开发与工程",
      "Office & Docs": "办公与文档",
      Other: "其他",
    };
    const labelOf = (category) => category.label || LABELS[category.name] || category.name;

    const page = {
      maxWidth: 860,
      display: "flex",
      flexDirection: "column",
      gap: 18,
      color: "var(--dsw-alias-label-primary)",
      paddingBottom: 32,
    };
    const muted = {
      margin: 0,
      color: "var(--dsw-alias-label-tertiary)",
      fontSize: 13,
      lineHeight: 1.7,
      fontWeight: 400,
    };
    const card = {
      border: "1px solid var(--dsw-alias-border-l2)",
      borderRadius: 10,
      padding: "14px 16px",
      display: "flex",
      flexDirection: "column",
      gap: 10,
    };
    const row = { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" };
    const button = {
      font: "inherit",
      fontSize: 13,
      padding: "7px 14px",
      borderRadius: 8,
      border: "1px solid var(--dsw-alias-border-l2)",
      background: "var(--dsw-alias-bg-base)",
      color: "var(--dsw-alias-label-primary)",
      cursor: "pointer",
    };

    function BookIcon() {
      return h("svg", {
        viewBox: "0 0 24 24",
        width: 18,
        height: 18,
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.6,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": true,
        style: { display: "block" },
      },
        h("path", { d: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 1 4 18.5z" }),
        h("path", { d: "M4 18.5A2.5 2.5 0 0 1 6.5 16H20" }),
      );
    }
    function SettingsPage() {
      const [state, setState] = React.useState(null);
      const [disabled, setDisabled] = React.useState(null);
      const [expanded, setExpanded] = React.useState(new Set());
      const [error, setError] = React.useState("");
      const [notice, setNotice] = React.useState("");
      const [saving, setSaving] = React.useState(false);

      async function refresh() {
        try {
          const response = await fetch("/api/skill-directory/state", {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
          });
          const value = await response.json();
          if (!response.ok) throw new Error(value.error || "读取目录状态失败。");
          setState(value);
          setDisabled(new Set(value.disabledCategories || []));
          setError("");
        } catch (failure) {
          setError(failure.message || "读取目录状态失败。");
        }
      }

      React.useEffect(() => {
        void refresh();
      }, []);

      async function save() {
        if (!disabled || saving) return;
        setSaving(true);
        setError("");
        setNotice("");
        try {
          const response = await fetch("/api/skill-directory/config", {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ disabledCategories: [...disabled] }),
          });
          const value = await response.json();
          if (!response.ok) throw new Error(value.error || "保存失败。");
          setState(value);
          setNotice("已保存。下一次模型请求使用新的目录。");
        } catch (failure) {
          setError(failure.message || "保存失败。");
        } finally {
          setSaving(false);
        }
      }

      function toggle(name, enabled) {
        if (!disabled) return;
        const next = new Set(disabled);
        if (enabled) next.delete(name);
        else next.add(name);
        setDisabled(next);
        setNotice("");
      }

      function expand(name) {
        setExpanded((old) => {
          const next = new Set(old);
          if (next.has(name)) next.delete(name);
          else next.add(name);
          return next;
        });
      }

      if (!state) {
        return h("div", { style: page },
          h("h2", { style: { margin: 0 } }, "技能目录"),
          error
            ? h("p", { role: "alert", style: muted }, error)
            : h("p", { role: "status", style: muted }, "正在读取插件状态…"));
      }

      const enabledCount = state.categories.filter((c) => c.enabled).length;

      function renderCategory(category) {
        const open = expanded.has(category.name);
        const skills = category.skills || [];
        return h("div", {
          key: category.name,
          style: { borderTop: "1px solid var(--dsw-alias-border-l2)", paddingTop: 10 },
        },
          h("div", {
            style: { ...row, justifyContent: "space-between", cursor: "pointer" },
            onClick: () => expand(category.name),
            role: "button",
            tabIndex: 0,
            onKeyDown: (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                expand(category.name);
              }
            },
            "aria-expanded": open,
          },
            h("span", { style: { ...row, gap: 8 } },
              h("span", { style: { color: "var(--dsw-alias-label-tertiary)", fontSize: 12, width: 12 } }, open ? "▾" : "▸"),
              h("strong", { style: { fontWeight: 500 } }, labelOf(category)),
              category.special || category.name === "Desktop Pet" ? h("span", { style: { fontSize: 10, padding: "1px 6px", borderRadius: 999, border: "1px solid var(--dsw-alias-border-l2)", color: "var(--dsw-alias-label-tertiary)" } }, "特殊") : null,
              h("span", { style: muted }, "(" + category.count + ")")),
            h("input", {
              type: "checkbox",
              checked: !disabled.has(category.name),
              onClick: (event) => event.stopPropagation(),
              onChange: (event) => toggle(category.name, event.target.checked),
              "aria-label": "启用 " + labelOf(category),
            })),
          open
            ? h("div", {
                style: {
                  margin: "8px 0 2px 20px",
                  paddingLeft: 12,
                  borderLeft: "2px solid var(--dsw-alias-border-l2)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                },
              },
                ...skills.map((skill) => h("div", {
                  key: skill.name,
                  style: { fontSize: 12, lineHeight: 1.65 },
                },
                  h("code", { style: { fontSize: 11.5 } }, skill.name),
                  h("span", { style: { ...muted, fontSize: 11.5 } }, " — " + (PANEL_ZH ? (skill.shortZh || skill.short) : (skill.short || skill.shortZh))))),
              )
            : null,
        );
      }

      return h("div", { style: page },
        h("div", null,
          h("h2", { style: { margin: "0 0 6px" } }, "技能目录"),
          h("p", { style: muted }, "模型先读一份英文短目录，再按任务内容选择分类；选中分类时加载该分类下全部技能的完整说明。DSH 自带的全量技能目录不会进入会话。")),
        error ? h("p", { role: "alert", style: muted }, error) : null,
        notice ? h("p", { role: "status", style: muted }, notice) : null,
        h("div", { style: { ...card, flexDirection: "row", gap: 24, flexWrap: "wrap" } },
          h("div", null, h("div", { style: muted }, "启用分类"), h("strong", null, enabledCount + " / " + state.categories.length)),
          h("div", null, h("div", { style: muted }, "技能总数"), h("strong", null, String(state.total))),
          h("div", null, h("div", { style: muted }, "目录约"), h("strong", null, state.tokens.toLocaleString() + " tokens")),
          h("div", null, h("div", { style: muted }, "构建时间"), h("strong", null, state.builtAt ? new Date(state.builtAt).toLocaleTimeString() : "—"))),
        h("div", { style: card },
          h("div", { style: { ...row, justifyContent: "space-between" } },
            h("strong", null, "分类"),
            h("div", { style: row },
              h("button", { type: "button", style: button, disabled: saving, onClick: refresh }, "刷新"),
              h("button", { type: "button", style: button, disabled: saving, onClick: save }, saving ? "保存中…" : "保存"))),
          h("p", { style: muted }, "点击分类名展开该分类下的技能清单；右侧开关决定该分类是否进入目录。"),
          ...state.categories.map(renderCategory)),
        h("div", { style: card },
          h("strong", null, "工作方式"),
          h("p", { style: muted }, "1. 你发消息。2. 模型读系统提示里的短目录，按内容选择一个或多个分类（设计 / 金融 / 开发…）。3. 调用 skill_load_category({ categories: [...] }) 取回这些分类全部技能全文。4. 按技能说明执行。"),
          h("p", { style: muted }, "分类是模型按任务动态选的，不会固定上传某一类；其他分类不会进入上下文。")),
      );
    }

    return {
      inject: ["slots"],
      apply(ctx) {
        ctx.slots.inject("settings.section.icon", () =>
          ctx.slots.register(
            { name: "settings.section.icon", id: "skill-directory" },
            BookIcon,
          ),
        );
        ctx.slots.inject("settings.section", () =>
          ctx.slots.register(
            {
              name: "settings.section",
              id: "skill-directory",
              order: 25,
              label: () => "技能目录",
            },
            SettingsPage,
          ),
        );
      },
    };
  },
});
