// Every icon of the customer and the bakery app: one line drawing on a 24 × 24 field each. Add new ones here.
const PATHS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", catalog: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", cart: "M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0",
  orders: "M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM10 10h4M10 14h4", profile: "M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c0-4 3.500-5.500 7.500-5.500s7.500 1.500 7.500 5.500z",
  pin: "M12 21s-7-6.200-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z", down: "M6 9l6 6 6-6", right: "M9 6l6 6-6 6", back: "M15 5l-7 7 7 7",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5", heart: "M12 20S4 15 4 9.200A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.200C20 15 12 20 12 20z",
  route: "M21 3L3 10.500l7 3.500 3.500 7z",
  star: "M12 3.600l2.600 5.300 5.800.8-4.200 4.100 1 5.800L12 16.900l-5.200 2.700 1-5.800-4.200-4.100 5.800-.8z", qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20h2",
  check: "M5 12.500l4.500 4.500L19 7.500", plus: "M12 5v14M5 12h14", close: "M6 6l12 12M18 6L6 18", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.500V12l3 2",
  cake: "M4 20h16M6 20v-7h12v7M6 16h12M12 13V9M12 6.500v.01M4 13h16", money: "M4 20h16M7 16v-4M12 16V7M17 16v-7",
  camera: "M4 8h3.500L9 5.500h6L16.500 8H20v11H4zM12 16.500a3.300 3.300 0 1 0 0-6.600 3.300 3.300 0 0 0 0 6.600z", image: "M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15.500 9.500v.01",
  doc: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
};
export type IcoName = keyof typeof PATHS;
export const Ico = ({ n, size = 24, fill = "none", w = 2 }: { n: IcoName; size?: number; fill?: string; w?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[n]} /></svg>
);
