"use client";
import React, { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";

const RAW_IMG = "/demo-video-raw.jpg?v=2";
const EDITED_IMG = "/demo-reel-edited.jpg?v=2";

export default function LandingPage() {
  const [sliderPos, setSliderPos] = useState(58);
  const [isDragging, setIsDragging] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [isIntroAnimating, setIsIntroAnimating] = useState(true);
  const [imgError, setImgError] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Gentle intro sweep on mount so the before/after transition is immediately visible
  useEffect(() => {
    const startTimer = setTimeout(() => {
      if (!hasInteracted) {
        setSliderPos(30);
      }
    }, 300);
    const endTimer = setTimeout(() => {
      setIsIntroAnimating(false);
    }, 1400);
    return () => {
      clearTimeout(startTimer);
      clearTimeout(endTimer);
    };
  }, [hasInteracted]);

  const updatePosition = useCallback((clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
    setSliderPos((x / rect.width) * 100);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setHasInteracted(true);
    setIsIntroAnimating(false);
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updatePosition(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updatePosition(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      setHasInteracted(true);
      setIsIntroAnimating(false);
      setSliderPos((p) => Math.max(0, p - 4));
    } else if (e.key === "ArrowRight") {
      setHasInteracted(true);
      setIsIntroAnimating(false);
      setSliderPos((p) => Math.min(100, p + 4));
    }
  };

  const transitionStyle = isDragging
    ? "none"
    : isIntroAnimating
      ? "1050ms cubic-bezier(0.22, 1, 0.36, 1)"
      : "260ms cubic-bezier(0.22, 1, 0.36, 1)";

  return (
    <div className="flex flex-col min-h-screen bg-[#F4EFEA]">
      {/* Draggable Before/After Comparison */}
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Before and after video reel comparison slider"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(sliderPos)}
        className="relative w-full h-[66vh] min-h-[500px] max-h-[700px] overflow-hidden select-none touch-none cursor-ew-resize bg-[#F4EFEA] outline-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
      >
        {/* Right / Base Layer: "YOUR REEL" (Edited Studio Reel) */}
        <div
          className="absolute inset-0 will-change-[clip-path]"
          style={{
            clipPath: `inset(0 0 0 ${sliderPos}%)`,
            transition: `clip-path ${transitionStyle}`,
          }}
        >
          <img
            src={EDITED_IMG}
            alt="Edited studio reel example"
            draggable={false}
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-[50%_18%] pointer-events-none select-none transition-transform duration-300"
            style={{
              transform: `scale(${isDragging ? 1.008 : 1})`,
              filter: imgError ? "none" : "saturate(1.04) contrast(1.02)",
            }}
          />
          {imgError && (
            <div className="absolute inset-0 bg-[#5B0F1E] flex items-center justify-center text-white text-sm">
              Reloading edited reel preview...
            </div>
          )}
        </div>

        {/* "YOUR REEL" badge placed on top layer so the white divider cleanly splits it */}
        <span className="pointer-events-none absolute top-4 right-4 z-10 bg-black/60 backdrop-blur-[2px] text-white text-[11px] font-mono-label px-2.5 py-1 rounded">
          YOUR REEL
        </span>

        {/* Left / Top Layer: "YOUR VIDEO" (Raw Smartphone Footage) */}
        <div
          className="absolute inset-0 will-change-[clip-path]"
          style={{
            clipPath: `inset(0 ${100 - sliderPos}% 0 0)`,
            transition: `clip-path ${transitionStyle}`,
          }}
        >
          <img
            src={RAW_IMG}
            alt="Raw recorded video example"
            draggable={false}
            className="w-full h-full object-cover object-[50%_18%] pointer-events-none select-none transition-transform duration-300"
            style={{
              transform: `scale(${isDragging ? 1.008 : 1})`,
            }}
          />
          <span className="pointer-events-none absolute top-4 left-4 bg-black/60 backdrop-blur-[2px] text-white text-[11px] font-mono-label px-2.5 py-1 rounded">
            YOUR VIDEO
          </span>
          <span className="pointer-events-none absolute bottom-4 left-4 bg-black/60 backdrop-blur-[2px] text-white text-[11px] font-mono-label px-2.5 py-1 rounded">
            EXAMPLE
          </span>
        </div>

        {/* Bottom Caption Overlay on Edited Side (ensures caption stays visible on shorter desktop viewports) */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/70 via-black/25 to-transparent flex items-end justify-center pb-3.5 will-change-[clip-path]"
          style={{
            clipPath: `inset(0 0 0 ${sliderPos}%)`,
            transition: `clip-path ${transitionStyle}`,
          }}
        >
          <p className="text-white font-bold text-[19px] tracking-tight drop-shadow-md whitespace-nowrap">
            Yeh asli <span className="text-[#F2CF66]">Banarasi</span> hai.
          </p>
        </div>

        {/* Soft Edge Glow Along Divider */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-10 -translate-x-1/2 z-20 will-change-[left]"
          style={{
            left: `${sliderPos}%`,
            transition: `left ${transitionStyle}`,
            background:
              "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.28) 50%, rgba(255,255,255,0) 100%)",
          }}
        />

        {/* Divider Line & Handle */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white z-30 shadow-[0_0_12px_rgba(0,0,0,0.45)] will-change-[left]"
          style={{
            left: `${sliderPos}%`,
            transition: `left ${transitionStyle}`,
          }}
        >
          <div
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-11 h-11 bg-white rounded-full shadow-lg flex items-center justify-center text-[#111111] font-semibold text-sm transition-transform duration-150 ${
              isDragging ? "scale-110 shadow-xl" : "scale-100"
            }`}
          >
            &lt;&gt;
          </div>
        </div>
      </div>

      {/* Bottom Copy & CTA */}
      <div className="flex-1 flex flex-col justify-between px-6 pt-6 pb-8">
        <div>
          <h1 className="font-serif-display text-[40px] leading-[1.08] font-bold tracking-tight text-[#111111]">
            You record. We edit.
          </h1>
          <p className="text-[#5C5852] text-[15px] mt-3">
            Drag to see the difference
          </p>
        </div>

        <div className="mt-5 flex flex-col items-center gap-3">
          <Link
            href="/auth"
            className="w-full py-4 bg-[#111111] text-white text-center rounded-full font-semibold text-[16px] hover:bg-black/90 transition"
          >
            Start
          </Link>
          <Link
            href="/support"
            className="text-[13.5px] font-medium text-[#5C5852] hover:text-[#111111] underline underline-offset-4 transition"
          >
            Support
          </Link>
        </div>
      </div>
    </div>
  );
}
