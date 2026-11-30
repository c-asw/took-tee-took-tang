"use client";

import Link from "next/link";
import type { RefObject } from "react";
import { MapPreviewCard } from "@/components/map/MapPreviewCard";
import { PhotoActions } from "@/components/waste/PhotoActions";
import { SiteTools } from "@/components/ui/SiteTools";

interface HeroProps {
  onPhoto: (file: File) => void;
  mapHref: string;
  exploreHref: string;
  mapCenter: [number, number];
  cameraInputRef: RefObject<HTMLInputElement | null>;
  browseInputRef: RefObject<HTMLInputElement | null>;
}

export function Hero({ onPhoto, mapHref, exploreHref, mapCenter, cameraInputRef, browseInputRef }: HeroProps) {
  return (
    <header className="hero">
      <div className="hero__inner">
        <div className="hero__top">
          <div className="hero__start">
            <Link href="/" className="brand" aria-label="ถูกที่ถูกทาง หน้าแรก">
              <span className="brand__mark" aria-hidden="true" />
              <span className="brand__name">ถูกที่ถูกทาง</span>
            </Link>
            <SiteTools />
          </div>
          <div className="hero__map">
            <span className="hero__ring hero__ring--cobalt" aria-hidden="true" />
            <span className="hero__ring hero__ring--terra" aria-hidden="true" />
            <MapPreviewCard href={mapHref} center={mapCenter} />
          </div>
        </div>

        <div className="hero__copy">
          <p className="hero__badge">คู่มือแยกขยะกรุงเทพฯ</p>
          <h1 className="hero__title">
            <span className="hero__line hero__line--ink">ถูกที่</span>
            <span className="hero__line hero__line--cobalt">ถูกทาง</span>
          </h1>
          <p className="hero__lede">ถ่ายรูปของที่จะทิ้ง แล้วรู้ทันทีว่าแต่ละชิ้นลงถังไหนหรือต้องไปส่งที่จุดรับใด</p>
          <PhotoActions
            className="hero__actions"
            onCapture={onPhoto}
            onBrowse={onPhoto}
            cameraInputRef={cameraInputRef}
            browseInputRef={browseInputRef}
          />
          <Link href={exploreHref} className="text-link hero__explore">
            สำรวจจุดใกล้ฉัน ↗
          </Link>
        </div>
      </div>
    </header>
  );
}
