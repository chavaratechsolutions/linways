"use client";

import DashboardLayout from "@/components/DashboardLayout";
import UncountedLeavesManager from "@/components/UncountedLeavesManager";

export default function OfficeUncountedLeavesPage() {
    return (
        <DashboardLayout allowedRole="office">
            <UncountedLeavesManager />
        </DashboardLayout>
    );
}
