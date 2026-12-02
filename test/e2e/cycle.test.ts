import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createMachine, machinePlatform, serverBind, type Machine, type Output } from "./machines";
import { hosts, startScriptServer, type HostName, type ScriptServer } from "./server";
import { writeJobSummary } from "./summary";
import { scriptFile } from "../../src/lib/instl";

// The whole life of an install on a clean machine, through the one-liners a
// user copies: install installer/demo, update every install, uninstall the
// repository, remove everything. The scripts run for real against GitHub.
//
// The scripts come from the working tree through a local server, or from
// installer.dev itself with E2E_TARGET=production.

const repo = "installer/demo";
const command = "installer-demo";
const production = process.env.E2E_TARGET === "production";
const target = machinePlatform();

const title = "platform" in target ? `${target.platform}, scripts from ${production ? "installer.dev" : "the working tree"}` : target.skip;

describe.skipIf("skip" in target)(`install cycle (${title})`, () => {
  const platform = "platform" in target ? target.platform : "linux";
  const posix = platform !== "windows";
  const script = scriptFile(platform);
  let machine: Machine;
  let server: ScriptServer | undefined;
  let urls: Record<HostName, string>;
  let tag: string;

  // The scripts each step runs, with their output, for the job summary.
  const transcripts = new Map<string, string[]>();
  let transcript: string[] = [];
  const logged =
    (run: Machine["run"]): Machine["run"] =>
    async (script) => {
      const result = await run(script);
      transcript.push(`$ ${script}`, result.output.trimEnd(), `(exit code ${result.status})`, "");
      return result;
    };

  beforeAll(async () => {
    const created = await createMachine(platform);
    machine = { ...created, run: logged(created.run), fresh: logged(created.fresh) };
    if (production) {
      urls = { site: `https://${hosts.site}`, update: `https://${hosts.update}`, un: `https://${hosts.un}` };
    } else {
      server = await startScriptServer(serverBind());
      const { ports } = server;
      urls = { site: machine.baseUrl(ports.site), update: machine.baseUrl(ports.update), un: machine.baseUrl(ports.un) };
    }
  });

  // Vitest reads the first argument as fixtures, which must be destructured.
  afterAll(async ({}, suite) => {
    await machine?.dispose();
    await server?.close();
    writeJobSummary(
      title,
      suite.tasks.map((task) => ({
        name: task.name,
        state: task.result?.state === "pass" ? "pass" : task.result?.state === "fail" ? "fail" : "skip",
        durationMs: task.result?.state === "pass" || task.result?.state === "fail" ? task.result.duration : undefined,
        transcript: transcripts.get(task.name) ?? [],
      })),
    );
  });

  // The steps build on each other: after a failed step, the rest would only repeat it.
  let failed = false;
  beforeEach((context) => {
    transcript = [];
    transcripts.set(context.task.name, transcript);
    if (failed) context.skip();
  });
  afterEach((context) => {
    if (context.task.result?.state === "fail") failed = true;
  });

  /** The one-liner for a script URL, with environment variables for the script. */
  function oneLiner(url: string, env: Record<string, string> = {}): string {
    // Production counts installs. The stats skip agents that name a monitor.
    const agent = production ? "installer.dev e2e monitor" : undefined;
    if (posix) {
      const vars = Object.entries(env).map(([name, value]) => `${name}=${value} `);
      return `curl -fsSL${agent ? ` -A '${agent}'` : ""} ${url} | ${vars.join("")}sh`;
    }
    const vars = Object.entries(env).map(([name, value]) => `$env:${name} = '${value}'; `);
    return `${vars.join("")}irm${agent ? ` -UserAgent '${agent}'` : ""} ${url} | iex`;
  }

  async function succeeds(output: Promise<Output>): Promise<string> {
    const result = await output;
    expect(result.status, result.output).toBe(0);
    return result.output;
  }

  /** Checks the output of a run of the demo command, which prints its version and where it runs from. */
  function expectDemoRan(output: string) {
    expect(output).toContain(`${command} ${tag.slice(1)}`);
    expect(output).toContain("Installed and running.");
  }

  // The default install layout and the shell snippets that inspect it.
  const instlHome = posix ? "$HOME/.local/share/instl" : "$env:LOCALAPPDATA\\Programs\\instl";
  const appDir = posix ? `${instlHome}/${repo}` : `${instlHome}\\${repo.replace("/", "\\")}`;
  const receipt = posix ? `${appDir}/.instl-receipt` : `${appDir}\\.instl-receipt`;
  // -L as well: -e follows a link, and a dangling one counts as gone.
  const absent = (path: string) => (posix ? `test ! -e "${path}" && test ! -L "${path}"` : `if (Test-Path "${path}") { exit 1 }`);
  // sh links the command into ~/.local/bin. PowerShell puts the app folder on the user PATH.
  const unlinked = posix
    ? absent(`$HOME/.local/bin/${command}`)
    : `if ([Environment]::GetEnvironmentVariable('Path', 'User') -like '*\\Programs\\instl\\installer\\demo*') { exit 1 }`;
  const notOnPath = posix ? `if command -v ${command}; then exit 1; fi` : `if (Get-Command ${command} -ErrorAction SilentlyContinue) { exit 1 }`;
  const findCommand = posix ? `command -v ${command}` : `(Get-Command ${command}).Source`;
  const readVersion = posix ? `sed -n 's/^version=//p' "${receipt}"` : `(Get-Content "${receipt}" | Where-Object { $_ -like 'version=*' }).Substring(8)`;
  const setVersion = (version: string) =>
    posix
      ? `sed 's/^version=.*/version=${version}/' "${receipt}" > "${receipt}.tmp" && mv "${receipt}.tmp" "${receipt}"`
      : `(Get-Content "${receipt}") -replace '^version=.*', 'version=${version}' | Set-Content "${receipt}"`;

  it("starts as a clean machine", async () => {
    await succeeds(machine.fresh(notOnPath));
    await succeeds(machine.run(absent(instlHome)));
  });

  it("installs the latest release with the one-liner", async () => {
    // PowerShell runs the script in the caller's session, which gets the new
    // PATH at once. sh runs it in a child, so only a new terminal has it.
    const install = await succeeds(machine.run(`${oneLiner(`${urls.site}/${repo}/${script}`)}${posix ? "" : `\n${command}`}`));
    expect(install).toMatch(/Release\s+v\d+\.\d+\.\d+/);
    expect(install).toMatch(/Verified\s+sha256/);
    expect(install).toMatch(new RegExp(`Done in \\S+\\. ${posix ? "Open a new terminal, then run" : "Run"} ${command}`));
    tag = /Release\s+(v\d+\.\d+\.\d+)/.exec(install)![1]!;
    if (!posix) expectDemoRan(install);
    expect((await succeeds(machine.run(readVersion))).trim()).toBe(tag);
  });

  it("puts the command on PATH for a new terminal", async () => {
    const output = await succeeds(machine.fresh(`${findCommand}\n${command}`));
    const [path] = output.trim().split(/\r?\n/);
    expect(path).toMatch(posix ? new RegExp(`/\\.local/bin/${command}$`) : new RegExp(`\\\\Programs\\\\instl\\\\${repo.replace("/", "\\\\")}\\\\.*${command}\\.exe$`, "i"));
    expectDemoRan(output);
  });

  it("updates every install with update.installer.dev", async () => {
    // A receipt one release behind gives the update a release to install.
    await succeeds(machine.run(setVersion("v0.0.1")));
    const update = await succeeds(machine.run(oneLiner(`${urls.update}/${script}`)));
    expect(update).toMatch(/Found\s+1 install/);
    expect(update).toMatch(new RegExp(`${repo}\\s+v0\\.0\\.1 (→|->) ${tag}`));
    expect(update).toContain("Done. 1 updated");
    expect((await succeeds(machine.run(readVersion))).trim()).toBe(tag);
    expectDemoRan(await succeeds(machine.fresh(command)));
  });

  it("uninstalls the repository with un.installer.dev/OWNER/REPO", async () => {
    const uninstall = await succeeds(machine.run(oneLiner(`${urls.un}/${repo}/${script}`)));
    expect(uninstall).toMatch(new RegExp(`Removed\\s+\\S+instl.${repo.replace("/", ".")}`));
    await succeeds(machine.run(absent(appDir)));
    await succeeds(machine.run(unlinked));
    await succeeds(machine.fresh(notOnPath));
  });

  it("removes everything with un.installer.dev", async () => {
    const remove = await succeeds(machine.run(oneLiner(`${urls.un}/${script}`, { INSTL_YES: "1" })));
    if (posix) {
      // The uninstall keeps the PATH line for other installs. The remove takes it.
      expect(remove).toMatch(/PATH\s+removed from/);
      await succeeds(machine.run(`if grep -rq 'added by installer.dev' "$HOME"; then exit 1; fi`));
    } else {
      // The uninstall already took the folder off the user PATH.
      expect(remove).toContain("Nothing to remove");
      await succeeds(machine.run(`if ([Environment]::GetEnvironmentVariable('Path', 'User') -like '*\\Programs\\instl\\*') { exit 1 }`));
    }
    await succeeds(machine.run(absent(instlHome)));
    expect(await succeeds(machine.run(oneLiner(`${urls.un}/${script}`, { INSTL_YES: "1" })))).toContain("Nothing to remove");
  });
});
