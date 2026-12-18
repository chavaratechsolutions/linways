import { format } from "date-fns";

export const MONTH_OPTIONS = [
    { value: 1, label: "January" },
    { value: 2, label: "February" },
    { value: 3, label: "March" },
    { value: 4, label: "April" },
    { value: 5, label: "May" },
    { value: 6, label: "June" },
    { value: 7, label: "July" },
    { value: 8, label: "August" },
    { value: 9, label: "September" },
    { value: 10, label: "October" },
    { value: 11, label: "November" },
    { value: 12, label: "December" },
] as const;

export const TEACHING_DESIGNATIONS = [
    "Assistant Professor",
    "Professor",
    "Associate Professor",
    "Head of Department",
] as const;

export type SalaryStaffType = "teaching" | "non-teaching";

export interface FirestoreStaffUser {
    id: string;
    displayName?: string;
    name?: string;
    email?: string;
    salutation?: string;
    designation?: string;
    department?: string;
    role?: string;
}

export interface SalarySlipRecord {
    id?: string;
    userId: string;
    month: number;
    year: number;
    periodKey: string;
    staffType: SalaryStaffType;
    salutation: string;
    name: string;
    email: string;
    role: string;
    designation: string;
    excelDesignation: string;
    bankAccNo?: string;
    panNo?: string;
    epfUan?: string;
    esiAccNo?: string;
    department: string;
    departmentShort: string;
    doj: string;
    yearOfService: string;
    scaleOfPay: string;
    basicPay: number;
    agp: number;
    payTotal: number;
    da: number;
    additionalAllowance: number;
    grossTotal: number;
    lop: number;
    grandTotal: number;
    tds: number;
    profTax: number;
    busFare: number;
    hostelMess: number;
    canteen: number;
    totalDeductions: number;
    netPay: number;
    remarks: string;
    // Non-teaching specific fields
    epfEmployer?: number;
    esiEmployer?: number;
    epfEmployee?: number;
    esiEmployee?: number;
    loan?: number;
    mess?: number;
    excelGrossSalary?: number;
    totalSalaryAfterLop?: number;
}

export interface SkippedSalaryRow {
    rowNumber: number;
    userId: string;
    name: string;
    designation: string;
    reason: string;
}

export interface ParsedSalaryResult {
    matched: SalarySlipRecord[];
    skipped: SkippedSalaryRow[];
    totalDataRows: number;
}

export type ParsedTeachingSalaryResult = ParsedSalaryResult;

export function formatPeriodKey(year: number, month: number): string {
    return `${year}-${String(month).padStart(2, "0")}`;
}

export function getSlipDocId(userId: string, year: number, month: number): string {
    return `${userId}_${year}_${String(month).padStart(2, "0")}`;
}

export function getMonthLabel(month: number): string {
    return MONTH_OPTIONS.find((m) => m.value === month)?.label || String(month);
}

export function isTeachingStaff(user: { designation?: string; role?: string }): boolean {
    return Boolean(
        (user.designation && (TEACHING_DESIGNATIONS as readonly string[]).includes(user.designation)) ||
            user.role === "hod"
    );
}

export function formatCurrencyINR(amount: number): string {
    const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
    return `₹${rounded.toLocaleString("en-IN")}`;
}

