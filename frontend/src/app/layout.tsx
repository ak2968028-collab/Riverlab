import type { Metadata } from "next";
import type { ReactNode } from "react";
import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "River Lab — Satellite Raster & GeoServer Simulator",
  description:
    "Interactive Satellite Map, GeoServer WMS & GeoTIFF Raster Simulator for Indian river basins (River.shp, Villages.shp, UP Cadastrals) with field imagery.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
