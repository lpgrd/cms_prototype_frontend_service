import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "GJ Field",
  description: "Record the store's ad boards with their exact location, with or without signal.",
  // Installable on its own ("Add to Home screen"), opening straight into the field screens.
  manifest: "/field.webmanifest",
  appleWebApp: { capable: true, title: "GJ Field", statusBarStyle: "default" },
  icons: { apple: "/field-icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  viewportFit: "cover",
};

export default function FieldLayout({ children }: { children: React.ReactNode }) {
  return children;
}
