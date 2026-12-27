/**
 * jq Workbench — Pure, Zero-Dependency Core Engine
 *
 * Exports `window.JqWorkbench` (works in browsers and Node CLI tests):
 *   - Version matrix (jq 1.3–1.8) + lexer-aware compatibility guard
 *   - Structured CLI options catalog + terminal command builder (file/pipe/curl) + Unix recipes
 *   - Offset-tracking recursive-descent JSON AST (with NDJSON line fallback)
 *   - Version-aware right-click context menu action generator
 *   - Valid JSON stream recovery + RFC-4180 CSV converter (flattens nested objects)
 *   - Schema extractor + instant schema-aware NL→jq translator + LLM prompt helpers
 */
(function (root) {
  "use strict";

  // =========================================================================
  // 1. jq Version Matrix (1.3 – 1.8)
  // =========================================================================

  const JQ_VERSIONS = [
    {
      id: "1.8",
      label: "jq 1.8 (latest)",
      short: "1.8",
      wasmTarget: "jq/1.7",
      notes: "Adds -0/--raw-output0 (NUL-delimited), trim/ltrim/rtrim, --indent 0 newline fix, exact error positions."
    },
    {
      id: "1.7",
      label: "jq 1.7",
      short: "1.7",
      wasmTarget: "jq/1.7",
      notes: "Adds pick(...), abs, improved module resolution & native WASM build."
    },
    {
      id: "1.6",
      label: "jq 1.6",
      short: "1.6",
      wasmTarget: "jq/1.6",
      notes: "Adds builtins, stderr, halt/halt_error, IN, INDEX, JOIN, $ENV."
    },
    {
      id: "1.5",
      label: "jq 1.5",
      short: "1.5",
      wasmTarget: "jq/1.6",
      notes: "Adds regex (test/match/sub/gsub), try/catch, datetime, --stream, --indent, walk, first/last."
    },
    {
      id: "1.4",
      label: "jq 1.4",
      short: "1.4",
      wasmTarget: "jq/1.6",
      notes: "Adds -j/--join-output, .foo?, negative indices (.[-1]), keys_unsorted, split/join, flatten, ascii_downcase."
    },
    {
      id: "1.3",
      label: "jq 1.3 (legacy)",
      short: "1.3",
      wasmTarget: "jq/1.6",
      notes: "Core filters only: .[], map, select, keys, length, sort, unique, group_by, @csv. No regex, try/catch, or -j."
    }
  ];

  function compareVersions(a, b) {
    const pa = String(a || "1.8").split(".").map(Number);
    const pb = String(b || "1.8").split(".").map(Number);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const da = pa[i] || 0;
      const db = pb[i] || 0;
      if (da !== db) return da - db;
    }
    return 0;
  }

  function versionAtLeast(current, minVer) {
    return compareVersions(current, minVer) >= 0;
  }

  function getVersionInfo(ver) {
    return JQ_VERSIONS.find((v) => v.id === ver) || JQ_VERSIONS[0];
  }

  // =========================================================================
  // 2. CLI Options Catalog, Terminal Command Builder & Unix Recipes
  // =========================================================================

  const JQ_OPTIONS_CATALOG = [
    {
      id: "compact-output",
      short: "-c",
      long: "--compact-output",
      cliFlag: "-c",
      label: "Compact",
      desc: "Emit each JSON result on a single line (NDJSON / JSONL) instead of pretty-printing.",
      unixAnalog: "minified single-line JSONL",
      minVersion: "1.3",
      group: "output"
    },
    {
      id: "raw-output",
      short: "-r",
      long: "--raw-output",
      cliFlag: "-r",
      label: "Raw out",
      desc: "Print string values without surrounding JSON quotes—ideal for shell pipes.",
      unixAnalog: "like awk/cut plain text lines",
      minVersion: "1.3",
      group: "output"
    },
    {
      id: "raw-input",
      short: "-R",
      long: "--raw-input",
      cliFlag: "-R",
      label: "Raw in",
      desc: "Read each line as a plain string instead of parsing JSON (combine with -s for whole file).",
      unixAnalog: "like grep/sed line stream",
      minVersion: "1.3",
      group: "input"
    },
    {
      id: "slurp",
      short: "-s",
      long: "--slurp",
      cliFlag: "-s",
      label: "Slurp",
      desc: "Read all input objects/lines into one [...] array and run the filter once.",
      unixAnalog: "buffer all stdin into array",
      minVersion: "1.3",
      group: "input"
    },
    {
      id: "sort-keys",
      short: "-S",
      long: "--sort-keys",
      cliFlag: "-S",
      label: "Sort keys",
      desc: "Output every object's fields in alphabetical key order (great before diffing).",
      unixAnalog: "canonicalize before diff",
      minVersion: "1.3",
      group: "output"
    },
    {
      id: "null-input",
      short: "-n",
      long: "--null-input",
      cliFlag: "-n",
      label: "Null in",
      desc: "Ignore the input pane and run the filter once with null (build JSON from scratch).",
      unixAnalog: "jq -n '{a:1}'",
      minVersion: "1.3",
      group: "input"
    },
    {
      id: "exit-status",
      legacyId: "exit-code",
      short: "-e",
      long: "--exit-status",
      cliFlag: "-e",
      label: "Exit status",
      desc: "Exit non-zero (1) if final result is false/null, or (4) if no output (for bash if jq -e ...).",
      unixAnalog: "like grep -q status check",
      minVersion: "1.3",
      group: "behavior"
    },
    {
      id: "ascii-output",
      short: "-a",
      long: "--ascii-output",
      cliFlag: "-a",
      label: "ASCII",
      desc: "Escape all non-ASCII Unicode characters using \\uXXXX sequences.",
      unixAnalog: "ASCII-safe transport output",
      minVersion: "1.3",
      group: "output"
    },
    {
      id: "tab",
      short: "--tab",
      long: "--tab",
      cliFlag: "--tab",
      label: "Tab indent",
      desc: "Indent pretty-printed JSON using tab characters instead of 2 spaces.",
      unixAnalog: "tab-indented output",
      minVersion: "1.3",
      group: "output"
    },
    {
      id: "join-output",
      short: "-j",
      long: "--join-output",
      cliFlag: "-j",
      label: "Join",
      desc: "Like -r, plus omits trailing newlines after each output item.",
      unixAnalog: "like echo -n / tr -d '\\n'",
      minVersion: "1.4",
      group: "output"
    },
    {
      id: "stream",
      short: "--stream",
      long: "--stream",
      cliFlag: "--stream",
      label: "Stream",
      desc: "Parse input incrementally as [path, value] tuples for huge JSON payloads.",
      unixAnalog: "low-memory streaming parser",
      minVersion: "1.5",
      group: "input"
    },
    {
      id: "raw-output0",
      short: "-0",
      long: "--raw-output0",
      cliFlag: "-0",
      label: "NUL (-0)",
      desc: "Separate raw string outputs with NUL (\\0) bytes—safe for xargs -0.",
      unixAnalog: "like find -print0 | xargs -0",
      minVersion: "1.8",
      group: "output"
    }
  ];

  const UNIX_RECIPES = [
    {
      title: "Filter rows (like grep)",
      unix: "grep 'active' data.json",
      query: ".users | map(select(.active == true))",
      flags: [],
      minVersion: "1.3",
      desc: "Keep array items matching a condition."
    },
    {
      title: "Regex match (like grep -iE)",
      unix: "grep -iE 'admin|ops' users.txt",
      query: '.users | map(select(.role | test("admin|ops"; "i")))',
      flags: [],
      minVersion: "1.5",
      desc: "Case-insensitive regex filter (jq 1.5+)."
    },
    {
      title: "Pluck columns (like awk / cut)",
      unix: "awk '{print $1, $2}'",
      query: ".users[] | {name, email}",
      flags: ["compact-output"],
      minVersion: "1.3",
      desc: "Extract selected fields into compact NDJSON objects."
    },
    {
      title: "Group & count (like sort | uniq -c)",
      unix: "sort | uniq -c | sort -rn",
      query: ".users | group_by(.role) | map({role: .[0].role, count: length}) | sort_by(-.count)",
      flags: [],
      minVersion: "1.3",
      desc: "Aggregate counts per distinct field value."
    },
    {
      title: "Count items (like wc -l)",
      unix: "wc -l",
      query: ".users | length",
      flags: [],
      minVersion: "1.3",
      desc: "Count array items, object keys, or string length."
    },
    {
      title: "First 3 / Last item (like head / tail)",
      unix: "head -n 3 / tail -n 1",
      query: ".users[:3]",
      flags: [],
      minVersion: "1.3",
      desc: "Slice array items; use .[-1] (1.4+) or .[length-1] (1.3)."
    },
    {
      title: "Export flat CSV",
      unix: "csvformat / awk -F,",
      query: '(["name","role","email"], (.users[] | [.name, .role, .email])) | @csv',
      flags: ["raw-output"],
      minVersion: "1.3",
      desc: "Emit RFC-4180 CSV directly from jq."
    },
    {
      title: "Unique sorted values (like sort -u)",
      unix: "sort -u",
      query: "[.users[].role] | unique",
      flags: [],
      minVersion: "1.3",
      desc: "Deduplicate and sort extracted values."
    },
    {
      title: "Pick specific keys (jq 1.7+)",
      unix: "project subset of object keys",
      query: ".users | map(pick(.name, .role))",
      flags: [],
      minVersion: "1.7",
      desc: "Select a subset of keys cleanly (jq 1.7+)."
    },
    {
      title: "NUL-safe pipe (like find -print0)",
      unix: "jq -0 '...' | xargs -0 echo",
      query: ".users[].email",
      flags: ["raw-output0"],
      minVersion: "1.8",
      desc: "Emit NUL-separated strings safe for filenames/spaces (jq 1.8+)."
    },
    {
      title: "Trim whitespace (jq 1.8+)",
      unix: "sed 's/^ *//;s/ *$//'",
      query: ".users | map(.name |= trim)",
      flags: [],
      minVersion: "1.8",
      desc: "Strip leading/trailing whitespace with jq 1.8 trim builtin."
    },
    {
      title: "Discover all JSON paths",
      unix: "inspect nested schema",
      query: '[paths(scalars) | map(tostring) | join(".")] | unique',
      flags: [],
      minVersion: "1.3",
      desc: "List every dot-path to scalar leaves in the JSON."
    }
  ];

  function shellSingleQuote(str) {
    return "'" + String(str == null ? "" : str).replace(/'/g, "'\\''") + "'";
  }

  function buildCliCommand(query, activeOptionIds, indentVal, mode, fileName) {
    const ids = Array.isArray(activeOptionIds) ? activeOptionIds : [];
    const flagMap = new Map(JQ_OPTIONS_CATALOG.map((o) => [o.id, o.short]));
    const shortCluster = [];
    const longFlags = [];

    ids.forEach((id) => {
      const f = flagMap.get(id);
      if (!f) return;
      if (f.startsWith("--")) {
        longFlags.push(f);
      } else {
        shortCluster.push(f.slice(1));
      }
    });

    const parts = ["jq"];
    if (shortCluster.length > 0) parts.push("-" + shortCluster.join(""));
    longFlags.forEach((f) => parts.push(f));
    if (indentVal !== "" && indentVal !== "2" && indentVal !== null && indentVal !== undefined && !ids.includes("tab")) {
      parts.push("--indent", String(indentVal));
    }

    const filterArg = shellSingleQuote(query || ".");
    parts.push(filterArg);

    const fname = fileName || "input.json";
    const isNullInput = ids.includes("null-input");
    const isNulOut = ids.includes("raw-output0");

    if (mode === "pipe") {
      const cmd = (isNullInput ? "" : "cat " + fname + " | ") + parts.join(" ");
      return isNulOut ? cmd + " | xargs -0 -n1 echo" : cmd;
    }
    if (mode === "curl") {
      const cmd = (isNullInput ? "" : "curl -s https://api.example.com/data | ") + parts.join(" ");
      return isNulOut ? cmd + " | xargs -0 -n1 echo" : cmd;
    }
    if (mode === "file") {
      if (!isNullInput) parts.push(fname);
      const cmd = parts.join(" ");
      return isNulOut ? cmd + " | xargs -0 -n1 echo" : cmd;
    }
    // default "stdin": pure jq filter command without trailing filename
    const cmd = parts.join(" ");
    return isNulOut ? cmd + " | xargs -0 -n1 echo" : cmd;
  }

  // =========================================================================
  // 3. Lexer-Aware jq Version Compatibility Guard
  // =========================================================================

  /**
   * Strips string literals (preserving \( ... ) interpolated code!) and # comments
   * so identifiers inside string literals (e.g. .status == "test") never trigger
   * false version-compatibility errors.
   */
  function stripJqStringsAndComments(query) {
    const src = String(query || "");
    let out = "";
    let i = 0;

    function skipString() {
      i++; // opening "
      out += " ";
      while (i < src.length) {
        const ch = src[i];
        if (ch === "\\") {
          if (src[i + 1] === "(") {
            // Preserve interpolated jq expression inside \( ... )
            i += 2;
            out += " ";
            let depth = 1;
            while (i < src.length && depth > 0) {
              const ic = src[i];
              if (ic === '"') {
                skipString();
              } else if (ic === "#") {
                while (i < src.length && src[i] !== "\n") {
                  out += " ";
                  i++;
                }
              } else if (ic === "(") {
                depth++;
                out += ic;
                i++;
              } else if (ic === ")") {
                depth--;
                out += depth === 0 ? " " : ic;
                i++;
              } else {
                out += ic;
                i++;
              }
            }
          } else {
            out += "  ";
            i += 2;
          }
        } else if (ch === '"') {
          out += " ";
          i++;
          return;
        } else {
          out += ch === "\n" ? "\n" : " ";
          i++;
        }
      }
    }

    while (i < src.length) {
      const ch = src[i];
      if (ch === '"') {
        skipString();
      } else if (ch === "#") {
        while (i < src.length && src[i] !== "\n") {
          out += " ";
          i++;
        }
      } else {
        out += ch;
        i++;
      }
    }
    return out;
  }

  const VERSION_RULES = [
    // 1.4+
    { min: "1.4", re: /(?:\.[A-Za-z_][A-Za-z0-9_]*|\])\?/, name: "optional operator (?)", alt: "Remove '?' or switch to jq 1.4+." },
    { min: "1.4", re: /\[\s*-\d+\s*\]/, name: "negative array index (.[-1])", alt: "Use .[length - 1] in jq 1.3 or switch to jq 1.4+." },
    { min: "1.4", re: /\bkeys_unsorted\b/, name: "keys_unsorted", alt: "Use keys in jq 1.3 or switch to jq 1.4+." },
    { min: "1.4", re: /\b(flatten|ascii_downcase|ascii_upcase|ltrimstr|rtrimstr|split|join|any|all|combinations)\b/, name: "$1", alt: "Switch to jq 1.4+." },
    { min: "1.4", re: /\b(import|include|module)\b/, name: "module directive ($1)", alt: "Switch to jq 1.4+." },
    // 1.5+
    { min: "1.5", re: /\b(try|catch)\b/, name: "try/catch error handling", alt: "Use '?' optional chaining (1.4+) or switch to jq 1.5+." },
    { min: "1.5", re: /\b(test|match|capture|scan|splits|sub|gsub)\b/, name: "regex builtin ($1)", alt: "Use contains(...) in jq 1.3/1.4 or switch to jq 1.5+." },
    { min: "1.5", re: /\b(now|todate|fromdate|todateiso8601|fromdateiso8601|strftime|strptime|gmtime|mktime)\b/, name: "datetime builtin ($1)", alt: "Switch to jq 1.5+." },
    { min: "1.5", re: /\b(inputs|walk|transpose|isempty|nth|limit|first|last)\b/, name: "builtin ($1)", alt: "Switch to jq 1.5+." },
    { min: "1.5", re: /\bas\s*\[/, name: "array destructuring (as [...])", alt: "Switch to jq 1.5+." },
    // 1.6+
    { min: "1.6", re: /\b(builtins|stderr|halt|halt_error|IN|INDEX|JOIN)\b/, name: "builtin ($1)", alt: "Switch to jq 1.6+." },
    { min: "1.6", re: /\$ENV\b/, name: "$ENV", alt: "Use env in jq 1.4/1.5 or switch to jq 1.6+." },
    // 1.7+
    { min: "1.7", re: /\b(pick|abs|debug)\b/, name: "builtin ($1)", alt: "Use object construction {a,b} instead of pick() or switch to jq 1.7+." },
    // 1.8+
    { min: "1.8", re: /\b(trim|ltrim|rtrim|trimstr|skip)\b/, name: "builtin ($1)", alt: "Use sub/ltrimstr/rtrimstr in jq 1.5–1.7 or switch to jq 1.8." }
  ];

  function validateForJqVersion(query, activeOptionIds, indentVal, version) {
    const ver = version || "1.8";
    const ids = Array.isArray(activeOptionIds) ? activeOptionIds : [];

    // 1. Check CLI flag version requirements
    for (const id of ids) {
      const opt = JQ_OPTIONS_CATALOG.find((o) => o.id === id);
      if (opt && !versionAtLeast(ver, opt.minVersion)) {
        return {
          valid: false,
          error: `Flag ${opt.long} (${opt.short}) requires jq ${opt.minVersion}+ (selected: jq ${ver}).`,
          suggestion: `Uncheck ${opt.long} or switch the version selector to jq ${opt.minVersion}+.`
        };
      }
    }

    if (indentVal !== "" && indentVal !== "2" && indentVal !== null && indentVal !== undefined) {
      if (!versionAtLeast(ver, "1.5")) {
        return {
          valid: false,
          error: `Flag --indent ${indentVal} requires jq 1.5+ (selected: jq ${ver}).`,
          suggestion: "Reset Indent to Default (2) or switch to jq 1.5+."
        };
      }
    }

    // 2. Check filter syntax/builtins on comment- & string-stripped query
    const stripped = stripJqStringsAndComments(query);
    for (const rule of VERSION_RULES) {
      if (versionAtLeast(ver, rule.min)) continue;
      const m = stripped.match(rule.re);
      if (m) {
        const label = rule.name.replace("$1", m[1] || m[0]);
        return {
          valid: false,
          error: `${label} requires jq ${rule.min}+ (selected: jq ${ver}).`,
          suggestion: rule.alt
        };
      }
    }

    return { valid: true };
  }

  /**
   * Injects lightweight jq 1.8 compatibility shims when running on jq 1.7 WASM.
   */
  function prepareQueryForRuntime(query, version) {
    const q = String(query || "").trim() || ".";
    if (version !== "1.8") return q;

    const stripped = stripJqStringsAndComments(q);
    const shims = [];
    if (/\b(ltrim|trim)\b/.test(stripped)) {
      shims.push('def ltrim: sub("^[[:space:]]+"; "");');
    }
    if (/\b(rtrim|trim)\b/.test(stripped)) {
      shims.push('def rtrim: sub("[[:space:]]+$"; "");');
    }
    if (/\btrim\b/.test(stripped)) {
      shims.push("def trim: ltrim | rtrim;");
    }
    if (/\btrimstr\b/.test(stripped)) {
      shims.push("def trimstr(s): ltrimstr(s) | rtrimstr(s);");
    }
    if (/\bskip\b/.test(stripped)) {
      shims.push("def skip($n; f): foreach f as $x (0; . + 1; if . > $n then $x else empty end);");
    }

    return shims.length > 0 ? shims.join(" ") + " " + q : q;
  }

  // =========================================================================
  // 4. Offset-Tracking JSON AST & Path Helpers
  // =========================================================================

  function formatJqPath(segments, basePath) {
    const base = basePath !== undefined ? basePath : ".";
    if (!segments || segments.length === 0) return base;
    let out = base === "." ? "" : base;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (typeof seg === "number") {
        out = (out || ".") + "[" + seg + "]";
      } else if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(seg)) {
        out += "." + seg;
      } else {
        // Bracketed .["key"] is universally compatible across jq 1.3–1.8
        out = (out || ".") + "[" + JSON.stringify(String(seg)) + "]";
      }
    }
    return out || ".";
  }

  /**
   * Recursive-descent JSON parser preserving exact [start, end] offsets,
   * path segments, key ranges, values, and parent pointers.
   */
  function parseJsonWithSpans(text, baseOffset, basePath) {
    const src = String(text || "");
    const offsetShift = baseOffset || 0;
    const initPath = basePath || [];
    let i = 0;

    function skipWs() {
      while (i < src.length) {
        const c = src.charCodeAt(i);
        if (c === 32 || c === 9 || c === 10 || c === 13) i++;
        else break;
      }
    }

    function readStringToken() {
      const start = i;
      i++; // opening "
      let raw = '"';
      while (i < src.length) {
        const ch = src[i];
        raw += ch;
        i++;
        if (ch === "\\") {
          if (i >= src.length) throw new Error("Unterminated escape");
          raw += src[i];
          i++;
        } else if (ch === '"') {
          return { start: start + offsetShift, end: i + offsetShift, value: JSON.parse(raw) };
        }
      }
      throw new Error("Unterminated string");
    }

    function parseValue(pathSegs, parent) {
      skipWs();
      if (i >= src.length) throw new Error("Unexpected end of JSON");
      const start = i;
      const ch = src[i];

      if (ch === "{") {
        i++;
        const node = {
          type: "object",
          start: start + offsetShift,
          end: 0,
          pathSegments: pathSegs.slice(),
          value: {},
          children: [],
          parent: parent || null
        };
        skipWs();
        if (src[i] === "}") {
          i++;
          node.end = i + offsetShift;
          return node;
        }
        while (i < src.length) {
          skipWs();
          if (src[i] !== '"') throw new Error("Expected object key string");
          const keyTok = readStringToken();
          skipWs();
          if (src[i] !== ":") throw new Error("Expected ':' after key");
          i++;
          const child = parseValue(pathSegs.concat([keyTok.value]), node);
          child.key = keyTok.value;
          child.keyStart = keyTok.start;
          child.keyEnd = keyTok.end;
          node.value[keyTok.value] = child.value;
          node.children.push(child);
          skipWs();
          if (src[i] === ",") {
            i++;
            continue;
          }
          if (src[i] === "}") {
            i++;
            node.end = i + offsetShift;
            return node;
          }
          throw new Error("Expected ',' or '}' in object");
        }
        throw new Error("Unterminated object");
      }

      if (ch === "[") {
        i++;
        const node = {
          type: "array",
          start: start + offsetShift,
          end: 0,
          pathSegments: pathSegs.slice(),
          value: [],
          children: [],
          parent: parent || null
        };
        skipWs();
        if (src[i] === "]") {
          i++;
          node.end = i + offsetShift;
          return node;
        }
        let idx = 0;
        while (i < src.length) {
          const child = parseValue(pathSegs.concat([idx]), node);
          child.index = idx;
          node.value.push(child.value);
          node.children.push(child);
          idx++;
          skipWs();
          if (src[i] === ",") {
            i++;
            continue;
          }
          if (src[i] === "]") {
            i++;
            node.end = i + offsetShift;
            return node;
          }
          throw new Error("Expected ',' or ']' in array");
        }
        throw new Error("Unterminated array");
      }

      if (ch === '"') {
        const tok = readStringToken();
        return {
          type: "string",
          start: tok.start,
          end: tok.end,
          pathSegments: pathSegs.slice(),
          value: tok.value,
          children: [],
          parent: parent || null
        };
      }

      if (ch === "t" && src.slice(i, i + 4) === "true") {
        i += 4;
        return { type: "boolean", start: start + offsetShift, end: i + offsetShift, pathSegments: pathSegs.slice(), value: true, children: [], parent: parent || null };
      }
      if (ch === "f" && src.slice(i, i + 5) === "false") {
        i += 5;
        return { type: "boolean", start: start + offsetShift, end: i + offsetShift, pathSegments: pathSegs.slice(), value: false, children: [], parent: parent || null };
      }
      if (ch === "n" && src.slice(i, i + 4) === "null") {
        i += 4;
        return { type: "null", start: start + offsetShift, end: i + offsetShift, pathSegments: pathSegs.slice(), value: null, children: [], parent: parent || null };
      }

      const numMatch = src.slice(i).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
      if (numMatch) {
        i += numMatch[0].length;
        return {
          type: "number",
          start: start + offsetShift,
          end: i + offsetShift,
          pathSegments: pathSegs.slice(),
          value: Number(numMatch[0]),
          children: [],
          parent: parent || null
        };
      }

      throw new Error("Unexpected token at position " + (i + offsetShift));
    }

    const rootNode = parseValue(initPath, null);
    skipWs();
    if (i !== src.length) {
      throw new Error("Trailing content after JSON value at position " + (i + offsetShift));
    }
    return rootNode;
  }

  /**
   * Parses full JSON, or falls back to parsing the single NDJSON line containing cursorOffset.
   */
  function parseJsonContextAtOffset(text, cursorOffset) {
    const src = String(text || "");
    const pos = Math.max(0, Math.min(src.length, cursorOffset || 0));
    if (!src.trim()) return null;

    try {
      const ast = parseJsonWithSpans(src);
      return findNodeAtOffset(ast, pos, false);
    } catch (_) {
      // NDJSON fallback: try parsing the line containing cursorOffset
      const lineStart = src.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;
      let lineEnd = src.indexOf("\n", pos);
      if (lineEnd === -1) lineEnd = src.length;
      const line = src.slice(lineStart, lineEnd);
      if (!line.trim()) return null;
      try {
        const lineAst = parseJsonWithSpans(line, lineStart, []);
        return findNodeAtOffset(lineAst, pos, true);
      } catch (__) {
        return null;
      }
    }
  }

  function findNodeAtOffset(rootNode, offset, isNdjsonLine) {
    if (!rootNode) return null;

    function walk(node) {
      // Match property key span directly (returns that child value node)
      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        if (typeof child.keyStart === "number" && offset >= child.keyStart && offset <= child.keyEnd) {
          return child;
        }
        if (offset >= child.start && offset <= child.end) {
          return walk(child);
        }
      }
      return node;
    }

    const target = walk(rootNode);
    const path = formatJqPath(target.pathSegments);

    // Find nearest enclosing array ancestor (so right-clicking .users[1].role offers map/select!)
    let arrAnc = null;
    let cursor = target.parent;
    while (cursor) {
      if (cursor.type === "array") {
        arrAnc = cursor;
        break;
      }
      cursor = cursor.parent;
    }

    let enclosingArrayPath = null;
    let relativeSegments = [];
    let relativeSubPath = ".";
    let sampleKeys = [];

    if (arrAnc) {
      enclosingArrayPath = formatJqPath(arrAnc.pathSegments);
      // Skip the numeric array element index immediately following arrAnc.pathSegments
      relativeSegments = target.pathSegments.slice(arrAnc.pathSegments.length + 1);
      relativeSubPath = formatJqPath(relativeSegments);
      if (arrAnc.children.length > 0 && arrAnc.children[0].type === "object") {
        sampleKeys = Object.keys(arrAnc.children[0].value || {});
      }
    }

    return {
      node: target,
      path,
      pathSegments: target.pathSegments,
      type: target.type,
      value: target.value,
      key: target.key !== undefined ? target.key : null,
      isNdjsonLine: Boolean(isNdjsonLine),
      enclosingArrayPath,
      relativeSegments,
      relativeSubPath,
      arrayLength: target.type === "array" ? target.children.length : arrAnc ? arrAnc.children.length : 0,
      sampleKeys
    };
  }

  /**
   * Returns character span { start, end } covering the clicked node's full JSON scope
   * (including keyStart..end for object properties so the entire key: value highlights).
   */
  function getScopeSpan(ctx) {
    if (!ctx || !ctx.node) return null;
    const n = ctx.node;
    const start = typeof n.keyStart === "number" ? n.keyStart : n.start;
    const end = n.end;
    if (typeof start !== "number" || typeof end !== "number" || end < start) return null;
    return { start, end };
  }

  // =========================================================================
  // 5. Version-Aware Context Menu Action Generator
  // =========================================================================

  function shortPreview(val) {
    const s = JSON.stringify(val);
    if (s.length <= 24) return s;
    return s.slice(0, 21) + "...";
  }

  function escapeRegexLiteral(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function buildContextMenuActions(ctx, jqVersion) {
    if (!ctx) return [];
    const ver = jqVersion || "1.8";
    const path = ctx.path;
    const isRoot = path === ".";
    const arrPrefix = ctx.enclosingArrayPath === "." ? "" : (ctx.enclosingArrayPath || "") + " | ";
    const arrStream = (ctx.enclosingArrayPath === "." ? ".[]" : (ctx.enclosingArrayPath || "") + "[]");
    const groups = [];

    // Group 1: Focus / Path
    const focusItems = [
      {
        label: `jq this ${ctx.type} only`,
        query: path,
        rawOutput: false,
        hint: path
      },
      {
        label: "Copy jq path",
        action: "copy-path",
        value: path,
        hint: path
      }
    ];
    groups.push({ title: "Focus", items: focusItems });

    // Group 2: Array item filter IN / OUT (when inside an array!)
    if (ctx.enclosingArrayPath && ctx.relativeSegments.length > 0) {
      const rel = ctx.relativeSubPath;
      const isScalar =
        ctx.type === "string" || ctx.type === "number" || ctx.type === "boolean" || ctx.type === "null";
      const filterItems = [];

      if (isScalar) {
        const valJson = JSON.stringify(ctx.value);
        const valLabel = shortPreview(ctx.value);
        filterItems.push({
          label: `Filter IN: ${rel} == ${valLabel}`,
          query: `${arrPrefix}map(select(${rel} == ${valJson}))`
        });
        filterItems.push({
          label: `Filter OUT: ${rel} != ${valLabel}`,
          query: `${arrPrefix}map(select(${rel} != ${valJson}))`
        });

        if (ctx.type === "string" && String(ctx.value).length > 0) {
          if (versionAtLeast(ver, "1.5")) {
            const rx = JSON.stringify(escapeRegexLiteral(ctx.value));
            filterItems.push({
              label: `Match regex (jq ${ver}): ${rel} ~ ${valLabel}`,
              query: `${arrPrefix}map(select((${rel} | tostring) | test(${rx}; "i")))`
            });
          } else {
            filterItems.push({
              label: `Contains (jq ${ver} compat): ${rel}`,
              query: `${arrPrefix}map(select(${rel} | contains(${valJson})))`
            });
          }
        }

        if (ctx.type === "number") {
          filterItems.push({
            label: `Keep items where ${rel} >= ${ctx.value}`,
            query: `${arrPrefix}map(select(${rel} >= ${valJson}))`
          });
        }
      }

      filterItems.push({
        label: `Pluck ${rel} from all items`,
        query: `[${arrStream} | ${rel}]`
      });

      filterItems.push({
        label: `Remove ${rel} from all items`,
        query: `${arrPrefix}map(del(${rel}))`
      });

      if (ctx.relativeSegments.length === 1 && typeof ctx.relativeSegments[0] === "string") {
        const k = ctx.relativeSegments[0];
        if (versionAtLeast(ver, "1.7")) {
          filterItems.push({
            label: `Pick only {${k}} per item (jq 1.7+)`,
            query: `${arrPrefix}map(pick(${rel}))`
          });
        } else {
          const objExpr = /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? `{${k}}` : `{${JSON.stringify(k)}: ${rel}}`;
          filterItems.push({
            label: `Keep only {${k}} per item`,
            query: `${arrPrefix}map(${objExpr})`
          });
        }
      }

      groups.push({ title: `Filter Array (${ctx.enclosingArrayPath})`, items: filterItems });
    }

    // Group 3: Array operations (when right-clicking an array itself)
    if (ctx.type === "array") {
      const base = isRoot ? "" : path + " | ";
      const streamExpr = isRoot ? ".[]" : `${path}[]`;
      const lastExpr = versionAtLeast(ver, "1.4")
        ? `${isRoot ? "." : path}[-1]`
        : `${isRoot ? "." : path}[length - 1]`;

      const arrItems = [
        { label: "Unpack elements (.[] stream)", query: streamExpr },
        { label: `Count items (${ctx.arrayLength})`, query: `${base}length` },
        { label: "First item ([0])", query: `${isRoot ? "." : path}[0]` },
        { label: versionAtLeast(ver, "1.4") ? "Last item ([-1])" : "Last item ([length - 1])", query: lastExpr },
        { label: "Unique values", query: `${base}unique` }
      ];

      if (ctx.node.children.length > 0 && ctx.node.children[0].type === "object") {
        const keys = Object.keys(ctx.node.children[0].value || {}).slice(0, 8);
        if (keys.length > 0) {
          const hdrs = keys.map((k) => JSON.stringify(k)).join(",");
          const cols = keys.map((k) => formatJqPath([k])).join(", ");
          arrItems.push({
            label: "Convert to CSV (@csv)",
            query: `([${hdrs}], (${streamExpr} | [${cols}])) | @csv`,
            rawOutput: true
          });
        }
      }

      groups.push({ title: "Array Actions", items: arrItems });
    }

    // Group 4: Object operations
    if (ctx.type === "object") {
      const base = isRoot ? "" : path + " | ";
      const keysFn = versionAtLeast(ver, "1.4") ? "keys_unsorted" : "keys";
      const objItems = [
        { label: `List keys (${keysFn})`, query: `${base}${keysFn}` },
        { label: "Key/value entries (to_entries)", query: `${base}to_entries` }
      ];
      if (versionAtLeast(ver, "1.4") && !isRoot) {
        objItems.push({ label: "Sorted keys (keys)", query: `${base}keys` });
      }
      groups.push({ title: "Object Actions", items: objItems });
    }

    // Group 5: Exclusion / Delete node (non-root)
    if (!isRoot) {
      groups.push({
        title: "Exclude",
        items: [
          {
            label: `Exclude / delete ${path}`,
            query: `del(${path})`
          }
        ]
      });
    }

    return groups;
  }

  // =========================================================================
  // 6. Valid JSON Stream Parser & RFC-4180 CSV Converter
  // =========================================================================

  /**
   * Parses any sequence of concatenated or newline-delimited valid JSON values
   * (e.g. `{"a":1}\n{"a":2}` or `1\n2\n3` or `[1,2][3,4]`).
   */
  function parseJqJsonStream(text) {
    const src = String(text || "");
    const values = [];
    let i = 0;

    function skipWs() {
      while (i < src.length) {
        const c = src.charCodeAt(i);
        if (c === 32 || c === 9 || c === 10 || c === 13) i++;
        else break;
      }
    }

    function readOneValueEnd() {
      const ch = src[i];
      if (ch === "{" || ch === "[") {
        let depth = 0;
        let inStr = false;
        let esc = false;
        for (let j = i; j < src.length; j++) {
          const c = src[j];
          if (inStr) {
            if (esc) esc = false;
            else if (c === "\\") esc = true;
            else if (c === '"') inStr = false;
          } else {
            if (c === '"') inStr = true;
            else if (c === "{" || c === "[") depth++;
            else if (c === "}" || c === "]") {
              depth--;
              if (depth === 0) return j + 1;
            }
          }
        }
        return -1;
      }
      if (ch === '"') {
        let esc = false;
        for (let j = i + 1; j < src.length; j++) {
          const c = src[j];
          if (esc) esc = false;
          else if (c === "\\") esc = true;
          else if (c === '"') return j + 1;
        }
        return -1;
      }
      // Primitive (number, true, false, null)
      const rest = src.slice(i);
      const m = rest.match(/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
      if (m) return i + m[0].length;
      return -1;
    }

    skipWs();
    if (i >= src.length) return { ok: true, values: [] };

    while (i < src.length) {
      const end = readOneValueEnd();
      if (end === -1) return { ok: false, values: [] };
      const slice = src.slice(i, end);
      try {
        values.push(JSON.parse(slice));
      } catch (_) {
        return { ok: false, values: [] };
      }
      i = end;
      skipWs();
    }

    return { ok: true, values };
  }

  /**
   * Always returns a string guaranteed to pass JSON.parse().
   */
  function toValidJsonString(values, fallbackRawText, isNulDelimited) {
    if (Array.isArray(values) && values.length > 0) {
      return values.length === 1
        ? JSON.stringify(values[0], null, 2)
        : JSON.stringify(values, null, 2);
    }

    const raw = String(fallbackRawText || "");
    if (!raw.trim()) return "[]";

    // Last-resort recovery for raw unquoted text output (e.g. from -r / -j / -0)
    const sep = isNulDelimited ? "\0" : /\r?\n/;
    const lines = raw.split(sep).filter((line, idx, arr) => {
      return !(idx === arr.length - 1 && line === "");
    });
    if (lines.length === 1) return JSON.stringify(lines[0], null, 2);
    return JSON.stringify(lines, null, 2);
  }

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function flattenObject(obj, prefix, out) {
    const target = out || {};
    Object.keys(obj).forEach((k) => {
      const fullKey = prefix ? prefix + "." + k : k;
      const val = obj[k];
      if (isPlainObject(val) && Object.keys(val).length > 0) {
        flattenObject(val, fullKey, target);
      } else {
        target[fullKey] = val;
      }
    });
    return target;
  }

  function escapeCsvCell(val) {
    if (val === null || val === undefined) return "";
    const str = typeof val === "object" ? JSON.stringify(val) : String(val);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  /**
   * Smart RFC-4180 CSV exporter supporting:
   *  - Array of objects or stream of objects (nested plain objects flattened w/ dot notation)
   *  - Array/stream of arrays
   *  - Single plain object (1-row table)
   *  - Array/stream of primitives (1-column table with header "value")
   */
  function convertValuesToCsv(values) {
    if (!Array.isArray(values) || values.length === 0) return "";

    // Unwrap a single top-level array into rows
    const rows = values.length === 1 && Array.isArray(values[0]) ? values[0] : values;
    if (rows.length === 0) return "";

    // Case 1: Array/stream of plain objects (possibly mixed with nulls)
    if (rows.some(isPlainObject)) {
      const headers = [];
      const seen = new Set();
      const flatRows = rows.map((r) => {
        if (!isPlainObject(r)) return { value: r };
        const flat = flattenObject(r, "", {});
        Object.keys(flat).forEach((h) => {
          if (!seen.has(h)) {
            seen.add(h);
            headers.push(h);
          }
        });
        return flat;
      });
      if (rows.some((r) => !isPlainObject(r)) && !seen.has("value")) {
        headers.push("value");
      }
      const lines = [headers.map(escapeCsvCell).join(",")];
      flatRows.forEach((fr) => {
        lines.push(headers.map((h) => escapeCsvCell(fr[h])).join(","));
      });
      return lines.join("\n") + "\n";
    }

    // Case 2: Array/stream of arrays
    if (rows.every(Array.isArray)) {
      return rows.map((r) => r.map(escapeCsvCell).join(",")).join("\n") + "\n";
    }

    // Case 3: Primitives (strings, numbers, booleans, null)
    const lines = ["value"];
    rows.forEach((v) => lines.push(escapeCsvCell(v)));
    return lines.join("\n") + "\n";
  }

  // =========================================================================
  // 7. Compact Schema Extractor, Instant NL→jq & Tiny LLM Prompt Helpers
  // =========================================================================

  function extractCompactSchema(value, maxDepth) {
    const limit = typeof maxDepth === "number" ? maxDepth : 4;

    function describe(v, depth) {
      if (v === null) return "null";
      if (Array.isArray(v)) {
        if (v.length === 0) return "[]";
        if (depth >= limit) return `[${v.length} items]`;
        return "[" + describe(v[0], depth + 1) + "]";
      }
      if (typeof v === "object") {
        if (depth >= limit) return "{...}";
        const keys = Object.keys(v).slice(0, 12);
        const parts = keys.map((k) => k + ":" + describe(v[k], depth + 1));
        if (Object.keys(v).length > 12) parts.push("...");
        return "{" + parts.join(", ") + "}";
      }
      if (typeof v === "string") {
        const sample = v.length > 20 ? v.slice(0, 17) + "..." : v;
        return `str("${sample}")`;
      }
      return typeof v === "boolean" ? `bool(${v})` : `num(${v})`;
    }

    const out = describe(value, 0);
    return out.length > 600 ? out.slice(0, 597) + "..." : out;
  }

  function findPrimaryArrayInfo(parsed) {
    if (Array.isArray(parsed)) {
      const keys = parsed.length > 0 && isPlainObject(parsed[0]) ? Object.keys(parsed[0]) : [];
      return { path: ".", stream: ".[]", keys, sample: parsed[0] };
    }
    if (isPlainObject(parsed)) {
      const arrKey = Object.keys(parsed).find((k) => Array.isArray(parsed[k]));
      if (arrKey) {
        const p = formatJqPath([arrKey]);
        const arr = parsed[arrKey];
        const keys = arr.length > 0 && isPlainObject(arr[0]) ? Object.keys(arr[0]) : [];
        return { path: p, stream: p + "[]", keys, sample: arr[0] };
      }
      return { path: ".", stream: ".", keys: Object.keys(parsed), sample: parsed };
    }
    return { path: ".", stream: ".", keys: [], sample: parsed };
  }

  /**
   * Instant 0-MB schema-aware Natural Language → jq translator.
   * Returns { query, rawOutput, explanation } or null if unrecognized.
   */
  /**
   * Produces a compact real JSON sample (keeping genuine JSON syntax so tiny
   * coder LLMs like Qwen2.5-Coder-0.5B understand the structure accurately).
   */
  function buildCompactJsonSample(value, maxChars) {
    const cap = typeof maxChars === "number" ? maxChars : 720;

    function trimVal(v, depth) {
      if (v === null || typeof v === "boolean" || typeof v === "number") return v;
      if (typeof v === "string") {
        return v.length > 36 ? v.slice(0, 33) + "..." : v;
      }
      if (Array.isArray(v)) {
        if (depth >= 4) return [];
        return v.slice(0, 2).map((item) => trimVal(item, depth + 1));
      }
      if (typeof v === "object") {
        if (depth >= 4) return {};
        const out = {};
        Object.keys(v).slice(0, 14).forEach((k) => {
          out[k] = trimVal(v[k], depth + 1);
        });
        return out;
      }
      return v;
    }

    const str = JSON.stringify(trimVal(value, 0));
    return str.length > cap ? str.slice(0, cap - 3) + "..." : str;
  }

  function collectLeafPaths(sampleObj, prefix, out, depth) {
    const target = out || [];
    const d = depth || 0;
    if (!isPlainObject(sampleObj) || d > 3) return target;
    Object.keys(sampleObj).forEach((k) => {
      const segs = prefix.concat([k]);
      const val = sampleObj[k];
      target.push({ key: k, segments: segs, path: formatJqPath(segs), val });
      if (isPlainObject(val)) {
        collectLeafPaths(val, segs, target, d + 1);
      }
    });
    return target;
  }

  function wordStem(w) {
    const s = String(w || "").toLowerCase();
    if (s.endsWith("ies") && s.length > 4) return s.slice(0, -3) + "y";
    if (s.endsWith("statuses") || s.endsWith("addresses")) return s.slice(0, -2);
    if (s.endsWith("s") && !s.endsWith("ss") && s.length > 2) return s.slice(0, -1);
    return s;
  }

  /**
   * Instant 0-MB schema-aware Natural Language → jq translator.
   * Supports plural nouns ("names" -> name, "ages" -> age), nested keys ("region" -> .meta.region),
   * array projections ("extract the users names and ages into an array"), filtering, sorting,
   * grouping, aggregations, slicing, key deletion, and CSV.
   */
  function translateNlToJqInstant(prompt, parsedInput, jqVersion) {
    const p = String(prompt || "").trim();
    if (!p) return null;
    const lower = p.toLowerCase();
    const ver = jqVersion || "1.8";
    const info = findPrimaryArrayInfo(parsedInput);
    const isArr = info.stream.endsWith("[]");

    // Resolve target array (prefer explicit array key mentioned in prompt, incl. plural/singular)
    let targetPath = info.path;
    let targetSample = info.sample;
    let targetArrKey = "";
    if (isPlainObject(parsedInput)) {
      for (const k of Object.keys(parsedInput)) {
        if (Array.isArray(parsedInput[k])) {
          const kl = k.toLowerCase();
          const stem = wordStem(kl);
          if (new RegExp("\\b(?:" + escapeRegexLiteral(kl) + "|" + escapeRegexLiteral(stem) + "s?)\\b").test(lower)) {
            targetPath = formatJqPath([k]);
            targetSample = parsedInput[k][0];
            targetArrKey = k;
            break;
          }
        }
      }
      if (!targetArrKey && targetPath !== ".") {
        targetArrKey = Object.keys(parsedInput).find((k) => formatJqPath([k]) === targetPath) || "";
      }
    }
    const targetArrStem = targetArrKey ? wordStem(targetArrKey.toLowerCase()) : "";
    const tPrefix = targetPath === "." ? "" : targetPath + " | ";
    const tStream = targetPath === "." ? ".[]" : targetPath + "[]";
    const fieldEntries = isPlainObject(targetSample) ? collectLeafPaths(targetSample, [], [], 0) : [];
    const targetKeys = isPlainObject(targetSample) ? Object.keys(targetSample) : [];

    // Match single field name (exact, plural/singular stem, or nested leaf key)
    function findFieldEntry(word) {
      const raw = String(word || "").trim().toLowerCase();
      if (!raw) return null;
      const stem = wordStem(raw);
      return (
        fieldEntries.find((f) => f.key.toLowerCase() === raw || f.path.toLowerCase() === "." + raw) ||
        fieldEntries.find((f) => wordStem(f.key) === stem) ||
        fieldEntries.find((f) => raw.includes(f.key.toLowerCase()) || f.key.toLowerCase() === stem) ||
        null
      );
    }

    // Match all top-level or nested fields mentioned in a slice of prompt (handling plurals like "names", "ages")
    function mentionedFieldsInText(textSlice) {
      const slice = String(textSlice || "");
      const tokens = slice.match(/[a-z0-9_]+/g) || [];
      const tokenStems = new Set(tokens.map(wordStem));
      const matched = [];
      const seenPaths = new Set();

      // Prefer exact/stem matches in prompt word order
      tokens.forEach((tok) => {
        const stem = wordStem(tok);
        if (targetArrStem && stem === targetArrStem) {
          const explicitlyDotReferenced =
            targetArrKey && slice.includes(`${targetArrKey.toLowerCase()}.${tok}`);
          if (!explicitlyDotReferenced) return;
        }
        const hit =
          fieldEntries.find((f) => f.key.toLowerCase() === tok) ||
          fieldEntries.find((f) => wordStem(f.key) === stem);
        if (hit && !seenPaths.has(hit.path)) {
          // Don't match generic container object if one of its children is explicitly matched
          const isContainerWithChildMatched =
            isPlainObject(hit.val) &&
            Object.keys(hit.val).some((ck) => tokenStems.has(wordStem(ck)));
          if (!isContainerWithChildMatched) {
            seenPaths.add(hit.path);
            matched.push(hit);
          }
        }
      });
      return matched;
    }

    function mentionedFieldEntries() {
      return mentionedFieldsInText(lower);
    }

    // 1. CSV export
    if (/\b(csv|spreadsheet|excel|table)\b/.test(lower) && fieldEntries.length > 0) {
      const found = mentionedFieldEntries();
      const useFields = found.length > 0 ? found : targetKeys.slice(0, 6).map((k) => ({ key: k, path: formatJqPath([k]) }));
      const hdrs = useFields.map((f) => JSON.stringify(f.key)).join(",");
      const rowExpr = useFields.map((f) => f.path).join(", ");
      return {
        query: `([${hdrs}], (${tStream} | [${rowExpr}])) | @csv`,
        rawOutput: true,
        explanation: `Converts ${targetPath} to RFC-4180 CSV (${useFields.map((f) => f.key).join(", ")})`
      };
    }

    // 2. Count / Group by
    const groupMatch = lower.match(/(?:count|group)\s+(?:\w+\s+)?by\s+([a-z0-9_.-]+)/);
    if (groupMatch) {
      const f = findFieldEntry(groupMatch[1]);
      const k = f ? f.key : groupMatch[1];
      const kp = f ? f.path : formatJqPath([k]);
      return {
        query: `${tPrefix}group_by(${kp}) | map({${/^[A-Za-z_]/.test(k) ? k : JSON.stringify(k)}: .[0]${kp}, count: length}) | sort_by(-.count)`,
        rawOutput: false,
        explanation: `Groups items by ${kp} and counts each group (descending)`
      };
    }

    if (/^(?:how many|count|total number|length)\b/.test(lower)) {
      return {
        query: `${tPrefix}length`,
        rawOutput: false,
        explanation: `Counts items in ${targetPath}`
      };
    }

    // 3. Delete / remove key
    const delMatch = lower.match(/(?:delete|remove|drop|exclude|without)\s+(?:the\s+)?(?:key|field\s+)?([a-z0-9_.-]+)/);
    if (delMatch && findFieldEntry(delMatch[1]) && !/\bwhere\b/.test(lower)) {
      const f = findFieldEntry(delMatch[1]);
      return {
        query: isArr ? `${tPrefix}map(del(${f.path}))` : `del(${f.path})`,
        rawOutput: false,
        explanation: `Deletes field ${f.path} from ${isArr ? "each item" : "the object"}`
      };
    }

    // 4. Filter by comparison / equality (+ optional field projection & trailing sort!)
    function formatScalarLiteral(rawVal) {
      const cleaned = String(rawVal || "").trim().replace(/^["']|["']$/g, "").replace(/[.,!?]+$/, "").trim();
      if (cleaned === "true" || cleaned === "false" || cleaned === "null") return { lit: cleaned, raw: cleaned };
      if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) return { lit: cleaned, raw: cleaned };
      return { lit: JSON.stringify(cleaned), raw: cleaned };
    }

    function buildFilterResult(cond, prefixText, sortKeyRaw, sortDir, desc) {
      const prefixFields = mentionedFieldsInText(prefixText);
      const stringTransforms = detectStringTransforms(prefixText, ver);
      let q;
      if (prefixFields.length === 1) {
        const pipeSuffix = stringTransforms.ops.length > 0 ? " | " + stringTransforms.ops.join(" | ") : "";
        q = `[${tStream} | select(${cond}) | ${prefixFields[0].path}${pipeSuffix}]`;
      } else if (prefixFields.length > 1) {
        const pipeSuffix = stringTransforms.ops.length > 0 ? " | " + stringTransforms.ops.join(" | ") : "";
        const objParts = prefixFields.map((pf) => {
          const isTopSimple = pf.segments.length === 1 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(pf.key);
          const valExpr = typeof pf.val === "string" ? pf.path + pipeSuffix : pf.path;
          if (isTopSimple && valExpr === pf.path) return pf.key;
          return `${JSON.stringify(pf.key)}: ${valExpr}`;
        }).join(", ");
        q = `[${tStream} | select(${cond}) | {${objParts}}]`;
      } else {
        q = `${tPrefix}map(select(${cond}))`;
      }
      if (sortKeyRaw) {
        const sf = findFieldEntry(sortKeyRaw);
        const skp = sf ? sf.path : formatJqPath([sortKeyRaw]);
        q += sortDir && sortDir.startsWith("desc") ? ` | sort_by(${skp}) | reverse` : ` | sort_by(${skp})`;
      }
      return {
        query: q,
        rawOutput: false,
        explanation: `${desc}${sortKeyRaw ? ` sorted by ${sortKeyRaw} ${sortDir || "asc"}` : ""}`
      };
    }

    // Strip optional trailing "and/then sort by <field> [asc|desc]"
    const trailingSortMatch = lower.match(/\s+(?:and|then)\s+sort(?:\s+by)?\s+([a-z0-9_.-]+)(?:\s+(desc|descending|asc|ascending))?\s*$/);
    const bodyLower = trailingSortMatch ? lower.slice(0, trailingSortMatch.index).trim() : lower;
    const tSortKey = trailingSortMatch ? trailingSortMatch[1] : "";
    const tSortDir = trailingSortMatch ? (trailingSortMatch[2] || "asc") : "";

    const clauseMatch =
      bodyLower.match(/\b(?:where|with|whose|having|when|if|that\s+have|who\s+have)\s+(?:an?\s+|the\s+)?([a-z0-9_.-]+)\s+([\s\S]+)$/) ||
      bodyLower.match(/\b(?:where|with|whose|having|when|if)\s+(?:an?\s+|the\s+)?([a-z0-9_.-]+)\s*((?:>=|<=|!==?|==|=|>|<)\s*.+)$/);

    if (clauseMatch) {
      const rawKey = clauseMatch[1];
      const remainder = clauseMatch[2].trim();
      const prefixText = bodyLower.slice(0, clauseMatch.index);
      const f = findFieldEntry(rawKey);
      const kp = f ? f.path : formatJqPath([rawKey]);

      let cond = "";
      let m;
      if ((m = remainder.match(/^(?:does\s+not\s+contain|doesn't\s+contain|not\s+containing)\s+(.+)$/))) {
        const v = formatScalarLiteral(m[1]).raw;
        cond = versionAtLeast(ver, "1.5")
          ? `((${kp} | tostring) | test(${JSON.stringify(escapeRegexLiteral(v))}; "i") | not)`
          : `(${kp} | contains(${JSON.stringify(v)}) | not)`;
      } else if ((m = remainder.match(/^(?:(?:is\s+not|isn't|not\s+equal(?:\s+to)?|not)\s+|(?:!==?|<>)\s*)(.+)$/))) {
        cond = `${kp} != ${formatScalarLiteral(m[1]).lit}`;
      } else if ((m = remainder.match(/^(?:>=|at\s+least|greater\s+than\s+or\s+equal(?:\s+to)?|no\s+less\s+than)\s*(.+)$/))) {
        cond = `${kp} >= ${formatScalarLiteral(m[1]).lit}`;
      } else if ((m = remainder.match(/^(?:<=|at\s+most|less\s+than\s+or\s+equal(?:\s+to)?|no\s+more\s+than)\s*(.+)$/))) {
        cond = `${kp} <= ${formatScalarLiteral(m[1]).lit}`;
      } else if ((m = remainder.match(/^(?:>|greater\s+than|more\s+than|older\s+than|higher\s+than|over|above|exceeds?)\s*(.+)$/))) {
        cond = `${kp} > ${formatScalarLiteral(m[1]).lit}`;
      } else if ((m = remainder.match(/^(?:<|less\s+than|fewer\s+than|younger\s+than|lower\s+than|under|below)\s*(.+)$/))) {
        cond = `${kp} < ${formatScalarLiteral(m[1]).lit}`;
      } else if ((m = remainder.match(/^(?:starts?\s+with|starting\s+with|begins?\s+with)\s+(.+)$/))) {
        cond = `${kp} | startswith(${JSON.stringify(formatScalarLiteral(m[1]).raw)})`;
      } else if ((m = remainder.match(/^(?:ends?\s+with|ending\s+with)\s+(.+)$/))) {
        cond = `${kp} | endswith(${JSON.stringify(formatScalarLiteral(m[1]).raw)})`;
      } else if ((m = remainder.match(/^(?:contains?|containing|includes?|including|matching|matches)\s+(.+)$/))) {
        const v = formatScalarLiteral(m[1]).raw;
        cond = versionAtLeast(ver, "1.5")
          ? `(${kp} | tostring) | test(${JSON.stringify(escapeRegexLiteral(v))}; "i")`
          : `${kp} | contains(${JSON.stringify(v)})`;
      } else if ((m = remainder.match(/^(?:(?:is\s+equal\s+to|equals?|equal\s+to|is|of)\s+|(?:===?|=)\s*)(.+)$/))) {
        cond = `${kp} == ${formatScalarLiteral(m[1]).lit}`;
      } else if (
        f &&
        /^(?:["'][^"']+["']|-?\d+(?:\.\d+)?|true|false|null|[a-z0-9_@.-]+)$/.test(remainder) &&
        !/^(?:and|or|sort|split)\b/.test(remainder)
      ) {
        cond = `${kp} == ${formatScalarLiteral(remainder).lit}`;
      }

      if (cond) {
        return buildFilterResult(cond, prefixText, tSortKey, tSortDir, `Filters ${targetPath} where ${cond}`);
      }
    }

    // 4b. Shorthand age comparison ("users older than 40" / "users younger than 30")
    const ageCmpMatch = bodyLower.match(/\b(older|younger)\s+than\s+(-?\d+(?:\.\d+)?)\b/);
    if (ageCmpMatch && findFieldEntry("age")) {
      const f = findFieldEntry("age");
      const op = ageCmpMatch[1] === "older" ? ">" : "<";
      const prefixText = bodyLower.slice(0, ageCmpMatch.index);
      const cond = `${f.path} ${op} ${ageCmpMatch[2]}`;
      return buildFilterResult(cond, prefixText, tSortKey, tSortDir, `Filters ${targetPath} where ${cond}`);
    }

    // 4c. Shorthand boolean adjective filter ("show active users", "show inactive users")
    if (isPlainObject(targetSample)) {
      const boolKeys = Object.keys(targetSample).filter((k) => typeof targetSample[k] === "boolean");
      for (const bKey of boolKeys) {
        const bl = bKey.toLowerCase();
        const negRe = new RegExp(`\\b(?:in${escapeRegexLiteral(bl)}|not\\s+${escapeRegexLiteral(bl)}|non-?${escapeRegexLiteral(bl)})\\b`);
        const posRe = new RegExp(`\\b(?:show|list|get|find|filter|only|just|all)\\s+(?:only\\s+|all\\s+|the\\s+)?${escapeRegexLiteral(bl)}\\b`);
        const kp = formatJqPath([bKey]);
        if (negRe.test(bodyLower)) {
          const idx = bodyLower.search(negRe);
          return buildFilterResult(`${kp} == false`, bodyLower.slice(0, idx), tSortKey, tSortDir, `Filters ${targetPath} where ${kp} == false`);
        }
        if (posRe.test(bodyLower)) {
          const idx = bodyLower.search(posRe);
          return buildFilterResult(`${kp} == true`, bodyLower.slice(0, idx), tSortKey, tSortDir, `Filters ${targetPath} where ${kp} == true`);
        }
      }
    }

    // 5. Sort
    const sortMatch = lower.match(/sort(?:\s+\w+)?\s+by\s+([a-z0-9_.-]+)(?:\s+(desc|descending|asc|ascending|reverse|high to low))?/);
    if (sortMatch) {
      const f = findFieldEntry(sortMatch[1]);
      const kp = f ? f.path : formatJqPath([sortMatch[1]]);
      const isDesc = Boolean(sortMatch[2] && /desc|reverse|high/.test(sortMatch[2]));
      return {
        query: `${tPrefix}sort_by(${kp})${isDesc ? " | reverse" : ""}`,
        rawOutput: false,
        explanation: `Sorts ${targetPath} by ${kp} (${isDesc ? "descending" : "ascending"})`
      };
    }

    // 6. Sum / Average / Min / Max
    const aggMatch = lower.match(/\b(sum|total|avg|average|mean|min|minimum|max|maximum)\b(?:\s+of)?(?:\s+([a-z0-9_.-]+))?/);
    if (aggMatch && (aggMatch[2] || targetKeys.length === 0)) {
      const fn = aggMatch[1];
      const f = aggMatch[2] ? findFieldEntry(aggMatch[2]) : null;
      const kp = f ? f.path : (aggMatch[2] ? formatJqPath([aggMatch[2]]) : null);
      const arrExpr = kp ? `[${tStream}${kp}]` : targetPath;
      if (fn === "sum" || fn === "total") {
        return { query: `${arrExpr} | add`, rawOutput: false, explanation: `Sums ${kp || targetPath}` };
      }
      if (fn === "avg" || fn === "average" || fn === "mean") {
        return { query: `${arrExpr} | (add / length)`, rawOutput: false, explanation: `Averages ${kp || targetPath}` };
      }
      if (fn.startsWith("min")) {
        return { query: `${arrExpr} | min`, rawOutput: false, explanation: `Minimum value of ${kp || targetPath}` };
      }
      if (fn.startsWith("max")) {
        return { query: `${arrExpr} | max`, rawOutput: false, explanation: `Maximum value of ${kp || targetPath}` };
      }
    }

    // 7. Unique
    if (/\b(unique|distinct|dedup)\b/.test(lower)) {
      const found = mentionedFieldEntries();
      if (found.length === 1) {
        return {
          query: `[${tStream}${found[0].path}] | unique`,
          rawOutput: false,
          explanation: `Unique sorted values of ${found[0].path}`
        };
      }
      return { query: `${tPrefix}unique`, rawOutput: false, explanation: `Unique elements in ${targetPath}` };
    }

    // 8. First / Last N items
    const sliceMatch = lower.match(/\b(first|top|last)\s+(\d+)\b/);
    if (sliceMatch) {
      const n = Number(sliceMatch[2]);
      if (sliceMatch[1] === "last") {
        const expr = versionAtLeast(ver, "1.4") ? `[-${n}:]` : `[length - ${n}:]`;
        return {
          query: `${targetPath === "." ? "." : targetPath}${expr}`,
          rawOutput: false,
          explanation: `Last ${n} items from ${targetPath}`
        };
      }
      return {
        query: `${targetPath === "." ? "." : targetPath}[:${n}]`,
        rawOutput: false,
        explanation: `First ${n} items from ${targetPath}`
      };
    }

    // 9. Keys / paths
    if (/\b(all keys|list keys|object keys|keys)\b/.test(lower)) {
      const fn = versionAtLeast(ver, "1.4") ? "keys_unsorted" : "keys";
      return { query: `${tPrefix}${fn}`, rawOutput: false, explanation: `Lists keys using ${fn}` };
    }
    if (/\bpaths\b/.test(lower)) {
      return {
        query: '[paths(scalars) | map(tostring) | join(".")] | unique',
        rawOutput: false,
        explanation: "Lists all scalar dot-paths in the JSON document"
      };
    }

    // 10. Pluck / project specific fields into array (handles plurals, nested keys & string transforms!)
    const stringTransforms = detectStringTransforms(lower, ver);
    const foundFields = mentionedFieldEntries();
    if (foundFields.length > 0 && /\b(only|just|pluck|extract|get|show|list|pick|select|array|map|pull|grab|into|return|returns|give|output|fetch|display|print|values?|split|lowercase|lower\s+case|uppercase|upper\s+case|trim|trimmed)\b/.test(lower)) {
      if (foundFields.length === 1) {
        const pipeSuffix = stringTransforms.ops.length > 0 ? " | " + stringTransforms.ops.join(" | ") : "";
        const descSuffix = stringTransforms.labels.length > 0 ? ` (${stringTransforms.labels.join(", ")})` : "";
        return {
          query: `[${tStream} | ${foundFields[0].path}${pipeSuffix}]`,
          rawOutput: false,
          explanation: `Extracts ${foundFields[0].path} from each item into an array${descSuffix}`
        };
      }
      // If user explicitly asks for "array of arrays" / "tuples"
      if (/\b(tuples?|array of arrays|pairs)\b/.test(lower)) {
        return {
          query: `[${tStream} | [${foundFields.map((f) => f.path).join(", ")}]]`,
          rawOutput: false,
          explanation: `Extracts [${foundFields.map((f) => f.key).join(", ")}] tuples into an array`
        };
      }
      const pipeSuffix = stringTransforms.ops.length > 0 ? " | " + stringTransforms.ops.join(" | ") : "";
      const objParts = foundFields.map((f) => {
        const isTopSimple = f.segments.length === 1 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(f.key);
        const valExpr = typeof f.val === "string" ? f.path + pipeSuffix : f.path;
        if (isTopSimple && valExpr === f.path) return f.key;
        return `${JSON.stringify(f.key)}: ${valExpr}`;
      }).join(", ");
      const descSuffix = stringTransforms.labels.length > 0 ? ` (${stringTransforms.labels.join(", ")})` : "";
      return {
        query: `[${tStream} | {${objParts}}]`,
        rawOutput: false,
        explanation: `Extracts {${foundFields.map((f) => f.key).join(", ")}} for each item into an array${descSuffix}`
      };
    }

    return null;
  }

  function normalizeSplitDelimName(raw) {
    const key = String(raw || "").toLowerCase().replace(/\s+/g, " ").trim();
    const map = {
      "forward slash": "/",
      "forward slashes": "/",
      slash: "/",
      slashes: "/",
      backslash: "\\",
      backslashes: "\\",
      "vertical bar": "|",
      "vertical bars": "|",
      pipe: "|",
      pipes: "|",
      "line break": "\n",
      "line breaks": "\n",
      newline: "\n",
      newlines: "\n",
      whitespace: " ",
      whitespaces: " ",
      space: " ",
      spaces: " ",
      semicolon: ";",
      semicolons: ";",
      underscore: "_",
      underscores: "_",
      ampersand: "&",
      ampersands: "&",
      period: ".",
      periods: ".",
      dot: ".",
      dots: ".",
      hyphen: "-",
      hyphens: "-",
      dash: "-",
      dashes: "-",
      comma: ",",
      commas: ",",
      colon: ":",
      colons: ":",
      equal: "=",
      equals: "=",
      hash: "#",
      hashes: "#",
      pound: "#",
      pounds: "#",
      plus: "+",
      pluses: "+",
      tab: "\t",
      tabs: "\t"
    };
    return map[key];
  }

  function detectStringTransforms(lower, jqVersion) {
    const ver = jqVersion || "1.8";
    const ops = [];
    const labels = [];

    if (versionAtLeast(ver, "1.4")) {
      // 1. Quoted delimiter: split by "," / split on ':' / split with `@`
      const quotedSplit = lower.match(/\bsplit(?:\s+(?:each|them|it|values?|strings?|fields?))?(?:\s+(?:by|on|at|with|using))?\s+["'`]([^"'`]+)["'`]/);
      if (quotedSplit) {
        ops.push(`split(${JSON.stringify(quotedSplit[1])})`);
        labels.push(`split by ${JSON.stringify(quotedSplit[1])}`);
      } else {
        // 2. Literal symbol delimiter without broken trailing \b (handles trailing @, /, etc.)
        const symbolSplit = lower.match(/\bsplit(?:\s+(?:each|them|it|values?|strings?|fields?))?(?:\s+(?:by|on|at|with|using))(?:\s+(?:the|a|an))?\s+(@|,|\.|\/|\\|-|_|:|;|\||\+|&|#|=)(?=\s|$|[)\].,!?])/);
        if (symbolSplit) {
          ops.push(`split(${JSON.stringify(symbolSplit[1])})`);
          labels.push(`split by ${JSON.stringify(symbolSplit[1])}`);
        } else {
          // 3. Explicit "at" noun phrase (guards against "split at comma" preposition collision)
          const atNounSplit =
            lower.match(/\bsplit(?:\s+(?:each|them|it|values?|strings?|fields?))?(?:\s+(?:by|on|at|with|using))?(?:\s+(?:the|a|an))?\s+at\s+(?:sign|symbol|mark|char(?:acter)?)s?\b/) ||
            lower.match(/\bsplit(?:\s+(?:each|them|it|values?|strings?|fields?))?\s+(?:by|on|with|using)(?:\s+(?:the|a|an))?\s+at\b/);
          if (atNounSplit) {
            ops.push('split("@")');
            labels.push('split by "@"');
          } else {
            // 4. Named delimiters (optional trailing "sign/symbol/mark/char/character")
            const namedSplit = lower.match(/\bsplit(?:\s+(?:each|them|it|values?|strings?|fields?))?(?:\s+(?:by|on|at|with|using))?(?:\s+(?:the|a|an))?\s+(forward\s+slash(?:es)?|backslash(?:es)?|vertical\s+bars?|line\s+breaks?|whitespaces?|semicolons?|underscores?|ampersands?|newlines?|periods?|hyphens?|slash(?:es)?|commas?|colons?|spaces?|dash(?:es)?|equals?|hash(?:es)?|pounds?|pipes?|plus(?:es)?|tabs?|dots?)(?:\s+(?:sign|symbol|mark|char(?:acter)?))?s?\b/);
            if (namedSplit) {
              const delim = normalizeSplitDelimName(namedSplit[1]);
              if (delim !== undefined) {
                ops.push(`split(${JSON.stringify(delim)})`);
                labels.push(`split by ${JSON.stringify(delim)}`);
              }
            }
          }
        }
      }

      if (/\b(lowercase|lower\s+case|downcase|to\s+lower)\b/.test(lower)) {
        ops.push("ascii_downcase");
        labels.push("lowercase");
      }
      if (/\b(uppercase|upper\s+case|upcase|to\s+upper)\b/.test(lower)) {
        ops.push("ascii_upcase");
        labels.push("uppercase");
      }
    }

    if (/\b(trim|trimmed|strip\s+whitespace)\b/.test(lower)) {
      if (versionAtLeast(ver, "1.8")) {
        ops.push("trim");
        labels.push("trim");
      } else if (versionAtLeast(ver, "1.5")) {
        ops.push('sub("^[[:space:]]+|[[:space:]]+$"; "")');
        labels.push("trim");
      }
    }

    return { ops, labels };
  }

  /**
   * Lists actual valid jq paths present in the user's JSON (capped for compact prompts).
   */
  function extractValidJqPaths(parsedInput, maxPaths) {
    const cap = typeof maxPaths === "number" ? maxPaths : 24;
    const paths = [];
    const seen = new Set();

    function add(p) {
      if (!seen.has(p) && paths.length < cap) {
        seen.add(p);
        paths.push(p);
      }
    }

    function walk(val, prefix, depth) {
      if (depth > 3 || paths.length >= cap) return;
      if (Array.isArray(val)) {
        const arrPath = (prefix === "." ? "." : prefix) + "[]";
        add(arrPath);
        if (val.length > 0 && isPlainObject(val[0])) {
          walk(val[0], arrPath, depth + 1);
        }
      } else if (isPlainObject(val)) {
        Object.keys(val).forEach((k) => {
          const p = formatJqPath([k], prefix);
          add(p);
          if (isPlainObject(val[k]) || Array.isArray(val[k])) {
            walk(val[k], p, depth + 1);
          }
        });
      }
    }

    walk(parsedInput, ".", 0);
    return paths;
  }

  /**
   * Checks a failed jq candidate against keys present in the input JSON
   * so retry prompts can explicitly tell a 0.5B model which hallucinated key caused null.
   */
  function diagnoseMissingPaths(candidate, parsedInput) {
    if (!candidate || !isPlainObject(parsedInput)) return "";
    const topKeys = Object.keys(parsedInput);
    const allKeys = new Set();
    (function collectKeys(val, depth) {
      if (depth > 5 || !val || typeof val !== "object") return;
      if (Array.isArray(val)) {
        if (val.length > 0) collectKeys(val[0], depth + 1);
      } else {
        Object.keys(val).forEach((k) => {
          allKeys.add(k);
          collectKeys(val[k], depth + 1);
        });
      }
    })(parsedInput, 0);

    const stripped = stripJqStringsAndComments(candidate);
    const refs = [...stripped.matchAll(/(?:^|[\s[(\|,;:])\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]);
    const missing = [...new Set(refs)].filter((k) => !allKeys.has(k));
    if (missing.length === 0) return "";
    return (
      `Key(s) ${missing.map((k) => "'." + k + "'").join(", ")} do NOT exist anywhere in this JSON. ` +
      `Valid top-level keys are: ${topKeys.join(", ")}.`
    );
  }

  /**
   * Resolves field names mentioned in a natural language prompt (including JS dot notation
   * like "users.email" or plural nouns like "names") against the parsed JSON schema.
   */
  function resolvePromptFieldHints(prompt, parsedInput) {
    const p = String(prompt || "").trim();
    if (!p || !parsedInput || typeof parsedInput !== "object") return [];
    const lower = p.toLowerCase();

    const info = findPrimaryArrayInfo(parsedInput);
    let targetPath = info.path;
    let targetSample = info.sample;
    let targetArrKey = "";
    let isArr = info.stream.endsWith("[]");

    if (isPlainObject(parsedInput)) {
      for (const k of Object.keys(parsedInput)) {
        if (Array.isArray(parsedInput[k])) {
          const kl = k.toLowerCase();
          const stem = wordStem(kl);
          if (new RegExp("\\b(?:" + escapeRegexLiteral(kl) + "|" + escapeRegexLiteral(stem) + "s?)\\b").test(lower)) {
            targetPath = formatJqPath([k]);
            targetSample = parsedInput[k][0];
            targetArrKey = k;
            isArr = true;
            break;
          }
        }
      }
      if (!targetArrKey && isArr && targetPath !== ".") {
        targetArrKey = Object.keys(parsedInput).find((k) => formatJqPath([k]) === targetPath) || "";
      }
    }

    const targetArrStem = targetArrKey ? wordStem(targetArrKey.toLowerCase()) : "";
    const streamPrefix = isArr ? (targetPath === "." ? ".[]" : targetPath + "[]") : "";
    const fieldEntries = isPlainObject(targetSample) ? collectLeafPaths(targetSample, [], [], 0) : [];
    const tokens = lower.match(/[a-z0-9_]+/g) || [];
    const tokenStems = new Set(tokens.map(wordStem));
    const hints = [];
    const seen = new Set();

    function describeType(v) {
      if (v === null) return "null";
      if (Array.isArray(v)) return "array";
      return typeof v;
    }

    function addHint(entry, arrPath, streamPfx) {
      const fullJqPath = streamPfx ? streamPfx + entry.path : entry.path;
      if (seen.has(fullJqPath)) return;
      seen.add(fullJqPath);
      hints.push({
        key: entry.key,
        itemRelPath: entry.path,
        fullJqPath,
        arrayPath: arrPath,
        valueType: describeType(entry.val),
        sampleValue: entry.val
      });
    }

    // 1. Explicit dot notation (<arr>.<field> or <parent>.<child>)
    const dotRefs = [...lower.matchAll(/\b([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_.]*)\b/g)];
    dotRefs.forEach((m) => {
      const left = m[1];
      const rightParts = m[2].split(".");
      const tail = rightParts.join(".");
      if (targetArrKey && (left === targetArrKey.toLowerCase() || wordStem(left) === targetArrStem)) {
        const hit =
          fieldEntries.find((f) => f.path.slice(1).toLowerCase() === tail) ||
          fieldEntries.find((f) => f.key.toLowerCase() === rightParts[rightParts.length - 1]);
        if (hit) addHint(hit, targetPath, streamPrefix);
      } else {
        const fullTail = left + "." + tail;
        const hit = fieldEntries.find((f) => f.path.slice(1).toLowerCase() === fullTail);
        if (hit) addHint(hit, targetPath, streamPrefix);
      }
    });

    // 2. Token / stem matches inside target sample
    tokens.forEach((tok) => {
      const stem = wordStem(tok);
      if (targetArrStem && stem === targetArrStem) {
        const explicitlyDotReferenced =
          targetArrKey && lower.includes(`${targetArrKey.toLowerCase()}.${tok}`);
        if (!explicitlyDotReferenced) return;
      }
      const hit =
        fieldEntries.find((f) => f.key.toLowerCase() === tok) ||
        fieldEntries.find((f) => wordStem(f.key) === stem);
      if (hit) {
        const isContainerWithChildMatched =
          isPlainObject(hit.val) &&
          Object.keys(hit.val).some((ck) => tokenStems.has(wordStem(ck)));
        if (!isContainerWithChildMatched) {
          addHint(hit, targetPath, streamPrefix);
        }
      }
    });

    // 3. Top-level scalar keys when root is an object
    if (isPlainObject(parsedInput)) {
      Object.keys(parsedInput).forEach((k) => {
        if (Array.isArray(parsedInput[k]) || isPlainObject(parsedInput[k])) return;
        const kl = k.toLowerCase();
        if (tokens.includes(kl) || (k.includes("-") && lower.includes(kl))) {
          const rel = formatJqPath([k]);
          if (!seen.has(rel)) {
            seen.add(rel);
            hints.push({
              key: k,
              itemRelPath: rel,
              fullJqPath: rel,
              arrayPath: ".",
              valueType: describeType(parsedInput[k]),
              sampleValue: parsedInput[k]
            });
          }
        }
      });
    }

    return hints;
  }

  /**
   * Translates jq runtime/compile errors into explicit structural repair hints
   * tailored for small coder LLMs (0.5B/1.5B).
   */
  function diagnoseJqRuntimeError(candidate, errorStr, parsedInput, prompt) {
    const err = String(errorStr || "");
    const cand = String(candidate || "");
    const parts = [];

    const missingHint = diagnoseMissingPaths(cand, parsedInput);
    if (missingHint) parts.push(missingHint);

    const info = findPrimaryArrayInfo(parsedInput);
    const isArr = info.stream.endsWith("[]");
    const baseArr = isArr ? info.path : ".";
    const baseStream = isArr ? (baseArr === "." ? ".[]" : baseArr + "[]") : ".";
    const sampleObj = isPlainObject(info.sample) ? info.sample : null;
    const fieldHints = parsedInput ? resolvePromptFieldHints(prompt, parsedInput) : [];
    const hintStrField = fieldHints.find((h) => h.valueType === "string" && h.arrayPath === baseArr) ||
      fieldHints.find((h) => h.valueType === "string");
    const firstSampleStrKey = sampleObj ? Object.keys(sampleObj).find((k) => typeof sampleObj[k] === "string") : "";
    const suggestedStrPath = hintStrField
      ? hintStrField.itemRelPath
      : (firstSampleStrKey ? formatJqPath([firstSampleStrKey]) : ".field");

    const hasMapStringBuiltin = /\bmap\(\s*(?:split|ascii_downcase|ascii_upcase|ltrimstr|rtrimstr|startswith|endswith|test|sub|gsub|trim)\s*\(/.test(cand);
    const hasStreamPlusMap =
      isArr &&
      baseStream !== "." &&
      cand.includes(baseStream) &&
      /\|\s*map\s*\(/.test(cand);

    if (
      /split input and separator must be strings|(?:startswith|endswith|ltrimstr|rtrimstr|ascii_downcase|ascii_upcase|test|match|sub|gsub|explode).*string/i.test(err) ||
      hasMapStringBuiltin
    ) {
      parts.push(
        `split() and string builtins require a STRING input, not an object or array. ` +
        `Calling '${baseArr} | map(split(...))' passes each object to split(), and '[${baseStream} | map(split(...))]' iterates over an object's property values (numbers/booleans). ` +
        `Extract the string field BEFORE calling split(), e.g. [${baseStream} | ${suggestedStrPath} | split("@")] or ${baseArr} | map(${suggestedStrPath} | split("@")).`
      );
    } else if (/Cannot index array with string\s+"([^"]+)"/i.test(err)) {
      const m = err.match(/Cannot index array with string\s+"([^"]+)"/i);
      const kp = formatJqPath([m[1]]);
      parts.push(
        `'${baseArr}' is an array, so '${baseArr}${kp}' is invalid in jq. ` +
        `Unpack the array with '[]' first, e.g. [${baseStream} | ${kp}] or ${baseArr} | map(${kp}).`
      );
    } else if (/Cannot index (?:string|number|boolean) with string\s+"([^"]+)"/i.test(err) || hasStreamPlusMap) {
      parts.push(
        `Do NOT combine '${baseStream}' with 'map(...)' — once '${baseStream}' unpacks each object, 'map(f)' iterates over that object's scalar values instead of the array. ` +
        `Use [${baseStream} | ...] OR ${baseArr} | map(...), not both.`
      );
    } else if (/Cannot iterate over (?:null|number|string|boolean)/i.test(err) && !missingHint) {
      parts.push(
        `You applied '[]' or 'map(...)' to a null or scalar value instead of an array. Check Valid jq paths for paths ending in '[]'.`
      );
    } else if (/([A-Za-z_][A-Za-z0-9_]*)\/(\d+)\s+is not defined/i.test(err)) {
      const um = err.match(/([A-Za-z_][A-Za-z0-9_]*)\/(\d+)\s+is not defined/i);
      const rawFn = um[1];
      const fn = rawFn.toLowerCase();
      if (fn === "filter" || fn === "where" || fn === "find") {
        const exampleExpr = baseArr === "." ? "map(select(...))" : `${baseArr} | map(select(...))`;
        parts.push(
          `jq does NOT have '${rawFn}(...)'. To filter items by a condition, use 'select(condition)', e.g. '${exampleExpr}' or '[${baseStream} | select(...)]'.`
        );
      } else if (fn === "count" || fn === "size") {
        const exampleExpr = baseArr === "." ? "length" : `${baseArr} | length`;
        parts.push(`jq does NOT have '${rawFn}'. Use 'length' to count items (e.g. '${exampleExpr}').`);
      } else if (fn === "sum") {
        parts.push(`jq does NOT have 'sum'. Use 'add' on an array of numbers (e.g. '[${baseStream} | .field] | add').`);
      } else if (fn === "includes") {
        parts.push(`jq does NOT have 'includes(...)'. Use 'contains("...")' instead.`);
      } else if (fn === "distinct" || fn === "uniq") {
        parts.push(`jq does NOT have '${rawFn}'. Use 'unique' or 'unique_by(.field)'.`);
      } else if (/lower|downcase/.test(fn)) {
        parts.push(`jq does NOT have '${rawFn}'. Use 'ascii_downcase'.`);
      } else if (/upper|upcase/.test(fn)) {
        parts.push(`jq does NOT have '${rawFn}'. Use 'ascii_upcase'.`);
      } else {
        parts.push(
          `Function '${rawFn}' does not exist in jq. Use standard jq builtins (select, map, sort_by, group_by, length, add, unique, split, join, contains, del).`
        );
      }
    } else if (/syntax error|is not defined at <top-level>/i.test(err)) {
      parts.push(
        `Invalid jq syntax or unknown function. Use standard jq pipe syntax (e.g. '.field | split("@")'), NOT JavaScript dot-methods.`
      );
    }

    return parts.join(" ");
  }

  function buildLlmMessages(prompt, jsonSampleOrSchema, jqVersion, prevAttempt, parsedInput) {
    const ver = jqVersion || "1.8";
    const compatNote =
      ver === "1.3"
        ? "Use STRICT jq 1.3 syntax only (no regex test/match/sub, no try/catch, no .[-1], no keys_unsorted, no ?, no pick, no trim)."
        : ver === "1.4"
          ? "Use STRICT jq 1.4 syntax only (no regex test/match/sub, no try/catch, no pick, no trim)."
          : ver === "1.5" || ver === "1.6"
            ? `Use jq ${ver} syntax (no pick, no abs, no trim/ltrim/rtrim, no -0).`
            : ver === "1.7"
              ? "Use jq 1.7 syntax (no trim/ltrim/rtrim, no -0)."
              : "Use jq 1.8 syntax.";

    const system =
      "You are a jq filter generator. Output ONLY the raw jq filter expression on a single line. " +
      "No markdown fences, no backticks, no explanations, no 'jq ' prefix. " +
      "In jq, filter items using select(COND) (e.g. .users | map(select(.age == 36))) — NEVER use filter() or where(), and NEVER use JavaScript methods (.filter, .map, .split, .includes). " +
      "NEVER invent keys not listed in Valid jq paths; only add select(...) when the task asks to filter or match specific items.\n" +
      compatNote;

    // Ground few-shot examples in the user's ACTUAL JSON structure to stop 0.5B key contamination
    const info = findPrimaryArrayInfo(parsedInput);
    const baseArr = info.stream.endsWith("[]") ? info.path : ".records";
    const baseStream = baseArr === "." ? ".[]" : baseArr + "[]";
    const sampleObj = isPlainObject(info.sample) ? info.sample : null;
    const sampleKeys = sampleObj ? Object.keys(sampleObj) : [];

    // Prefer a string key whose value contains punctuation (@, comma, dash, slash, underscore, space)
    const exStrKey =
      sampleKeys.find((k) => typeof sampleObj[k] === "string" && /[@,\-\/_ ]/.test(sampleObj[k])) ||
      sampleKeys.find((k) => typeof sampleObj[k] === "string") ||
      "value";
    const exNumKey = sampleKeys.find((k) => typeof sampleObj[k] === "number") || "count";
    const exBoolKey = sampleKeys.find((k) => typeof sampleObj[k] === "boolean");
    const exPairA = sampleKeys[0] || "a";
    const exPairB = sampleKeys[1] || "b";

    const exStrPath = formatJqPath([exStrKey]);
    const exNumPath = formatJqPath([exNumKey]);
    const exNumAlt = sampleObj && typeof sampleObj[exNumKey] === "number" ? sampleObj[exNumKey] + 5 : 10;
    const exObjKeys = [exPairA, exPairB]
      .map((k) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : `${JSON.stringify(k)}: ${formatJqPath([k])}`))
      .join(", ");

    const validPaths = parsedInput ? extractValidJqPaths(parsedInput, 24) : [];
    const pathsLine = validPaths.length > 0 ? `\nValid jq paths: ${validPaths.join(", ")}` : "";

    const fieldHints = parsedInput ? resolvePromptFieldHints(prompt, parsedInput) : [];
    let targetHintLine = "";
    if (fieldHints.length > 0) {
      const descList = fieldHints.slice(0, 4).map((h) => {
        const valPreview =
          typeof h.sampleValue === "string"
            ? `, e.g. ${JSON.stringify(h.sampleValue.length > 24 ? h.sampleValue.slice(0, 21) + "..." : h.sampleValue)}`
            : "";
        return `${h.fullJqPath} (${h.valueType}${valPreview})`;
      });
      const wantsStringOp = /\b(split|trim|lower|upper|downcase|upcase|replace|sub|gsub)\b/i.test(String(prompt || ""));
      const firstStrHint = fieldHints.find((h) => h.valueType === "string" && h.arrayPath && h.arrayPath !== ".");
      const strAccessNote =
        wantsStringOp && firstStrHint
          ? ` — extract the string field before string functions like split(), e.g. [${firstStrHint.arrayPath}[] | ${firstStrHint.itemRelPath} | split(...)]`
          : "";
      targetHintLine = `\nMatched field(s): ${descList.join(", ")}${strAccessNote}`;
    }

    const exFilterCond = exBoolKey
      ? `${formatJqPath([exBoolKey])} == true`
      : `${exNumPath} > 10`;
    const exFilterTask = exBoolKey
      ? `filter items where ${exBoolKey} is true sorted by ${exNumKey} descending`
      : `filter items where ${exNumKey} is greater than 10 sorted by ${exNumKey} descending`;

    const ex1Prefix = baseArr === "." ? "" : `${baseArr} | `;
    const exArrNoun = baseArr === "." ? "items" : baseArr.replace(/^\./, "");
    const exSplitTask =
      baseArr !== "."
        ? `return ${exArrNoun}.${exStrKey} split by comma`
        : `extract ${exStrKey} split by comma into an array`;
    const messages = [
      { role: "system", content: system },
      {
        role: "user",
        content: `Task: show only ${exArrNoun} with ${exNumKey} of ${exNumAlt}`
      },
      { role: "assistant", content: `${ex1Prefix}map(select(${exNumPath} == ${exNumAlt}))` },
      {
        role: "user",
        content: `Task: ${exFilterTask}`
      },
      { role: "assistant", content: `${ex1Prefix}map(select(${exFilterCond})) | sort_by(${exNumPath}) | reverse` },
      {
        role: "user",
        content: `Task: extract ${exPairA} and ${exPairB} from each item into an array`
      },
      { role: "assistant", content: `[${baseStream} | {${exObjKeys}}]` },
      {
        role: "user",
        content: `Task: ${exSplitTask}`
      },
      { role: "assistant", content: `[${baseStream} | ${exStrPath} | split(",")]` },
      {
        role: "user",
        content: `JSON: ${jsonSampleOrSchema || "{}"}${pathsLine}${targetHintLine}\nTask: ${prompt}`
      }
    ];

    if (prevAttempt) {
      if (typeof prevAttempt === "object" && prevAttempt !== null) {
        const failedCand = prevAttempt.candidate || "(empty)";
        const failedErr = prevAttempt.error || "Invalid jq syntax";
        const diag = diagnoseJqRuntimeError(failedCand, failedErr, parsedInput, prompt);
        messages.push({ role: "assistant", content: failedCand });
        messages.push({
          role: "user",
          content:
            `That failed in jq ${ver} with error:\n${failedErr}` +
            (diag ? `\nHint: ${diag}` : "") +
            `${pathsLine}${targetHintLine}\nOutput ONLY the corrected jq filter expression.`
        });
      } else {
        messages.push({
          role: "user",
          content: `Previous attempt failed with: ${prevAttempt}${pathsLine}${targetHintLine}\nOutput ONLY the corrected jq filter expression.`
        });
      }
    }

    return messages;
  }

  const BARE_LANG_WORDS = new Set(["json", "jq", "bash", "sh", "shell", "text", "plaintext", "javascript", "js", "yaml", "yml"]);

  function looksLikeJqFilter(str) {
    const t = String(str || "").trim();
    if (!t || BARE_LANG_WORDS.has(t.toLowerCase())) return false;
    return /^[.[{(]/.test(t) || /[|@]|(?:map|select|sort_by|group_by|length|keys|unique|del|pick|add|min|max|test|contains)\s*\(/.test(t);
  }

  function isProseLine(line) {
    const t = String(line || "").trim();
    if (!t) return true;
    if (BARE_LANG_WORDS.has(t.toLowerCase())) return true;
    if (/^(?:here\s+(?:is|are)|to\s+\w+|sure[,!.]?|certainly[,!.]?|this\s+(?:filter|query|jq|command|expression)|explanation|note|output|the\s+(?:jq|filter|query|above|following))\b/i.test(t) && !looksLikeJqFilter(t)) {
      return true;
    }
    // Intro sentence ending in colon (e.g. "Use this jq filter:") without object literal braces
    if (t.endsWith(":") && !/[{]/.test(t) && /\s/.test(t)) return true;
    return false;
  }

  /**
   * Robustly extracts a jq filter expression from LLM output.
   * Handles ```json / ```jq / ```bash / unclosed code fences, multiple inline backticks,
   * leading/trailing English prose, multi-line pipelines, and rejects bare language words.
   */
  function extractJqFromLlmOutput(rawText) {
    let s = String(rawText || "").trim();
    if (!s) return "";

    // 1. Prefer fenced code block body (ignores any language tag, incl. "json")
    const closedFence = s.match(/```[a-zA-Z0-9_+-]*[ \t]*\r?\n([\s\S]*?)```/);
    if (closedFence) {
      s = closedFence[1].trim();
    } else {
      const openFence = s.match(/```[a-zA-Z0-9_+-]*[ \t]*\r?\n([\s\S]*)$/);
      if (openFence) {
        s = openFence[1].replace(/```\s*$/, "").trim();
      } else {
        // Check if non-fenced text has inline backticks: pick the one that looks like a jq filter
        const inlineMatches = [...s.matchAll(/`([^`\r\n]+)`/g)].map((m) => m[1].trim()).filter(Boolean);
        const bestInline = inlineMatches.find(looksLikeJqFilter);
        if (bestInline) {
          s = bestInline;
        }
      }
    }

    // 2. Clean line-by-line, skipping blank lines, bare language words, and prose lines
    const rawLines = s
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/^(?:jq\s+filter|filter|query|answer|output)\s*:\s*/i, "").trim())
      .filter((l) => l && !BARE_LANG_WORDS.has(l.toLowerCase()) && !l.startsWith("```"));

    if (rawLines.length === 0) return "";

    const codeLines = rawLines.filter((l) => !isProseLine(l));
    if (codeLines.length === 0) return "";
    const lines = codeLines;

    // Prefer lines that actually look like jq filters if multiple non-prose lines exist
    let startIdx = lines.findIndex(looksLikeJqFilter);
    if (startIdx === -1) startIdx = 0;

    // Join multi-line jq filter until hitting obvious non-continuation break
    const jqLines = [];
    for (let i = startIdx; i < lines.length; i++) {
      const line = lines[i];
      if (jqLines.length > 0 && isProseLine(line)) break;
      jqLines.push(line);
      const next = lines[i + 1] || "";
      if (!/[|,\[\{(]$/.test(line) && !/^[|\[\]})]/.test(next)) {
        break;
      }
    }

    let candidate = jqLines.join(" ").trim();
    const cliWrap = candidate.match(/^jq\s+(?:-[A-Za-z0]+\s+|--[a-z0-9-]+\s+)*'([^']+)'(?:\s+\S+)?$/);
    if (cliWrap) {
      candidate = cliWrap[1].trim();
    } else {
      candidate = candidate.replace(/^jq\s+(?:-[A-Za-z0]+\s+|--[a-z0-9-]+\s+)*/, "").trim();
    }
    candidate = candidate.replace(/^'(.*)'$/, "$1").replace(/^`(.*)`$/, "$1").trim();

    if (!candidate || BARE_LANG_WORDS.has(candidate.toLowerCase())) {
      return "";
    }
    return candidate;
  }

  const JqWorkbench = {
    JQ_VERSIONS,
    JQ_OPTIONS_CATALOG,
    UNIX_RECIPES,
    compareVersions,
    versionAtLeast,
    getVersionInfo,
    shellSingleQuote,
    buildCliCommand,
    stripJqStringsAndComments,
    validateForJqVersion,
    prepareQueryForRuntime,
    formatJqPath,
    parseJsonWithSpans,
    parseJsonContextAtOffset,
    findNodeAtOffset,
    getScopeSpan,
    buildContextMenuActions,
    parseJqJsonStream,
    toValidJsonString,
    convertValuesToCsv,
    extractCompactSchema,
    buildCompactJsonSample,
    extractValidJqPaths,
    diagnoseMissingPaths,
    resolvePromptFieldHints,
    diagnoseJqRuntimeError,
    translateNlToJqInstant,
    buildLlmMessages,
    extractJqFromLlmOutput
  };

  root.JqWorkbench = JqWorkbench;
})(typeof window !== "undefined" ? window : globalThis);
