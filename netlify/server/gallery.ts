import { GALLERY_MAX_ITEMS } from "../../shared/constants.ts";
import type { GallerySnapshot } from "../../shared/types.ts";

const SEED_SNAPSHOTS: GallerySnapshot[] = [
  {
    id: "seed-yule-1",
    roomCode: "EX-01",
    outcome: "standing",
    finalAngleDeg: 11.4,
    winnerName: "Ingrid",
    winnerScore: 485,
    topplerName: null,
    caption: "STILL STANDING! · Room EX-01 · +120 Solstice Bonus",
    createdAt: Date.now() - 1000 * 60 * 18,
    isSeed: true,
    hooks: [
      { hookId: "L1b", ornamentId: "nutcracker", playerColor: "#C84630" },
      { hookId: "R1b", ornamentId: "copper_bell", playerColor: "#2E7D5B" },
      { hookId: "R2b", ornamentId: "copper_bell", playerColor: "#2E7D5B" },
      { hookId: "L2a", ornamentId: "glass_pickle", playerColor: "#C89B3C" },
      { hookId: "L3b", ornamentId: "paper_star", playerColor: "#355C7D" },
      { hookId: "R3a", ornamentId: "glass_bauble", playerColor: "#C89B3C" },
      { hookId: "R4a", ornamentId: "paper_star", playerColor: "#2E7D5B" },
      { hookId: "APEX", ornamentId: "topper", playerColor: "#C89B3C" },
    ],
  },
  {
    id: "seed-pine-2",
    roomCode: "EX-02",
    outcome: "timber",
    finalAngleDeg: 30.4,
    winnerName: "Soren",
    winnerScore: 310,
    topplerName: "Bramble",
    caption: "TIMBER! at +30.4° · Room EX-02 · Toppler: Bramble",
    createdAt: Date.now() - 1000 * 60 * 11,
    isSeed: true,
    hooks: [
      { hookId: "R1c", ornamentId: "nutcracker", playerColor: "#355C7D" },
      { hookId: "R2c", ornamentId: "nutcracker", playerColor: "#355C7D" },
      { hookId: "L2b", ornamentId: "copper_bell", playerColor: "#C89B3C" },
      { hookId: "R3b", ornamentId: "copper_bell", playerColor: "#C84630" },
      { hookId: "L3a", ornamentId: "glass_pickle", playerColor: "#2E7D5B" },
      { hookId: "L1a", ornamentId: "paper_star", playerColor: "#2E7D5B" },
      { hookId: "R4a", ornamentId: "copper_bell", playerColor: "#C89B3C" },
    ],
  },
  {
    id: "seed-noel-3",
    roomCode: "EX-03",
    outcome: "standing",
    finalAngleDeg: -16.8,
    winnerName: "Astrid",
    winnerScore: 640,
    topplerName: null,
    caption: "STILL STANDING! · Room EX-03 · Brass Star Apex!",
    createdAt: Date.now() - 1000 * 60 * 4,
    isSeed: true,
    hooks: [
      { hookId: "L1a", ornamentId: "copper_bell", playerColor: "#C84630" },
      { hookId: "R1a", ornamentId: "glass_bauble", playerColor: "#2E7D5B" },
      { hookId: "L2a", ornamentId: "glass_pickle", playerColor: "#C84630" },
      { hookId: "R2a", ornamentId: "copper_bell", playerColor: "#C89B3C" },
      { hookId: "L3a", ornamentId: "glass_bauble", playerColor: "#C84630" },
      { hookId: "R3b", ornamentId: "paper_star", playerColor: "#355C7D" },
      { hookId: "L4a", ornamentId: "paper_star", playerColor: "#2E7D5B" },
      { hookId: "R4a", ornamentId: "glass_pickle", playerColor: "#C89B3C" },
      { hookId: "APEX", ornamentId: "topper", playerColor: "#C84630" },
    ],
  },
];

const galleryBuffer: GallerySnapshot[] = [...SEED_SNAPSHOTS];

export function addGallerySnapshot(snapshot: GallerySnapshot): GallerySnapshot[] {
  galleryBuffer.unshift(snapshot);
  if (galleryBuffer.length > GALLERY_MAX_ITEMS) {
    galleryBuffer.length = GALLERY_MAX_ITEMS;
  }
  return getGallerySnapshots();
}

export function getGallerySnapshots(): GallerySnapshot[] {
  return [...galleryBuffer];
}
