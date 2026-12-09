/**
 * expo-dynamic-app-icon CLI.
 *
 * Runs fully offline: no network access, no telemetry.
 * Exit codes: 0 = success, 1 = problems found / command failed, 2 = usage error.
 */
import * as path from 'path';
import { parseArgs } from 'util';

import { runDoctor, formatDoctor } from './commands/doctor';
import { DEFAULT_OUT, formatGenerate, generateIcon, UsageError } from './commands/generate';
import { cliVersion } from './config';
import { Output, painter, processOutput, symbols } from './ui';

const BIN = 'expo-dynamic-app-icon';

const HELP_MAIN = `
Usage: npx ${BIN} <command> [options]

Commands
  doctor                 Check the plugin config and every icon image
  generate <source.png>  Create all icon layers from one 1024px image
  help [command]         Show help for a command

Options
  -v, --version          Print the version
  -h, --help             Show help

Examples
  npx ${BIN} doctor
  npx ${BIN} doctor --json > icon-report.json
  npx ${BIN} generate art/summer.png --name summer --write

Runs offline. Sends nothing anywhere.
`;

const HELP_DOCTOR = `
Usage: npx ${BIN} doctor [options]

Loads your Expo config (app.json or app.config.*), finds the
${'@howincodes/expo-dynamic-app-icon'} plugin options and checks:

  - icon keys: valid for Android components and iOS asset names,
    no collisions (including letter case), no reserved names
  - every referenced image exists, is readable and square
  - iOS: 1024px, no transparency in the light icon, dark/tinted variants
  - Android: adaptive foreground padding (66dp safe zone), monochrome
    layer for themed icons (Android 13+, auto-theming on 16 QPR2+)
  - icons configured for only one platform
  - estimated app-size cost of each alternate icon

Options
  --project <dir>   Project root (default: current directory)
  --json            Print a machine-readable report on stdout
  --strict          Also exit with code 1 when there are warnings
  -h, --help        Show this help

Exit codes: 0 no errors, 1 errors found (or warnings with --strict), 2 usage error.

Examples
  npx ${BIN} doctor
  npx ${BIN} doctor --project apps/mobile --strict
  npx ${BIN} doctor --json | jq '.issues[] | select(.level == "error")'
`;

const HELP_GENERATE = `
Usage: npx ${BIN} generate <source.png> --name <key> [options]

From one square PNG (1024px recommended; a logo on a transparent background
gives the best results) creates, in <out>/<key>/:

  ios-light.png               iOS icon, opaque
  ios-dark.png                iOS 18 dark variant (artwork on transparency)
  ios-tinted.png              iOS 18 tinted variant (grayscale)
  android-foreground.png      adaptive foreground, padded to the safe zone
  android-monochrome.png      Android 13+ themed icon layer (white silhouette)
  android-round-preview.png   what round launchers show (preview only)
  preview.png                 small rounded preview for an in-app icon picker

then prints the JSON to paste into app.json.

Options
  -n, --name <key>        Icon key, e.g. "summer" (letters, digits, _)
  -b, --background <hex>  Background color for iOS light and Android
                          (default: detected from the image, else #FFFFFF)
  -o, --out <dir>         Output folder (default: ${DEFAULT_OUT})
  --write                 Add the icon to the plugin options in app.json
  --force                 Overwrite existing files / an existing icon key
  --project <dir>         Project root (default: current directory)
  --json                  Print the result as JSON
  -h, --help              Show this help

Examples
  npx ${BIN} generate art/summer.png --name summer
  npx ${BIN} generate logo.png -n midnight -b "#0B1F3A" --write
`;

export async function run(argv: string[], io: Output = processOutput()): Promise<number> {
  const c = painter(io.color);
  const fail = (message: string, code = 2) => {
    io.error(`${c.red(`${symbols().error} ${message}`)}\n`);
    return code;
  };

  const [command, ...rest] = argv;
  if (!command || command === '-h' || command === '--help') {
    io.write(HELP_MAIN);
    return 0;
  }
  if (command === '-v' || command === '--version') {
    io.write(`${cliVersion()}\n`);
    return 0;
  }
  if (command === 'help') {
    const topic = rest[0];
    if (!topic) io.write(HELP_MAIN);
    else if (topic === 'doctor') io.write(HELP_DOCTOR);
    else if (topic === 'generate') io.write(HELP_GENERATE);
    else return fail(`Unknown command "${topic}". Run "${BIN} help".`);
    return 0;
  }

  if (command === 'doctor') {
    let parsed;
    try {
      parsed = parseArgs({
        args: rest,
        allowPositionals: false,
        options: {
          project: { type: 'string' },
          json: { type: 'boolean' },
          strict: { type: 'boolean' },
          help: { type: 'boolean', short: 'h' },
        },
      });
    } catch (e: any) {
      return fail(`${e.message}\nRun "${BIN} doctor --help".`);
    }
    const v = parsed.values;
    if (v.help) {
      io.write(HELP_DOCTOR);
      return 0;
    }
    const projectRoot = path.resolve(v.project ?? process.cwd());
    const report = runDoctor({ projectRoot });
    if (v.json) io.write(`${JSON.stringify(report, null, 2)}\n`);
    else io.write(formatDoctor(report, c));
    const failed = report.summary.errors > 0 || (!!v.strict && report.summary.warnings > 0);
    return failed ? 1 : 0;
  }

  if (command === 'generate') {
    let parsed;
    try {
      parsed = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          name: { type: 'string', short: 'n' },
          background: { type: 'string', short: 'b' },
          out: { type: 'string', short: 'o' },
          write: { type: 'boolean' },
          force: { type: 'boolean' },
          project: { type: 'string' },
          json: { type: 'boolean' },
          help: { type: 'boolean', short: 'h' },
        },
      });
    } catch (e: any) {
      return fail(`${e.message}\nRun "${BIN} generate --help".`);
    }
    const v = parsed.values;
    if (v.help) {
      io.write(HELP_GENERATE);
      return 0;
    }
    if (parsed.positionals.length !== 1) {
      return fail(
        `${parsed.positionals.length ? 'Expected one source image' : 'Missing <source.png>'}.\nUsage: ${BIN} generate <source.png> --name <key>`
      );
    }
    if (!v.name) return fail(`Missing --name <key>.\nUsage: ${BIN} generate <source.png> --name <key>`);
    const projectRoot = path.resolve(v.project ?? process.cwd());
    try {
      const result = generateIcon({
        projectRoot,
        // the source is relative to where the user typed the command
        source: path.relative(projectRoot, path.resolve(parsed.positionals[0])) || parsed.positionals[0],
        name: v.name,
        background: v.background,
        out: v.out,
        force: v.force,
        write: v.write,
      });
      if (v.json) io.write(`${JSON.stringify(result, null, 2)}\n`);
      else io.write(formatGenerate(result, projectRoot, c));
      return 0;
    } catch (e: any) {
      if (e instanceof UsageError) return fail(e.message, 2);
      return fail(e?.message ?? String(e), 1);
    }
  }

  return fail(`Unknown command "${command}". Run "${BIN} --help".`);
}
