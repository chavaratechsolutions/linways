"use client";

import { useEffect, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { db } from "@/lib/firebase";
import { collection, query, where, getCountFromServer } from "firebase/firestore";
import { Users, ClipboardList, Clock, CheckCircle, Calendar, FilePlus, FileUp } from "lucide-react";
import Link from "next/link";

export default function OfficeDashboard() {
    const [stats, setStats] = useState({
        totalStaff: 0,
        pendingLeaves: 0,
        approvedLeaves: 0,
        totalRequests: 0,
    });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!db) return;

        const fetchData = async () => {
            try {
                const staffQ = query(collection(db, "users"), where("role", "==", "staff"));
                const totalQ = query(collection(db, "leaves"));
                const pendingQ = query(collection(db, "leaves"), where("status", "==", "Pending"));
                const approvedQ = query(collection(db, "leaves"), where("status", "==", "Approved"));

                const [staffSnap, totalSnap, pendingSnap, approvedSnap] = await Promise.all([
                    getCountFromServer(staffQ),
                    getCountFromServer(totalQ),
                    getCountFromServer(pendingQ),
                    getCountFromServer(approvedQ),
                ]);

                setStats({
                    totalStaff: staffSnap.data().count,
                    totalRequests: totalSnap.data().count,
                    pendingLeaves: pendingSnap.data().count,
                    approvedLeaves: approvedSnap.data().count,
                });
            } catch (error) {
                console.error("Error fetching stats:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, []);

    const statCards = [
        { name: "Total Staff", value: loading ? "..." : stats.totalStaff, icon: Users, color: "text-purple-600", bg: "bg-purple-100", href: "/office/staffs" },
        { name: "Pending", value: loading ? "..." : stats.pendingLeaves, icon: Clock, color: "text-yellow-600", bg: "bg-yellow-100", href: "/office/requests?status=Pending" },
        { name: "Approved", value: loading ? "..." : stats.approvedLeaves, icon: CheckCircle, color: "text-green-600", bg: "bg-green-100", href: "/office/requests?status=Approved" },
        { name: "Total Requests", value: loading ? "..." : stats.totalRequests, icon: ClipboardList, color: "text-blue-600", bg: "bg-blue-100", href: "/office/requests?status=All" },
    ];

    return (
        <DashboardLayout allowedRole="office">
            <div className="space-y-6">
                <div>
                    <h1 className="text-xl md:text-2xl font-bold text-gray-900">Office Dashboard</h1>
                    <p className="text-sm text-gray-500">Welcome to the HR Management System office portal.</p>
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
                            href="/office/requests"
                            className="flex items-center justify-center gap-3 p-4 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors font-semibold shadow-sm text-sm md:text-base"
                        >
                            <Calendar className="h-5 w-5 shrink-0" />
                            View Requests
                        </Link>
                        <Link
                            href="/office/add-leave"
                            className="flex items-center justify-center gap-3 p-4 rounded-xl border border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100 transition-colors font-semibold shadow-sm text-sm md:text-base"
                        >
                            <FilePlus className="h-5 w-5 shrink-0" />
                            Add Leave
                        </Link>
                        <Link
                            href="/office/staffs"
                            className="flex items-center justify-center gap-3 p-4 rounded-xl border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors font-semibold shadow-sm text-sm md:text-base"
                        >
                            <Users className="h-5 w-5 shrink-0" />
                            View Staffs
                        </Link>
                        <Link
                            href="/office/upload-salary-slip"
                            className="flex items-center justify-center gap-3 p-4 rounded-xl border border-green-200 bg-green-50 text-green-700 hover:bg-green-100 transition-colors font-semibold shadow-sm text-sm md:text-base"
                        >
                            <FileUp className="h-5 w-5 shrink-0" />
                            Upload Salary Slip
                        </Link>
                    </div>
                </div>
            </div>
        </DashboardLayout>
    );
}
