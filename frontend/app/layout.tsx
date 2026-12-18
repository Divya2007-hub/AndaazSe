import "../src/style.css";
import "../src/family.css";
import "../src/magazine.css";
export const metadata = {
  title: "Andaaz Se",
  description: "Preserve your grandmother’s cooking wisdom.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/mark.svg" },
};
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
