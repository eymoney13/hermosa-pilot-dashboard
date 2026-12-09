"use client";

import dynamic from "next/dynamic";
import type { BeachData } from "@/lib/data";
import type { MapFocus, MarkerStyle, OutlookPin } from "./OverviewMap";

const OverviewMap = dynamic(() => import("./OverviewMap"), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full bg-gray-100" aria-hidden="true" />
  ),
});

export default function OverviewMapClient({
  beaches,
  fallbackCenter,
  binaryVerdict,
  labelMinZoom = 0,
  locateNearby = false,
  onSelect,
  outlookPins,
  onSelectOutlook,
  markerStyle,
  tapHint,
  onLocated,
  cooperativeGestures,
  trackpadPinchZoom,
  userLocation,
  focus,
  viewKey,
}: {
  beaches: BeachData[];
  fallbackCenter: [number, number];
  binaryVerdict: boolean;
  labelMinZoom?: number;
  locateNearby?: boolean;
  onSelect: (code: string) => void;
  outlookPins?: OutlookPin[];
  onSelectOutlook?: (siteId: string, code: string) => void;
  markerStyle?: MarkerStyle;
  tapHint?: boolean;
  onLocated?: (latitude: number, longitude: number) => void;
  cooperativeGestures?: boolean;
  trackpadPinchZoom?: boolean;
  userLocation?: [number, number] | null;
  focus?: MapFocus | null;
  viewKey?: string;
}) {
  return (
    <div className="h-[460px] w-full sm:h-[560px]">
      <OverviewMap
        locateNearby={locateNearby}
        beaches={beaches}
        fallbackCenter={fallbackCenter}
        labelMinZoom={labelMinZoom}
        binaryVerdict={binaryVerdict}
        onSelect={onSelect}
        outlookPins={outlookPins}
        onSelectOutlook={onSelectOutlook}
        markerStyle={markerStyle}
        tapHint={tapHint}
        onLocated={onLocated}
        cooperativeGestures={cooperativeGestures}
        trackpadPinchZoom={trackpadPinchZoom}
        userLocation={userLocation}
        focus={focus}
        viewKey={viewKey}
      />
    </div>
  );
}
