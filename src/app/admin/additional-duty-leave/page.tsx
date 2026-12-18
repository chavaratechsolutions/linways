"use client";

import DashboardLayout from "@/components/DashboardLayout";
import AdditionalDutyLeaveManager from "@/components/AdditionalDutyLeaveManager";

export default function AdminAdditionalDutyLeavePage() {
    return (
        <DashboardLayout allowedRole="admin">
            <AdditionalDutyLeaveManager basePath="admin" />
        </DashboardLayout>
    );
}
