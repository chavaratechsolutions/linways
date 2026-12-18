"use client";

import { Bell, X } from "lucide-react";

interface NotificationPopupModalProps {
    open: boolean;
    heading: string;
    text: string;
    onClose: () => void;
    badgeLabel?: string;
}

/**
 * Centered popup modal used to display Admin-configured notifications
 * to target roles and on the Login page.
 */
export default function NotificationPopupModal({
    open,
    heading,
    text,
    onClose,
    badgeLabel = "Announcement",
}: NotificationPopupModalProps) {
    if (!open) return null;

    const displayHeading = heading.trim() || "Notification";
    const displayText = text.trim();

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 print:hidden"
            role="dialog"
            aria-modal="true"
            aria-labelledby="notification-modal-heading"
        >
            <div className="bg-white rounded-2xl shadow-2xl border border-gray-100 max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                <div className="px-6 py-4 bg-blue-50/70 border-b border-blue-100 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                        <div className="p-2 bg-blue-600 text-white rounded-xl shrink-0 mt-0.5 shadow-sm">
                            <Bell className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                            <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-blue-700 mb-0.5">
                                {badgeLabel}
                            </span>
                            <h3
                                id="notification-modal-heading"
                                className="text-lg font-bold text-gray-900 break-words leading-snug"
                            >
                                {displayHeading}
                            </h3>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close notification"
                        className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-white rounded-lg transition-colors shrink-0 cursor-pointer"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {displayText && (
                    <div className="px-6 py-5 max-h-[60vh] overflow-y-auto">
                        <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap break-words">
                            {displayText}
                        </p>
                    </div>
                )}

                <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex justify-end">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-5 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm cursor-pointer"
                    >
                        OK
                    </button>
                </div>
            </div>
        </div>
    );
}
