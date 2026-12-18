"use client";

import { useEffect, useState } from "react";
import { CalendarPlus, CheckCircle, RefreshCw, Save } from "lucide-react";
import { LEAVE_LIMITS, getEffectiveLeaveYear, getExtraDutyLeaves } from "@/lib/constants";
import { parseAdditionalDutyLeaveInput, saveExtraDutyLeaves } from "@/lib/dutyLeave";

interface DutyLeaveAllowanceEditorProps {
    staffId: string;
    staff: {
        role?: string;
        extraDutyLeaves?: number;
        extraDutyLeavesYear?: number;
    };
    appliedDutyUsed: number;
    onUpdated: (extraDutyLeaves: number, year: number) => void;
}

export default function DutyLeaveAllowanceEditor({
    staffId,
    staff,
    appliedDutyUsed,
    onUpdated,
}: DutyLeaveAllowanceEditorProps) {
    const currentYear = getEffectiveLeaveYear();
    const baseLimit = LEAVE_LIMITS["Duty Leave"];
    const currentExtra = getExtraDutyLeaves(staff, currentYear);

    const [inputVal, setInputVal] = useState(currentExtra.toString());
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);

    useEffect(() => {
        setInputVal(currentExtra.toString());
    }, [staffId, currentExtra]);

    // Additional Duty Leave applies only to individual Staff and HOD accounts
    if (staff.role !== "staff" && staff.role !== "hod") {
        return null;
    }

    const previewExtra = parseAdditionalDutyLeaveInput(inputVal) ?? currentExtra;
    const previewLimit = baseLimit + previewExtra;
    const previewRemaining = Math.max(0, previewLimit - appliedDutyUsed);

    const handleSave = async () => {
        const parsed = parseAdditionalDutyLeaveInput(inputVal);
        if (parsed === null) {
            alert("Please enter a valid non-negative number.");
            return;
        }

        setSaving(true);
        try {
            await saveExtraDutyLeaves(staffId, parsed, currentYear);
            onUpdated(parsed, currentYear);
            setInputVal(parsed.toString());
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
        } catch (err) {
            console.error("Failed to save additional duty leave:", err);
            alert("Failed to update additional Duty Leave. Make sure you have proper permissions.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="mt-4 pt-4 border-t border-gray-100">
            <div className="bg-blue-50/60 border border-blue-100 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <CalendarPlus className="h-4 w-4 text-blue-600 shrink-0" />
                        <div>
                            <h4 className="text-xs sm:text-sm font-semibold text-gray-900">
                                Additional Duty Leave ({currentYear})
                            </h4>
                            <p className="text-[11px] text-gray-500">
                                Add extra days beyond the {baseLimit}-day base limit (resets next year).
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <input
                            type="number"
                            step="0.5"
                            min="0"
                            aria-label="Additional Duty Leave days"
                            value={inputVal}
                            onChange={(e) => setInputVal(e.target.value)}
                            className="w-20 text-center rounded-lg border border-gray-300 bg-white py-1.5 text-sm font-semibold text-gray-900 focus:border-blue-500 focus:ring-blue-500 outline-none"
                        />
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={saving}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${saved
                                ? "bg-green-100 text-green-700 border border-green-200"
                                : "bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                                }`}
                        >
                            {saved ? (
                                <>
                                    <CheckCircle className="h-3.5 w-3.5" />
                                    Saved
                                </>
                            ) : saving ? (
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

                <div className="flex flex-wrap gap-2 text-[11px] text-gray-600">
                    <span className="bg-white px-2 py-0.5 rounded border border-gray-200">
                        Base: <strong className="text-gray-900">{baseLimit}</strong>
                    </span>
                    <span className="bg-white px-2 py-0.5 rounded border border-gray-200">
                        Additional: <strong className="text-blue-700">+{previewExtra}</strong>
                    </span>
                    <span className="bg-white px-2 py-0.5 rounded border border-gray-200">
                        Total Limit: <strong className="text-gray-900">{previewLimit}</strong>
                    </span>
                    <span className="bg-white px-2 py-0.5 rounded border border-gray-200">
                        Applied Used: <strong className="text-gray-900">{appliedDutyUsed}</strong>
                    </span>
                    <span className="bg-white px-2 py-0.5 rounded border border-gray-200">
                        Can Apply: <strong className={previewRemaining === 0 ? "text-red-600" : "text-green-700"}>{previewRemaining}</strong>
                    </span>
                </div>
            </div>
        </div>
    );
}
