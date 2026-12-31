import { SITE_DESCRIPTION, SITE_TITLE } from "../lib/claim";
import "./styles.css";

export const metadata = {
  metadataBase: new URL("https://sqrap.com"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  // For agents: how to connect and what they can read.
  alternates: { types: { "text/plain": "/llms.txt" } },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400..800&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
