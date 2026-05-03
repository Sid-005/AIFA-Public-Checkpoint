"use client";

import { useEffect, useState, useRef } from "react";

interface FlashingPriceProps {
  value: string;
  className?: string;
}

export default function FlashingPrice({
  value,
  className = "",
}: FlashingPriceProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const [isFlashing, setIsFlashing] = useState(false);
  const [direction, setDirection] = useState<"up" | "down" | null>(null);
  const prevValueRef = useRef(value);
  const isFirstRender = useRef(true);

  
  const getNumericValue = (val: string): number => {
    const cleaned = val.replace(/[^0-9.-]/g, "");
    return parseFloat(cleaned) || 0;
  };

  useEffect(() => {
    
    if (isFirstRender.current) {
      isFirstRender.current = false;
      setDisplayValue(value);
      prevValueRef.current = value;
      return;
    }

    
    if (prevValueRef.current !== value) {
      
      const prevNum = getNumericValue(prevValueRef.current);
      const currentNum = getNumericValue(value);

      if (prevNum !== currentNum) {
        
        setDirection(currentNum > prevNum ? "up" : "down");
        setIsFlashing(true);
        setDisplayValue(value);

        
        const clearTimer = setTimeout(() => {
          setIsFlashing(false);
          setDirection(null);
        }, 600);

        prevValueRef.current = value;

        return () => {
          clearTimeout(clearTimer);
        };
      } else {
        
        setDisplayValue(value);
        prevValueRef.current = value;
      }
    }
  }, [value]);

  return (
    <span
      className={`inline-block ${className} ${
        isFlashing && direction
          ? direction === "up"
            ? "bloomberg-flash-up"
            : "bloomberg-flash-down"
          : ""
      }`}
    >
      {displayValue}
    </span>
  );
}
