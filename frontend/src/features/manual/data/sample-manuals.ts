import type { ProductManual } from "@/features/manual/schemas/manual.schema";

export interface SampleManualEntry {
  id: string;
  fileName: string;
  title: string;
  manual: ProductManual;
}

const LOREM_BASE: Omit<ProductManual, "layout"> = {
  brandName: "BRAND NAME",
  welcomeLine: "Welcome to the Product Family",
  productName: "PRODUCT MODEL",
  productSubtitle: "Lorem Ipsum Subtitle / Series",
  brandStory:
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
  overview:
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer nec odio. Praesent libero. Sed cursus ante dapibus diam. Sed nisi. Nulla quis sem at nibh elementum imperdiet.",
  keyFeatures: [
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
    "Sed do eiusmod tempor incididunt ut labore et dolore.",
    "Ut enim ad minim veniam, quis nostrud exercitation.",
    "Duis aute irure dolor in reprehenderit in voluptate.",
  ],
  callouts: [
    { label: "Port A", target: "Lorem ipsum primary input connector" },
    { label: "Port B", target: "Consectetur adipiscing auxiliary output" },
    { label: "Control", target: "Multifunction tactile button & indicator" },
  ],
  appTitle: "Companion App",
  appDescription:
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Scan the QR code or visit the portal to customize presets and firmware.",
  appUrl: "example.com/app",
  usageSteps: [
    "Lorem ipsum dolor sit amet, connect primary interface.",
    "Consectetur adipiscing elit, verify indicator status.",
    "Sed do eiusmod tempor, adjust output level gradually.",
  ],
  troubleshooting: [
    "No signal: lorem ipsum dolor sit amet, reconnect cable firmly.",
    "Static noise: consectetur adipiscing elit, clean contacts.",
    "Device unrecognized: ut enim ad minim veniam, verify host settings.",
  ],
  specifications: [
    { label: "Brand Name", value: "BRAND NAME" },
    { label: "Model", value: "PRODUCT MODEL" },
    { label: "Parameter 01", value: "Lorem ipsum value" },
    { label: "Parameter 02", value: "Dolor sit amet" },
    { label: "Parameter 03", value: "Consectetur 32-bit" },
    { label: "Interface", value: "Type-C / Standard" },
    { label: "Impedance", value: "16 - 32 Ohm" },
    { label: "Response", value: "20Hz - 20kHz" },
  ],
  packageContents: [
    "1 x Product Unit",
    "1 x Connection Cable",
    "1 x Accessory Kit",
    "1 x User Manual",
  ],
  customerCareEmail: "support@example.com",
  safetyNotes: [
    "Lorem ipsum dolor sit amet, keep away from moisture and heat.",
    "Consectetur adipiscing elit, do not disassemble the unit.",
  ],
  theme: {
    backgroundColor: "#ffffff",
    textColor: "#000000",
    accentColor: "#000000",
    borderColor: "#262626",
  },
  typography: {
    fontFamily: "Inter",
    scale: "normal",
    autoFit: true,
  },
};

export const SAMPLE_MANUALS: SampleManualEntry[] = [
  {
    id: "strip-8",
    fileName: "Note User Manual curve_compressed.pdf",
    title: "8-Panel Strip Template",
    manual: {
      ...LOREM_BASE,
      layout: "8-panel-strip",
    },
  },
  {
    id: "folded-8",
    fileName: "Finch User Manual (Curve).pdf",
    title: "8-Panel Folded (6×6.5cm)",
    manual: {
      ...LOREM_BASE,
      layout: "8-panel-folded",
    },
  },
  {
    id: "folded-12",
    fileName: "Aura Pro User Manual Curve file.pdf",
    title: "12-Panel Folded (6×6.5cm)",
    manual: {
      ...LOREM_BASE,
      layout: "12-panel-folded",
    },
  },
  {
    id: "cdr-8",
    fileName: "Weaver User Manual (Curve).cdr",
    title: "CorelDRAW 8-Panel (6×6.5cm)",
    manual: {
      ...LOREM_BASE,
      layout: "8-panel-folded",
    },
  },
];
