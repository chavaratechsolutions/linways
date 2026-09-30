"use client";

import { useEffect, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs, getCountFromServer } from "firebase/firestore";
import { Users, ClipboardList, Clock, CheckCircle, Calendar, UserPlus, AlertCircle } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/lib/AuthContext";
import { LEAVE_LIMITS, LeaveType } from "@/lib/constants";
import { format } from "date-fns";

export default function HodDashboard() {
    const { user, userData } = useAuth();
    const [stats, setStats] = useState({
        totalStaff: 0,
        pendingLeaves: 0,
        approvedLeaves: 0,
        totalRequests: 0,
    });
    const [loading, setLoading] = useState(true);
    const [myLeaves, setMyLeaves] = useState<any[]>([]);
    const [allCompGrants, setAllCompGrants] = useState<{ id: string; days: number; expiresAt: number }[]>([]);

    useEffect(() => {
        if (!db || !user || !userData?.department) return;

        const fetchData = async () => {
            try {
                // 1. Fetch Staff Count and IDs
                const staffQ = query(
                    collection(db, "users"),
                    where("role", "==", "staff"),
                    where("department", "==", userData.department)
                );
                
                const staffSnap = await getDocs(staffQ);
                const staffIds = staffSnap.docs.map(doc => doc.id);

                let totalReq = 0;
                let pendingReq = 0;
                let approvedReq = 0;

                // Process in chunks of 10 (Firestore 'in' limit)
                for (let i = 0; i < staffIds.length; i += 10) {
                    const chunk = staffIds.slice(i, i + 10);
                    if(chunk.length === 0) continue;
                    
                    const chunkTotalQ = query(collection(db, "leaves"), where("userId", "in", chunk));
                    const chunkPendingQ = query(collection(db, "leaves"), where("userId", "in", chunk), where("status", "==", "Pending"));
                    const chunkApprovedQ = query(collection(db, "leaves"), where("userId", "in", chunk), where("status", "==", "Approved"));
                    
                    const [totalSnap, pendingSnap, approvedSnap] = await Promise.all([
                        getCountFromServer(chunkTotalQ),
                        getCountFromServer(chunkPendingQ),
                        getCountFromServer(chunkApprovedQ)
                    ]);
                    
                    totalReq += totalSnap.data().count;
                    pendingReq += pendingSnap.data().count;
                    approvedReq += approvedSnap.data().count;
                }

                setStats({
                    totalStaff: staffSnap.size,
                    pendingLeaves: pendingReq,
                    approvedLeaves: approvedReq,
                    totalRequests: totalReq,
                });
                setLoading(false);
            } catch (error) {
                console.error("Error fetching stats:", error);
                setLoading(false);
            }
        };

        fetchData();

        // Fetch My Leaves (Personal View)
        const fetchMyLeaves = async () => {
            try {
                const myQ = query(collection(db, "leaves"), where("userId", "==", user.uid));
                const snapshot = await getDocs(myQ);
                const leaves = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                leaves.sort((a: any, b: any) => {
                    const timeA = a.createdAt?.seconds || 0;
                    const timeB = b.createdAt?.seconds || 0;
                    return timeB - timeA;
                });
                setMyLeaves(leaves);
            } catch (error) {
                console.error("Error fetching my leaves:", error);
            }
        };
        
        fetchMyLeaves();
    }, [user, userData]);

    // Fetch HOD's own comp leave granted balance
    useEffect(() => {
        if (!user || !db) return;

        const fetchCompLeave = async () => {
            try {
                const COMP_VALIDITY_MS = 90 * 24 * 60 * 60 * 1000;
                const q = query(
                    collection(db, "compLeaveGrants"),
                    where("staffId", "==", user.uid),
                    where("status", "==", "Approved")
                );
                const snap = await getDocs(q);
                const grants = snap.docs.map(d => {
                    const data = d.data();
                    const workDateMs = data.date ? new Date(data.date).getTime() : (data.createdAt?.seconds ?? 0) * 1000;
                    return {
                        id: d.id,
                        days: data.grantedDays || 0,
                        expiresAt: workDateMs + COMP_VALIDITY_MS
                    };
                });
                setAllCompGrants(grants);
            } catch (err) {
                console.error("Failed to fetch comp leave grants:", err);
            }
        };

        fetchCompLeave();
    }, [user]);


    const statCards = [
        { name: "Total Staff", value: loading ? "..." : stats.totalStaff, icon: Users, color: "text-purple-600", bg: "bg-purple-100", href: "/hod/staffs" },
        { name: "Pending", value: loading ? "..." : stats.pendingLeaves, icon: Clock, color: "text-yellow-600", bg: "bg-yellow-100", href: "/hod/requests?status=Pending" },
        { name: "Approved", value: loading ? "..." : stats.approvedLeaves, icon: CheckCircle, color: "text-green-600", bg: "bg-green-100", href: "/hod/requests?status=Approved" },
        { name: "Total Requests", value: loading ? "..." : stats.totalRequests, icon: ClipboardList, color: "text-blue-600", bg: "bg-blue-100", href: "/hod/requests?status=All" },
    ];

    return (
        <DashboardLayout allowedRole="hod">
            <div className="space-y-6">
                <div>
                    <h1 className="text-xl md:text-2xl font-bold text-gray-900">HOD Dashboard</h1>
                    <p className="text-sm text-gray-500">Welcome to the HR Management System HOD portal.</p>
                </div>

                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 md:gap-6">
                    {statCards.map((stat) => (
                        <Link href={stat.href} key={stat.name} className="flex flex-col md:flex-row items-center rounded-xl bg-white p-4 md:p-6 shadow-sm border border-gray-100 gap-2 md:gap-4 hover:shadow-md transition-shadow cursor-pointer">
                            <div className={`flex h-10 w-10 md:h-12 md:w-12 items-center justify-center rounded-lg shrink-0 ${stat.bg} ${stat.color}`}>
                                <stat.icon className="h-5 w-5 md:h-6 md:w-6" />
                            </div>
                            <div className="text-center md:text-left overflow-hidden w-full">
                                <p className="text-[10px] md:text-sm font-medium text-gray-500 uppercase tracking-tight truncate">{stat.name}</p>
                                <p className="text-lg md:text-2xl font-bold text-gray-900 leading-tight">{stat.value}</p>
                            </div>
                        </Link>
                    ))}
                </div>

                {/* Leave Balances Section */}
                <div className="rounded-xl bg-white p-4 md:p-6 shadow-sm border border-gray-100">
                    <h2 className="text-lg font-semibold text-gray-900 mb-2">Leave Balances (Used / Total)</h2>
                    <div className="flex items-start gap-2 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 mb-4">
                        <AlertCircle className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
                        <p className="text-xs text-blue-700 leading-snug">
                            Leave days are deducted as soon as you apply. They are <span className="font-semibold">only restored</span> if your request is <span className="font-semibold">rejected</span> by the HOD, Principal, or Director — or if you <span className="font-semibold">cancel</span> the request before it is recommended by the HOD.
                        </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                        {Object.entries(LEAVE_LIMITS)
                            .filter(([type]) => {
                                if (type === "Maternity Leave" && userData?.gender !== "Female") return false;
                                return true;
                            })
                            .map(([type, limit]) => {
                            const currentYear = new Date().getFullYear();
                            let used = myLeaves
                                .filter(l => {
                                    if (l.type !== type || l.status === 'Rejected') return false;
                                    if (l.fromDate && new Date(l.fromDate).getFullYear() !== currentYear) return false;
                                    if (type === "Compensatory Leave") {
                                        return (l.fromDate || "") >= "2026-03-25";
                                    }
                                    return true;
                                })
                                .reduce((acc, curr) => acc + (curr.leaveValue || 0), 0);

                            if (type === "Casual Leave") {
                                used += (userData?.extraCasualLeaves || 0);
                            }

                            const effectiveLimit = type === "Compensatory Leave" ? 0 : limit;
                            const percentage = effectiveLimit > 0 ? Math.min((used / effectiveLimit) * 100, 100) : 0;
                            const isNearLimit = effectiveLimit > 0 && percentage >= 80;

                            if (type === "Compensatory Leave") {
                                const sortedGrants = [...allCompGrants].sort((a, b) => a.expiresAt - b.expiresAt);
                                let remainingUsed = used;
                                const grantsList = sortedGrants.map(g => {
                                    const deduct = Math.min(g.days, remainingUsed);
                                    remainingUsed -= deduct;
                                    return { ...g, available: g.days - deduct };
                                });
                                const now = Date.now();
                                const trueRemaining = grantsList
                                    .filter(g => g.expiresAt >= now)
                                    .reduce((sum, g) => sum + g.available, 0);
                                const hasValidGrants = sortedGrants.some(g => g.expiresAt >= now);

                                return (
                                    <div key={type} className="bg-gray-50 rounded-lg p-3 border border-gray-100 flex flex-col justify-between min-h-[76px]">
                                        <span className="text-sm font-medium text-gray-700 leading-tight mb-2 whitespace-normal break-words" title={type}>{type}</span>
                                        <div className="flex items-center gap-2 mt-auto">
                                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                                                {trueRemaining} Remaining
                                            </span>
                                            {!hasValidGrants && (
                                                <span className="text-[10px] text-gray-400 italic">No valid grants</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            }

                            return (
                                <div key={type} className="bg-gray-50 rounded-lg p-3 border border-gray-100">
                                    <div className="flex justify-between items-center mb-2">
                                        <span className="text-sm font-medium text-gray-700 truncate" title={type}>{type}</span>
                                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${isNearLimit ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                                            {type === "Loss of Pay" ? `${used} Used` : `${used}/${effectiveLimit}`}
                                        </span>
                                    </div>
                                    {type !== "Loss of Pay" && (
                                        <div className="w-full bg-gray-200 rounded-full h-2">
                                            <div
                                                className={`h-2 rounded-full transition-all duration-500 ${isNearLimit ? 'bg-red-500' : 'bg-green-500'}`}
                                                style={{ width: `${percentage}%` }}
                                            ></div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </DashboardLayout>
    );
}
