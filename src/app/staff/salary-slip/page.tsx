"use client";

import DashboardLayout from "@/components/DashboardLayout";
import SalarySlipViewer from "@/components/SalarySlipViewer";

export default function StaffSalarySlipPage() {
    return (
        <DashboardLayout allowedRole="staff">
            <SalarySlipViewer />
        </DashboardLayout>
    );
}
