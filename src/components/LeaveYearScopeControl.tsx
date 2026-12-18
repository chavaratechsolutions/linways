"use client";

import { useSyncExternalStore } from "react";
import { Calendar, History } from "lucide-react";
import { getEffectiveLeaveYear } from "@/lib/constants";
import { ARCHIVE_CUTOFF_YEAR, LeaveDataScope, YearBounds } from "@/lib/leaveYearScope";

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
    return useSyncExternalStore(
        emptySubscribe,
        () => true,
        () => false
    );
}

interface LeaveYearScopeControlProps {
    scope: LeaveDataScope;
    onScopeChange: (scope: LeaveDataScope) => void;
    bounds: YearBounds;
    currentLabel?: string;
    archiveLabel?: string;
}

/**
 * Renders the 2027+ vs 2026 data source switcher starting Jan 1, 2027.
 * Hidden automatically through Dec 31, 2026 so normal 2026 operation is unaffected.
 */
export default function LeaveYearScopeControl({
    scope,
    onScopeChange,
    bounds,
    currentLabel,
    archiveLabel = "Read 2026 Data",
}: LeaveYearScopeControlProps) {
    const isClient = useIsClient();

    if (!isClient || !bounds.splitActive) return null;

    const effectiveYear = getEffectiveLeaveYear();
    const activeCurrentLabel =
        currentLabel ??
        (effectiveYear > ARCHIVE_CUTOFF_YEAR
            ? `${ARCHIVE_CUTOFF_YEAR}–${effectiveYear} Data`
            : `${effectiveYear} Data`);

    return (
        <div className="inline-flex flex-wrap items-center gap-2">
            <button
                type="button"
                onClick={() => onScopeChange("current")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs md:text-sm font-semibold transition-all cursor-pointer ${
                    scope === "current"
                        ? "bg-blue-600 text-white shadow-sm shadow-blue-200"
                        : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
                }`}
            >
                <Calendar className="h-4 w-4" />
                <span>{activeCurrentLabel}</span>
            </button>
            <button
                type="button"
                onClick={() => onScopeChange("2026")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs md:text-sm font-semibold transition-all cursor-pointer ${
                    scope === "2026"
                        ? "bg-amber-600 text-white shadow-sm shadow-amber-200"
                        : "bg-white text-amber-700 border border-amber-300 hover:bg-amber-50"
                }`}
            >
                <History className="h-4 w-4" />
                <span>{archiveLabel}</span>
            </button>
        </div>
    );
}
