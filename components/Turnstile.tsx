"use client";
import { useEffect, useRef } from "react";

const KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export const turnstileConfigured = !!KEY;

type Api = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id?: string) => void };
declare global {
  interface Window {
    turnstile?: Api;
  }
}

/** Bot check widget. Renders nothing unless a site key is configured. Call `resetKey` (change it) to get a fresh token. */
export default function Turnstile({ onToken, resetKey }: { onToken: (t: string | null) => void; resetKey: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!KEY || !box.current) return;
    let id: string | undefined;
    let dead = false;
    const mount = () => {
      if (dead || !window.turnstile || !box.current) return;
      id = window.turnstile.render(box.current, { sitekey: KEY, callback: (t: string) => onToken(t), "expired-callback": () => onToken(null), "error-callback": () => onToken(null) });
    };
    if (window.turnstile) mount();
    else {
      let s = document.querySelector<HTMLScriptElement>("script[data-turnstile]");
      if (!s) {
        s = document.createElement("script");
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.async = true;
        s.dataset.turnstile = "1";
        document.head.appendChild(s);
      }
      s.addEventListener("load", mount);
    }
    return () => {
      dead = true;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [onToken, resetKey]);
  return KEY ? <div ref={box} className="min-h-[65px]" /> : null;
}
