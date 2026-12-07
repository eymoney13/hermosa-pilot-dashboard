"use client";

import dynamic from "next/dynamic";

// Leaflet needs the window, so the map renders on the client only.
const BeachLocationMapClient = dynamic(() => import("./BeachLocationMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-gray-100" aria-hidden="true" />,
});

export default BeachLocationMapClient;
