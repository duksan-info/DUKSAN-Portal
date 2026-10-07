export type ThemeConfig = {
  themeName: string;
  background: string;
  foreground: string;
  muted: string;
  line: string;
  surface: string;
  surfaceSoft: string;
  brand: string;
  brandStrong: string;
  fontFamily: string;
};

export const DEFAULT_THEME: ThemeConfig = {
  themeName: "classic-light",
  background: "#f5f7f6",
  foreground: "#211f1c",
  muted: "#68625d",
  line: "#dfe4e2",
  surface: "#ffffff",
  surfaceSoft: "#eef3f1",
  brand: "#0f766e",
  brandStrong: "#115e59",
  fontFamily: "Arial, Helvetica, sans-serif",
};
