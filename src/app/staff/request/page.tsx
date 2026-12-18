"use client";

import { useState, useEffect } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp, query, where, getDocs, doc, getDoc } from "firebase/firestore";
import { useAuth } from "@/lib/AuthContext";
import { useRouter } from "next/navigation";
import { differenceInDays, parseISO } from "date-fns";
import { LEAVE_LIMITS, LeaveType, getEffectiveLeaveLimit, getEffectiveLeaveYear, getExtraDutyLeaves } from "@/lib/constants";
import { CompGrantInput, CompLeaveInput, calculateCompLeaveBalances } from "@/lib/compLeave";

export default function LeaveRequestPage() {
    const { user, userData } = useAuth();
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState({
        type: "Casual Leave",
        fromDate: "",
        toDate: "",
        session: "Full Day",
        reason: "",
        description: "",
    });
    const [compLeaveBalance, setCompLeaveBalance] = useState<{
        granted: number;
        used: number;
        nearestExpiryMs: number | null;
        grantsList: { id: string; days: number; expiresAt: number; available: number; reason?: string }[];
    } | null>(null);
    const [leaveBalance, setLeaveBalance] = useState<{ used: number; limit: number } | null>(null);
    const isCompLeave = formData.type === "Compensatory Leave";

    // Fetch compensatory leave balance when type changes
    useEffect(() => {
        if (!user || !isCompLeave) { setCompLeaveBalance(null); return; }

        const now = Date.now();

        const fetchBalance = async () => {
            try {
                // Fetch all approved grants
                const grantsQ = query(
                    collection(db, "compLeaveGrants"),
                    where("staffId", "==", user.uid),
                    where("status", "==", "Approved")
                );
                const grantsSnap = await getDocs(grantsQ);

                // Fetch all compensatory leaves for FIFO expiry-aware matching
                const usedQ = query(
                    collection(db, "leaves"),
                    where("userId", "==", user.uid),
                    where("type", "==", "Compensatory Leave")
                );
                const usedSnap = await getDocs(usedQ);

                const grants: CompGrantInput[] = grantsSnap.docs.map(d => ({
                    id: d.id,
                    ...(d.data() as Omit<CompGrantInput, "id">),
                }));
                const usedLeaves: CompLeaveInput[] = usedSnap.docs.map(d => d.data() as CompLeaveInput);

                const { remaining: trueRemaining, activeGrants } = calculateCompLeaveBalances(grants, usedLeaves, now);
                const grantsList = activeGrants.map(g => ({
                    id: g.id,
                    days: g.days,
                    expiresAt: g.expiresAt,
                    available: g.available,
                    reason: g.reason,
                }));

                const nearestExpiryMs = grantsList.length > 0 ? grantsList[0].expiresAt : null;

                setCompLeaveBalance({ granted: trueRemaining, used: 0, nearestExpiryMs, grantsList });
            } catch (err) {
                console.error("Failed to fetch comp leave balance:", err);
            }
        };

        fetchBalance();
    }, [user, isCompLeave]);

    // Fetch leave balance for the currently selected (non-comp) leave type
    useEffect(() => {
        if (!user || isCompLeave || formData.type === "Loss of Pay") { setLeaveBalance(null); return; }

        const fetchLeaveBalance = async () => {
            try {
                const currentYear = getEffectiveLeaveYear();
                const currentType = formData.type as LeaveType;
                const limit = getEffectiveLeaveLimit(currentType, userData, currentYear);

                const q = query(
                    collection(db, "leaves"),
                    where("userId", "==", user.uid),
                    where("type", "==", currentType)
                );
                const snap = await getDocs(q);
                let used = snap.docs
                    .filter(d => {
                        const data = d.data();
                        return data.status !== "Rejected" &&
                            data.fromDate &&
                            new Date(data.fromDate).getFullYear() === currentYear;
                    })
                    .reduce((sum, d) => sum + (d.data().leaveValue || 0), 0);

                if (currentType === "Casual Leave") {
                    used += (userData?.extraCasualLeaves || 0);
                }

                setLeaveBalance({ used, limit });
            } catch (err) {
                console.error("Failed to fetch leave balance:", err);
            }
        };

        fetchLeaveBalance();
    }, [user, userData, formData.type, isCompLeave]);

    // Helper to check if a date is today
    const isToday = (dateString: string) => {
        if (!dateString) return false;
        const today = new Date();
        const date = new Date(dateString);
        return date.getDate() === today.getDate() &&
            date.getMonth() === today.getMonth() &&
            date.getFullYear() === today.getFullYear();
    };

    const getAvailableSessions = (dateString: string) => {
        let allSessions = ["Full Day", "Forenoon", "Afternoon"];

        if (formData.type === "Compensatory Leave" || formData.type === "Vacation Leave") {
            allSessions = ["Full Day"];
        }

        if (!dateString) return allSessions;

        if (isToday(dateString)) {
            const now = new Date();
            const currentMinutes = now.getHours() * 60 + now.getMinutes();
            const limit1100 = 11 * 60;      // 11:00 AM
            const limit1230 = 12 * 60 + 30; // 12:30 PM

            // If time > 12:30 PM, restrict ALL sessions (Day blocked)
            if (currentMinutes > limit1230) {
                return [];
            }

            // If time > 11:00 AM, restrict Full Day and Forenoon -> Only Afternoon allowed
            if (currentMinutes > limit1100) {
                return allSessions.filter(s => s === "Afternoon");
            }
        }
        return allSessions;
    };

    const getMinDate = () => {
        const now = new Date();
        const currentMinutes = now.getHours() * 60 + now.getMinutes();
        const limit1230 = 12 * 60 + 30; // 12:30 PM

        // If after 12:30 PM, add 1 day to minimum date
        if (currentMinutes > limit1230) {
            now.setDate(now.getDate() + 1);
        }

        return now.toISOString().split('T')[0];
    };

    const calculateLeaveValue = () => {
        if (formData.session === "Forenoon" || formData.session === "Afternoon") {
            return 0.5;
        }
        if (formData.fromDate && formData.toDate) {
            const start = parseISO(formData.fromDate);
            const end = parseISO(formData.toDate);
            const days = differenceInDays(end, start) + 1;
            return days > 0 ? days : 0;
        }
        return 0;
    };

    const checkDuplicateLeave = async (start: Date, end: Date) => {
        // Create query for overlapping dates
        // We need to check if there are any leaves where:
        // (existingStart <= newEnd) AND (existingEnd >= newStart)
        // AND status is not "Rejected"

        const leavesRef = collection(db, "leaves");
        const q = query(
            leavesRef,
            where("userId", "==", user?.uid),
            where("status", "!=", "Rejected")
        );

        const querySnapshot = await getDocs(q);

        for (const doc of querySnapshot.docs) {
            const data = doc.data();
            const existingStart = parseISO(data.fromDate);
            const existingEnd = parseISO(data.toDate);

            // Check overlap
            if (existingStart <= end && existingEnd >= start) {
                console.log("Overlap found with doc:", doc.id);
                console.log("Existing Session (DB):", data.session);
                console.log("New Session (Form):", formData.session);

                // If either is Full Day, it's an overlap
                if (data.session === "Full Day" || formData.session === "Full Day") {
                    console.log("Blocking: Full Day conflict");
                    return true;
                }

                // If both are exact same session (e.g. Forenoon & Forenoon), it's an overlap
                if (data.session === formData.session) {
                    console.log("Blocking: Same session conflict");
                    return true;
                }

                console.log("Allowing: Complementary sessions");
                // If we get here:
                // One is Forenoon, one is Afternoon -> ALLOW (return false for this doc)
                // Continue checking other docs just in case
            }
        }
        return false;
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;

        setLoading(true);

        // Compensatory Leave balance validation
        if (isCompLeave && compLeaveBalance !== null) {
            const available = compLeaveBalance.granted - compLeaveBalance.used;
            const requested = calculateLeaveValue();
            if (available <= 0) {
                alert("You have no Compensatory Leave balance. Please contact your HOD.");
                setLoading(false);
                return;
            }
            if (requested > available) {
                alert(`You can only apply for ${available} day(s) of Compensatory Leave. You have requested ${requested} day(s).`);
                setLoading(false);
                return;
            }
        }

        // Yearly leave limit validation for standard leave types
        if (!isCompLeave && leaveBalance !== null) {
            const requested = calculateLeaveValue();
            const remaining = leaveBalance.limit - leaveBalance.used;
            if (remaining <= 0) {
                alert(`You have used all your ${formData.type} allowance for this year (${leaveBalance.limit} days). You cannot apply for more.`);
                setLoading(false);
                return;
            }
            if (requested > remaining) {
                alert(`You can only apply for ${remaining} more day(s) of ${formData.type} this year. You have requested ${requested} day(s).`);
                setLoading(false);
                return;
            }
        }

        // Validation
        if (formData.fromDate && formData.toDate) {
            const start = parseISO(formData.fromDate);
            const end = parseISO(formData.toDate);

            // Basic date validation
            if (differenceInDays(end, start) < 0) {
                alert("End date cannot be before start date.");
                setLoading(false);
                return;
            }

            // Vacation Leave date range restriction
            if (formData.type === "Vacation Leave") {
                let current = new Date(start);
                while (current <= end) {
                    if (current.getDay() === 0 || current.getDay() === 6) {
                        alert("Vacation Leave cannot include Saturdays or Sundays.");
                        setLoading(false);
                        return;
                    }
                    current.setDate(current.getDate() + 1);
                }

                let hasAnyTimeGrant = false;
                try {
                    const grantDocRef = doc(db, "vacationLeave", user.uid);
                    const grantDocSnap = await getDoc(grantDocRef);
                    if (grantDocSnap.exists() && grantDocSnap.data().anyTime === "yes") {
                        hasAnyTimeGrant = true;
                    }
                } catch (err) {
                    console.error("Error checking vacation leave grant:", err);
                }

                if (!hasAnyTimeGrant) {
                    const currentYear = start.getFullYear();
                    const rangeStart = new Date(currentYear, 3, 20); // April 20
                    const rangeEnd = new Date(currentYear, 5, 30);   // June 30
                    if (start < rangeStart || end > rangeEnd) {
                        alert("Vacation Leave can only be applied between April 20th and June 30th.");
                        setLoading(false);
                        return;
                    }
                }
            }

            // Prevent past dates
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            if (start < today) {
                alert("Cannot apply for leave in the past.");
                setLoading(false);
                return;
            }

            // Time-based validation for current day
            if (isToday(formData.fromDate)) {
                const availableSessions = getAvailableSessions(formData.fromDate);
                if (!availableSessions.includes(formData.session)) {
                    alert(`Cannot apply for ${formData.session} at this time.`);
                    setLoading(false);
                    return;
                }
            }

            // Check for duplicate leave
            try {
                const isDuplicate = await checkDuplicateLeave(start, end);
                if (isDuplicate) {
                    alert("You have already applied for leave on these dates.");
                    setLoading(false);
                    return;
                }
            } catch (error: any) {
                if (error.code === 'failed-precondition' && error.message.includes('index')) {
                    console.error("Firestore Index Required. Please create it here:", error.message);
                    alert("System configuration required. Please check the browser console for a link to fix this.");
                } else {
                    console.error("Error checking for duplicate leave:", error);
                    alert("Failed to check for duplicate leave. Please try again.");
                }
                setLoading(false);
                return;
            }
        }

        const leaveValue = calculateLeaveValue();

        try {
            const dataToSave = {
                ...formData,
                userId: user.uid,
                userEmail: user.email,
                leaveValue,
                status: "Pending",
                createdAt: serverTimestamp(),
            };

            await addDoc(collection(db, "leaves"), dataToSave);
            router.push("/staff/history");
        } catch (error) {
            console.error("Error submitting leave:", error);
            alert("Failed to submit request.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <DashboardLayout allowedRole="staff">
            <div className="max-w-2xl mx-auto pb-10">
                <h1 className="text-xl md:text-2xl font-bold text-gray-900 mb-6 px-1">Request Leave</h1>

                <form onSubmit={handleSubmit} className="space-y-6 bg-white p-5 md:p-8 rounded-2xl shadow-sm border border-gray-100">
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                        <div>
                            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Leave Type</label>
                            <select
                                required
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 shadow-sm focus:border-blue-500 focus:ring-blue-500 transition-shadow outline-none text-gray-900"
                                value={formData.type}
                                onChange={(e) => {
                                    const newType = e.target.value;
                                    const isFullDayOnly = newType === "Compensatory Leave" || newType === "Vacation Leave";
                                    setFormData({ 
                                        ...formData, 
                                        type: newType,
                                        session: isFullDayOnly ? "Full Day" : formData.session,
                                        toDate: (!isFullDayOnly && formData.session !== "Full Day") ? formData.fromDate : formData.toDate
                                    });
                                }}
                            >
                                <option>Casual Leave</option>
                                <option>Duty Leave</option>
                                <option>Vacation Leave</option>
                                {userData?.gender === "Female" && <option>Maternity Leave</option>}
                                <option>Compensatory Leave</option>
                                <option>Loss of Pay</option>
                            </select>
                            {isCompLeave && compLeaveBalance !== null && (() => {
                                const available = Math.max(0, compLeaveBalance.granted - compLeaveBalance.used);
                                const allExpired = available === 0;

                                return (
                                    <div className={`mt-2 px-3 py-2.5 rounded-lg text-xs font-medium border space-y-2 ${allExpired
                                        ? "bg-red-50 border-red-200 text-red-700"
                                        : "bg-indigo-50 border-indigo-200 text-indigo-700"
                                        }`}>
                                        <div className="flex flex-wrap justify-between items-center gap-1">
                                            <span>{allExpired ? "No comp leave available" : "Comp Leave Balance"}</span>
                                            {!allExpired && (
                                                <span className="font-bold">
                                                    {available} day(s) available
                                                </span>
                                            )}
                                        </div>

                                        {!allExpired && compLeaveBalance.grantsList.length > 0 && (
                                            <div className="flex flex-col gap-1 mt-2 border-t border-indigo-200/50 pt-2">
                                                <span className="opacity-70 text-[10px] uppercase tracking-wider">Available Grants:</span>
                                                {compLeaveBalance.grantsList.map(g => {
                                                    const daysUntilExpiry = Math.ceil((g.expiresAt - Date.now()) / (1000 * 60 * 60 * 24));
                                                    const isExpiringSoon = daysUntilExpiry <= 30;
                                                    const dateStr = new Date(g.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

                                                    return (
                                                        <div key={g.id} className="flex flex-col bg-white/40 px-3 py-2 rounded gap-0.5">
                                                            <div className="flex justify-between items-center">
                                                                <span className="font-semibold text-sm">{g.available} day(s)</span>
                                                                <span className={isExpiringSoon ? "text-yellow-700 font-bold text-xs" : "text-indigo-900/80 text-xs"}>
                                                                    {isExpiringSoon ? `⚠ Expires in ${daysUntilExpiry}d (${dateStr})` : `Valid until ${dateStr}`}
                                                                </span>
                                                            </div>
                                                            {g.reason && (
                                                                <span className="text-xs text-indigo-900/70 italic break-words mt-0.5" title={g.reason}>
                                                                    Reason: {g.reason}
                                                                </span>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}
                            {isCompLeave && compLeaveBalance === null && (
                                <p className="mt-1.5 text-xs text-gray-400 italic">Loading your comp leave balance…</p>
                            )}
                            {!isCompLeave && leaveBalance !== null && (() => {
                                const remaining = Math.max(0, leaveBalance.limit - leaveBalance.used);
                                const extraDuty = formData.type === "Duty Leave" ? getExtraDutyLeaves(userData) : 0;
                                return (
                                    <div className={`mt-2 px-3 py-2 rounded-lg text-xs font-medium border flex flex-wrap justify-between items-center gap-1 ${remaining === 0 ? "bg-red-50 border-red-200 text-red-700" : "bg-blue-50 border-blue-200 text-blue-700"}`}>
                                        <span>
                                            {formData.type} Balance{extraDuty > 0 ? ` (${LEAVE_LIMITS["Duty Leave"]} base + ${extraDuty} additional)` : ""}
                                        </span>
                                        <span className="font-bold">
                                            {remaining} / {leaveBalance.limit} day(s) available
                                        </span>
                                    </div>
                                );
                            })()}
                        </div>

                        <div>
                            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Session</label>
                            <select
                                required
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 shadow-sm focus:border-blue-500 focus:ring-blue-500 transition-shadow outline-none text-gray-900"
                                value={formData.session}
                                onChange={(e) => setFormData({ ...formData, session: e.target.value })}
                            >
                                {getAvailableSessions(formData.fromDate).map(session => (
                                    <option key={session} value={session}>{session}</option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-sm font-semibold text-gray-700 mb-1.5">From Date</label>
                            <input
                                type="date"
                                required
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 shadow-sm focus:border-blue-500 focus:ring-blue-500 transition-shadow outline-none text-gray-900"
                                min={getMinDate()}
                                value={formData.fromDate}
                                onChange={(e) => {
                                    const newDate = e.target.value;
                                    // Check if current session is valid for new date, if not reset to first available
                                    const available = getAvailableSessions(newDate);
                                    const newSession = available.includes(formData.session) ? formData.session : available[0];

                                    setFormData({
                                        ...formData,
                                        fromDate: newDate,
                                        session: newSession,
                                        toDate: newSession !== "Full Day" ? newDate : formData.toDate
                                    });
                                }}
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-semibold text-gray-700 mb-1.5">To Date</label>
                            <input
                                type="date"
                                required
                                min={formData.fromDate || getMinDate()}
                                disabled={formData.session !== "Full Day"}
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 shadow-sm focus:border-blue-500 focus:ring-blue-500 transition-shadow outline-none text-gray-900 disabled:bg-gray-50 disabled:text-gray-400"
                                value={formData.session !== "Full Day" ? formData.fromDate : formData.toDate}
                                onChange={(e) => setFormData({ ...formData, toDate: e.target.value })}
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Reason</label>
                        <input
                            type="text"
                            required
                            placeholder="e.g., Medical checkup"
                            className="w-full rounded-xl border border-gray-300 px-4 py-2.5 shadow-sm focus:border-blue-500 focus:ring-blue-500 transition-shadow outline-none text-gray-900"
                            value={formData.reason}
                            onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Description (Optional)</label>
                        <textarea
                            rows={3}
                            className="w-full rounded-xl border border-gray-300 px-4 py-2.5 shadow-sm focus:border-blue-500 focus:ring-blue-500 transition-shadow outline-none text-gray-900"
                            placeholder="Briefly describe the reason for your leave..."
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                        />
                    </div>

                    <div className="bg-blue-50 p-5 rounded-2xl flex justify-between items-center border border-blue-100 shadow-inner">
                        <span className="text-sm font-semibold text-blue-700 uppercase tracking-wide">Total Days:</span>
                        <span className="text-2xl font-black text-blue-800">{calculateLeaveValue()}</span>
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full flex justify-center py-3.5 px-4 border border-transparent rounded-xl shadow-md text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50 transition-all hover:-translate-y-0.5"
                    >
                        {loading ? (
                            <span className="flex items-center gap-2">
                                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                Submitting...
                            </span>
                        ) : "Submit Leave Request"}
                    </button>
                </form>
            </div>
        </DashboardLayout>
    );
}
