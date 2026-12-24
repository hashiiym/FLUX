import React from "react";

export function renderInlineFormatting(text: string): React.ReactNode {
  // Parse **bold**, `code`, and [label](url) links safely without raw HTML injection
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="break-words rounded border border-border/70 bg-elevated px-1.5 py-0.5 font-mono text-[0.85em] text-foreground"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1]!;
      const href = linkMatch[2]!;
      const external = href.startsWith("http://") || href.startsWith("https://");
      return (
        <a
          key={idx}
          href={href}
          target={external ? "_blank" : undefined}
          rel={external ? "noopener noreferrer" : undefined}
          className="break-words font-medium text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
        >
          {label}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function highlightCodeLine(
  line: string,
  language: "cpp" | "ts" | "bash" | "json" | "sql" | "text"
): React.ReactNode {
  if (!line) return " ";
  const trimmed = line.trimStart();

  if (language === "text") return line;

  if (
    trimmed.startsWith("//") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("*") ||
    (language === "bash" && trimmed.startsWith("#")) ||
    (language === "sql" && trimmed.startsWith("--"))
  ) {
    return <span className="text-muted">{line}</span>;
  }

  if (language === "cpp" && trimmed.startsWith("#")) {
    return <span className="text-accent-text">{line}</span>;
  }

  const pattern =
    language === "json"
      ? /("(?:[^"\\]|\\.)*"\s*:|"(?:[^"\\]|\\.)*"|\b(?:true|false|null|\d+(?:\.\d+)?)\b)/g
      : language === "sql"
        ? /('(?:[^'\\]|\\.)*'|\b(?:SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|POLICY|ENABLE|ROW|LEVEL|SECURITY|ON|FOR|TO|USING|WITH|CHECK|EXISTS|JOIN|AND|OR|NOT|NULL|UUID|TEXT|TIMESTAMPTZ|BOOLEAN|JSONB|BIGINT|INT|PRIMARY|KEY|REFERENCES|DEFAULT|BEGIN|RETURN|RETURNS|LANGUAGE|PLPGSQL|SECURITY|DEFINER)\b)/gi
        : /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:void|bool|int|long|float|double|uint8_t|uint16_t|const|static|return|if|else|for|while|struct|true|false|import|export|from|async|await|function|interface|type|String|JsonDocument|JsonObject|FluxClient|FluxConfig|Preferences|WiFi|Serial)\b)/g;

  const tokens = line.split(pattern);
  return tokens.map((tok, i) => {
    if (!tok) return null;
    if (language === "json" && tok.startsWith('"') && tok.endsWith(":")) {
      return (
        <span key={i} className="text-accent-text">
          {tok}
        </span>
      );
    }
    if (
      (tok.startsWith('"') && tok.endsWith('"')) ||
      (tok.startsWith("'") && tok.endsWith("'"))
    ) {
      return (
        <span key={i} className="text-success">
          {tok}
        </span>
      );
    }
    if (
      /^(void|bool|int|long|float|double|uint8_t|uint16_t|const|static|return|if|else|for|while|struct|true|false|null|import|export|from|async|await|function|interface|type|String|JsonDocument|JsonObject|FluxClient|FluxConfig|Preferences|WiFi|Serial|SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|POLICY|ENABLE|ROW|LEVEL|SECURITY|ON|FOR|TO|USING|WITH|CHECK|EXISTS|JOIN|AND|OR|NOT|NULL|UUID|TEXT|TIMESTAMPTZ|BOOLEAN|JSONB|BIGINT|INT|PRIMARY|KEY|REFERENCES|DEFAULT|BEGIN|RETURN|RETURNS|LANGUAGE|PLPGSQL|DEFINER)$/i.test(
        tok
      )
    ) {
      return (
        <span key={i} className="font-semibold text-brand">
          {tok}
        </span>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}
