import type { Metadata } from "next";
import "@fontsource-variable/inter/index.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./globals.css";
import "./dialogs.css";
import "./responsive.css";
import "./writer.css";
import "./design.css";
import "./drafts.css";
import "./guide.css";
import "./polish.css";
import "./studio.css";
import "./assistant-sidebar.css";

export const metadata: Metadata = {
  title: "Inkflow · WeChat Markdown Studio",
  description: "Write in Markdown, check your text with Zhuque, and send it to your WeChat Official Account.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
