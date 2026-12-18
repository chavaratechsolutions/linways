"use client";

import { useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { db } from "@/lib/firebase";
import {
    collection,
    doc,
    getDocs,
    onSnapshot,
    query,
    serverTimestamp,
    writeBatch,
} from "firebase/firestore";
import { useAuth } from "@/lib/AuthContext";
import * as XLSX from "xlsx";
import {
    AlertCircle,
    CheckCircle2,
    FileSpreadsheet,
    FileUp,
    Loader2,
    Trash2,
    Users,
    X,
} from "lucide-react";
import {
    FirestoreStaffUser,
    MONTH_OPTIONS,
    ParsedSalaryResult,
    SalaryStaffType,
    TEACHING_DESIGNATIONS,
    formatCurrencyINR,
    formatPeriodKey,
    getMonthLabel,
    getSlipDocId,
    parseSalaryRows,
} from "@/lib/salarySlip";

interface PublishedPeriodSummary {
    key: string;
    periodKey: string;
    staffType: SalaryStaffType;
    month: number;
    year: number;
    count: number;
    slipIds: string[];
}

export default function OfficeUploadSalarySlipPage() {
    const { user } = useAuth();
    const [initialDate] = useState(() => new Date());
    const currentYear = initialDate.getFullYear();
    const [selectedMonth, setSelectedMonth] = useState<number>(initialDate.getMonth() + 1);
    const [selectedYear, setSelectedYear] = useState<number>(currentYear);
    const [staffType, setStaffType] = useState<SalaryStaffType>("teaching");

    const [usersMap, setUsersMap] = useState<Map<string, FirestoreStaffUser>>(new Map());
    const [loadingUsers, setLoadingUsers] = useState(true);

    const [fileName, setFileName] = useState<string | null>(null);
    const [rawRows, setRawRows] = useState<unknown[][] | null>(null);
    const [parseError, setParseError] = useState<string | null>(null);

    const [uploading, setUploading] = useState(false);
    const [deletingPeriod, setDeletingPeriod] = useState<string | null>(null);
    const [uploadMessage, setUploadMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const [showSkipped, setShowSkipped] = useState(false);

    const [publishedSummaries, setPublishedSummaries] = useState<PublishedPeriodSummary[]>([]);

    const yearOptions = useMemo(() => {
        const years: number[] = [];
        for (let y = currentYear - 2; y <= currentYear + 1; y++) {
            years.push(y);
        }
        return years;
    }, [currentYear]);

    useEffect(() => {
        if (!db) return;
        const fetchUsers = async () => {
            try {
                const snap = await getDocs(collection(db, "users"));
                const map = new Map<string, FirestoreStaffUser>();
                snap.docs.forEach((d) => {
                    map.set(d.id, {
                        id: d.id,
                        ...(d.data() as Omit<FirestoreStaffUser, "id">),
                    });
                });
                setUsersMap(map);
            } catch (err) {
                console.error("Failed to fetch users:", err);
                setUploadMessage({ type: "error", text: "Failed to load staff directory." });
            } finally {
                setLoadingUsers(false);
            }
        };
        fetchUsers();
    }, []);

    useEffect(() => {
        if (!db) return;
        const q = query(collection(db, "salarySlips"));
        const unsubscribe = onSnapshot(
            q,
            (snap) => {
                const grouped = new Map<string, PublishedPeriodSummary>();
                snap.docs.forEach((d) => {
                    const data = d.data();
                    const year = Number(data.year);
                    const month = Number(data.month);
                    const type: SalaryStaffType = data.staffType === "non-teaching" ? "non-teaching" : "teaching";
                    const periodKey = String(data.periodKey || formatPeriodKey(year, month));
                    const key = `${periodKey}_${type}`;
                    const existing = grouped.get(key);
                    if (existing) {
                        existing.count += 1;
                        existing.slipIds.push(d.id);
                    } else {
                        grouped.set(key, {
                            key,
                            periodKey,
                            staffType: type,
                            month,
                            year,
                            count: 1,
                            slipIds: [d.id],
                        });
                    }
                });
                const list = Array.from(grouped.values()).sort((a, b) => {
                    const periodCmp = b.periodKey.localeCompare(a.periodKey);
                    return periodCmp !== 0 ? periodCmp : a.staffType.localeCompare(b.staffType);
                });
                setPublishedSummaries(list);
            },
            (err) => {
                console.error("Failed to subscribe to salary slips:", err);
            }
        );
        return () => unsubscribe();
    }, []);

    const parsedPreview: { result: ParsedSalaryResult | null; error: string | null } = useMemo(() => {
        if (!rawRows || loadingUsers) return { result: null, error: null };
        try {
            const result = parseSalaryRows(rawRows, usersMap, selectedMonth, selectedYear, staffType);
            return { result, error: null };
        } catch (err) {
            return {
                result: null,
                error: err instanceof Error ? err.message : "Failed to parse Excel file.",
            };
        }
    }, [rawRows, usersMap, loadingUsers, selectedMonth, selectedYear, staffType]);

    const parsedResult = parsedPreview.result;
    const activeError = parseError || parsedPreview.error;

    const selectedPeriodKey = formatPeriodKey(selectedYear, selectedMonth);
    const existingForPeriod = publishedSummaries.find(
        (p) => p.periodKey === selectedPeriodKey && p.staffType === staffType
    );
    const staffTypeLabel = staffType === "teaching" ? "Teaching Staff" : "Non-Teaching Staff";

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFile = e.target.files?.[0];
        if (!selectedFile) return;

        setFileName(selectedFile.name);
        setParseError(null);
        setUploadMessage(null);
        setShowSkipped(false);

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const buffer = new Uint8Array(event.target?.result as ArrayBuffer);
                const workbook = XLSX.read(buffer, { type: "array" });
                const firstSheetName = workbook.SheetNames[0];
                if (!firstSheetName) {
                    setParseError("The Excel workbook has no sheets.");
                    setRawRows(null);
                    return;
                }
                const sheet = workbook.Sheets[firstSheetName];
                const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
                setRawRows(rows);
            } catch (err) {
                console.error("Error reading Excel file:", err);
                setParseError("Could not read the selected Excel file. Please upload a valid .xlsx or .xls file.");
                setRawRows(null);
            }
        };
        reader.readAsArrayBuffer(selectedFile);
    };

    const handleClearFile = () => {
        setFileName(null);
        setRawRows(null);
        setParseError(null);
        setUploadMessage(null);
        setShowSkipped(false);
        const input = document.getElementById("teaching-salary-excel") as HTMLInputElement | null;
        if (input) input.value = "";
    };

    const handlePublish = async () => {
        if (!db || !parsedResult || parsedResult.matched.length === 0 || uploading) return;

        setUploading(true);
        setUploadMessage(null);

        try {
            const records = parsedResult.matched;
            const CHUNK_SIZE = 400;

            for (let i = 0; i < records.length; i += CHUNK_SIZE) {
                const chunk = records.slice(i, i + CHUNK_SIZE);
                const batch = writeBatch(db);

                chunk.forEach((record) => {
                    const docId = getSlipDocId(record.userId, record.year, record.month);
                    batch.set(doc(db, "salarySlips", docId), {
                        ...record,
                        uploadedBy: user?.uid || "",
                        uploadedAt: serverTimestamp(),
                    });
                });

                await batch.commit();
            }

            setUploadMessage({
                type: "success",
                text: `Published ${records.length} ${staffTypeLabel} salary slip(s) for ${getMonthLabel(selectedMonth)} ${selectedYear}.`,
            });
            setFileName(null);
            setRawRows(null);
            const input = document.getElementById("teaching-salary-excel") as HTMLInputElement | null;
            if (input) input.value = "";
        } catch (err) {
            console.error("Error saving salary slips:", err);
            setUploadMessage({
                type: "error",
                text: err instanceof Error ? err.message : "Failed to publish salary slips.",
            });
        } finally {
            setUploading(false);
        }
    };

    const handleDeletePeriod = async (summary: PublishedPeriodSummary) => {
        if (!db || deletingPeriod) return;
        const label = `${getMonthLabel(summary.month)} ${summary.year}`;
        const typeLabel = summary.staffType === "teaching" ? "Teaching Staff" : "Non-Teaching Staff";
        if (!window.confirm(`Delete all ${summary.count} ${typeLabel} salary slips for ${label}?`)) {
            return;
        }

        setDeletingPeriod(summary.key);
        try {
            const CHUNK_SIZE = 400;
            for (let i = 0; i < summary.slipIds.length; i += CHUNK_SIZE) {
                const chunk = summary.slipIds.slice(i, i + CHUNK_SIZE);
                const batch = writeBatch(db);
                chunk.forEach((id) => batch.delete(doc(db, "salarySlips", id)));
                await batch.commit();
            }
            setUploadMessage({
                type: "success",
                text: `Deleted salary slips for ${label}.`,
            });
        } catch (err) {
            console.error("Failed to delete period:", err);
            setUploadMessage({
                type: "error",
                text: "Failed to delete salary slips for the selected month.",
            });
        } finally {
            setDeletingPeriod(null);
        }
    };

    return (
        <DashboardLayout allowedRole="office">
            <div className="max-w-6xl mx-auto space-y-6 pb-10">
                <div>
                    <h1 className="text-xl md:text-2xl font-bold text-gray-900 flex items-center gap-2">
                        <FileUp className="h-6 w-6 text-blue-600" />
                        Upload Salary Slip
                    </h1>
                    <p className="text-sm text-gray-500 mt-1">
                        Select the month, year, and staff category, then upload the Excel sheet to publish salary slips for Staff & HODs.
                    </p>
                </div>

                {uploadMessage && (
                    <div
                        className={`p-4 rounded-xl flex items-center gap-3 border ${
                            uploadMessage.type === "success"
                                ? "bg-green-50 border-green-200 text-green-700"
                                : "bg-red-50 border-red-200 text-red-700"
                        }`}
                    >
                        {uploadMessage.type === "success" ? (
                            <CheckCircle2 className="h-5 w-5 shrink-0" />
                        ) : (
                            <AlertCircle className="h-5 w-5 shrink-0" />
                        )}
                        <p className="text-sm font-medium">{uploadMessage.text}</p>
                    </div>
                )}

                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 md:p-8 space-y-6">
                    {/* Period & Category Selection */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Month</label>
                            <select
                                value={selectedMonth}
                                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900 bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            >
                                {MONTH_OPTIONS.map((m) => (
                                    <option key={m.value} value={m.value}>
                                        {m.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Year</label>
                            <select
                                value={selectedYear}
                                onChange={(e) => setSelectedYear(Number(e.target.value))}
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900 bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            >
                                {yearOptions.map((y) => (
                                    <option key={y} value={y}>
                                        {y}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Staff Type</label>
                            <select
                                value={staffType}
                                onChange={(e) => {
                                    setStaffType(e.target.value as SalaryStaffType);
                                    setUploadMessage(null);
                                }}
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900 bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            >
                                <option value="teaching">Teaching Staff</option>
                                <option value="non-teaching">Non-Teaching Staff</option>
                            </select>
                        </div>
                    </div>

                    <div className="rounded-xl bg-blue-50 border border-blue-100 p-4 text-xs md:text-sm text-blue-800 space-y-1">
                        <p className="font-semibold">{staffTypeLabel} Filter</p>
                        {staffType === "teaching" ? (
                            <p>
                                Only users whose designation is{" "}
                                <span className="font-semibold">{TEACHING_DESIGNATIONS.join(", ")}</span> are imported.
                                Blank User ID rows, department header rows, and non-teaching rows are automatically skipped.
                            </p>
                        ) : (
                            <p>
                                Only non-teaching staff (e.g., Lab Instructor, Lab Assistant, Tradesman, System Administrator,
                                Network Administrator, Computer Programer, Office, Workshop Superintendent) with a valid User ID
                                are imported. Teaching Staff and blank User ID rows are automatically skipped.
                            </p>
                        )}
                    </div>

                    {existingForPeriod && (
                        <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs md:text-sm text-amber-800 flex items-start gap-2.5">
                            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
                            <p>
                                <span className="font-semibold">{existingForPeriod.count}</span> {staffTypeLabel} salary slip(s) already exist for{" "}
                                <span className="font-semibold">
                                    {getMonthLabel(selectedMonth)} {selectedYear}
                                </span>
                                . Uploading a file for this month and year will update/overwrite matching records.
                            </p>
                        </div>
                    )}

                    {/* Excel File Upload */}
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                            {staffTypeLabel} Salary Excel File (.xlsx / .xls)
                        </label>

                        {loadingUsers ? (
                            <div className="flex items-center justify-center py-10 text-gray-500 text-sm gap-2 border border-dashed border-gray-200 rounded-xl">
                                <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                                Loading staff directory...
                            </div>
                        ) : (
                            <label
                                htmlFor="teaching-salary-excel"
                                className="flex flex-col items-center justify-center w-full h-44 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer bg-gray-50 hover:bg-gray-100 transition-colors"
                            >
                                <FileSpreadsheet className="w-10 h-10 mb-2 text-gray-400" />
                                <p className="text-sm text-gray-600">
                                    <span className="font-semibold text-blue-600">Click to select Excel file</span> or drag and drop
                                </p>
                                <p className="text-xs text-gray-400 mt-1">Supports .xlsx and .xls</p>
                                <input
                                    id="teaching-salary-excel"
                                    type="file"
                                    accept=".xlsx,.xls"
                                    onChange={handleFileChange}
                                    disabled={uploading}
                                    className="hidden"
                                />
                            </label>
                        )}

                        {fileName && (
                            <div className="mt-3 p-3 bg-blue-50 text-blue-800 rounded-xl flex items-center justify-between border border-blue-100">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <FileSpreadsheet className="h-5 w-5 shrink-0 text-blue-600" />
                                    <span className="text-sm font-medium truncate">{fileName}</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleClearFile}
                                    className="p-1 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors"
                                    title="Remove selected file"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>
                        )}
                    </div>

                    {activeError && (
                        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
                            <AlertCircle className="h-5 w-5 shrink-0" />
                            <span>{activeError}</span>
                        </div>
                    )}

                    {/* Parse Preview */}
                    {parsedResult && (
                        <div className="space-y-4 border-t border-gray-100 pt-6">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200 text-green-700 text-xs font-semibold">
                                        <CheckCircle2 className="h-4 w-4" />
                                        Matched {staffTypeLabel}: {parsedResult.matched.length}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setShowSkipped((prev) => !prev)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold hover:bg-amber-100 transition-colors"
                                    >
                                        <AlertCircle className="h-4 w-4" />
                                        Skipped Rows: {parsedResult.skipped.length} {parsedResult.skipped.length > 0 ? (showSkipped ? "(Hide)" : "(View)") : ""}
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    onClick={handlePublish}
                                    disabled={uploading || parsedResult.matched.length === 0}
                                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {uploading ? (
                                        <>
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                            Publishing...
                                        </>
                                    ) : (
                                        <>
                                            <FileUp className="h-4 w-4" />
                                            Publish {parsedResult.matched.length} Salary Slip(s)
                                        </>
                                    )}
                                </button>
                            </div>

                            {showSkipped && parsedResult.skipped.length > 0 && (
                                <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-2">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800">
                                        Skipped Rows ({parsedResult.skipped.length})
                                    </h3>
                                    <div className="max-h-48 overflow-y-auto divide-y divide-amber-200/60 text-xs">
                                        {parsedResult.skipped.map((row, idx) => (
                                            <div key={`${row.rowNumber}-${idx}`} className="py-1.5 flex flex-wrap justify-between gap-2 text-amber-900">
                                                <span>
                                                    Row {row.rowNumber}: <span className="font-semibold">{row.name}</span> ({row.designation})
                                                </span>
                                                <span className="text-amber-700 font-medium">{row.reason}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {parsedResult.matched.length > 0 && (
                                <div className="border border-gray-100 rounded-xl overflow-hidden">
                                    <div className="overflow-x-auto max-h-96">
                                        <table className="w-full text-left border-collapse text-xs md:text-sm">
                                            <thead className="bg-gray-50 border-b border-gray-100 sticky top-0">
                                                <tr>
                                                    <th className="px-4 py-3 font-semibold text-gray-600">#</th>
                                                    <th className="px-4 py-3 font-semibold text-gray-600">Employee</th>
                                                    <th className="px-4 py-3 font-semibold text-gray-600">Designation</th>
                                                    <th className="px-4 py-3 font-semibold text-gray-600">Dept</th>
                                                    <th className="px-4 py-3 font-semibold text-gray-600">Bank Acc / PAN / UAN / ESI</th>
                                                    <th className="px-4 py-3 font-semibold text-gray-600 text-right">
                                                        {staffType === "non-teaching" ? "Gross Salary" : "Grand Total"}
                                                    </th>
                                                    <th className="px-4 py-3 font-semibold text-gray-600 text-right">Deductions</th>
                                                    <th className="px-4 py-3 font-semibold text-gray-600 text-right">Net Pay</th>
                                                    <th className="px-4 py-3 font-semibold text-gray-600">Remarks</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100">
                                                {parsedResult.matched.map((item, idx) => (
                                                    <tr key={item.userId} className="hover:bg-gray-50">
                                                        <td className="px-4 py-2.5 text-gray-500">{idx + 1}</td>
                                                        <td className="px-4 py-2.5">
                                                            <div className="font-semibold text-gray-900">
                                                                {item.salutation ? `${item.salutation} ` : ""}{item.name}
                                                            </div>
                                                            <div className="text-[11px] text-gray-400 font-mono">{item.userId}</div>
                                                        </td>
                                                        <td className="px-4 py-2.5 text-gray-700">
                                                            <div>{item.excelDesignation}</div>
                                                            {item.excelDesignation !== item.designation && (
                                                                <div className="text-[11px] text-gray-400">{item.designation}</div>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-2.5 text-gray-600">{item.departmentShort || item.department}</td>
                                                        <td className="px-4 py-2.5 text-xs text-gray-600 font-mono">
                                                            <div>{item.bankAccNo || "-"}</div>
                                                            <div className="text-[11px] text-gray-400">{item.panNo || "-"}</div>
                                                            {(item.epfUan || item.esiAccNo) && (
                                                                <div className="text-[11px] text-gray-400">
                                                                    {item.epfUan || "-"} / {item.esiAccNo || "-"}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-2.5 text-right font-medium text-gray-800">
                                                            {formatCurrencyINR(
                                                                item.staffType === "non-teaching" ? item.grossTotal : item.grandTotal
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-2.5 text-right text-red-600 font-medium">
                                                            {formatCurrencyINR(item.totalDeductions)}
                                                        </td>
                                                        <td className="px-4 py-2.5 text-right font-bold text-green-700">
                                                            {formatCurrencyINR(item.netPay)}
                                                        </td>
                                                        <td className="px-4 py-2.5 text-gray-500">{item.remarks || "-"}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Published Months Summary */}
                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 md:p-6 space-y-4">
                    <div className="flex items-center justify-between">
                        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                            <Users className="h-5 w-5 text-blue-600" />
                            Published Salary Slips
                        </h2>
                        <span className="text-xs font-medium text-gray-500 bg-gray-100 px-2.5 py-1 rounded-full">
                            {publishedSummaries.length} Batch(es)
                        </span>
                    </div>

                    {publishedSummaries.length === 0 ? (
                        <p className="text-sm text-gray-500 italic py-4 text-center">
                            No salary slips have been published yet.
                        </p>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {publishedSummaries.map((summary) => (
                                <div
                                    key={summary.key}
                                    className="flex items-center justify-between p-4 rounded-xl border border-gray-100 bg-gray-50/70"
                                >
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <p className="font-bold text-gray-900">
                                                {getMonthLabel(summary.month)} {summary.year}
                                            </p>
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                                    summary.staffType === "teaching"
                                                        ? "bg-blue-100 text-blue-700"
                                                        : "bg-teal-100 text-teal-700"
                                                }`}
                                            >
                                                {summary.staffType === "teaching" ? "Teaching" : "Non-Teaching"}
                                            </span>
                                        </div>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                            {summary.count} {summary.staffType === "teaching" ? "Teaching" : "Non-Teaching"} slip(s)
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleDeletePeriod(summary)}
                                        disabled={deletingPeriod === summary.key}
                                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                                        title={`Delete ${getMonthLabel(summary.month)} ${summary.year}`}
                                    >
                                        {deletingPeriod === summary.key ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <Trash2 className="h-4 w-4" />
                                        )}
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}
