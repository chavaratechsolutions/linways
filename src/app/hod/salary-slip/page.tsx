"use client";

import DashboardLayout from "@/components/DashboardLayout";
import SalarySlipViewer from "@/components/SalarySlipViewer";

export default function HodSalarySlipPage() {
    return (
        <DashboardLayout allowedRole="hod">
            <SalarySlipViewer />
        </DashboardLayout>
    );
}
