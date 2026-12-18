"use client";

import { useEffect, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { db } from "@/lib/firebase";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { useAuth } from "@/lib/AuthContext";
import {
    Bell,
    CheckCircle2,
    AlertCircle,
    Eye,
    LogIn,
    Save,
    Users,
    Loader2,
} from "lucide-react";
import NotificationPopupModal from "@/components/NotificationPopupModal";
import {
    DEFAULT_LOGIN_NOTIFICATION,
    DEFAULT_ROLE_NOTIFICATION,
    LOGIN_NOTIFICATION_DOC_ID,
    LoginNotificationConfig,
    NOTIFICATION_COLLECTION,
    NOTIFICATION_ROLE_OPTIONS,
    NotificationRole,
    ROLE_NOTIFICATION_DOC_ID,
    RoleNotificationConfig,
} from "@/lib/notifications";

interface SaveFeedback {
    type: "success" | "error";
    text: string;
}

export default function AdminNotificationsPage() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);

    const [roleForm, setRoleForm] = useState<RoleNotificationConfig>(DEFAULT_ROLE_NOTIFICATION);
    const [savingRole, setSavingRole] = useState(false);
    const [roleFeedback, setRoleFeedback] = useState<SaveFeedback | null>(null);

    const [loginForm, setLoginForm] = useState<LoginNotificationConfig>(DEFAULT_LOGIN_NOTIFICATION);
    const [savingLogin, setSavingLogin] = useState(false);
    const [loginFeedback, setLoginFeedback] = useState<SaveFeedback | null>(null);

    const [previewModal, setPreviewModal] = useState<{
        open: boolean;
        heading: string;
        text: string;
        badgeLabel: string;
    }>({
        open: false,
        heading: "",
        text: "",
        badgeLabel: "Announcement",
    });

    useEffect(() => {
        if (!db) {
            setLoading(false);
            return;
        }

        const fetchConfigs = async () => {
            try {
                const [roleSnap, loginSnap] = await Promise.all([
                    getDoc(doc(db, NOTIFICATION_COLLECTION, ROLE_NOTIFICATION_DOC_ID)),
                    getDoc(doc(db, NOTIFICATION_COLLECTION, LOGIN_NOTIFICATION_DOC_ID)),
                ]);

                if (roleSnap.exists()) {
                    const data = roleSnap.data();
                    setRoleForm({
                        enabled: Boolean(data.enabled),
                        roles: Array.isArray(data.roles)
                            ? (data.roles.filter((r: unknown): r is NotificationRole =>
                                  NOTIFICATION_ROLE_OPTIONS.some((opt) => opt.value === r)
                              ))
                            : [],
                        heading: typeof data.heading === "string" ? data.heading : "",
                        text: typeof data.text === "string" ? data.text : "",
                    });
                }

                if (loginSnap.exists()) {
                    const data = loginSnap.data();
                    setLoginForm({
                        enabled: Boolean(data.enabled),
                        heading: typeof data.heading === "string" ? data.heading : "",
                        text: typeof data.text === "string" ? data.text : "",
                    });
                }
            } catch (err) {
                console.error("Failed to fetch notification settings:", err);
                setRoleFeedback({
                    type: "error",
                    text: "Failed to load saved notification settings.",
                });
            } finally {
                setLoading(false);
            }
        };

        fetchConfigs();
    }, []);

    const toggleRoleSelection = (roleValue: NotificationRole) => {
        setRoleFeedback(null);
        setRoleForm((prev) => {
            const exists = prev.roles.includes(roleValue);
            return {
                ...prev,
                roles: exists
                    ? prev.roles.filter((r) => r !== roleValue)
                    : [...prev.roles, roleValue],
            };
        });
    };

    const handleSelectAllRoles = () => {
        setRoleFeedback(null);
        setRoleForm((prev) => ({
            ...prev,
            roles: NOTIFICATION_ROLE_OPTIONS.map((r) => r.value),
        }));
    };

    const handleClearRoles = () => {
        setRoleFeedback(null);
        setRoleForm((prev) => ({
            ...prev,
            roles: [],
        }));
    };

    const handleSaveRoleNotification = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!db) return;
        setRoleFeedback(null);

        const trimmedHeading = roleForm.heading.trim();
        const trimmedText = roleForm.text.trim();

        if (roleForm.enabled) {
            if (roleForm.roles.length === 0) {
                setRoleFeedback({
                    type: "error",
                    text: "Please select at least one role to show the notification.",
                });
                return;
            }
            if (!trimmedHeading && !trimmedText) {
                setRoleFeedback({
                    type: "error",
                    text: "Please enter a Heading or Text before enabling the notification.",
                });
                return;
            }
        }

        setSavingRole(true);
        try {
            await setDoc(
                doc(db, NOTIFICATION_COLLECTION, ROLE_NOTIFICATION_DOC_ID),
                {
                    enabled: roleForm.enabled,
                    roles: roleForm.roles,
                    heading: trimmedHeading,
                    text: trimmedText,
                    updatedBy: user?.uid || "",
                    updatedAt: serverTimestamp(),
                },
                { merge: true }
            );
            setRoleFeedback({
                type: "success",
                text: roleForm.enabled
                    ? "Role notification saved and turned ON."
                    : "Role notification saved and turned OFF.",
            });
        } catch (err) {
            console.error("Failed to save role notification:", err);
            setRoleFeedback({
                type: "error",
                text: "Failed to save role notification. Check Firestore permissions.",
            });
        } finally {
            setSavingRole(false);
        }
    };

    const handleSaveLoginNotification = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!db) return;
        setLoginFeedback(null);

        const trimmedHeading = loginForm.heading.trim();
        const trimmedText = loginForm.text.trim();

        if (loginForm.enabled && !trimmedHeading && !trimmedText) {
            setLoginFeedback({
                type: "error",
                text: "Please enter a Heading or Text before enabling the Login Page notification.",
            });
            return;
        }

        setSavingLogin(true);
        try {
            await setDoc(
                doc(db, NOTIFICATION_COLLECTION, LOGIN_NOTIFICATION_DOC_ID),
                {
                    enabled: loginForm.enabled,
                    heading: trimmedHeading,
                    text: trimmedText,
                    updatedBy: user?.uid || "",
                    updatedAt: serverTimestamp(),
                },
                { merge: true }
            );
            setLoginFeedback({
                type: "success",
                text: loginForm.enabled
                    ? "Login Page notification saved and turned ON."
                    : "Login Page notification saved and turned OFF.",
            });
        } catch (err) {
            console.error("Failed to save login notification:", err);
            setLoginFeedback({
                type: "error",
                text: "Failed to save Login Page notification. Check Firestore permissions.",
            });
        } finally {
            setSavingLogin(false);
        }
    };

    if (loading) {
        return (
            <DashboardLayout allowedRole="admin">
                <div className="flex flex-col items-center justify-center min-h-[360px] text-gray-500 gap-3">
                    <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
                    <p className="text-sm font-medium">Loading notification settings...</p>
                </div>
            </DashboardLayout>
        );
    }

    return (
        <DashboardLayout allowedRole="admin">
            <div className="max-w-4xl mx-auto space-y-6 pb-10">
                <div>
                    <h1 className="text-xl md:text-2xl font-bold text-gray-900 flex items-center gap-2">
                        <Bell className="h-6 w-6 text-blue-600" />
                        Notifications &amp; Announcements
                    </h1>
                    <p className="text-sm text-gray-500 mt-1">
                        Configure popup notifications shown to specific user roles after login and on the Login Page.
                    </p>
                </div>

                {/* Section 1: Role Notification */}
                <form
                    onSubmit={handleSaveRoleNotification}
                    className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 md:p-7 space-y-5"
                >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
                        <div className="flex items-start gap-3">
                            <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 shrink-0">
                                <Users className="h-5 w-5" />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-gray-900">
                                    Role Notification Popup
                                </h2>
                                <p className="text-xs sm:text-sm text-gray-500">
                                    Appears as a popup dialog for the selected roles when enabled.
                                </p>
                            </div>
                        </div>

                        {/* Toggle Button */}
                        <div className="flex items-center gap-3 self-start sm:self-center">
                            <span
                                className={`text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${
                                    roleForm.enabled
                                        ? "bg-green-100 text-green-700"
                                        : "bg-gray-100 text-gray-600"
                                }`}
                            >
                                {roleForm.enabled ? "ON" : "OFF"}
                            </span>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={roleForm.enabled}
                                aria-label="Toggle role notification"
                                onClick={() => {
                                    setRoleFeedback(null);
                                    setRoleForm((prev) => ({ ...prev, enabled: !prev.enabled }));
                                }}
                                className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
                                    roleForm.enabled ? "bg-blue-600" : "bg-gray-300"
                                }`}
                            >
                                <span
                                    className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                        roleForm.enabled ? "translate-x-6" : "translate-x-0"
                                    }`}
                                />
                            </button>
                        </div>
                    </div>

                    {roleFeedback && (
                        <div
                            className={`p-3.5 rounded-xl flex items-center gap-2.5 text-sm border ${
                                roleFeedback.type === "success"
                                    ? "bg-green-50 border-green-200 text-green-700"
                                    : "bg-red-50 border-red-200 text-red-700"
                            }`}
                        >
                            {roleFeedback.type === "success" ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0" />
                            ) : (
                                <AlertCircle className="h-4 w-4 shrink-0" />
                            )}
                            <span>{roleFeedback.text}</span>
                        </div>
                    )}

                    {/* Target Roles Checkboxes */}
                    <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                            <label className="block text-sm font-semibold text-gray-700">
                                Select Roles
                            </label>
                            <div className="flex items-center gap-3 text-xs font-semibold">
                                <button
                                    type="button"
                                    onClick={handleSelectAllRoles}
                                    className="text-blue-600 hover:text-blue-700 cursor-pointer"
                                >
                                    Select All
                                </button>
                                <span className="text-gray-300">|</span>
                                <button
                                    type="button"
                                    onClick={handleClearRoles}
                                    className="text-gray-500 hover:text-gray-700 cursor-pointer"
                                >
                                    Clear
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                            {NOTIFICATION_ROLE_OPTIONS.map((option) => {
                                const checked = roleForm.roles.includes(option.value);
                                return (
                                    <label
                                        key={option.value}
                                        className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-sm font-medium cursor-pointer transition-colors ${
                                            checked
                                                ? "bg-blue-50 border-blue-300 text-blue-800"
                                                : "bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100"
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleRoleSelection(option.value)}
                                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                        />
                                        <span>{option.label}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>

                    {/* Heading & Text Inputs */}
                    <div className="space-y-4">
                        <div>
                            <label
                                htmlFor="role-notification-heading"
                                className="block text-sm font-semibold text-gray-700 mb-1.5"
                            >
                                Heading
                            </label>
                            <input
                                id="role-notification-heading"
                                type="text"
                                placeholder="Enter notification heading..."
                                value={roleForm.heading}
                                onChange={(e) => {
                                    setRoleFeedback(null);
                                    setRoleForm((prev) => ({ ...prev, heading: e.target.value }));
                                }}
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900 bg-white placeholder-gray-400 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                        </div>

                        <div>
                            <label
                                htmlFor="role-notification-text"
                                className="block text-sm font-semibold text-gray-700 mb-1.5"
                            >
                                Text
                            </label>
                            <textarea
                                id="role-notification-text"
                                rows={4}
                                placeholder="Enter notification message..."
                                value={roleForm.text}
                                onChange={(e) => {
                                    setRoleFeedback(null);
                                    setRoleForm((prev) => ({ ...prev, text: e.target.value }));
                                }}
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900 bg-white placeholder-gray-400 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none resize-y"
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                        <button
                            type="button"
                            onClick={() =>
                                setPreviewModal({
                                    open: true,
                                    heading: roleForm.heading,
                                    text: roleForm.text,
                                    badgeLabel: "Role Notification Preview",
                                })
                            }
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gray-300 text-gray-700 text-sm font-semibold hover:bg-gray-50 transition-colors cursor-pointer"
                        >
                            <Eye className="h-4 w-4" />
                            Preview Popup
                        </button>
                        <button
                            type="submit"
                            disabled={savingRole}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                            <Save className="h-4 w-4" />
                            {savingRole ? "Saving..." : "Save Role Notification"}
                        </button>
                    </div>
                </form>

                {/* Section 2: Login Page Notification */}
                <form
                    onSubmit={handleSaveLoginNotification}
                    className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 md:p-7 space-y-5"
                >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
                        <div className="flex items-start gap-3">
                            <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
                                <LogIn className="h-5 w-5" />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-gray-900">
                                    Login Page Notification Popup
                                </h2>
                                <p className="text-xs sm:text-sm text-gray-500">
                                    Shown as a popup dialog on the Login Page before users sign in.
                                </p>
                            </div>
                        </div>

                        {/* Toggle Button */}
                        <div className="flex items-center gap-3 self-start sm:self-center">
                            <span
                                className={`text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${
                                    loginForm.enabled
                                        ? "bg-green-100 text-green-700"
                                        : "bg-gray-100 text-gray-600"
                                }`}
                            >
                                {loginForm.enabled ? "ON" : "OFF"}
                            </span>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={loginForm.enabled}
                                aria-label="Toggle login page notification"
                                onClick={() => {
                                    setLoginFeedback(null);
                                    setLoginForm((prev) => ({ ...prev, enabled: !prev.enabled }));
                                }}
                                className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${
                                    loginForm.enabled ? "bg-indigo-600" : "bg-gray-300"
                                }`}
                            >
                                <span
                                    className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                        loginForm.enabled ? "translate-x-6" : "translate-x-0"
                                    }`}
                                />
                            </button>
                        </div>
                    </div>

                    {loginFeedback && (
                        <div
                            className={`p-3.5 rounded-xl flex items-center gap-2.5 text-sm border ${
                                loginFeedback.type === "success"
                                    ? "bg-green-50 border-green-200 text-green-700"
                                    : "bg-red-50 border-red-200 text-red-700"
                            }`}
                        >
                            {loginFeedback.type === "success" ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0" />
                            ) : (
                                <AlertCircle className="h-4 w-4 shrink-0" />
                            )}
                            <span>{loginFeedback.text}</span>
                        </div>
                    )}

                    <div className="space-y-4">
                        <div>
                            <label
                                htmlFor="login-notification-heading"
                                className="block text-sm font-semibold text-gray-700 mb-1.5"
                            >
                                Heading
                            </label>
                            <input
                                id="login-notification-heading"
                                type="text"
                                placeholder="Enter login page heading..."
                                value={loginForm.heading}
                                onChange={(e) => {
                                    setLoginFeedback(null);
                                    setLoginForm((prev) => ({ ...prev, heading: e.target.value }));
                                }}
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900 bg-white placeholder-gray-400 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none"
                            />
                        </div>

                        <div>
                            <label
                                htmlFor="login-notification-text"
                                className="block text-sm font-semibold text-gray-700 mb-1.5"
                            >
                                Text
                            </label>
                            <textarea
                                id="login-notification-text"
                                rows={4}
                                placeholder="Enter login page message..."
                                value={loginForm.text}
                                onChange={(e) => {
                                    setLoginFeedback(null);
                                    setLoginForm((prev) => ({ ...prev, text: e.target.value }));
                                }}
                                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900 bg-white placeholder-gray-400 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none resize-y"
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                        <button
                            type="button"
                            onClick={() =>
                                setPreviewModal({
                                    open: true,
                                    heading: loginForm.heading,
                                    text: loginForm.text,
                                    badgeLabel: "Login Page Preview",
                                })
                            }
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gray-300 text-gray-700 text-sm font-semibold hover:bg-gray-50 transition-colors cursor-pointer"
                        >
                            <Eye className="h-4 w-4" />
                            Preview Popup
                        </button>
                        <button
                            type="submit"
                            disabled={savingLogin}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                            <Save className="h-4 w-4" />
                            {savingLogin ? "Saving..." : "Save Login Notification"}
                        </button>
                    </div>
                </form>
            </div>

            <NotificationPopupModal
                open={previewModal.open}
                heading={previewModal.heading}
                text={previewModal.text}
                badgeLabel={previewModal.badgeLabel}
                onClose={() => setPreviewModal((prev) => ({ ...prev, open: false }))}
            />
        </DashboardLayout>
    );
}
