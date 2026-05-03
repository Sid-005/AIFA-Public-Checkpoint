import { useEffect, useRef, useCallback } from "react";
import { API_BASE_URL } from "../constants";

export interface SSEEvent {
  type:
    | "FILL"
    | "TP_HIT"
    | "SL_HIT"
    | "PRICE_UPDATE"
    | "ERROR";
  position_id?: number;
  symbol?: string;
  price?: number;
  pnl?: number;
  entry_price?: number;
  target_price?: number;
  stop_loss?: number;
  message?: string;
  timestamp?: string;
}

type SSEHandler = (event: SSEEvent) => void;

export function useSSE(onEvent: SSEHandler) {
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onEventRef = useRef<SSEHandler>(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  const connect = useCallback(() => {
    
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    const url = `${API_BASE_URL}/api/events`;
    const es = new EventSource(url);
    eventSourceRef.current = es;

    es.onmessage = (msg) => {
      try {
        const data: SSEEvent = JSON.parse(msg.data);
        onEventRef.current(data);
      } catch {
        
      }
    };

    es.onerror = () => {
      es.close();
      
      reconnectTimer.current = setTimeout(() => {
        connect();
      }, 5000);
    };
  }, []);

  useEffect(() => {
    connect();

    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
      }
    };
  }, [connect]);
}
