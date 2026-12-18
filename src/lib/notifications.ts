export const NOTIFICATION_COLLECTION = "siteNotifications";
export const ROLE_NOTIFICATION_DOC_ID = "roleNotification";
export const LOGIN_NOTIFICATION_DOC_ID = "loginNotification";

export type NotificationRole = "staff" | "hod" | "princi" | "dir" | "office";

export const NOTIFICATION_ROLE_OPTIONS: {
    value: NotificationRole;
    label: string;
}[] = [
    { value: "staff", label: "Staff" },
    { value: "hod", label: "HOD" },
    { value: "princi", label: "Principal" },
    { value: "dir", label: "Director" },
    { value: "office", label: "Office" },
];

export interface RoleNotificationConfig {
    enabled: boolean;
    roles: NotificationRole[];
    heading: string;
    text: string;
    updatedAt?: unknown;
}

export interface LoginNotificationConfig {
    enabled: boolean;
    heading: string;
    text: string;
    updatedAt?: unknown;
}

export const DEFAULT_ROLE_NOTIFICATION: RoleNotificationConfig = {
    enabled: false,
    roles: [],
    heading: "",
    text: "",
};

export const DEFAULT_LOGIN_NOTIFICATION: LoginNotificationConfig = {
    enabled: false,
    heading: "",
    text: "",
};

function hasNotificationContent(heading?: string, text?: string): boolean {
    return (heading || "").trim().length > 0 || (text || "").trim().length > 0;
}

/**
 * Returns true if the role notification is enabled, has content, and targets `userRole`.
 * Never targets `"admin"`.
 */
export function shouldShowRoleNotification(
    config: RoleNotificationConfig | null | undefined,
    userRole: string | null | undefined
): boolean {
    if (!config?.enabled || !userRole || userRole === "admin") return false;
    if (!hasNotificationContent(config.heading, config.text)) return false;
    return Array.isArray(config.roles) && config.roles.includes(userRole as NotificationRole);
}

/**
 * Returns true if the login page notification is enabled and has content.
 */
export function shouldShowLoginNotification(
    config: LoginNotificationConfig | null | undefined
): boolean {
    if (!config?.enabled) return false;
    return hasNotificationContent(config.heading, config.text);
}

function getUpdatedAtMillis(updatedAt: unknown): string {
    if (!updatedAt || typeof updatedAt !== "object") return "0";
    const maybe = updatedAt as { seconds?: number; nanoseconds?: number; toMillis?: () => number };
    if (typeof maybe.toMillis === "function") {
        return String(maybe.toMillis());
    }
    if (typeof maybe.seconds === "number") {
        return `${maybe.seconds}_${maybe.nanoseconds ?? 0}`;
    }
    return "0";
}

/**
 * Generates a stable fingerprint for a notification revision so dismissing a popup
 * persists during the current browser session until Admin updates or re-enables it.
 */
export function getNotificationDismissKey(
    userId: string,
    config: { heading: string; text: string; updatedAt?: unknown }
): string {
    const ts = getUpdatedAtMillis(config.updatedAt);
    return `linways_notif_${userId}_${ts}_${config.heading.trim()}_${config.text.trim()}`;
}
