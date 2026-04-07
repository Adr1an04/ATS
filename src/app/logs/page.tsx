import Link from "next/link";

import { getStoredRunDetails, listStoredRuns } from "@/lib/ats";

export const dynamic = "force-dynamic";

type LogsPageProps = {
  searchParams?: Promise<{
    run?: string | string[];
    parser?: string | string[];
  }>;
};

function formatDate(value: string | null): string {
  if (!value) {
    return "n/a";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatBlock(value: string | null): string {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "No output saved for this run.";
}

export default async function LogsPage({ searchParams }: LogsPageProps) {
  const params = searchParams ? await searchParams : {};
  const requestedRunId = Array.isArray(params.run) ? params.run[0] : params.run;
  const requestedParserName = Array.isArray(params.parser) ? params.parser[0] : params.parser;
  const runs = await listStoredRuns(12);
  const selectedRun = await getStoredRunDetails(requestedRunId ?? runs[0]?.runId);
  const selectedParser =
    selectedRun?.parserLogs.find((parser) => parser.name === requestedParserName) ??
    selectedRun?.parserLogs.find((parser) => parser.name === selectedRun.bestParser) ??
    selectedRun?.parserLogs[0] ??
    null;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="space-y-2">
        <Link
          href="/"
          className="inline-flex w-fit rounded-full border border-[var(--line)] bg-white px-3 py-1 text-xs text-[var(--muted)] transition hover:border-[var(--ink)] hover:text-[var(--ink)]"
        >
          Back
        </Link>
        <h1 className="text-3xl font-semibold tracking-[-0.04em] text-[var(--ink)]">Run logs</h1>
        <p className="text-sm text-[var(--muted)]">
          Open a saved run and inspect exactly how each parser/framework extracted your resume text.
        </p>
      </div>

      <section className="rounded-xl border border-[var(--line)] bg-white p-5">
        <p className="text-sm font-medium text-[var(--ink)]">Recent runs</p>
        {runs.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {runs.map((run) => {
              const isSelected = run.runId === selectedRun?.runId;

              return (
                <Link
                  key={run.runId}
                  href={`/logs?run=${encodeURIComponent(run.runId)}`}
                  className={`inline-flex max-w-full items-center justify-center rounded-full px-4 py-2 text-sm font-medium tracking-[0.01em] transition ${
                    isSelected
                      ? "bg-[#17261f] !text-[#f6f6f3]"
                      : "border border-[var(--line)] bg-[#fafaf7] text-[var(--muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                  }`}
                >
                  <span className="max-w-full truncate">{run.pdfName}</span>
                </Link>
              );
            })}
          </div>
        ) : (
          <p className="mt-3 text-sm text-[var(--muted)]">No saved runs yet.</p>
        )}
      </section>

      {selectedRun ? (
        <>
          <section className="rounded-xl border border-[var(--line)] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-sm text-[var(--muted)]">Selected run</p>
                <h2 className="mt-1 text-xl font-semibold tracking-[-0.03em] text-[var(--ink)]">
                  {selectedRun.pdfName}
                </h2>
              </div>
              <Link
                href={`/?run=${encodeURIComponent(selectedRun.runId)}`}
                className="rounded-full border border-[var(--line)] bg-[#fafaf7] px-3 py-1 text-xs text-[var(--muted)] transition hover:border-[var(--ink)] hover:text-[var(--ink)]"
              >
                Open analyzer
              </Link>
            </div>

            <div className="mt-4 grid gap-3 text-sm text-[var(--muted)] sm:grid-cols-2 lg:grid-cols-3">
              <p>Run id: {selectedRun.runId}</p>
              <p>Generated: {formatDate(selectedRun.generatedAt)}</p>
              <p>Overall score: {selectedRun.overallScore !== null ? `${selectedRun.overallScore}/100` : "n/a"}</p>
              <p>Best parser: {selectedRun.bestParser ?? "n/a"}</p>
              <p>Run folder: {selectedRun.runDir}</p>
              <p>Parsers logged: {selectedRun.parserLogs.length}</p>
            </div>
          </section>

          <section className="rounded-xl border border-[var(--line)] bg-white p-5">
            <div className="space-y-2">
              <p className="text-sm font-medium text-[var(--ink)]">Resume output by framework</p>
              <p className="text-sm text-[var(--muted)]">
                Switch frameworks to compare the exact extracted resume text for this run.
              </p>
            </div>

            {selectedRun.parserLogs.length > 0 ? (
              <>
                <div className="mt-4 flex flex-wrap gap-2">
                  {selectedRun.parserLogs.map((parser) => {
                    const isSelected = parser.name === selectedParser?.name;

                    return (
                      <Link
                        key={parser.name}
                        href={`/logs?run=${encodeURIComponent(selectedRun.runId)}&parser=${encodeURIComponent(parser.name)}`}
                        className={`inline-flex items-center justify-center rounded-full px-4 py-2 text-sm font-medium tracking-[0.01em] transition ${
                          isSelected
                            ? "bg-[#17261f] !text-[#f6f6f3]"
                            : "border border-[var(--line)] bg-[#fafaf7] text-[var(--muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {parser.label}
                      </Link>
                    );
                  })}
                </div>

                {selectedParser ? (
                  <article className="mt-5 rounded-xl border border-[var(--line)] bg-[#fafaf7] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <h3 className="text-base font-medium text-[var(--ink)]">
                          {selectedParser.label}
                        </h3>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          <span className="rounded-full bg-white px-2 py-1 text-[var(--muted)]">
                            Status: {selectedParser.status}
                          </span>
                          <span className="rounded-full bg-white px-2 py-1 text-[var(--muted)]">
                            Score: {selectedParser.score}/100
                          </span>
                          <span className="rounded-full bg-white px-2 py-1 text-[var(--muted)]">
                            {selectedParser.warnings.length} warnings
                          </span>
                        </div>
                      </div>
                      <div className="text-right text-xs text-[var(--muted)]">
                        <p>Text file</p>
                        <p className="mt-1 max-w-md break-all text-[var(--ink)]">
                          {selectedParser.textPath ?? "No text file saved."}
                        </p>
                      </div>
                    </div>

                    {selectedParser.warnings.length > 0 ? (
                      <div className="mt-4 space-y-1 text-xs text-[var(--muted)]">
                        {selectedParser.warnings.map((warning) => (
                          <p key={`${selectedParser.name}-${warning}`}>{warning}</p>
                        ))}
                      </div>
                    ) : null}

                    <pre className="mt-4 max-h-[36rem] overflow-auto rounded-lg bg-white p-4 text-xs text-[var(--ink)]">
                      {formatBlock(selectedParser.text)}
                    </pre>
                  </article>
                ) : null}

                <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {selectedRun.parserLogs.map((parser) => (
                    <article
                      key={`summary-${parser.name}`}
                      className="rounded-xl border border-[var(--line)] bg-[#fafaf7] p-4 text-sm text-[var(--muted)]"
                    >
                      <p className="font-medium text-[var(--ink)]">{parser.label}</p>
                      <p className="mt-2">Status: {parser.status}</p>
                      <p>Score: {parser.score}/100</p>
                      <p>Warnings: {parser.warnings.length}</p>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-4 text-sm text-[var(--muted)]">No parser outputs were saved for this run.</p>
            )}
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <article className="rounded-xl border border-[var(--line)] bg-white p-5">
              <p className="text-sm font-medium text-[var(--ink)]">Analysis command</p>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-[#fafaf7] p-3 text-xs text-[var(--ink)]">
                {formatBlock(selectedRun.analysisCommand)}
              </pre>
            </article>

            <article className="rounded-xl border border-[var(--line)] bg-white p-5">
              <p className="text-sm font-medium text-[var(--ink)]">Keywords and inputs</p>
              <div className="mt-3 space-y-3 text-sm text-[var(--muted)]">
                <div>
                  <p className="font-medium text-[var(--ink)]">Keywords</p>
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-[#fafaf7] p-3 text-xs text-[var(--ink)]">
                    {formatBlock(selectedRun.keywords)}
                  </pre>
                </div>
                <div>
                  <p className="font-medium text-[var(--ink)]">Job description</p>
                  <pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-[#fafaf7] p-3 text-xs text-[var(--ink)]">
                    {formatBlock(selectedRun.jobDescription)}
                  </pre>
                </div>
              </div>
            </article>
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <article className="rounded-xl border border-[var(--line)] bg-white p-5">
              <p className="text-sm font-medium text-[var(--ink)]">stdout.log</p>
              <pre className="mt-3 max-h-72 overflow-auto rounded-lg bg-[#fafaf7] p-3 text-xs text-[var(--ink)]">
                {formatBlock(selectedRun.stdoutLog)}
              </pre>
            </article>

            <article className="rounded-xl border border-[var(--line)] bg-white p-5">
              <p className="text-sm font-medium text-[var(--ink)]">stderr.log</p>
              <pre className="mt-3 max-h-72 overflow-auto rounded-lg bg-[#fafaf7] p-3 text-xs text-[var(--ink)]">
                {formatBlock(selectedRun.stderrLog)}
              </pre>
            </article>
          </section>

          <section className="rounded-xl border border-[var(--line)] bg-white p-5">
            <p className="text-sm font-medium text-[var(--ink)]">Parser command logs</p>
            <div className="mt-4 space-y-4">
              {selectedRun.parserLogs.map((parser) => (
                <article
                  key={parser.name}
                  className="rounded-xl border border-[var(--line)] bg-[#fafaf7] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-medium text-[var(--ink)]">{parser.label}</h3>
                      <p className="mt-1 text-xs text-[var(--muted)]">Status: {parser.status}</p>
                    </div>
                    <span className="rounded-full bg-white px-2 py-1 text-xs text-[var(--muted)]">
                      {parser.warnings.length} warnings
                    </span>
                  </div>

                  <pre className="mt-3 overflow-x-auto rounded-lg bg-white p-3 text-xs text-[var(--ink)]">
                    {parser.command.length > 0 ? parser.command.join(" ") : "No parser command saved."}
                  </pre>

                  {parser.warnings.length > 0 ? (
                    <div className="mt-3 space-y-1 text-xs text-[var(--muted)]">
                      {parser.warnings.map((warning) => (
                        <p key={`${parser.name}-${warning}`}>{warning}</p>
                      ))}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </section>

          <details className="rounded-xl border border-[var(--line)] bg-white p-5">
            <summary className="cursor-pointer text-sm font-medium text-[var(--ink)]">
              Saved report markdown
            </summary>
            <pre className="mt-4 max-h-[32rem] overflow-auto rounded-lg bg-[#fafaf7] p-4 text-xs text-[var(--ink)]">
              {formatBlock(selectedRun.reportMarkdown)}
            </pre>
          </details>
        </>
      ) : (
        <section className="rounded-xl border border-[var(--line)] bg-white p-5 text-sm text-[var(--muted)]">
          No run logs were found.
        </section>
      )}
    </main>
  );
}
