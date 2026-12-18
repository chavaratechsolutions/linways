import { COMP_VALIDITY_MS } from "@/lib/constants";

export const COMP_CUTOVER_DATE = "2026-03-25";

export interface CompGrantInput {
    id?: string;
    staffId?: string;
    date?: string;
    grantedDays?: number;
    reason?: string;
    status?: string;
    createdAt?: unknown;
}

export interface CompLeaveInput {
    userId?: string;
    type?: string;
    status?: string;
    fromDate?: string;
    leaveValue?: number;
    createdAt?: unknown;
}

function getTimestampMs(createdAt: unknown): number {
    if (!createdAt || typeof createdAt !== "object") return 0;
    const maybe = createdAt as { seconds?: unknown; toMillis?: unknown };
    if (typeof maybe.toMillis === "function") {
        const ms = Number((maybe.toMillis as () => number)());
        if (Number.isFinite(ms)) return ms;
    }
    if (typeof maybe.seconds === "number" && Number.isFinite(maybe.seconds)) {
        return maybe.seconds * 1000;
    }
    return 0;
}

export interface CompGrantBalanceItem {
    id: string;
    days: number;
    available: number;
    workDateMs: number;
    expiresAt: number;
    reason: string;
}

function getWorkDateMs(grant: CompGrantInput): number {
    if (grant.date) {
        const parsed = new Date(grant.date).getTime();
        if (Number.isFinite(parsed)) return parsed;
    }
    return getTimestampMs(grant.createdAt);
}

function getLeaveDateMs(leave: CompLeaveInput): number {
    if (leave.fromDate) {
        const parsed = new Date(leave.fromDate).getTime();
        if (Number.isFinite(parsed)) return parsed;
    }
    return getTimestampMs(leave.createdAt);
}

/**
 * Allocates Compensatory Leave usage chronologically against eligible grants
 * (never consuming a grant that had already expired before the leave date)
 * and returns the remaining active balance and grants as of `now`.
 */
export function calculateCompLeaveBalances(
    grants: CompGrantInput[],
    leaves: CompLeaveInput[],
    now: number = Date.now(),
    cutoverDate: string = COMP_CUTOVER_DATE
): { remaining: number; activeGrants: CompGrantBalanceItem[] } {
    const grantPool: CompGrantBalanceItem[] = grants
        .filter((g) => (g.status === undefined || g.status === "Approved") && (Number(g.grantedDays) || 0) > 0)
        .map((g, index) => {
            const workDateMs = getWorkDateMs(g);
            const days = Number(g.grantedDays) || 0;
            return {
                id: g.id ?? `grant-${index}`,
                days,
                available: days,
                workDateMs,
                expiresAt: workDateMs + COMP_VALIDITY_MS,
                reason: g.reason || "",
            };
        })
        .sort((a, b) => a.expiresAt - b.expiresAt);

    const eligibleLeaves = leaves
        .filter(
            (l) =>
                (l.type === undefined || l.type === "Compensatory Leave") &&
                l.status !== "Rejected" &&
                (l.fromDate || "") >= cutoverDate &&
                (Number(l.leaveValue) || 0) > 0
        )
        .map((l) => ({
            leaveDateMs: getLeaveDateMs(l),
            days: Number(l.leaveValue) || 0,
        }))
        .sort((a, b) => a.leaveDateMs - b.leaveDateMs);

    for (const leave of eligibleLeaves) {
        let needed = leave.days;

        // First allocate to grants already earned by leaveDateMs and still valid on leaveDateMs
        for (const grant of grantPool) {
            if (needed <= 0) break;
            if (grant.available <= 0) continue;
            if (grant.workDateMs <= leave.leaveDateMs && grant.expiresAt >= leave.leaveDateMs) {
                const take = Math.min(grant.available, needed);
                grant.available -= take;
                needed -= take;
            }
        }

        // Fallback if leaveDateMs slightly precedes workDateMs, still never consuming expired grants
        if (needed > 0) {
            for (const grant of grantPool) {
                if (needed <= 0) break;
                if (grant.available <= 0) continue;
                if (grant.expiresAt >= leave.leaveDateMs) {
                    const take = Math.min(grant.available, needed);
                    grant.available -= take;
                    needed -= take;
                }
            }
        }
    }

    const activeGrants = grantPool.filter((g) => g.expiresAt >= now && g.available > 0);
    const remaining = activeGrants.reduce((sum, g) => sum + g.available, 0);
    return { remaining, activeGrants };
}
