import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Signup API",
  description: "Shopify email signup + coupon API",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
