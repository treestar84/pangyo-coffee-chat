import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "판교 가상 카페 · 비공개 검증",
  description: "공통 실내와 지점별 채널의 소유자 전용 검증 공간. 공개 서비스 적용 전 미리보기.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased">{children}</body>
    </html>
  );
}
