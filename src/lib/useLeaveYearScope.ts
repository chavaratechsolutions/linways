"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { db } from "@/lib/firebase";
import { YEAR_2027_ROLLOVER_MS, getEffectiveLeaveYear } from "@/lib/constants";
import {
    getActiveYearBounds,
    LeaveDataScope,
    ScopedLeaveBase,
    subscribeScopedLeaves,
} from "@/lib/leaveYearScope";

/**
 * React hook subscribing to year-scoped `leaves` data starting Jan 1, 2027,
 * with on-demand switching to 2026 archive data.
 */
export function useLeaveYearScope<T extends ScopedLeaveBase>(
    initialScope: LeaveDataScope = "current"
) {
    const [scope, setScopeState] = useState<LeaveDataScope>(initialScope);
    const [leaves, setLeaves] = useState<T[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [now, setNow] = useState<number>(() => Date.now());

    useEffect(() => {
        const current = Date.now();
        if (getEffectiveLeaveYear(current) !== getEffectiveLeaveYear(now)) {
            setNow(current);
            return;
        }
        const msUntilRollover = YEAR_2027_ROLLOVER_MS - current;
        if (msUntilRollover > 0 && msUntilRollover <= 24 * 60 * 60 * 1000) {
            const timer = setTimeout(() => setNow(Date.now()), msUntilRollover + 50);
            return () => clearTimeout(timer);
        }
    }, [now]);

    useEffect(() => {
        setScopeState(initialScope);
    }, [initialScope]);

    const bounds = useMemo(() => getActiveYearBounds(scope, now), [scope, now]);

    const setScope = useCallback(
        (nextScope: LeaveDataScope) => {
            if (nextScope === scope) return;
            setLoading(true);
            setError(null);
            setScopeState(nextScope);
        },
        [scope]
    );

    useEffect(() => {
        if (!db) {
            setLoading(false);
            return;
        }

        const unsubscribe = subscribeScopedLeaves<T>(
            db,
            scope,
            (data) => {
                setLeaves(data);
                setLoading(false);
                setError(null);
            },
            (err) => {
                console.error("Firestore Error:", err);
                setError(err.message);
                setLoading(false);
            },
            now
        );

        return () => unsubscribe();
    }, [scope, now]);

    const approvedLeaves = useMemo(
        () => leaves.filter((l) => l.status === "Approved"),
        [leaves]
    );

    return {
        scope,
        setScope,
        bounds,
        leaves,
        approvedLeaves,
        loading,
        error,
        now,
    };
}