export function formatSalaryAmount(amount: number): string {
    const safe = Number.isFinite(amount) ? amount : 0;
    return `₹ ${safe.toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

export function numberToWordsINR(amount: number): string {
    const n = Math.round(Math.max(0, Number.isFinite(amount) ? amount : 0));
    if (n === 0) return "Rupees Zero Only";

    const ones = [
        "",
        "One",
        "Two",
        "Three",
        "Four",
        "Five",
        "Six",
        "Seven",
        "Eight",
        "Nine",
        "Ten",
        "Eleven",
        "Twelve",
        "Thirteen",
        "Fourteen",
        "Fifteen",
        "Sixteen",
        "Seventeen",
        "Eighteen",
        "Nineteen",
    ];
    const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

    const twoDigits = (num: number): string => {
        if (num < 20) return ones[num];
        const t = Math.floor(num / 10);
        const o = num % 10;
        return o ? `${tens[t]} ${ones[o]}` : tens[t];
    };

    const threeDigits = (num: number): string => {
        const h = Math.floor(num / 100);
        const rem = num % 100;
        if (!h) return twoDigits(rem);
        return rem ? `${ones[h]} Hundred ${twoDigits(rem)}` : `${ones[h]} Hundred`;
    };

    const parts: string[] = [];
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest = n % 1000;

    if (crore) parts.push(`${twoDigits(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (rest) parts.push(threeDigits(rest));

    return `Rupees ${parts.join(" ")} Only`;
}

function normalizeHeader(cell: unknown): string {
    return String(cell ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

function parseMoney(val: unknown): number {
    if (typeof val === "number") {
        return Number.isFinite(val) ? Math.round(val * 100) / 100 : 0;
    }
    if (typeof val === "string") {
        const cleaned = val.replace(/[₹,\s]|rs\.?/gi, "").trim();
        if (!cleaned) return 0;
        const parsed = Number(cleaned);
        return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
    }
    return 0;
}

function parseDoj(val: unknown): string {
    if (val instanceof Date && !isNaN(val.getTime())) {
        return format(val, "dd MMM yyyy");
    }
    if (typeof val === "number" && Number.isFinite(val) && val > 10000) {
        const utcMs = Math.round((val - 25569) * 86400 * 1000);
        const date = new Date(utcMs);
        if (!isNaN(date.getTime())) {
            return format(date, "dd MMM yyyy");
        }
    }
    return String(val ?? "").trim();
}

function parseYearOfService(val: unknown): string {
    if (typeof val === "number" && Number.isFinite(val)) {
        return val.toFixed(2);
    }
    return String(val ?? "").trim();
}

interface ColumnMap {
    userId?: number;
    name?: number;
    designation?: number;
    bankAccNo?: number;
    panNo?: number;
    epfUan?: number;
    esiAccNo?: number;
    doj?: number;
    department?: number;
    yearOfService?: number;
    scaleOfPay?: number;
    basicPay?: number;
    agp?: number;
    payTotal?: number;
    da?: number;
    additionalAllowance?: number;
    grossTotal?: number;
    lop?: number;
    grandTotal?: number;
    totalSalaryAfterLop?: number;
    epfEmployer?: number;
    esiEmployer?: number;
    excelGrossSalary?: number;
    epfEmployee?: number;
    esiEmployee?: number;
    tds?: number;
    profTax?: number;
    busFare?: number;
    hostelMess?: number;
    loan?: number;
    canteen?: number;
    mess?: number;
    totalDeductions?: number;
    netPay?: number;
    remarks?: number;
}

function detectHeaderAndColumns(
    rows: unknown[][],
    staffType: SalaryStaffType
): { headerIndex: number; cols: ColumnMap } {
    const scanLimit = Math.min(rows.length, 10);
    let headerIndex = -1;

    for (let i = 0; i < scanLimit; i++) {
        const row = rows[i] || [];
        const normalized = row.map(normalizeHeader);
        const hasUserId = normalized.some((h) => h === "user id" || h === "userid");
        const hasPay = normalized.some((h) => h.includes("net pay") || h.includes("basic pay"));
        if (hasUserId && hasPay) {
            headerIndex = i;
            break;
        }
    }

    if (headerIndex === -1) {
        throw new Error("Invalid Excel format: could not find 'User ID' and 'Net Pay' / 'Basic Pay' columns.");
    }

    const headerRow = rows[headerIndex] || [];
    const normalizedHeaders = headerRow.map(normalizeHeader);

    const hasTeachingMarkers = normalizedHeaders.some(
        (h) => h === "agp" || h.includes("scale of pay")
    );
    const hasNonTeachingMarkers = normalizedHeaders.some(
        (h) =>
            h.includes("e.p.f") ||
            h.includes("e.s.i") ||
            h === "loan" ||
            h === "mess" ||
            h === "total salary"
    );

    if (staffType === "teaching" && hasNonTeachingMarkers && !hasTeachingMarkers) {
        throw new Error(
            "This file matches the Non-Teaching Staff Excel format. Please change Staff Type to 'Non-Teaching Staff'."
        );
    }

    if (staffType === "non-teaching" && hasTeachingMarkers && !hasNonTeachingMarkers) {
        throw new Error(
            "This file matches the Teaching Staff Excel format. Please change Staff Type to 'Teaching Staff'."
        );
    }

    const cols: ColumnMap = {};

    normalizedHeaders.forEach((h, idx) => {
        if (!h) return;

        if (h === "user id" || h === "userid") cols.userId = idx;
        else if (h === "name" || h.includes("employee name")) cols.name = idx;
        else if (h.startsWith("designation")) cols.designation = idx;
        else if (h.includes("bank acc") || h.includes("bank account") || h === "acc no" || h === "account no")
            cols.bankAccNo = idx;
        else if (h === "pan" || h === "pan no" || h.includes("pan no")) cols.panNo = idx;
        else if (h.includes("epf uan") || h === "uan") cols.epfUan = idx;
        else if (h.includes("esi acc") || h.includes("esi account") || h === "esi no") cols.esiAccNo = idx;
        else if (h === "doj" || h.includes("date of joining")) cols.doj = idx;
        else if (h === "dep." || h === "dep" || h === "dept" || h.includes("department")) cols.department = idx;
        else if (h.includes("year of service")) cols.yearOfService = idx;
        else if (h.includes("scale of pay")) cols.scaleOfPay = idx;
        else if (h.includes("basic pay")) cols.basicPay = idx;
        else if (h === "agp") cols.agp = idx;
        else if (h === "total") {
            if (staffType === "non-teaching") {
                cols.grossTotal = idx;
            } else if (cols.payTotal === undefined && cols.da === undefined) {
                cols.payTotal = idx;
            } else {
                cols.grossTotal = idx;
            }
        } else if (h === "da" || h.startsWith("da ") || h.startsWith("da(")) cols.da = idx;
        else if (h.includes("addl") || h.includes("additional allow")) cols.additionalAllowance = idx;
        else if (h === "lop" || h.includes("loss of pay")) cols.lop = idx;
        else if (h === "total salary") cols.totalSalaryAfterLop = idx;
        else if (h.includes("grand total")) cols.grandTotal = idx;
        else if (h.includes("gross salary")) cols.excelGrossSalary = idx;
        else if ((h.includes("e.p.f") || h.includes("epf")) && h.includes("(m)")) cols.epfEmployer = idx;
        else if ((h.includes("e.s.i") || h.includes("esi")) && h.includes("(m)")) cols.esiEmployer = idx;
        else if ((h.includes("e.p.f") || h.includes("epf")) && h.includes("(e)")) cols.epfEmployee = idx;
        else if ((h.includes("e.s.i") || h.includes("esi")) && h.includes("(e)")) cols.esiEmployee = idx;
        else if (h === "tds") cols.tds = idx;
        else if (h.includes("prof tax") || h.includes("professional tax")) cols.profTax = idx;
        else if (h.includes("bus fare")) cols.busFare = idx;
        else if (h.includes("hostel mess")) cols.hostelMess = idx;
        else if (h === "loan") cols.loan = idx;
        else if (h.includes("canteen")) cols.canteen = idx;
        else if (h === "mess") cols.mess = idx;
        else if (h.includes("total ded")) cols.totalDeductions = idx;
        else if (h.includes("net pay")) cols.netPay = idx;
        else if (h.includes("remark")) cols.remarks = idx;
    });

    if (cols.userId === undefined || cols.netPay === undefined) {
        throw new Error("Invalid Excel format: missing required 'User ID' or 'Net Pay' columns.");
    }

    return { headerIndex, cols };
}

export function parseSalaryRows(
    rows: unknown[][],
    userMap: Map<string, FirestoreStaffUser>,
    month: number,
    year: number,
    staffType: SalaryStaffType
): ParsedSalaryResult {
    const { headerIndex, cols } = detectHeaderAndColumns(rows, staffType);
    const periodKey = formatPeriodKey(year, month);

    const matched: SalarySlipRecord[] = [];
    const skipped: SkippedSalaryRow[] = [];
    const seenUserIds = new Set<string>();
    let totalDataRows = 0;

    const getCell = (row: unknown[], idx?: number) => (idx !== undefined ? row[idx] : undefined);

    for (let i = headerIndex + 1; i < rows.length; i++) {
        const row = rows[i] || [];
        const rowNumber = i + 1;

        const rawUserId = String(getCell(row, cols.userId) ?? "").trim();
        const rawName = String(getCell(row, cols.name) ?? "").trim();
        const rawExcelDesignation = String(getCell(row, cols.designation) ?? "").trim();

        if (!rawUserId && !rawName && !rawExcelDesignation) {
            continue;
        }

        if (!rawUserId && /^department\s+of\b/i.test(rawName)) {
            continue;
        }

        totalDataRows++;

        if (!rawUserId) {
            skipped.push({
                rowNumber,
                userId: "",
                name: rawName || "Unknown",
                designation: rawExcelDesignation || "-",
                reason: "Missing User ID",
            });
            continue;
        }

        if (seenUserIds.has(rawUserId)) {
            skipped.push({
                rowNumber,
                userId: rawUserId,
                name: rawName || "Unknown",
                designation: rawExcelDesignation || "-",
                reason: "Duplicate User ID in file",
            });
            continue;
        }

        const userDoc = userMap.get(rawUserId);
        if (!userDoc) {
            skipped.push({
                rowNumber,
                userId: rawUserId,
                name: rawName || "Unknown",
                designation: rawExcelDesignation || "-",
                reason: "User ID not found in system",
            });
            continue;
        }

        const teaching = isTeachingStaff(userDoc);
        if (staffType === "teaching" && !teaching) {
            skipped.push({
                rowNumber,
                userId: rawUserId,
                name: userDoc.displayName || rawName || "Unknown",
                designation: userDoc.designation || rawExcelDesignation || "-",
                reason: `Non-teaching designation (${userDoc.designation || userDoc.role || "Unknown"})`,
            });
            continue;
        }

        if (staffType === "non-teaching" && teaching) {
            skipped.push({
                rowNumber,
                userId: rawUserId,
                name: userDoc.displayName || rawName || "Unknown",
                designation: userDoc.designation || rawExcelDesignation || "-",
                reason: `Teaching designation (${userDoc.designation || userDoc.role || "Unknown"})`,
            });
            continue;
        }

        seenUserIds.add(rawUserId);

        const departmentShort = String(getCell(row, cols.department) ?? "").trim();
        const basicPay = parseMoney(getCell(row, cols.basicPay));
        const da = parseMoney(getCell(row, cols.da));
        const additionalAllowance = parseMoney(getCell(row, cols.additionalAllowance));
        const grossTotal = parseMoney(getCell(row, cols.grossTotal)) || basicPay + da + additionalAllowance;
        const lop = parseMoney(getCell(row, cols.lop));

        const baseRecord: SalarySlipRecord = {
            userId: rawUserId,
            month,
            year,
            periodKey,
            staffType,
            salutation: userDoc.salutation || "",
            name: userDoc.displayName || userDoc.name || rawName || "Unknown",
            email: userDoc.email || "",
            role: userDoc.role || "staff",
            designation: userDoc.designation || rawExcelDesignation || "",
            excelDesignation: rawExcelDesignation || userDoc.designation || "",
            bankAccNo: String(getCell(row, cols.bankAccNo) ?? "").trim(),
            panNo: String(getCell(row, cols.panNo) ?? "").trim(),
            epfUan: String(getCell(row, cols.epfUan) ?? "").trim(),
            esiAccNo: String(getCell(row, cols.esiAccNo) ?? "").trim(),
            department: userDoc.department || departmentShort || "",
            departmentShort,
            doj: parseDoj(getCell(row, cols.doj)),
            yearOfService: parseYearOfService(getCell(row, cols.yearOfService)),
            scaleOfPay: String(getCell(row, cols.scaleOfPay) ?? "").trim(),
            basicPay,
            agp: parseMoney(getCell(row, cols.agp)),
            payTotal: parseMoney(getCell(row, cols.payTotal)),
            da,
            additionalAllowance,
            grossTotal,
            lop,
            grandTotal: parseMoney(getCell(row, cols.grandTotal)),
            tds: parseMoney(getCell(row, cols.tds)),
            profTax: parseMoney(getCell(row, cols.profTax)),
            busFare: parseMoney(getCell(row, cols.busFare)),
            hostelMess: parseMoney(getCell(row, cols.hostelMess)),
            canteen: parseMoney(getCell(row, cols.canteen)),
            totalDeductions: parseMoney(getCell(row, cols.totalDeductions)),
            netPay: parseMoney(getCell(row, cols.netPay)),
            remarks: String(getCell(row, cols.remarks) ?? "").trim(),
        };

        if (staffType === "non-teaching") {
            const epfEmployer = parseMoney(getCell(row, cols.epfEmployer));
            const esiEmployer = parseMoney(getCell(row, cols.esiEmployer));
            const epfEmployee = parseMoney(getCell(row, cols.epfEmployee));
            const esiEmployee = parseMoney(getCell(row, cols.esiEmployee));
            const loan = parseMoney(getCell(row, cols.loan));
            const mess = parseMoney(getCell(row, cols.mess));
            const profTax = baseRecord.profTax;
            const canteen = baseRecord.canteen;

            baseRecord.epfEmployer = epfEmployer;
            baseRecord.esiEmployer = esiEmployer;
            baseRecord.epfEmployee = epfEmployee;
            baseRecord.esiEmployee = esiEmployee;
            baseRecord.loan = loan;
            baseRecord.mess = mess;
            baseRecord.excelGrossSalary = parseMoney(getCell(row, cols.excelGrossSalary));
            baseRecord.totalSalaryAfterLop = parseMoney(getCell(row, cols.totalSalaryAfterLop));
            baseRecord.grandTotal = baseRecord.totalSalaryAfterLop || Math.max(0, grossTotal - lop);
            // Store employee-side total deduction for consistent payslip display
            baseRecord.totalDeductions =
                Math.round((lop + epfEmployee + esiEmployee + profTax + loan + canteen + mess) * 100) / 100;
        }

        matched.push(baseRecord);
    }

    return { matched, skipped, totalDataRows };
}

export function parseTeachingSalaryRows(
    rows: unknown[][],
    userMap: Map<string, FirestoreStaffUser>,
    month: number,
    year: number
): ParsedSalaryResult {
    return parseSalaryRows(rows, userMap, month, year, "teaching");
}

export function parseNonTeachingSalaryRows(
    rows: unknown[][],
    userMap: Map<string, FirestoreStaffUser>,
    month: number,
    year: number
): ParsedSalaryResult {
    return parseSalaryRows(rows, userMap, month, year, "non-teaching");
}
