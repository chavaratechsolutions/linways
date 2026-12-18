import { format, startOfYear, endOfYear } from "date-fns";
import {
    collection,
    onSnapshot,
    query,
    where,
    type Firestore,
    type Unsubscribe,
} from "firebase/firestore";
import {
    COMP_VALIDITY_MS,
    type DutyLeaveAllowanceFields,
    LEAVE_LIMITS,
    YEAR_2027_ROLLOVER_MS,
    getEffectiveLeaveLimit,
    getEffectiveLeaveYear,
} from "@/lib/constants";
import {
    type CompGrantInput,
    type CompLeaveInput,
    calculateCompLeaveBalances,
} from "@/lib/compLeave";

export const ARCHIVE_CUTOFF_YEAR = 2027;
export const ARCHIVE_CUTOFF_DATE = "2027-01-01";
export const PREVIOUS_YEAR = 2026;
export const PREVIOUS_YEAR_START = "2026-01-01";
export const PREVIOUS_YEAR_END = "2026-12-31";
export const CARRYOVER_PENDING_STATUSES = [
    "Pending",
    "Recommended",
    "Returned",
] as const;

export type LeaveDataScope = "current" | "2026";

export interface YearBounds {
    year: number;
    yearStart: string;
    yearEnd: string;
    splitActive: boolean;
}

export interface ScopedLeaveBase {
    id: string;
    userId?: string;
    type?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
    leaveValue?: number;
    createdAt?: unknown;
}

/**
 * Returns true starting December 31, 2026 at 2:00 PM IST (and for all dates afterward).
 */
export function isYearSplitActive(now: number | Date = Date.now()): boolean {
    const ms = now instanceof Date ? now.getTime() : now;
    return ms >= YEAR_2027_ROLLOVER_MS;
}

/**
 * Returns the active leave year and YYYY-MM-DD bounds for leave balance calculations.
 * Before December 31, 2026 at 2:00 PM IST, always returns 2026 bounds regardless of `scope`.
 */
export function getActiveYearBounds(
    scope: LeaveDataScope,
    now: number | Date = Date.now()
): YearBounds {
    const splitActive = isYearSplitActive(now);

    if (!splitActive || scope === "2026") {
        return {
            year: PREVIOUS_YEAR,
            yearStart: PREVIOUS_YEAR_START,
            yearEnd: PREVIOUS_YEAR_END,
            splitActive,
        };
    }

    const effectiveYear = getEffectiveLeaveYear(now);
    const jan1 = new Date(effectiveYear, 0, 1);

    return {
        year: effectiveYear,
        yearStart: format(startOfYear(jan1), "yyyy-MM-dd"),
        yearEnd: format(endOfYear(jan1), "yyyy-MM-dd"),
        splitActive,
    };
}

/**
 * Merges leaves from 2027+ with in-progress (Pending/Recommended/Returned) leaves from 2026,
 * deduplicating by document ID and filtering out non-2026 or already-finalized carryover records.
 */
export function mergeAndFilterScopedLeaves<T extends ScopedLeaveBase>(
    from2027Leaves: T[],
    carryoverLeaves: T[]
): T[] {
    const merged = new Map<string, T>();
    const allowedStatuses = new Set<string>(CARRYOVER_PENDING_STATUSES);

    for (const leave of carryoverLeaves) {
        const fromDate = leave.fromDate || "";
        const status = leave.status || "";
        if (
            fromDate >= PREVIOUS_YEAR_START &&
            fromDate < ARCHIVE_CUTOFF_DATE &&
            allowedStatuses.has(status)
        ) {
            merged.set(leave.id, leave);
        }
    }

    // 2027+ documents take precedence when a request appears in both queries
    for (const leave of from2027Leaves) {
        if ((leave.fromDate || "") >= ARCHIVE_CUTOFF_DATE) {
            merged.set(leave.id, leave);
        }
    }

    return Array.from(merged.values());
}

/**
 * Subscribes to Firestore `leaves` documents with automatic 2027+ scoping:
 * - Before Jan 1, 2027: reads all `leaves` documents normally.
 * - From Jan 1, 2027 with `scope === "current"`: reads only `fromDate >= "2027-01-01"` plus
 *   2026 in-progress (`Pending`, `Recommended`, `Returned`) requests.
 * - From Jan 1, 2027 with `scope === "2026"`: reads only 2026 (`2026-01-01` .. `2026-12-31`) leaves.
 */
