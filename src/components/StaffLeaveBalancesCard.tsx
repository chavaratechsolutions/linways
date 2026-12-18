"use client";

import { useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
    LEAVE_LIMITS,
    getEffectiveLeaveLimit,
    getEffectiveLeaveYear,
    getExtraDutyLeaves,
} from "@/lib/constants";
import { CompGrantInput, calculateCompLeaveBalances } from "@/lib/compLeave";
import DutyLeaveAllowanceEditor from "@/components/DutyLeaveAllowanceEditor";

interface LeaveItem {
    type: string;
    status: string;
    fromDate: string;
    leaveValue: number;
    createdAt?: unknown;
}

interface StaffBalanceProfile {
    role?: string;
    extraCasualLeaves?: number;
    extraDutyLeaves?: number;
    extraDutyLeavesYear?: number;
}

interface StaffLeaveBalancesCardProps {
    staffId: string;
    staff: StaffBalanceProfile;
    leaves: LeaveItem[];
    allowEditDutyLeave?: boolean;
    onDutyLeaveUpdated?: (extraDutyLeaves: number, year: number) => void;
}

export default function StaffLeaveBalancesCard({
    staffId,
    staff,
    leaves,
    allowEditDutyLeave = false,
    onDutyLeaveUpdated,
}: StaffLeaveBalancesCardProps) {
    const [compGrants, setCompGrants] = useState<CompGrantInput[]>([]);
    const [now] = useState(() => Date.now());

    useEffect(() => {
        if (!db || !staffId) return;
        let cancelled = false;

        const fetchCompGrants = async () => {
            try {
                const q = query(
                    collection(db, "compLeaveGrants"),
                    where("staffId", "==", staffId),
                    where("status", "==", "Approved")
                );
                const snap = await getDocs(q);
                if (cancelled) return;
                setCompGrants(
                    snap.docs.map((d) => ({
                        id: d.id,
                        ...(d.data() as Omit<CompGrantInput, "id">),
                    }))
                );
            } catch (err) {
                console.error("Failed to fetch comp leave grants:", err);
            }
        };

        fetchCompGrants();
        return () => {
            cancelled = true;
        };
    }, [staffId]);

    const currentYear = getEffectiveLeaveYear(now);
    const yearStart = `${currentYear}-01-01`;
    const yearEnd = `${currentYear}-12-31`;

    const approvedYearLeaves = leaves.filter(
        (l) => l.status === "Approved" && l.fromDate >= yearStart && l.fromDate <= yearEnd
    );

    const appliedDutyUsed = leaves
        .filter(
            (l) =>
                l.type === "Duty Leave" &&
                l.status !== "Rejected" &&
                l.fromDate >= yearStart &&
                l.fromDate <= yearEnd
        )
        .reduce((sum, l) => sum + (l.leaveValue || 0), 0);

    const { remaining: compRemaining } = calculateCompLeaveBalances(compGrants, leaves, now);
    const extraDuty = getExtraDutyLeaves(staff, currentYear);

    const getPendingYearUsed = (leaveType: string) =>
        leaves
            .filter(
                (l) =>
                    l.type === leaveType &&
                    l.status !== "Approved" &&
                    l.status !== "Rejected" &&
                    l.fromDate >= yearStart &&
                    l.fromDate <= yearEnd
            )
            .reduce((sum, l) => sum + (l.leaveValue || 0), 0);

    return (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden h-full">
            <div className="p-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <CalendarClock className="h-5 w-5 text-gray-500" />
                    <h3 className="font-semibold text-gray-900">Leave Balances (Remaining / Total)</h3>
                </div>
                <span className="text-xs font-medium text-gray-500 bg-white px-2 py-1 rounded-full border border-gray-200">
                    {currentYear}
                </span>
            </div>
            <div className="p-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {Object.keys(LEAVE_LIMITS).map((type) => {
                        const approvedUsed = approvedYearLeaves
                            .filter((l) => l.type === type)
                            .reduce((sum, l) => sum + (l.leaveValue || 0), 0);

                        if (type === "Compensatory Leave") {
                            const pendingUsed = getPendingYearUsed(type);
                            return (
                                <div key={type} className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                                    <p
                                        className="text-[10px] sm:text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1 line-clamp-1"
                                        title={type}
                                    >
                                        {type}
                                    </p>
                                    <div className="flex items-baseline gap-1.5">
                                        <span
                                            className={`text-xl sm:text-2xl font-bold ${
                                                compRemaining > 0 ? "text-indigo-700" : "text-gray-900"
                                            }`}
                                        >
                                            {compRemaining}
                                        </span>
                                        <span className="text-xs text-gray-400">Remaining</span>
                                    </div>
                                    <p className="text-[10px] font-medium text-gray-600 mt-1">
                                        {approvedUsed} Used
                                        {pendingUsed > 0 ? ` (+${pendingUsed} pending)` : ""}
                                    </p>
                                </div>
                            );
                        }

                        if (type === "Loss of Pay") {
                            const pendingUsed = getPendingYearUsed(type);
                            return (
                                <div key={type} className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                                    <p
                                        className="text-[10px] sm:text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1 line-clamp-1"
                                        title={type}
                                    >
                                        {type}
                                    </p>
                                    <div className="flex items-baseline gap-1.5">
                                        <span className="text-xl sm:text-2xl font-bold text-gray-900">
                                            {approvedUsed}
                                        </span>
                                        <span className="text-xs text-gray-400">Used</span>
                                    </div>
                                    {pendingUsed > 0 && (
                                        <p className="text-[10px] font-medium text-amber-600 mt-1">
                                            +{pendingUsed} pending
                                        </p>
                                    )}
                                </div>
                            );
                        }

                        const effectiveLimit = getEffectiveLeaveLimit(type, staff, currentYear);
                        const extraCasual = type === "Casual Leave" ? staff?.extraCasualLeaves || 0 : 0;
                        const remaining = Math.max(0, effectiveLimit - (approvedUsed + extraCasual));

                        return (
                            <div key={type} className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                                <p
                                    className="text-[10px] sm:text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1 line-clamp-1"
                                    title={type}
                                >
                                    {type}
                                </p>
                                <div className="flex items-baseline gap-2">
                                    <span
                                        className={`text-xl sm:text-2xl font-bold ${
                                            remaining === 0 ? "text-red-600" : "text-gray-900"
                                        }`}
                                    >
                                        {remaining}
                                    </span>
                                    <span className="text-xs text-gray-400">/ {effectiveLimit}</span>
                                </div>
                                {type === "Duty Leave" && extraDuty > 0 && (
                                    <p className="text-[10px] font-medium text-blue-600 mt-1">
                                        +{extraDuty} additional
                                    </p>
                                )}
                            </div>
                        );
                    })}
                </div>

                {allowEditDutyLeave && onDutyLeaveUpdated && (
                    <DutyLeaveAllowanceEditor
                        staffId={staffId}
                        staff={staff}
                        appliedDutyUsed={appliedDutyUsed}
                        onUpdated={onDutyLeaveUpdated}
                    />
                )}
            </div>
        </div>
    );
}
