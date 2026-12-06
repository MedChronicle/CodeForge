import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const FALLBACK_NAME = "@workspace/scripts";

const HELP = `Usage: hello [options]

Options:
  -n, --name <text>   Who to greet (default: the package name)
  -s, --shout         UPPERCASE output
      --json          Print machine-readable JSON
  -v, --version       Print the package version
  -h, --help          Show this help
`;

export interface Meta {
  readonly name: string;
  readonly version: string;
}

export interface GreetOptions {
  readonly name: string;
  readonly shout?: boolean;
}

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

/** Read name/version from the nearest package.json (works from src/ and dist/). */
export function readMeta(): Meta {
  try {
    const raw = readFileSync(new URL("../package.json", import.meta.url), "utf8");
    const pkg = JSON.parse(raw) as { name?: unknown; version?: unknown };
    return {
      name: typeof pkg.name === "string" ? pkg.name : FALLBACK_NAME,
      version: typeof pkg.version === "string" ? pkg.version : "0.0.0",
    };
  } catch {
    return { name: FALLBACK_NAME, version: "0.0.0" };
  }
}

export function greet({ name, shout = false }: GreetOptions): string {
  const text = `Hello from ${name}`;
  return shout ? text.toUpperCase() : text;
}

export type Command =
  | { readonly kind: "help" }
  | { readonly kind: "version" }
  | { readonly kind: "greet"; readonly name: string; readonly shout: boolean; readonly json: boolean };

export function parseCommand(argv: readonly string[], defaultName: string): Command {
  const { values } = parseArgs({
    args: [...argv],
    strict: true,
    options: {
      name: { type: "string", short: "n" },
      shout: { type: "boolean", short: "s" },
      json: { type: "boolean" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.help) return { kind: "help" };
  if (values.version) return { kind: "version" };

  const name = (values.name ?? defaultName).trim();
  if (name.length === 0) throw new UsageError("--name must not be empty");

  return { kind: "greet", name, shout: values.shout ?? false, json: values.json ?? false };
}

export function run(argv: readonly string[], meta: Meta = readMeta()): { code: number; out: string; err: string } {
  try {
    const cmd = parseCommand(argv, meta.name);
    switch (cmd.kind) {
      case "help":
        return { code: 0, out: HELP, err: "" };
      case "version":
        return { code: 0, out: `${meta.version}\n`, err: "" };
      case "greet": {
        const message = greet({ name: cmd.name, shout: cmd.shout });
        const out = cmd.json ? `${JSON.stringify({ message, name: cmd.name, version: meta.version })}\n` : `${message}\n`;
        return { code: 0, out, err: "" };
      }
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const code = (error as { code?: unknown }).code;
    const isUsage = error instanceof UsageError || (typeof code === "string" && code.startsWith("ERR_PARSE_ARGS"));
    return { code: isUsage ? 2 : 1, out: "", err: `error: ${message}\n${isUsage ? "Try --help for usage.\n" : ""}` };
  }
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const result = run(process.argv.slice(2));
  if (result.out) process.stdout.write(result.out);
  if (result.err) process.stderr.write(result.err);
  process.exitCode = result.code;
}