export function subscribeScopedLeaves<T extends ScopedLeaveBase>(
    firestoreDb: Firestore,
    scope: LeaveDataScope,
    onData: (leaves: T[]) => void,
    onError?: (error: Error) => void,
    now: number = Date.now()
): Unsubscribe {
    const leavesRef = collection(firestoreDb, "leaves");

    if (!isYearSplitActive(now)) {
        return onSnapshot(
            query(leavesRef),
            (snapshot) => {
                if (snapshot.metadata.fromCache && snapshot.empty) return;
                onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as T));
            },
            (err) => onError?.(err)
        );
    }

    if (scope === "2026") {
        const q2026 = query(
            leavesRef,
            where("fromDate", ">=", PREVIOUS_YEAR_START),
            where("fromDate", "<", ARCHIVE_CUTOFF_DATE)
        );
        return onSnapshot(
            q2026,
            (snapshot) => {
                if (snapshot.metadata.fromCache && snapshot.empty) return;
                onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as T));
            },
            (err) => onError?.(err)
        );
    }

    let disposed = false;
    let has2027 = false;
    let hasCarryover = false;
    let docs2027: T[] = [];
    let docsCarryover: T[] = [];

    const emitIfReady = () => {
        if (disposed || !has2027 || !hasCarryover) return;
        onData(mergeAndFilterScopedLeaves(docs2027, docsCarryover));
    };

    const q2027 = query(leavesRef, where("fromDate", ">=", ARCHIVE_CUTOFF_DATE));
    const qCarryover = query(
        leavesRef,
        where("status", "in", [...CARRYOVER_PENDING_STATUSES])
    );

    const unsub2027 = onSnapshot(
        q2027,
        (snapshot) => {
            if (snapshot.metadata.fromCache && snapshot.empty) return;
            docs2027 = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
            has2027 = true;
            emitIfReady();
        },
        (err) => onError?.(err)
    );

    const unsubCarryover = onSnapshot(
        qCarryover,
        (snapshot) => {
            if (snapshot.metadata.fromCache && snapshot.empty) return;
            docsCarryover = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
            hasCarryover = true;
            emitIfReady();
        },
        (err) => onError?.(err)
    );

    return () => {
        disposed = true;
        unsub2027();
        unsubCarryover();
    };
}

export interface RequestBalanceGrant extends CompGrantInput {
    createdAt?: { seconds?: number };
}

/**
 * Computes remaining and limit balance for a leave request row in `/requests` pages.
 */
export function getLeaveRequestBalanceSummary(
    leave: { userId: string; type: string },
    staff: DutyLeaveAllowanceFields | null | undefined,
    approvedLeaves: ScopedLeaveBase[],
    approvedGrants: RequestBalanceGrant[],
    bounds: YearBounds,
    now: number
): { remaining: number; limit: number } {
    if (leave.type === "Compensatory Leave") {
        const userGrants = approvedGrants.filter((g) => g.staffId === leave.userId);
        const validGrants = userGrants.filter((data) => {
            const workDateMs = data.date
                ? new Date(data.date).getTime()
                : (data.createdAt?.seconds ?? 0) * 1000;
            return workDateMs + COMP_VALIDITY_MS >= now;
        });

        const totalGranted = validGrants.reduce(
            (sum, g) => sum + (g.grantedDays || 0),
            0
        );
        const userLeaves = approvedLeaves
            .filter((l) => l.userId === leave.userId)
            .map((l) => l as CompLeaveInput);
        const { remaining } = calculateCompLeaveBalances(userGrants, userLeaves, now);
        return { remaining, limit: totalGranted };
    }

    const limit = getEffectiveLeaveLimit(leave.type, staff, bounds.year);
    const used = approvedLeaves
        .filter(
            (l) =>
                l.userId === leave.userId &&
                l.type === leave.type &&
                (l.fromDate || "") >= bounds.yearStart &&
                (l.fromDate || "") <= bounds.yearEnd
        )
        .reduce((sum, l) => sum + (l.leaveValue || 0), 0);

    return { remaining: Math.max(0, limit - used), limit };
}

export interface StaffOverviewUserInput extends DutyLeaveAllowanceFields {
    id: string;
    extraCasualLeaves?: number;
}

/**
 * Computes per-leave-type remaining balances and total used leaves for a staff member
 * in `/staffs` overview pages for the active calendar year bounds.
 */
export function computeStaffOverviewLeaveMetrics(
    user: StaffOverviewUserInput,
    scopedLeaves: ScopedLeaveBase[],
    approvedGrants: CompGrantInput[],
    bounds: YearBounds,
    now: number
): { leaveBalances: Record<string, number>; leavesUsed: number } {
    const userApprovedYearLeaves = scopedLeaves.filter(
        (l) =>
            l.status === "Approved" &&
            l.userId === user.id &&
            (l.fromDate || "") >= bounds.yearStart &&
            (l.fromDate || "") <= bounds.yearEnd
    );

    const userGrants = approvedGrants.filter((g) => g.staffId === user.id);
    const userCompLeaves = scopedLeaves
        .filter((l) => l.type === "Compensatory Leave" && l.userId === user.id)
        .map((l) => l as CompLeaveInput);

    const leaveBalances: Record<string, number> = {};

    Object.keys(LEAVE_LIMITS).forEach((type) => {
        if (type === "Compensatory Leave") {
            leaveBalances[type] = calculateCompLeaveBalances(
                userGrants,
                userCompLeaves,
                now
            ).remaining;
        } else {
            const effectiveLimit = getEffectiveLeaveLimit(type, user, bounds.year);
            const used = userApprovedYearLeaves
                .filter((l) => l.type === type)
                .reduce((sum, l) => sum + (l.leaveValue || 0), 0);
            const extra = type === "Casual Leave" ? user.extraCasualLeaves || 0 : 0;
            leaveBalances[type] = Math.max(0, effectiveLimit - (used + extra));
        }
    });

    const leavesUsed =
        userApprovedYearLeaves.reduce(
            (sum, leave) => sum + (leave.leaveValue || 0),
            0
        ) + (user.extraCasualLeaves || 0);

    return { leaveBalances, leavesUsed };
}
