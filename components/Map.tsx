"use client";
import dynamic from "next/dynamic";

const Map = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-xl bg-slate-200" aria-label="Loading map" />,
});
export default Map;
