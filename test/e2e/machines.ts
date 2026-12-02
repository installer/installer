import { spawn as spawnChild } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Platform } from "../../src/lib/instl";

/** A minimal Linux: Alpine with busybox ash and curl, run as a user without root. */
const linuxImage = "curlimages/curl:8.17.0";

export interface Output {
  status: number | null;
  /** stdout and stderr together, without color codes. */
  output: string;
}

/** A clean machine the scripts install onto. */
export interface Machine {
  platform: Platform;
  /** Where the machine reaches the test server, given the port. */
  baseUrl(port: number): string;
  /** Runs a script in the machine's own shell: sh, or Windows PowerShell 5.1. */
  run(script: string): Promise<Output>;
  /** Runs a script in a new terminal, which reads PATH as a login would. */
  fresh(script: string): Promise<Output>;
  dispose(): Promise<void>;
}

/** The address the test server listens on for a machine of this host. */
export function serverBind(): string {
  // Containers reach the host through the Docker bridge, not loopback.
  return process.platform === "linux" ? "0.0.0.0" : "127.0.0.1";
}

/** The platform of the machine this host provides, or why it provides none. */
export function machinePlatform(): { platform: Platform } | { skip: string } {
  switch (process.platform) {
    case "linux":
      return { platform: "linux" };
    case "darwin":
      return { platform: "macos" };
    case "win32":
      // The scripts change the user PATH in the registry and install into the
      // real profile, so only a throwaway CI runner is a clean machine.
      return process.env.GITHUB_ACTIONS === "true" ? { platform: "windows" } : { skip: "the Windows cycle runs only on GitHub Actions" };
    default:
      return { skip: `no machine for ${process.platform}` };
  }
}

/** Starts the machine for the platform from machinePlatform(). */
export function createMachine(platform: Platform): Promise<Machine> {
  if (platform === "linux") return dockerMachine();
  return Promise.resolve(platform === "macos" ? macosMachine() : windowsMachine());
}

/**
 * The scripts call the GitHub API, which allows 60 anonymous requests an hour.
 * A token from this process lifts the limit.
 */
function tokenEnv(): Record<string, string> {
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  return token ? { GITHUB_TOKEN: token } : {};
}

// Asynchronous, so the test server in this process answers while a script runs.
function spawn(command: string, args: string[], options: { env?: NodeJS.ProcessEnv } = {}): Promise<Output> {
  return new Promise((resolve, reject) => {
    const child = spawnChild(command, args, { ...options, stdio: ["ignore", "pipe", "pipe"], timeout: 120_000 });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (output += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (output += chunk));
    child.once("error", reject);
    child.once("close", (status) => resolve({ status, output: output.replace(/\x1b\[[0-9;]*m/g, "") }));
  });
}

async function dockerMachine(): Promise<Machine> {
  const started = await spawn("docker", [
    "run",
    "--detach",
    "--rm",
    "--add-host=host.docker.internal:host-gateway",
    "--entrypoint=sleep",
    linuxImage,
    "600",
  ]);
  if (started.status !== 0) throw new Error(`docker run failed:\n${started.output}`);
  const container = started.output.trim().split("\n").at(-1)!;
  // `--env NAME` passes the value from this process, so it stays out of the arguments.
  const exec = (script: string) => spawn("docker", ["exec", ...Object.keys(tokenEnv()).flatMap((name) => ["--env", name]), container, "sh", "-c", script]);
  return {
    platform: "linux",
    baseUrl: (port) => `http://host.docker.internal:${port}`,
    run: exec,
    // Busybox sh reads /etc/profile and ~/.profile as a login shell.
    fresh: (script) => exec(`exec sh -l -c ${shQuote(script)}`),
    dispose: async () => void (await spawn("docker", ["rm", "--force", container])),
  };
}

function macosMachine(): Machine {
  // A new home directory is a new user: no shell files, no installs.
  const home = mkdtempSync(join(tmpdir(), "instl-cycle-"));
  const env = { HOME: home, PATH: "/usr/bin:/bin:/usr/sbin:/sbin", SHELL: "/bin/zsh", LANG: "en_US.UTF-8", TERM: "dumb", ...tokenEnv() };
  return {
    platform: "macos",
    baseUrl: (port) => `http://127.0.0.1:${port}`,
    run: (script) => spawn("/bin/sh", ["-c", script], { env }),
    // zsh, the default shell on macOS, reads ~/.zshrc in every interactive shell.
    fresh: (script) => spawn("/bin/zsh", ["-i", "-c", script], { env }),
    dispose: async () => rmSync(home, { recursive: true, force: true }),
  };
}

function windowsMachine(): Machine {
  // A runner sets GITHUB_PATH, which the scripts write to, and a pwsh step
  // passes on its PSModulePath, which hides the modules of Windows PowerShell
  // 5.1. A terminal on a user's machine has neither.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(GITHUB_|RUNNER_|CI$|PSModulePath$)/i.test(name)));
  const dir = mkdtempSync(join(tmpdir(), "instl-cycle-"));
  let count = 0;
  // A thrown error and a failed native command both end in a non-zero exit
  // code. -File, unlike -EncodedCommand, writes plain text to stderr.
  const powershell = (prelude: string, script: string) => {
    const file = join(dir, `step-${++count}.ps1`);
    writeFileSync(file, `${prelude}\n$global:LASTEXITCODE = 0\n$ErrorActionPreference = 'Stop'\ntry {\n${script}\n} catch { Write-Output $_.Exception.Message; exit 1 }\nexit $LASTEXITCODE\n`);
    return spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file], { env: { ...env, ...tokenEnv() } });
  };
  return {
    platform: "windows",
    baseUrl: (port) => `http://127.0.0.1:${port}`,
    run: (script) => powershell("", script),
    // A new terminal starts with the PATH from the registry.
    fresh: (script) => powershell("$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')", script),
    dispose: async () => rmSync(dir, { recursive: true, force: true }),
  };
}

function shQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}
