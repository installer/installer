import { appendFileSync } from "node:fs";

export interface StepReport {
  name: string;
  state: "pass" | "fail" | "skip";
  durationMs: number | undefined;
  /** The scripts the step ran, each followed by its output. */
  transcript: string[];
}

const icons = { pass: "✅", fail: "❌", skip: "⏭️" } as const;

/**
 * Appends a table of the steps, with the transcript of each, to the job
 * summary of a GitHub Actions run. Does nothing outside GitHub Actions.
 */
export function writeJobSummary(title: string, steps: StepReport[]) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const rows = steps.map(({ name, state, durationMs }) => `| ${icons[state]} | ${name} | ${durationMs === undefined ? "" : `${(durationMs / 1000).toFixed(1)} s`} |`);
  const details = steps
    .filter((step) => step.transcript.length > 0)
    .map(({ name, state, transcript }) => `<details><summary>${icons[state]} ${name}</summary>\n\n\`\`\`text\n${transcript.join("\n").trim()}\n\`\`\`\n\n</details>`);
  appendFileSync(file, [`### Install cycle (${title})`, "", "| | Step | Time |", "|---|---|---:|", ...rows, "", ...details, ""].join("\n"));
}
