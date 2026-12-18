"use client";

import DashboardLayout from "@/components/DashboardLayout";
import AdditionalDutyLeaveManager from "@/components/AdditionalDutyLeaveManager";

export default function PrincipalAdditionalDutyLeavePage() {
    return (
        <DashboardLayout allowedRole="princi">
            <AdditionalDutyLeaveManager basePath="principal" />
        </DashboardLayout>
    );
}
