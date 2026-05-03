"use client";

import { useEffect, useState, useRef } from "react";

interface RollingNumberProps {
  value: string;
  className?: string;
}

export default function RollingNumber({
  value,
  className = "",
}: RollingNumberProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const [isAnimating, setIsAnimating] = useState(false);
  const prevValueRef = useRef(value);

  useEffect(() => {
    
    if (prevValueRef.current !== value) {
      setIsAnimating(true);
      setDisplayValue(value);

      
      const stopTimer = setTimeout(() => {
        setIsAnimating(false);
      }, 800);

      prevValueRef.current = value;
      return () => {
        clearTimeout(stopTimer);
      };
    }
  }, [value]);

  
  const chars = displayValue.split("");

  return (
    <div className={`inline-flex ${className}`}>
      {chars.map((char, index) => {
        return (
          <div
            key={`${index}-${displayValue}`}
            className="inline-block relative overflow-hidden"
            style={{
              height: "1.2em",
              verticalAlign: "baseline",
            }}
          >
            <span
              className={`inline-block ${
                isAnimating && char !== " " ? "rolling-digit" : ""
              }`}
            >
              {char}
            </span>
          </div>
        );
      })}
    </div>
  );
}
