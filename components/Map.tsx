"use client";
import dynamic from "next/dynamic";
import { Component, type ReactNode } from "react";

const MapInner = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <div className="h-72 animate-pulse rounded-xl bg-slate-200" aria-label="Loading map" />,
});

/** Last line of defence: a map problem must never take the whole page down. */
class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="grid h-72 place-items-center rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
          The map could not be loaded in this browser. The rest of the page still works.
        </div>
      );
    }
    return this.props.children;
  }
}

export default function Map(props: React.ComponentProps<typeof MapInner>) {
  return (
    <MapBoundary>
      <MapInner {...props} />
    </MapBoundary>
  );
}
