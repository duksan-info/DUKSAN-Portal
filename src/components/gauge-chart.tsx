"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";

type GaugeChartProps = {
  value: number; // 0 to 100
  title: string;
  delay?: number;
};

export function GaugeChart({ value, title, delay = 0 }: GaugeChartProps) {
  const [animatedValue, setAnimatedValue] = useState(0);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setAnimatedValue(value);
    }, delay * 1000 + 500); // Add base delay to let intro animation finish
    
    return () => clearTimeout(timeout);
  }, [value, delay]);

  // SVG properties
  const size = 180;
  const strokeWidth = 16;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  // Make the gauge a 3/4 circle (270 degrees)
  const arcLength = circumference * 0.75;
  const strokeDashoffset = arcLength - (animatedValue / 100) * arcLength;

  return (
    <div className="flex flex-col items-center gap-6">
      {/* Gauge Container */}
      <div 
        className="relative flex items-center justify-center rounded-full shadow-[0_0_40px_rgba(0,0,0,0.5)] border-4 border-slate-800/80 bg-slate-900 overflow-hidden group"
        style={{ width: size + 20, height: size + 20 }}
      >
        {/* Glass Reflection Highlight */}
        <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-transparent via-white/5 to-white/20 pointer-events-none" />
        
        {/* Inner shadow for 3D effect */}
        <div className="absolute inset-2 rounded-full shadow-[inset_0_4px_20px_rgba(0,0,0,0.8)]" />

        <svg 
          width={size} 
          height={size} 
          viewBox={`0 0 ${size} ${size}`} 
          className="transform rotate-[135deg] relative z-10 drop-shadow-[0_0_10px_rgba(20,184,166,0.5)] group-hover:drop-shadow-[0_0_20px_rgba(20,184,166,0.8)] transition-all duration-500"
        >
          <defs>
            <linearGradient id={`gauge-gradient-${title}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ef4444" /> {/* Red */}
              <stop offset="50%" stopColor="#eab308" /> {/* Yellow */}
              <stop offset="100%" stopColor="#14b8a6" /> {/* Teal */}
            </linearGradient>
          </defs>
          
          {/* Background Track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#1e293b" // slate-800
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
          />
          
          {/* Animated Value Track */}
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={`url(#gauge-gradient-${title})`}
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
            initial={{ strokeDashoffset: arcLength }}
            animate={{ strokeDashoffset }}
            transition={{ duration: 1.5, ease: "easeOut" }}
          />
        </svg>

        {/* Center Display */}
        <div className="absolute inset-0 flex flex-col items-center justify-center z-20">
          <motion.div 
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: delay + 0.8 }}
            className="flex items-baseline"
          >
            <span className="text-4xl font-black tracking-tighter text-white drop-shadow-md">
              {animatedValue}
            </span>
            <span className="text-xl font-bold text-teal-400 ml-1">%</span>
          </motion.div>
        </div>

        {/* Indicator Needle */}
        <motion.div
          className="absolute inset-0 z-10 flex items-center justify-center"
          initial={{ rotate: -135 }}
          animate={{ rotate: -135 + (animatedValue / 100) * 270 }}
          transition={{ duration: 1.5, ease: "easeOut" }}
        >
          <div className="w-[2px] h-[50%] bg-white absolute top-[50%] origin-top shadow-[0_0_10px_rgba(255,255,255,0.8)]">
            <div className="w-4 h-4 rounded-full bg-white absolute -top-2 -left-[7px] border-4 border-slate-900 shadow-md" />
          </div>
        </motion.div>
      </div>

      {/* Label and Button */}
      <div className="flex items-center gap-3">
        <span className="text-xl font-bold tracking-tight text-slate-200">{title}</span>
        <button className="flex items-center text-[10px] font-black tracking-wider uppercase bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-1 rounded border border-slate-700 transition-colors shadow-sm">
          MORE <ChevronRight className="size-3 ml-0.5" />
        </button>
      </div>
    </div>
  );
}
