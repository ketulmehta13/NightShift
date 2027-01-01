import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ReportView } from "@/components/report/report-view";
import { getDb } from "@/lib/db/client";
import { getPublicReport } from "@/lib/reports/get-report";
import { summariseReport } from "@/lib/reports/summarise-report";

type Props = { params: Promise<{ runId: string }> };

// Shared by the metadata and the page, so each visit reads the report once.
const loadReport = cache((runId: string) => getPublicReport(getDb(), runId));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const report = await loadReport((await params).runId);
  if (!report) return { title: "Report not found" };
  const label = report.isSample ? "Sample report" : "Morning report";
  return {
    title: `${label} for ${report.projectName}`,
    description: `${summariseReport(report).headline}. What the night check found on ${report.projectName}.`,
  };
}

export default async function ReportPage({ params }: Props) {
  const report = await loadReport((await params).runId);
  if (!report) notFound();
  return <ReportView report={report} />;
}
