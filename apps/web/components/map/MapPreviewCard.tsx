"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionLink } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { BangkokMap, type MapStatus } from "./BangkokMap";

interface MapPreviewCardProps {
  href: string;
  /** [lng, lat] */
  center: [number, number];
  zoom?: number;
}

/**
 * Small tilted card with a real MapLibre render of bangkok.pmtiles. The whole card is one link, so the
 * label and the credit sit inside the tappable frame. If WebGL or tiles fail, the frame is replaced by
 * a working "เปิดแผนที่จุดรับ" button instead of an empty box.
 */
export function MapPreviewCard({ href, center, zoom = 11.3 }: MapPreviewCardProps) {
  const [status, setStatus] = useState<MapStatus>("loading");

  if (status === "unsupported" || status === "error") {
    return (
      <ActionLink href={href} variant="secondary" className="map-card map-card--fallback" icon={<Icon name="pin" />}>
        เปิดแผนที่จุดรับ
      </ActionLink>
    );
  }

  return (
    <Link href={href} className="map-card" aria-label="เปิดแผนที่จุดรับ">
      <BangkokMap mode="preview" center={center} zoom={zoom} onStatus={setStatus} className="map-card__map" />
      <span className="map-card__credit">© OpenStreetMap</span>
      <span className="map-card__label">
        แผนที่จุดรับ
        <Icon name="arrow-up-right" size={14} strokeWidth={2.6} />
      </span>
    </Link>
  );
}
