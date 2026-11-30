"use client";

import { useRef } from "react";
import { Hero } from "./Hero";
import "@/styles/home.css";

const BANG_NA_RIVER: [number, number] = [100.572, 13.684];

export function HomeClient() {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const browseInputRef = useRef<HTMLInputElement>(null);

  return (
    <main id="main" className="home">
      <Hero
        onPhoto={() => undefined}
        mapHref="/map"
        exploreHref="/map?near=1"
        mapCenter={BANG_NA_RIVER}
        cameraInputRef={cameraInputRef}
        browseInputRef={browseInputRef}
      />
    </main>
  );
}
