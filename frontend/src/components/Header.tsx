"use client";

import { useState, useEffect } from "react";
import { Notification } from "../types/notification";

interface HeaderProps {
  notifications: Notification[];
  onMarkAllRead: () => void;
  onMarkAsRead: (id: string) => void;
}

export default function Header({
  notifications,
  onMarkAllRead,
  onMarkAsRead,
}: HeaderProps) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [mounted, setMounted] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;

  
  useEffect(() => {
    setMounted(true);
  }, []);

  
  const isMarketOpen = () => {
    const now = new Date();
    const hktTime = new Date(
      now.toLocaleString("en-US", { timeZone: "Asia/Hong_Kong" })
    );
    const day = hktTime.getDay(); 
    const hours = hktTime.getHours();
    const minutes = hktTime.getMinutes();
    const totalMinutes = hours * 60 + minutes;

    
    if (day === 0 || day === 6) return false;

    
    return totalMinutes >= 570 && totalMinutes < 960;
  };

  const marketOpen = isMarketOpen();

  
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const formatClock = (date: Date) => {
    const day = date.getDate().toString().padStart(2, "0");
    const month = (date.getMonth() + 1).toString().padStart(2, "0");
    const year = date.getFullYear().toString().slice(-2);
    const hours = date.getHours().toString().padStart(2, "0");
    const minutes = date.getMinutes().toString().padStart(2, "0");
    const seconds = date.getSeconds().toString().padStart(2, "0");
    return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
  };

  const formatTime = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  return (
    <header className="trading-bg-darker trading-border border-b text-white p-2 flex items-center justify-between sticky top-0 z-50">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-bold text-white">Quant</h1>
        </div>
      </div>

      {}
      <div className="absolute left-1/2 transform -translate-x-1/2 text-base font-mono text-gray-300 font-semibold">
        {mounted ? formatClock(currentTime) : "00/00/00 00:00:00"}
      </div>

      <div className="flex items-center gap-4">
        {}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="relative p-2 hover:bg-gray-800 rounded transition-colors"
          >
            <svg
              className="w-5 h-5 text-gray-300"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
              />
            </svg>
            {unreadCount > 0 && (
              <>
                <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full"></span>
                <span className="absolute top-0 right-0 bg-red-500 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 flex items-center justify-center px-1">
                  {unreadCount}
                </span>
              </>
            )}
          </button>

          {}
          <div
            className={`absolute right-0 mt-2 w-80 bg-black border border-orange-600 rounded-lg shadow-2xl overflow-hidden flex flex-col z-50 transition-all duration-300 ease-in-out transform ${
              showNotifications
                ? "opacity-100 translate-y-0 scale-100"
                : "opacity-0 -translate-y-4 scale-95 pointer-events-none"
            }`}
          >
            <div className="p-4 border-b border-orange-600/50 bg-gradient-to-r from-orange-900/30 to-transparent flex items-center justify-between">
              <div className="flex items-center gap-2">
                <svg
                  className="w-5 h-5 text-orange-500"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                  />
                </svg>
                <h3 className="text-sm font-bold text-orange-500 uppercase tracking-wide">
                  Notifications
                </h3>
                {unreadCount > 0 && (
                  <span className="bg-orange-600 text-white text-xs font-bold rounded-full px-2 py-0.5">
                    {unreadCount}
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  onClick={onMarkAllRead}
                  className="text-xs text-orange-400 hover:text-orange-300 transition-colors font-medium"
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="overflow-y-auto max-h-96 scrollbar-thin scrollbar-thumb-orange-900 scrollbar-track-gray-900">
              {notifications.length === 0 ? (
                <div className="p-8 text-center">
                  <svg
                    className="w-12 h-12 mx-auto text-gray-600 mb-3"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.5}
                      d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
                    />
                  </svg>
                  <p className="text-gray-500 text-sm font-medium">
                    No notifications yet
                  </p>
                  <p className="text-gray-600 text-xs mt-1">
                    You&apos;ll be notified of new signals and updates
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-orange-900/20">
                  {notifications.map((notification) => (
                    <div
                      key={notification.id}
                      onClick={() => onMarkAsRead(notification.id)}
                      className={`p-3 hover:bg-gradient-to-r hover:from-orange-900/20 hover:to-transparent transition-all duration-200 cursor-pointer group ${
                        !notification.read
                          ? "bg-gradient-to-r from-orange-900/10 to-transparent border-l-2 border-orange-500"
                          : "border-l-2 border-transparent"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {}
                        <div
                          className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
                            notification.type === "new_recommendation"
                              ? "bg-blue-500/20 text-blue-400"
                              : notification.type === "target_hit"
                              ? "bg-green-500/20 text-green-400"
                              : "bg-red-500/20 text-red-400"
                          }`}
                        >
                          {notification.type === "new_recommendation" ? (
                            <svg
                              className="w-4 h-4"
                              fill="currentColor"
                              viewBox="0 0 20 20"
                            >
                              <path d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-11a1 1 0 10-2 0v3.586L7.707 9.293a1 1 0 00-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 10.586V7z" />
                            </svg>
                          ) : notification.type === "target_hit" ? (
                            <svg
                              className="w-4 h-4"
                              fill="currentColor"
                              viewBox="0 0 20 20"
                            >
                              <path
                                fillRule="evenodd"
                                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                                clipRule="evenodd"
                              />
                            </svg>
                          ) : (
                            <svg
                              className="w-4 h-4"
                              fill="currentColor"
                              viewBox="0 0 20 20"
                            >
                              <path
                                fillRule="evenodd"
                                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                                clipRule="evenodd"
                              />
                            </svg>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-orange-400 font-mono">
                                {notification.symbol}
                              </span>
                              {!notification.read && (
                                <span className="w-1.5 h-1.5 bg-orange-500 rounded-full animate-pulse"></span>
                              )}
                            </div>
                            <span className="text-xs text-gray-500 whitespace-nowrap flex-shrink-0">
                              {formatTime(notification.timestamp)}
                            </span>
                          </div>
                          <p className="text-xs text-gray-300 font-medium mt-1">
                            {notification.message}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {}
        <div
          className={`flex items-center gap-2 px-2 py-1.5 rounded-full transition-all duration-300 ${
            marketOpen ? "bg-green-900/30 border border-green-600/50" : ""
          }`}
        >
          <div
            className={`w-3 h-3 rounded-full transition-all duration-300 ${
              marketOpen
                ? "bg-green-400 shadow-[0_0_8px_rgba(74,222,128,0.6)] animate-pulse"
                : "bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.6)]"
            }`}
          ></div>
        </div>
      </div>
    </header>
  );
}
