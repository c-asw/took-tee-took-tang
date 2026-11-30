import fs from "node:fs";
import path from "node:path";
import { HomeClient } from "@/components/home/HomeClient";
import type { Sample } from "@/components/waste/ScanCard";

// Sample buttons appear only for real JPEG files imported into public/samples (from the rehearsal photo set).
// They go through the same upload as a user photo; the file name is never sent to the model.
function sampleLabel(fileName: string): string {
  const name = fileName.toLowerCase();
  if (/banana|peel|กล้วย/.test(name)) return "เปลือกกล้วย";
  if (/battery|แบต/.test(name)) return "แบตเตอรี่โทรศัพท์";
  return fileName.replace(/\.[^.]+$/, "");
}

function isJpeg(file: string): boolean {
  let fd: number | null = null;
  try {
    fd = fs.openSync(file, "r");
    const head = Buffer.alloc(3);
    fs.readSync(fd, head, 0, 3, 0);
    return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  } catch {
    return false;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

function listSamples(): Sample[] {
  const dir = path.join(process.cwd(), "public", "samples");
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((name) => /\.jpe?g$/i.test(name) && isJpeg(path.join(dir, name)))
    .sort()
    .map((name) => ({ src: `/samples/${encodeURIComponent(name)}`, label: sampleLabel(name) }));
}

export default function HomePage() {
  return <HomeClient samples={listSamples()} />;
}
