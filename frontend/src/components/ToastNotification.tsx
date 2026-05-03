"use client";

import { useEffect, useState } from "react";
import { Notification } from "../types/notification";

interface ToastNotificationProps {
  notification: Notification;
  onClose: () => void;
}

export default function ToastNotification({
  notification,
  onClose,
}: ToastNotificationProps) {
  const [progress, setProgress] = useState(100);
  const DURATION = 3000; 

  useEffect(() => {
    const startTime = Date.now();

    
    const progressInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, 100 - (elapsed / DURATION) * 100);
      setProgress(remaining);
    }, 16); 

    
    const timer = setTimeout(() => {
      onClose();
    }, DURATION);

    return () => {
      clearTimeout(timer);
      clearInterval(progressInterval);
    };
  }, [onClose]);

  const getBorderColor = () => {
    switch (notification.type) {
      case "new_recommendation":
        return "border-l-orange-500";
      case "target_hit":
        return "border-l-green-500";
      case "stop_loss_hit":
        return "border-l-red-500";
    }
  };

  const getProgressColor = () => {
    switch (notification.type) {
      case "new_recommendation":
        return "bg-orange-500";
      case "target_hit":
        return "bg-green-500";
      case "stop_loss_hit":
        return "bg-red-500";
    }
  };

  return (
    <div
      className={`w-96 bg-black border border-orange-600 border-l-4 ${getBorderColor()} rounded shadow-2xl overflow-hidden`}
    >
      <div className="p-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-orange-500 font-semibold text-sm mb-1 font-mono uppercase">
              {notification.symbol}
            </div>
            <div className="text-gray-300 text-xs">{notification.message}</div>
          </div>
          <button
            onClick={onClose}
            className="flex-shrink-0 text-gray-500 hover:text-orange-500 transition-colors"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
      </div>
      {}
      <div className="h-1 bg-gray-900">
        <div
          className={`h-full ${getProgressColor()}`}
          style={{
            width: `${progress}%`,
            transition: "none",
          }}
        ></div>
      </div>
    </div>
  );
}
