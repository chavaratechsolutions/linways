"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { db } from "@/lib/firebase";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useAuth } from "@/lib/AuthContext";
import {
    AlertCircle,
    Calendar,
    Download,
    Loader2,
    Receipt,
} from "lucide-react";
import {
    MONTH_OPTIONS,
    SalarySlipRecord,
    formatPeriodKey,
    formatSalaryAmount,
    getMonthLabel,
    numberToWordsINR,
} from "@/lib/salarySlip";

function getFormattedName(salutation?: string, name?: string): string {
    const cleanName = (name || "").trim();
    const cleanSal = (salutation || "").trim();
    if (!cleanSal) return cleanName;
    const salBase = cleanSal.replace(/\.$/, "").toLowerCase();
    const lowerName = cleanName.toLowerCase();
    if (
        lowerName.startsWith(cleanSal.toLowerCase()) ||
        lowerName.startsWith(`${salBase} `) ||
        lowerName.startsWith(`${salBase}.`)
    ) {
        return cleanName;
    }
    return `${cleanSal} ${cleanName}`.trim();
}

export default function SalarySlipViewer() {
    const { user, loading: authLoading } = useAuth();
    const [slips, setSlips] = useState<SalarySlipRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [fallbackDate] = useState(() => new Date());
    const [selectedSelection, setSelectedSelection] = useState<{ year: number; month: number } | null>(null);

    useEffect(() => {
        if (authLoading) return;
        if (!user || !db) {
            setLoading(false);
            return;
        }

        const fetchSlips = async () => {
            try {
                const q = query(collection(db, "salarySlips"), where("userId", "==", user.uid));
                const snap = await getDocs(q);
                const list = snap.docs.map((d) => ({
                    id: d.id,
                    ...(d.data() as Omit<SalarySlipRecord, "id">),
                }));
                list.sort((a, b) => {
                    if (b.year !== a.year) return b.year - a.year;
                    return b.month - a.month;
                });
                setSlips(list);
                if (list.length > 0) {
                    setSelectedSelection({ year: list[0].year, month: list[0].month });
                }
            } catch (err) {
                console.error("Failed to fetch salary slips:", err);
                setError(err instanceof Error ? err.message : "Failed to load salary slips.");
            } finally {
                setLoading(false);
            }
        };

        fetchSlips();
    }, [user, authLoading]);

    const activeYear = selectedSelection?.year ?? fallbackDate.getFullYear();
    const activeMonth = selectedSelection?.month ?? fallbackDate.getMonth() + 1;

    const yearOptions = useMemo(() => {
        const years = new Set<number>([fallbackDate.getFullYear()]);
        slips.forEach((s) => years.add(s.year));
        return Array.from(years).sort((a, b) => b - a);
    }, [slips, fallbackDate]);

    const activeSlip = useMemo(() => {
        const key = formatPeriodKey(activeYear, activeMonth);
        return slips.find((s) => s.periodKey === key || (s.year === activeYear && s.month === activeMonth)) || null;
    }, [slips, activeYear, activeMonth]);

    const availableKeys = useMemo(() => {
        return new Set(slips.map((s) => formatPeriodKey(s.year, s.month)));
    }, [slips]);

    if (loading || authLoading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px] text-gray-500 gap-3">
                <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
                <p className="text-sm font-medium">Loading salary slips...</p>
            </div>
        );
    }

    const isNonTeaching = activeSlip?.staffType === "non-teaching";
    const effectiveBasicPay = activeSlip
        ? !isNonTeaching && activeSlip.basicPay === 0 && activeSlip.agp === 0 && activeSlip.payTotal > 0
            ? activeSlip.payTotal
            : activeSlip.basicPay
        : 0;
    const otherDeductions = activeSlip
        ? isNonTeaching
            ? (activeSlip.loan || 0) + (activeSlip.canteen || 0) + (activeSlip.mess || 0)
            : (activeSlip.busFare || 0) + (activeSlip.hostelMess || 0) + (activeSlip.canteen || 0)
        : 0;
    const grossSalary = activeSlip
        ? activeSlip.grossTotal ||
          effectiveBasicPay + (activeSlip.da || 0) + (activeSlip.agp || 0) + (activeSlip.additionalAllowance || 0)
        : 0;
    const totalPdfDeductions = activeSlip
        ? isNonTeaching
            ? (activeSlip.lop || 0) +
              (activeSlip.epfEmployee || 0) +
              (activeSlip.esiEmployee || 0) +
              (activeSlip.profTax || 0) +
              otherDeductions
            : (activeSlip.lop || 0) +
              (activeSlip.totalDeductions || (activeSlip.tds || 0) + (activeSlip.profTax || 0) + otherDeductions)
        : 0;

    interface LineItemRow {
        label: string;
        subLabel?: string;
        amount: number;
    }

    const earningRows: LineItemRow[] = activeSlip
        ? isNonTeaching
            ? [
                  { label: "Basic Pay", amount: effectiveBasicPay },
                  { label: "DA", amount: activeSlip.da || 0 },
                  { label: "Other Perquisites", amount: activeSlip.additionalAllowance || 0 },
              ]
            : [
                  { label: "Basic Pay", amount: effectiveBasicPay },
                  { label: "DA", amount: activeSlip.da || 0 },
                  { label: "AGP", amount: activeSlip.agp || 0 },
                  { label: "Other Perquisites", amount: activeSlip.additionalAllowance || 0 },
              ]
        : [];

    const deductionRows: LineItemRow[] = activeSlip
        ? isNonTeaching
            ? [
                  { label: "Loss of Pay", amount: activeSlip.lop || 0 },
                  { label: "EPF 12%", amount: activeSlip.epfEmployee || 0 },
                  { label: "ESI 0.75%", amount: activeSlip.esiEmployee || 0 },
                  { label: "Professional Tax", amount: activeSlip.profTax || 0 },
                  {
                      label: "Other Deduction",
                      subLabel: "(Loan,Canteen,Mess etc...)",
                      amount: otherDeductions,
                  },
              ]
            : [
                  { label: "Loss of Pay", amount: activeSlip.lop || 0 },
                  { label: "TDS Deduction", amount: activeSlip.tds || 0 },
                  { label: "Professional Tax", amount: activeSlip.profTax || 0 },
                  {
                      label: "Other Deduction",
                      subLabel: "(Hostel,Bus,Canteen etc...)",
                      amount: otherDeductions,
                  },
              ]
        : [];

    const lineItemCount = Math.max(earningRows.length, deductionRows.length);

    return (
        <div className="max-w-4xl mx-auto space-y-6 pb-10 print:max-w-none print:pb-0">
            {/* Page Header & Controls (Hidden when printing) */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
                <div>
                    <h1 className="text-xl md:text-2xl font-bold text-gray-900 flex items-center gap-2">
                        <Receipt className="h-6 w-6 text-blue-600" />
                        My Salary Slip
                    </h1>
                    <p className="text-sm text-gray-500 mt-0.5">
                        View and download your monthly salary statement.
                    </p>
                </div>

                {activeSlip && (
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm cursor-pointer"
                    >
                        <Download className="h-4 w-4" />
                        Download PDF
                    </button>
                )}
            </div>

            {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl flex items-center gap-3 print:hidden">
                    <AlertCircle className="h-5 w-5 shrink-0" />
                    <p className="text-sm">{error}</p>
                </div>
            )}

            {/* Month & Year Filter Bar */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 md:p-5 space-y-4 print:hidden">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">
                            Month
                        </label>
                        <select
                            value={activeMonth}
                            onChange={(e) =>
                                setSelectedSelection({ year: activeYear, month: Number(e.target.value) })
                            }
                            className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900 bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                        >
                            {MONTH_OPTIONS.map((m) => {
                                const hasSlip = availableKeys.has(formatPeriodKey(activeYear, m.value));
                                return (
                                    <option key={m.value} value={m.value}>
                                        {m.label}{hasSlip ? " (Available)" : ""}
                                    </option>
                                );
                            })}
                        </select>
                    </div>

                    <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">
                            Year
                        </label>
                        <select
                            value={activeYear}
                            onChange={(e) =>
                                setSelectedSelection({ year: Number(e.target.value), month: activeMonth })
                            }
                            className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900 bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                        >
                            {yearOptions.map((y) => (
                                <option key={y} value={y}>
                                    {y}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {slips.length > 0 && (
                    <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-gray-500 flex items-center gap-1 mr-1">
                            <Calendar className="h-3.5 w-3.5" />
                            Available:
                        </span>
                        {slips.map((slip) => {
                            const isSelected = slip.year === activeYear && slip.month === activeMonth;
                            return (
                                <button
                                    key={`${slip.year}-${slip.month}`}
                                    type="button"
                                    onClick={() => setSelectedSelection({ year: slip.year, month: slip.month })}
                                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                                        isSelected
                                            ? "bg-blue-600 text-white"
                                            : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                                    }`}
                                >
                                    {getMonthLabel(slip.month)} {slip.year}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Empty State or Formal Payslip */}
            {slips.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-10 text-center space-y-2">
                    <Receipt className="h-10 w-10 text-gray-300 mx-auto" />
                    <h2 className="text-base font-semibold text-gray-800">No Salary Slips Available</h2>
                    <p className="text-sm text-gray-500">
                        Your salary slips have not been uploaded yet. Please check back later or contact the Office.
                    </p>
                </div>
            ) : !activeSlip ? (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-10 text-center space-y-2">
                    <Calendar className="h-10 w-10 text-gray-300 mx-auto" />
                    <h2 className="text-base font-semibold text-gray-800">
                        No Salary Slip for {getMonthLabel(activeMonth)} {activeYear}
                    </h2>
                    <p className="text-sm text-gray-500">
                        Select one of your available periods above to view your payslip.
                    </p>
                </div>
            ) : (
                <div className="bg-white p-3 md:p-6 rounded-2xl border border-gray-100 shadow-sm overflow-x-auto print:p-0 print:border-0 print:shadow-none print:overflow-visible">
                    <div
                        id="salary-slip-printable"
                        className="min-w-[680px] print:min-w-0 w-full bg-white text-black border-2 border-black"
                        style={{ fontFamily: "'Times New Roman', Times, Georgia, serif" }}
                    >
                        {/* College Header */}
                        <div className="flex items-center px-3 py-2.5 border-b-2 border-black gap-3">
                            <Image
                                src="/img/carmellogo_s.png"
                                alt="Carmel College Logo"
                                width={88}
                                height={88}
                                priority
                                unoptimized
                                className="h-20 w-20 object-contain shrink-0"
                            />
                            <div className="flex-1 text-center pr-6">
                                <h2 className="text-base md:text-lg font-bold tracking-wide uppercase text-black leading-snug">
                                    CARMEL COLLEGE OF ENGINEERING AND TECHNOLOGY
                                </h2>
                                <p className="text-sm md:text-base font-bold uppercase text-black mt-1">
                                    PUNNAPRA, ALAPPUZHA &ndash; 688004
                                </p>
                                <p className="text-sm md:text-base font-bold text-black mt-1.5">
                                    Pay Slip for the month of &nbsp;{getMonthLabel(activeSlip.month)} {activeSlip.year}
                                </p>
                            </div>
                        </div>

                        {/* Employee Info Two-Column Grid */}
                        <div className="grid grid-cols-2 border-b-2 border-black text-[13px] leading-snug">
                            {/* Left Column */}
                            <div className="border-r-2 border-black px-2 py-2 space-y-2.5">
                                <div className="grid grid-cols-[125px_1fr] gap-2">
                                    <span className="text-black">Name</span>
                                    <span className="text-black">
                                        {getFormattedName(activeSlip.salutation, activeSlip.name)}
                                    </span>
                                </div>
                                <div className="grid grid-cols-[125px_1fr] gap-2">
                                    <span className="text-black">Designation</span>
                                    <span className="text-black">
                                        {activeSlip.designation || activeSlip.excelDesignation || "-"}
                                    </span>
                                </div>
                                <div className="grid grid-cols-[125px_1fr] gap-2">
                                    <span className="text-black">Department</span>
                                    <span className="text-black">
                                        {activeSlip.department || activeSlip.departmentShort || "-"}
                                    </span>
                                </div>
                                <div className="grid grid-cols-[125px_1fr] gap-2">
                                    <span className="text-black">Date of Joining</span>
                                    <span className="text-black">{activeSlip.doj || "-"}</span>
                                </div>
                            </div>

                            {/* Right Column */}
                            <div className="px-2 py-2 space-y-2.5">
                                <div className="grid grid-cols-[165px_1fr] gap-2">
                                    <span className="text-black">Bank Account Number</span>
                                    <span className="text-black text-right">{activeSlip.bankAccNo || "-"}</span>
                                </div>
                                <div className="grid grid-cols-[165px_1fr] gap-2">
                                    <span className="text-black">EPF UAN</span>
                                    <span className={`text-black ${activeSlip.epfUan ? "text-right" : ""}`}>
                                        {activeSlip.epfUan || "-"}
                                    </span>
                                </div>
                                <div className="grid grid-cols-[165px_1fr] gap-2">
                                    <span className="text-black">ESI Account Number</span>
                                    <span className={`text-black ${activeSlip.esiAccNo ? "text-right" : ""}`}>
                                        {activeSlip.esiAccNo || "-"}
                                    </span>
                                </div>
                                <div className="grid grid-cols-[165px_1fr] gap-2">
                                    <span className="text-black">PAN Number</span>
                                    <span className="text-black text-right">{activeSlip.panNo || "-"}</span>
                                </div>
                            </div>
                        </div>

                        {/* Earnings & Deductions Table */}
                        <table className="w-full table-fixed border-collapse text-[13px]">
                            <colgroup>
                                <col className="w-[27%]" />
                                <col className="w-[23%]" />
                                <col className="w-[27%]" />
                                <col className="w-[23%]" />
                            </colgroup>
                            <thead>
                                <tr className="border-b-2 border-black font-bold text-center">
                                    <th className="py-1.5 px-2 border-r border-black font-bold">Earnings</th>
                                    <th className="py-1.5 px-2 border-r-2 border-black font-bold">Amount</th>
                                    <th className="py-1.5 px-2 border-r border-black font-bold">Deductions</th>
                                    <th className="py-1.5 px-2 font-bold">Amount</th>
                                </tr>
                            </thead>
                            <tbody>
                                {Array.from({ length: lineItemCount }).map((_, idx) => {
                                    const earn = earningRows[idx];
                                    const ded = deductionRows[idx];
                                    const isFirst = idx === 0;
                                    const isLast = idx === lineItemCount - 1;
                                    const padClass = isFirst ? "pt-2 pb-1" : isLast ? "pt-1 pb-2" : "py-1";
                                    return (
                                        <tr key={idx} className={isLast ? "border-b border-black" : undefined}>
                                            <td className={`${padClass} px-2 border-r border-black align-top`}>
                                                {earn ? earn.label : ""}
                                            </td>
                                            <td className={`${padClass} px-2 border-r-2 border-black text-right align-bottom`}>
                                                {earn ? formatSalaryAmount(earn.amount) : ""}
                                            </td>
                                            <td className={`${padClass} px-2 border-r border-black align-top`}>
                                                {ded ? (
                                                    <>
                                                        <div>{ded.label}</div>
                                                        {ded.subLabel && (
                                                            <div className="text-[10px] leading-tight">{ded.subLabel}</div>
                                                        )}
                                                    </>
                                                ) : (
                                                    ""
                                                )}
                                            </td>
                                            <td className={`${padClass} px-2 text-right align-bottom`}>
                                                {ded ? formatSalaryAmount(ded.amount) : ""}
                                            </td>
                                        </tr>
                                    );
                                })}
                                <tr className="border-b border-black font-bold">
                                    <td className="py-1.5 px-2 border-r border-black text-center">Gross Salary</td>
                                    <td className="py-1.5 px-2 border-r-2 border-black text-right">
                                        {formatSalaryAmount(grossSalary)}
                                    </td>
                                    <td className="py-1.5 px-2 border-r border-black text-center">Total Deduction</td>
                                    <td className="py-1.5 px-2 text-right">
                                        {formatSalaryAmount(totalPdfDeductions)}
                                    </td>
                                </tr>
                                <tr className="border-b-2 border-black font-bold text-sm">
                                    <td colSpan={3} className="py-1.5 px-2 border-r-2 border-black text-center">
                                        Net Salary
                                    </td>
                                    <td className="py-1.5 px-2 text-right">
                                        {formatSalaryAmount(activeSlip.netPay)}
                                    </td>
                                </tr>
                            </tbody>
                        </table>

                        {/* Net Salary in Words */}
                        <div className="border-b border-black px-2 py-2 font-bold text-[13px] md:text-sm">
                            Net Salary in words : &nbsp;{numberToWordsINR(activeSlip.netPay)}
                        </div>

                        {/* Signature Row */}
                        <div className="grid grid-cols-2 min-h-[96px] text-[13px]">
                            <div className="border-r border-black px-2 pb-1.5 flex items-end">
                                Employer&rsquo;s Signature
                            </div>
                            <div className="px-2 pb-1.5 flex items-end">
                                Employee&rsquo;s Signature
                            </div>
                        </div>
                    </div>

                    {activeSlip.remarks && (
                        <p className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 inline-block px-3 py-1 rounded-lg font-medium print:hidden">
                            Remarks: {activeSlip.remarks}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
