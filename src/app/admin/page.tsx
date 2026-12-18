"use client";

import { useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import { Users, ClipboardList, Clock, CheckCircle, Calendar, UserPlus, Download, Bell } from "lucide-react";
import Link from "next/link";
import { exportStaffAndHodDetails, StaffExportSource } from "@/lib/exportStaffDetails";
import LeaveYearScopeControl from "@/components/LeaveYearScopeControl";
import { ScopedLeaveBase } from "@/lib/leaveYearScope";
import { useLeaveYearScope } from "@/lib/useLeaveYearScope";

export default function AdminDashboard() {
    const [totalStaff, setTotalStaff] = useState(0);
    const [staffLoading, setStaffLoading] = useState(true);
    const [downloading, setDownloading] = useState(false);
    const { scope, setScope, bounds, leaves, approvedLeaves, loading: leavesLoading } =
        useLeaveYearScope<ScopedLeaveBase>();

    const loading = staffLoading || leavesLoading;

    const handleDownloadStaffAndHod = async () => {
        if (!db || downloading) return;
        setDownloading(true);
        try {
            const usersQ = query(collection(db, "users"), where("role", "in", ["staff", "hod"]));
            const snap = await getDocs(usersQ);
            const users: StaffExportSource[] = snap.docs.map((doc) => ({
                id: doc.id,
                ...(doc.data() as Omit<StaffExportSource, "id">),
            }));
            exportStaffAndHodDetails(users);
        } catch (error) {
            console.error("Error downloading staff and HOD details:", error);
            alert("Failed to download staff and HOD details.");
        } finally {
            setDownloading(false);
        }
    };

    useEffect(() => {
        if (!db) {
            setStaffLoading(false);
            return;
        }

        const fetchStaffCount = async () => {
            try {
                const staffQ = query(collection(db, "users"), where("role", "==", "staff"));
                const staffSnap = await getDocs(staffQ);
                setTotalStaff(staffSnap.size);
            } catch (error) {
                console.error("Error fetching staff count:", error);
            } finally {
                setStaffLoading(false);
            }
        };

        fetchStaffCount();
    }, []);

    const stats = useMemo(() => {
        const pendingLeaves = leaves.filter(
            (l) => l.status === "Pending" || l.status === "Recommended"
        ).length;
        return {
            totalStaff,
            pendingLeaves,
            approvedLeaves: approvedLeaves.length,
            totalRequests: leaves.length,
        };
    }, [totalStaff, leaves, approvedLeaves]);

    const yearQuerySuffix = bounds.splitActive && scope === "2026" ? "&year=2026" : "";

    const statCards = [
        { name: "Total Staff", value: loading ? "..." : stats.totalStaff, icon: Users, color: "text-purple-600", bg: "bg-purple-100", href: "/admin/staffs" },
        { name: "Pending", value: loading ? "..." : stats.pendingLeaves, icon: Clock, color: "text-yellow-600", bg: "bg-yellow-100", href: `/admin/requests?status=Pending${yearQuerySuffix}` },
        { name: "Approved", value: loading ? "..." : stats.approvedLeaves, icon: CheckCircle, color: "text-green-600", bg: "bg-green-100", href: `/admin/requests?status=Approved${yearQuerySuffix}` },
        { name: "Total Requests", value: loading ? "..." : stats.totalRequests, icon: ClipboardList, color: "text-blue-600", bg: "bg-blue-100", href: `/admin/requests?status=All${yearQuerySuffix}` },
    ];

    return (
        <DashboardLayout allowedRole="admin">
            <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h1 className="text-xl md:text-2xl font-bold text-gray-900">Admin Dashboard</h1>
                        <p className="text-sm text-gray-500">Welcome to the HR Management System administrative portal.</p>
                    </div>
                    <LeaveYearScopeControl
                        scope={scope}
                        onScopeChange={setScope}
                        bounds={bounds}
                        currentLabel="2027+ & Pending 2026"
                    />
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

                <div className="rounded-xl bg-white p-4 md:p-6 shadow-sm border border-gray-100">
                    <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Link
                            href="/admin/requests"
                            className="flex items-center justify-center gap-3 p-4 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors font-semibold shadow-sm text-sm md:text-base"
                        >
                            <Calendar className="h-5 w-5 shrink-0" />
                            Review Requests
                        </Link>
                        <Link
                            href="/admin/register"
                            className="flex items-center justify-center gap-3 p-4 rounded-xl border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors font-semibold shadow-sm text-sm md:text-base"
                        >
                            <UserPlus className="h-5 w-5 shrink-0" />
                            Add Staff Member
                        </Link>
                        <button
                            type="button"
                            onClick={handleDownloadStaffAndHod}
                            disabled={downloading}
                            className="flex items-center justify-center gap-3 p-4 rounded-xl border border-green-200 bg-green-50 text-green-700 hover:bg-green-100 transition-colors font-semibold shadow-sm text-sm md:text-base disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                        >
                            <Download className="h-5 w-5 shrink-0" />
                            {downloading ? "Downloading..." : "Download Staff & HOD Details"}
                        </button>
                        <Link
                            href="/admin/notifications"
                            className="flex items-center justify-center gap-3 p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors font-semibold shadow-sm text-sm md:text-base"
                        >
                            <Bell className="h-5 w-5 shrink-0" />
                            Notifications
                        </Link>
                    </div>
                </div>
            </div>
        </DashboardLayout>
    );
}
