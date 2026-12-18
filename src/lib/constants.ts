export const LEAVE_LIMITS = {
    "Casual Leave": 15,
    "Duty Leave": 15,
    "Vacation Leave": 18,
    "Maternity Leave": 90,
    "Compensatory Leave": 0,  // Dynamically managed via HOD grants — 0 means no fixed cap
    "Loss of Pay": 0
} as const;

export type LeaveType = keyof typeof LEAVE_LIMITS;

export const COMP_VALIDITY_MS = 90 * 24 * 60 * 60 * 1000; // 90 days in ms

// Annual 2027 rollover takes effect on December 31, 2026 at 2:00 PM IST
export const YEAR_2027_ROLLOVER_ISO = "2026-12-31T14:00:00+05:30";
export const YEAR_2027_ROLLOVER_MS = new Date(YEAR_2027_ROLLOVER_ISO).getTime();

/**
 * Returns the active leave year, switching from 2026 to 2027 starting
 * December 31, 2026 at 2:00 PM IST.
 */
export function getEffectiveLeaveYear(now: number | Date = Date.now()): number {
    const ms = now instanceof Date ? now.getTime() : now;
    const calendarYear = new Date(ms).getFullYear();
    if (ms >= YEAR_2027_ROLLOVER_MS) {
        return Math.max(2027, calendarYear);
    }
    return calendarYear;
}

export interface DutyLeaveAllowanceFields {
    extraDutyLeaves?: number;
    extraDutyLeavesYear?: number;
}

/**
 * Returns additional Duty Leave days granted to a user for the given calendar year.
 * Automatically resets to 0 when the stored grant year differs from `year`.
 */
export function getExtraDutyLeaves(
    user?: DutyLeaveAllowanceFields | null,
    year: number = getEffectiveLeaveYear()
): number {
    if (!user || user.extraDutyLeavesYear !== year) return 0;
    const value = Number(user.extraDutyLeaves);
    if (!Number.isFinite(value) || value <= 0) return 0;
    return value;
}

/**
 * Returns the annual limit for a leave type, adding year-scoped additional Duty Leave when applicable.
 */
export function getEffectiveLeaveLimit(
    type: string,
    user?: DutyLeaveAllowanceFields | null,
    year: number = getEffectiveLeaveYear()
): number {
    const baseLimit = LEAVE_LIMITS[type as LeaveType] ?? 0;
    if (type === "Duty Leave") {
        return baseLimit + getExtraDutyLeaves(user, year);
    }
    return baseLimit;
}
