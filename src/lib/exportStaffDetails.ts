import * as XLSX from "xlsx";

export interface StaffExportSource {
    id: string;
    displayName?: string;
    name?: string;
    designation?: string;
    department?: string;
    salutation?: string;
    role?: string;
}

/**
 * Exports all staff and HOD user details to an Excel (.xlsx) file containing
 * userid, name, designation, department, and salutation.
 */
export function exportStaffAndHodDetails(
    users: StaffExportSource[],
    fileName = "Staff_and_HOD_Details.xlsx"
): number {
    const rows = users
        .filter((u) => u.role === "staff" || u.role === "hod")
        .map((u) => ({
            userid: u.id,
            name: u.displayName || u.name || "",
            designation: u.designation && u.designation !== "-" ? u.designation : "",
            department: u.department && u.department !== "-" ? u.department : "",
            salutation: u.salutation || "",
        }))
        .sort((a, b) => a.name.localeCompare(b.name));

    const ws = XLSX.utils.json_to_sheet(rows, {
        header: ["userid", "name", "designation", "department", "salutation"],
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Staff & HOD");
    XLSX.writeFile(wb, fileName);

    return rows.length;
}
