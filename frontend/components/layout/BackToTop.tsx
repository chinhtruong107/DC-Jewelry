"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";

const SHOW_AFTER_PX = 600;

export default function BackToTop() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => setIsVisible(window.scrollY > SHOW_AFTER_PX);

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  if (!isVisible) {
    return null;
  }

  const scrollToTop = () => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  };

  // Bottom left, because the chat button occupies the bottom right.
  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Lên đầu trang"
      className="fixed bottom-4 left-4 z-40 grid h-11 w-11 place-items-center rounded-full border border-white/40 bg-[#7a2130] text-white shadow-[0_8px_30px_rgba(45,22,27,0.25)] transition hover:bg-[#28171a] sm:bottom-6 sm:left-6"
    >
      <ArrowUp className="h-4 w-4" />
    </button>
  );
}
