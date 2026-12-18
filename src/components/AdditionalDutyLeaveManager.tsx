"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/firebase";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { Search, Save, CheckCircle, RefreshCw, User, CalendarPlus } from "lucide-react";
import { LEAVE_LIMITS, getEffectiveLeaveYear, getExtraDutyLeaves } from "@/lib/constants";
import { parseAdditionalDutyLeaveInput, saveExtraDutyLeaves } from "@/lib/dutyLeave";

interface StaffUser {
    id: string;
    email: string;
    displayName?: string;
    department?: string;
    designation?: string;
    role?: string;
    salutation?: string;
    extraDutyLeaves?: number;
    extraDutyLeavesYear?: number;
}

interface DutyLeaveRecord {
    userId: string;
    leaveValue: number;
    fromDate: string;
    status: string;
}

interface AdditionalDutyLeaveManagerProps {
    basePath: "admin" | "principal";
}

export default function AdditionalDutyLeaveManager({ basePath }: AdditionalDutyLeaveManagerProps) {
    const [rawUsers, setRawUsers] = useState<StaffUser[]>([]);
    const [rawLeaves, setRawLeaves] = useState<DutyLeaveRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [filterDepartment, setFilterDepartment] = useState("All");
    const [filterRole, setFilterRole] = useState<"All" | "staff" | "hod">("All");
    const [inputs, setInputs] = useState<Record<string, string>>({});
    const [dirtyIds, setDirtyIds] = useState<Record<string, boolean>>({});
    const [saving, setSaving] = useState<Record<string, boolean>>({});
    const [success, setSuccess] = useState<Record<string, boolean>>({});

    const currentYear = getEffectiveLeaveYear();
    const yearStart = `${currentYear}-01-01`;
    const yearEnd = `${currentYear}-12-31`;
    const baseLimit = LEAVE_LIMITS["Duty Leave"];

    useEffect(() => {
        if (!db) return;

        const usersQuery = query(
            collection(db, "users"),
            where("role", "in", ["staff", "hod"])
        );

        const unsubscribeUsers = onSnapshot(usersQuery, (snap) => {
            const usersData = snap.docs.map(d => ({
                id: d.id,
                ...d.data()
            })) as StaffUser[];
            usersData.sort((a, b) => (a.displayName || "").localeCompare(b.displayName || ""));
            setRawUsers(usersData);
            setLoading(false);
        }, (err) => {
            console.error("Error fetching staff and HOD users:", err);
            setLoading(false);
        });

        // Count all non-Rejected Duty Leaves in the current calendar year (matches application deduction logic)
        const leavesQuery = query(
            collection(db, "leaves"),
            where("type", "==", "Duty Leave")
        );

        const unsubscribeLeaves = onSnapshot(leavesQuery, (snap) => {
            const leavesData = snap.docs.map(d => {
                const data = d.data();
                return {
                    userId: data.userId,
                    leaveValue: data.leaveValue || 0,
                    fromDate: data.fromDate,
                    status: data.status || "Pending"
                };
            }).filter(l => l.status !== "Rejected" && l.fromDate >= yearStart && l.fromDate <= yearEnd);
            setRawLeaves(leavesData);
        }, (err) => {
            console.error("Error fetching duty leaves:", err);
        });

        return () => {
            unsubscribeUsers();
            unsubscribeLeaves();
        };
    }, [yearStart, yearEnd]);

    useEffect(() => {
        setInputs(prev => {
            const next = { ...prev };
            rawUsers.forEach(u => {
                if (!dirtyIds[u.id]) {
                    next[u.id] = getExtraDutyLeaves(u, currentYear).toString();
                }
            });
            return next;
        });
    }, [rawUsers, currentYear, dirtyIds]);

    const handleInputChange = (userId: string, val: string) => {
        setDirtyIds(prev => ({ ...prev, [userId]: true }));
        setInputs(prev => ({ ...prev, [userId]: val }));
    };

    const handleSave = async (userId: string) => {
        const parsed = parseAdditionalDutyLeaveInput(inputs[userId] ?? "0");
        if (parsed === null) {
            alert("Please enter a valid non-negative number.");
            return;
        }

        setSaving(prev => ({ ...prev, [userId]: true }));
        try {
            await saveExtraDutyLeaves(userId, parsed, currentYear);
            setDirtyIds(prev => ({ ...prev, [userId]: false }));
            setInputs(prev => ({ ...prev, [userId]: parsed.toString() }));
            setSuccess(prev => ({ ...prev, [userId]: true }));
            setTimeout(() => {
                setSuccess(prev => ({ ...prev, [userId]: false }));
            }, 2000);
        } catch (err) {
            console.error("Error updating extraDutyLeaves:", err);
            alert("Failed to save changes. Make sure you have proper permissions.");
        } finally {
            setSaving(prev => ({ ...prev, [userId]: false }));
        }
    };

    const uniqueDepartments = useMemo(() => {
        return Array.from(
            new Set(rawUsers.map(u => u.department).filter((dep): dep is string => Boolean(dep && dep !== "-")))
        ).sort();
    }, [rawUsers]);

    const filteredUsers = useMemo(() => {
        const q = searchTerm.toLowerCase();
        return rawUsers.filter(u => {
            const matchesSearch = !q || (
                (u.displayName || "").toLowerCase().includes(q) ||
                (u.email || "").toLowerCase().includes(q) ||
                (u.department || "").toLowerCase().includes(q) ||
                (u.designation || "").toLowerCase().includes(q)
            );
            const matchesDepartment = filterDepartment === "All" || u.department === filterDepartment;
            const matchesRole = filterRole === "All" || u.role === filterRole;
            return matchesSearch && matchesDepartment && matchesRole;
        });
    }, [rawUsers, searchTerm, filterDepartment, filterRole]);

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <div className="flex flex-col items-center gap-3">
                    <RefreshCw className="h-8 w-8 text-blue-500 animate-spin" />
                    <span className="text-gray-500 text-sm font-medium">Loading staff and HOD records...</span>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                    <CalendarPlus className="h-6 w-6 text-blue-600" />
                    Additional Duty Leave
                </h1>
                <p className="text-sm text-gray-500 mt-1">
                    Add extra Duty Leave days on top of the standard {baseLimit}-day annual limit for individual Staff and HODs (auto-resets each calendar year).
                </p>
            </div>

            {/* Filters Bar */}
            <div className="flex flex-col lg:flex-row gap-3 justify-between items-stretch lg:items-center bg-white p-4 rounded-xl border border-gray-100 shadow-sm">
                <div className="relative flex-1 lg:max-w-sm">
                    <Search className="absolute left-3 top-2.5 h-5 w-5 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Search employee or department..."
                        className="pl-10 pr-4 py-2 w-full rounded-lg border border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 outline-none text-sm text-gray-900"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <select
                        value={filterRole}
                        onChange={(e) => setFilterRole(e.target.value as "All" | "staff" | "hod")}
                        className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:ring-blue-500 outline-none cursor-pointer"
                    >
                        <option value="All">All Roles</option>
                        <option value="staff">Staff Only</option>
                        <option value="hod">HOD Only</option>
                    </select>
                    <select
                        value={filterDepartment}
                        onChange={(e) => setFilterDepartment(e.target.value)}
                        className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:ring-blue-500 outline-none cursor-pointer"
                    >
                        <option value="All">All Departments</option>
                        {uniqueDepartments.map(dep => (
                            <option key={dep} value={dep}>{dep}</option>
                        ))}
                    </select>
                    <div className="text-xs font-semibold text-gray-600 bg-gray-100 px-3 py-2 rounded-lg border border-gray-200">
                        Year: {currentYear}
                    </div>
                </div>
            </div>

            {/* Mobile Card View */}
            <div className="grid grid-cols-1 gap-4 lg:hidden">
                {filteredUsers.length === 0 ? (
                    <div className="bg-white rounded-xl border border-gray-100 px-6 py-12 text-center text-gray-400 italic">
                        No Staff or HOD records found.
                    </div>
                ) : (
                    filteredUsers.map((employee) => {
                        const used = rawLeaves
                            .filter(l => l.userId === employee.id)
                            .reduce((sum, l) => sum + l.leaveValue, 0);
                        const inputVal = inputs[employee.id] ?? "0";
                        const parsed = parseAdditionalDutyLeaveInput(inputVal);
                        const extraNum = parsed ?? 0;
                        const totalLimit = baseLimit + extraNum;
                        const remaining = Math.max(0, totalLimit - used);

                        return (
                            <div key={employee.id} className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm space-y-4">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <Link
                                            href={`/${basePath}/staffs/${employee.id}`}
                                            className="font-semibold text-gray-900 hover:text-blue-600 transition-colors flex items-center gap-2 flex-wrap"
                                        >
                                            <span>{employee.salutation ? `${employee.salutation} ` : ""}{employee.displayName || "N/A"}</span>
                                            <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-full border ${employee.role === "hod"
                                                ? "bg-indigo-50 text-indigo-700 border-indigo-100"
                                                : "bg-gray-50 text-gray-700 border-gray-100"
                                                }`}>
                                                {employee.role === "hod" ? "HOD" : "Staff"}
                                            </span>
                                        </Link>
                                        <p className="text-xs text-gray-500 mt-0.5">{employee.designation || "-"} • {employee.department || "-"}</p>
                                        <p className="text-xs text-gray-400 truncate">{employee.email}</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-3 gap-2 text-center bg-gray-50 p-2.5 rounded-lg border border-gray-100">
                                    <div>
                                        <p className="text-[10px] uppercase text-gray-500 font-semibold">Used</p>
                                        <p className="text-sm font-bold text-gray-900">{used}</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] uppercase text-gray-500 font-semibold">Total Limit</p>
                                        <p className="text-sm font-bold text-blue-700">{totalLimit}</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] uppercase text-gray-500 font-semibold">Remaining</p>
                                        <p className={`text-sm font-bold ${remaining === 0 ? "text-red-600" : "text-green-700"}`}>{remaining}</p>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between gap-3 pt-1">
                                    <label className="text-xs font-semibold text-gray-700 shrink-0">
                                        Additional (+ from {baseLimit}):
                                    </label>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="number"
                                            step="0.5"
                                            min="0"
                                            className="w-20 text-center rounded-lg border border-gray-300 py-1.5 focus:border-blue-500 focus:ring-blue-500 outline-none text-sm text-gray-900"
                                            value={inputVal}
                                            onChange={(e) => handleInputChange(employee.id, e.target.value)}
                                        />
                                        <button
                                            onClick={() => handleSave(employee.id)}
                                            disabled={saving[employee.id]}
                                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${success[employee.id]
                                                ? "bg-green-100 text-green-700 border border-green-200"
                                                : "bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                                                }`}
                                        >
                                            {success[employee.id] ? (
                                                <>
                                                    <CheckCircle className="h-3.5 w-3.5" />
                                                    Saved
                                                </>
                                            ) : saving[employee.id] ? (
                                                <>
                                                    <RefreshCw className="h-3 w-3 animate-spin" />
                                                    Saving
                                                </>
                                            ) : (
                                                <>
                                                    <Save className="h-3.5 w-3.5" />
                                                    Save
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Desktop Table View */}
            <div className="hidden lg:block bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-gray-50 border-b border-gray-100">
                            <tr>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Sl. No</th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Employee</th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Designation</th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider text-center">Applied Used</th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider text-center">Additional (+ from {baseLimit})</th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider text-center">Total Limit</th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider text-center">Remaining</th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {filteredUsers.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="px-6 py-12 text-center text-gray-400 italic">
                                        No Staff or HOD records found.
                                    </td>
                                </tr>
                            ) : (
                                filteredUsers.map((employee, index) => {
                                    const used = rawLeaves
                                        .filter(l => l.userId === employee.id)
                                        .reduce((sum, l) => sum + l.leaveValue, 0);

                                    const inputVal = inputs[employee.id] ?? "0";
                                    const extraNum = parseAdditionalDutyLeaveInput(inputVal) ?? 0;
                                    const totalLimit = baseLimit + extraNum;
                                    const remaining = Math.max(0, totalLimit - used);

                                    return (
                                        <tr key={employee.id} className="hover:bg-gray-50/50 transition-colors">
                                            <td className="px-6 py-4 text-sm text-gray-500 font-medium">
                                                {index + 1}
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-3">
                                                    <div className="h-9 w-9 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 text-sm font-bold shrink-0">
                                                        {employee.displayName?.[0] || employee.email?.[0] || <User className="h-4 w-4" />}
                                                    </div>
                                                    <div>
                                                        <Link
                                                            href={`/${basePath}/staffs/${employee.id}`}
                                                            className="font-semibold text-gray-900 hover:text-blue-600 transition-colors flex items-center gap-2"
                                                        >
                                                            <span>{employee.salutation ? `${employee.salutation} ` : ""}{employee.displayName || "N/A"}</span>
                                                            <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-full border ${employee.role === "hod"
                                                                ? "bg-indigo-50 text-indigo-700 border-indigo-100"
                                                                : "bg-gray-50 text-gray-700 border-gray-100"
                                                                }`}>
                                                                {employee.role === "hod" ? "HOD" : "Staff"}
                                                            </span>
                                                        </Link>
                                                        <div className="text-xs text-gray-500">{employee.email}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="text-sm text-gray-900 font-medium">{employee.designation || "-"}</div>
                                                <div className="text-xs text-gray-500">{employee.department || "-"}</div>
                                            </td>
                                            <td className="px-6 py-4 text-center font-semibold text-gray-700 text-sm">
                                                {used}
                                            </td>
                                            <td className="px-6 py-4 text-center">
                                                <input
                                                    type="number"
                                                    step="0.5"
                                                    min="0"
                                                    className="w-20 text-center rounded-lg border border-gray-300 py-1 focus:border-blue-500 focus:ring-blue-500 outline-none text-sm text-gray-900"
                                                    value={inputVal}
                                                    onChange={(e) => handleInputChange(employee.id, e.target.value)}
                                                />
                                            </td>
                                            <td className="px-6 py-4 text-center font-bold text-blue-700 text-sm">
                                                {totalLimit}
                                            </td>
                                            <td className="px-6 py-4 text-center">
                                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${remaining === 0 ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"}`}>
                                                    {remaining}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                <button
                                                    onClick={() => handleSave(employee.id)}
                                                    disabled={saving[employee.id]}
                                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${success[employee.id]
                                                        ? "bg-green-100 text-green-700 border border-green-200"
                                                        : "bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                                                        }`}
                                                >
                                                    {success[employee.id] ? (
                                                        <>
                                                            <CheckCircle className="h-3.5 w-3.5" />
                                                            Saved
                                                        </>
                                                    ) : saving[employee.id] ? (
                                                        <>
                                                            <RefreshCw className="h-3 w-3 animate-spin" />
                                                            Saving
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Save className="h-3.5 w-3.5" />
                                                            Save
                                                        </>
                                                    )}
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
