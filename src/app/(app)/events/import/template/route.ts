import ExcelJS from "exceljs";
import { getCurrentUser } from "@/lib/auth";
import { IMPORT_COLUMNS } from "@/lib/import";
import { ACTIVITY_CATEGORIES } from "@/lib/defaults";

export const dynamic = "force-dynamic";

/** Downloads the empty past-events template (headings, instructions and dropdowns; no sample data). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Please log in.", { status: 401 });

  const wb = new ExcelJS.Workbook();
  wb.creator = "AWP Event Planner";
  const ws = wb.addWorksheet("Past events", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = IMPORT_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: Math.max(14, c.header.length + 4) }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4BD8" } };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 32;
  IMPORT_COLUMNS.forEach((c, i) => {
    head.getCell(i + 1).note = `${"required" in c && c.required ? "Required. " : ""}${c.help}`;
  });

  const col = (key: string) => IMPORT_COLUMNS.findIndex((c) => c.key === key) + 1;
  for (let r = 2; r <= 300; r++) {
    ws.getCell(r, col("quarter")).dataValidation = { type: "list", allowBlank: true, formulae: ['"Q1,Q2,Q3,Q4"'] };
    ws.getCell(r, col("exclude")).dataValidation = { type: "list", allowBlank: true, formulae: ['"Yes,No"'] };
    ws.getCell(r, col("rating")).dataValidation = { type: "decimal", operator: "between", allowBlank: true, formulae: [1, 5], showErrorMessage: true, error: "Rating must be between 1 and 5." };
    ws.getCell(r, col("date")).numFmt = "yyyy-mm-dd";
    ws.getCell(r, col("totalCost")).numFmt = "#,##0.00";
    ws.getCell(r, col("costPerPerson")).numFmt = "#,##0.00";
  }

  const help = wb.addWorksheet("How to fill in");
  help.columns = [{ header: "Column", key: "h", width: 26 }, { header: "What to enter", key: "w", width: 90 }];
  help.getRow(1).font = { bold: true };
  IMPORT_COLUMNS.forEach((c) => help.addRow({ h: c.header + ("required" in c && c.required ? " *" : ""), w: c.help }));
  help.addRow({});
  help.addRow({ h: "Tips", w: "One row per event. Leave anything you don't know empty; never guess amounts." });
  help.addRow({ h: "", w: "Amounts are in AED and should be the real, all-in amount paid." });
  help.addRow({ h: "", w: `Categories must match the app: ${ACTIVITY_CATEGORIES.join(", ")}.` });
  help.addRow({ h: "", w: "Rows already in the app (same quarter, year and venue) are skipped automatically." });

  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="AWP-past-events-template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
